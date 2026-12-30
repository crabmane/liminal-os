//! One file holding many named streams, in chunks that are each checked before a byte of them is
//! handed out (src/core/vault.js): AES-256-GCM when sealed with a passphrase, SHA-256 when not. It
//! knows nothing about worlds. Memory stays at a chunk or two whatever the size.
//!
//! Layout: the magic line, a 4-byte header length, the JSON header, then the chunks. The chunks' plain
//! text is, per file, a 4-byte length, a JSON {name,size} and the bytes; then a 4-byte length and a
//! JSON summary with every file's SHA-256, the count and the meta. The header's hash, the chunk's
//! number and the "last chunk" flag are bound into each chunk, so a changed, moved or missing chunk is
//! refused.
//!
//! The original writes a passphrase in Unicode's NFKC form first. This edition has no table for that, so
//! it takes only letters that form leaves alone and refuses the rest, both ways, instead of making or
//! failing to open a file with another key. Two names that differ only in how an accent is written
//! are not seen as one here; a disk that takes them for one refuses the second when it is restored.
use aes_gcm::{aead::AeadInOut, Aes256Gcm, Key, KeyInit, Nonce, Tag};
use liminal_base::{fail, files, ids, js, json, plain, Fail, Res, Value};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{ErrorKind, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

const MAGIC: &[u8] = b"LIMINAL-BACKUP/3\n";
pub const CHUNK: usize = 1_048_576;
const MAX_HEADER: usize = 4096;
const MAX_INDEX: usize = 4096;
const MAX_SUMMARY: usize = 32 * 1024 * 1024;
const MAX_ENTRIES: usize = 200_000;
const MAX_NAME: usize = 400;
pub const DEFAULT_LIMIT: u64 = 64 * 1024 * 1024 * 1024;
const MAXMEM: i64 = 256 * 1024 * 1024;
pub const MIN_PASSPHRASE: usize = 12;
pub const CHANGED: &str = "The passphrase is wrong, or the file was changed.";
pub const DAMAGED: &str = "The backup file is damaged or incomplete.";
const TOO_LARGE: &str = "The backup is larger than the size limit.";
const TAKEN: &str = "Choose a new name. Nothing was overwritten.";
/// What a stopped call answers.
pub const STOPPED: &str = "This operation was aborted";

fn sha(parts: &[&[u8]]) -> [u8; 32] { parts.iter().fold(Sha256::new(), |h, p| h.chain_update(p)).finalize().into() }
fn hex(b: impl AsRef<[u8]>) -> String { b.as_ref().iter().map(|b| format!("{b:02x}")).collect() }
/// The key two names share when a disk that ignores case would take them for one file. The dotless i is
/// its own letter everywhere; upper-casing would make it an "i".
pub fn fold(name: &str) -> String { name.split('\u{131}').map(|p| p.to_uppercase().to_lowercase()).collect::<Vec<_>>().join("\u{131}") }
pub fn valid_name(name: &str) -> bool {
    let drive = name.as_bytes().get(1) == Some(&b':') && name.as_bytes()[0].is_ascii_alphabetic();
    !name.is_empty() && js::len(name) <= MAX_NAME && !name.bytes().any(|c| c < b' ' || c == 0x7f || c == b'\\') && !drive && !name.split('/').any(|p| matches!(p, "" | "." | ".."))
}
/// A letter that NFKC leaves as it is, beside any other of these.
fn settled(c: char) -> bool {
    matches!(c, ' '..='~' | '\u{c0}'..='\u{131}' | '\u{134}'..='\u{13e}' | '\u{141}'..='\u{148}' | '\u{14a}'..='\u{17e}' | '\u{400}'..='\u{45f}' | '\u{2013}' | '\u{2014}' | '\u{2018}' | '\u{2019}' | '\u{201c}' | '\u{201d}'
        | '\u{3041}'..='\u{3096}' | '\u{30a1}'..='\u{30fa}' | '\u{4e00}'..='\u{9fff}' | '\u{ac00}'..='\u{d7a3}' | '\u{1f300}'..='\u{1f64f}' | '\u{1f680}'..='\u{1f6ff}' | '\u{1f900}'..='\u{1f9ff}')
}
/// Refuses a passphrase this edition cannot turn into the key the others would.
pub fn plain_letters(passphrase: &str) -> Res<()> { if passphrase.chars().all(settled) { Ok(()) } else { fail!("This edition cannot use a passphrase with those letters yet, so nothing was done with it. Letters with their accents typed as one, digits and usual signs work.") } }
pub fn check_passphrase(passphrase: &str) -> Res<()> {
    if passphrase.chars().count() < MIN_PASSPHRASE || js::len(passphrase) > 1024 { fail!("A passphrase needs {MIN_PASSPHRASE} characters or more."); }
    plain_letters(passphrase)
}
/// The number of rounds as a power of two, block size, lanes and salt.
fn derive_key(passphrase: &str, log_n: u8, r: u32, p: u32, salt: &[u8]) -> Res<[u8; 32]> {
    plain_letters(passphrase)?;
    let mut key = [0; 32];
    let made = scrypt::Params::new(log_n, r, p).is_ok_and(|how| scrypt::scrypt(passphrase.as_bytes(), salt, &how, &mut key).is_ok());
    if made { Ok(key) } else { fail!("{DAMAGED}") }
}

/// What the key and header make of one chunk, both ways.
struct Codec { cipher: Option<Aes256Gcm>, header: [u8; 32], prefix: [u8; 7] }
impl Codec {
    fn new(key: Option<[u8; 32]>, header: &[u8], prefix: [u8; 7]) -> Self { Self { cipher: key.map(|k| Aes256Gcm::new(&Key::<Aes256Gcm>::from(k))), header: sha(&[header]), prefix } }
    fn overhead(&self) -> usize { if self.cipher.is_some() { 16 } else { 32 } }
    fn nonce(&self, n: u32, last: bool) -> [u8; 12] {
        let mut out = [0; 12];
        out[..7].copy_from_slice(&self.prefix);
        out[7..11].copy_from_slice(&n.to_be_bytes());
        out[11] = u8::from(last);
        out
    }
    fn seal(&self, n: u32, last: bool, plain: &[u8]) -> Res<Vec<u8>> {
        let (nonce, mut out) = (self.nonce(n, last), plain.to_vec());
        match &self.cipher {
            None => out.extend(sha(&[&self.header, &nonce, plain])),
            Some(c) => { let Ok(tag) = c.encrypt_inout_detached(&Nonce::from(nonce), &self.header, out.as_mut_slice().into()) else { fail!("The backup could not be sealed.") }; out.extend(tag); }
        }
        Ok(out)
    }
    fn open(&self, n: u32, last: bool, mut stored: Vec<u8>) -> Option<Vec<u8>> {
        let (nonce, mark) = (self.nonce(n, last), stored.split_off(stored.len() - self.overhead()));
        match &self.cipher {
            None => (sha(&[&self.header, &nonce, &stored])[..] == mark[..]).then_some(stored),
            Some(c) => { let tag: [u8; 16] = mark.try_into().ok()?; c.decrypt_inout_detached(&Nonce::from(nonce), &self.header, stored.as_mut_slice().into(), &Tag::from(tag)).ok()?; Some(stored) }
        }
    }
}

/// One file to be written: `from` gives exactly `size` bytes, and `x` says the owner may run it.
pub struct Entry { pub name: String, pub size: u64, pub x: bool, pub from: Box<dyn Read> }
impl Entry { pub fn bytes(name: impl Into<String>, data: Vec<u8>) -> Self { Self { name: name.into(), size: data.len() as u64, x: false, from: Box::new(std::io::Cursor::new(data)) } } }
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Written { pub bytes: u64, pub entries: usize, pub sha256: String }
/// `stop` is asked between pieces. `on_piece` hears the length of each.
pub struct How<'a> { pub passphrase: Option<&'a str>, pub meta: Value, pub limit: u64, pub stop: &'a dyn Fn() -> bool, pub on_piece: &'a mut dyn FnMut(usize) }
fn go_on(stop: &dyn Fn() -> bool) -> Res<()> { if stop() { fail!("{STOPPED}") } Ok(()) }
struct Out<'a> { file: fs::File, codec: Codec, whole: Sha256, buffer: Vec<u8>, counter: u32, bytes: u64, limit: u64, stop: &'a dyn Fn() -> bool }
impl Out<'_> {
    fn store(&mut self, data: &[u8]) -> Res<()> {
        go_on(self.stop)?;
        self.bytes += data.len() as u64;
        if self.bytes > self.limit { fail!("{TOO_LARGE}"); }
        self.whole.update(data);
        Ok(self.file.write_all(data)?)
    }
    /// A full buffer is only written once more arrives, because the last chunk has to say it is last.
    fn put(&mut self, mut data: &[u8]) -> Res<()> {
        while !data.is_empty() {
            if self.buffer.len() == CHUNK { self.flush(false)?; }
            let n = data.len().min(CHUNK - self.buffer.len());
            self.buffer.extend_from_slice(&data[..n]);
            data = &data[n..];
        }
        Ok(())
    }
    fn flush(&mut self, last: bool) -> Res<()> {
        let sealed = self.codec.seal(self.counter, last, &self.buffer)?;
        self.counter += 1;
        self.buffer.clear();
        self.store(&sealed)
    }
    fn record(&mut self, v: &Value) -> Res<usize> {
        let text = js::stringify(v);
        self.put(&(text.len() as u32).to_be_bytes())?;
        self.put(text.as_bytes())?;
        Ok(text.len())
    }
}
/// Writes `file`, which must not exist, through a temporary name beside it. `meta.made` and `meta.app`
/// can be read without the passphrase; all of `meta` is inside.
pub fn write_vault(file: &Path, entries: &mut dyn Iterator<Item = Res<Entry>>, how: How<'_>) -> Res<Written> {
    if let Some(p) = how.passphrase { check_passphrase(p)?; }
    let target = std::path::absolute(file)?;
    if target.exists() { fail!("{TAKEN}"); }
    let salt = how.passphrase.map(|_| ids::bytes::<16>());
    let prefix = ids::bytes::<7>();
    let mut meta = json!({});
    for k in ["made", "app"] { if let Some(v) = how.meta.get(k) { meta[k] = v.clone(); } }
    let header = js::stringify(&json!({"version": 3, "sealed": salt.is_some(), "kdf": salt.map(|s| json!({"name": "scrypt", "N": 131_072, "r": 8, "p": 1, "salt": js::to_base64(&s)})), "chunk": CHUNK, "nonce": js::to_base64(&prefix), "meta": meta}));
    if header.len() > MAX_HEADER { fail!("The backup header is too large."); }
    let key = match (how.passphrase, salt) { (Some(p), Some(s)) => Some(derive_key(p, 17, 8, 1, &s)?), _ => None };
    let temp = target.with_file_name(format!(".writing-{}", ids::hex(8)));
    files::create_private(&temp)?;
    let made = write_into(&temp, &target, &header, Codec::new(key, header.as_bytes(), prefix), entries, how);
    match fs::remove_file(&temp) { Err(e) if !files::missing(&e) => made.and(Err(e.into())), _ => made }
}
fn write_into(temp: &Path, target: &Path, header: &str, codec: Codec, entries: &mut dyn Iterator<Item = Res<Entry>>, how: How<'_>) -> Res<Written> {
    let mut out = Out { file: fs::OpenOptions::new().write(true).open(temp)?, codec, whole: Sha256::new(), buffer: Vec::with_capacity(CHUNK), counter: 0, bytes: 0, limit: how.limit, stop: how.stop };
    out.store(&[MAGIC, &(header.len() as u32).to_be_bytes(), header.as_bytes()].concat())?;
    let (mut seen, mut hashes) = (HashSet::new(), Vec::new());
    let mut piece = vec![0; 65_536];
    for entry in entries {
        let mut e = entry?;
        go_on(how.stop)?;
        if !valid_name(&e.name) { fail!("A file name is not allowed in a backup."); }
        if !seen.insert(fold(&e.name)) { fail!("Two files would have the same name: {}", e.name); }
        if seen.len() > MAX_ENTRIES { fail!("A backup holds at most {MAX_ENTRIES} files."); }
        let mut index = json!({"name": e.name, "size": e.size});
        if e.x { index["x"] = true.into(); }
        if js::stringify(&index).len() > MAX_INDEX { fail!("A file name is too long for a backup."); }
        out.record(&index)?;
        let (mut hash, mut got) = (Sha256::new(), 0);
        loop {
            let n = match e.from.read(&mut piece) { Ok(0) => break, Ok(n) => n, Err(e) if e.kind() == ErrorKind::Interrupted => continue, Err(e) => return Err(e.into()) };
            got += n as u64;
            if got > e.size { break; }
            go_on(how.stop)?;
            hash.update(&piece[..n]);
            out.put(&piece[..n])?;
            (how.on_piece)(n);
        }
        if got != e.size { fail!("A file changed size while it was being backed up: {}", e.name); }
        hashes.push(hex(hash.finalize()));
    }
    if out.record(&json!({"end": true, "count": hashes.len(), "sha256": hashes, "meta": how.meta}))? > MAX_SUMMARY { fail!("The backup summary is too large."); }
    out.flush(true)?;
    out.file.sync_all()?;
    drop(out.file);
    go_on(how.stop)?;
    // A hard link publishes without ever replacing a file; disks without links get a last look and a rename.
    if let Err(e) = fs::hard_link(temp, target) {
        if e.kind() == ErrorKind::AlreadyExists || target.exists() { fail!("{TAKEN}"); }
        fs::rename(temp, target)?;
    }
    Ok(Written { bytes: out.bytes, entries: hashes.len(), sha256: hex(out.whole.finalize()) })
}

struct Header { sealed: bool, kdf: Option<(u8, u32, u32, Vec<u8>)>, prefix: [u8; 7], made: Option<String>, app: Option<String>, raw: Vec<u8> }
impl Header {
    fn read(raw: Vec<u8>) -> Option<Self> {
        let h = js::parse(&String::from_utf8_lossy(&raw))?;
        let sealed = h["sealed"].as_bool()?;
        if h["version"].as_f64() != Some(3.0) || h["chunk"].as_f64() != Some(CHUNK as f64) { return None; }
        let prefix = js::from_base64(h["nonce"].as_str()?).try_into().ok()?;
        // A hostile header must not be able to make the key derivation take the machine's memory.
        let k = &h["kdf"];
        let within = |v: &Value, a: i64, b: i64| js::safe_int(v).filter(|n| (a..=b).contains(n));
        let kdf = if sealed {
            let (n, r, p) = (within(&k["N"], 2, 1_048_576).filter(|n| n & (n - 1) == 0)?, within(&k["r"], 1, 8)?, within(&k["p"], 1, 4)?);
            if k["name"] != "scrypt" || 128 * r * (n + p + 2) > MAXMEM { return None; }
            Some((n.trailing_zeros() as u8, r as u32, p as u32, Some(js::from_base64(k["salt"].as_str()?)).filter(|s| s.len() == 16)?))
        } else { None };
        let said = |k: &str| h["meta"][k].as_str().map(|s| js::cut(s, 40));
        Some(Self { sealed, kdf, prefix, made: said("made"), app: said("app"), raw })
    }
}
/// Opens a vault file by one handle and reads its header. Nothing here is authenticated yet.
fn open_header(file: &Path, limit: u64, bad: &'static str) -> Res<(fs::File, u64, u64, Header)> {
    if !fs::symlink_metadata(file).map_err(|e| plain::told(&e, "lstat", file))?.is_file() { fail!("That is not a backup file."); }
    let mut open = plain::open(fs::OpenOptions::new().read(true), file)?;
    let m = open.metadata()?;
    if !m.is_file() || files::links(&m) != 1 { fail!("That is not a backup file."); }
    if m.len() > limit { fail!("{TOO_LARGE}"); }
    let mut lead = [0; MAGIC.len() + 4];
    if m.len() < lead.len() as u64 || open.read_exact(&mut lead).is_err() || !lead.starts_with(MAGIC) { fail!("That is not a LIMINAL backup file."); }
    let length = u32::from_be_bytes([lead[MAGIC.len()], lead[MAGIC.len() + 1], lead[MAGIC.len() + 2], lead[MAGIC.len() + 3]]) as usize;
    let start = (lead.len() + length) as u64;
    if length > MAX_HEADER || start > m.len() { fail!("{bad}"); }
    let mut raw = vec![0; length];
    open.read_exact(&mut raw).map_err(|_| Fail::new(bad))?;
    match Header::read(raw) { Some(h) => Ok((open, m.len(), start, h)), None => fail!("{bad}") }
}
/// What can be told without the passphrase. It is a claim of the file's, not yet checked.
pub fn peek_vault(file: &Path, limit: u64) -> Res<Value> {
    let (.., h) = open_header(file, limit, DAMAGED)?;
    Ok(json!({"sealed": h.sealed, "made": h.made, "app": h.app}))
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Held { pub name: String, pub size: u64, pub x: bool, pub sha256: String, at: u64 }
/// A whole file that was checked, and the means to read what it holds.
pub struct Vault { pub sealed: bool, pub meta: Value, pub entries: Vec<Held>, file: fs::File, path: PathBuf, start: u64, body: u64, count: u32, total: u64, codec: Codec, held: Option<(u32, Vec<u8>)>, index: HashMap<String, usize>, bad: &'static str }
pub fn read_vault(file: &Path, passphrase: Option<&str>, limit: u64, stop: &dyn Fn() -> bool) -> Res<Vault> {
    let bad = if passphrase.is_some() { CHANGED } else { DAMAGED };
    let (open, size, start, h) = open_header(file, limit, bad)?;
    // Anyone can write an unsealed file, so one must not pass for the sealed backup the caller expects.
    if !h.sealed && passphrase.is_some_and(|p| !p.is_empty()) { fail!("{CHANGED}"); }
    let key = match &h.kdf {
        None => None,
        Some((n, r, p, salt)) => { let Some(word) = passphrase.filter(|p| !p.is_empty()) else { fail!("This backup is sealed. Give its passphrase.") }; Some(derive_key(word, *n, *r, *p, salt)?) }
    };
    let codec = Codec::new(key, &h.raw, h.prefix);
    let (step, over, body) = ((CHUNK + codec.overhead()) as u64, codec.overhead() as u64, size - start);
    let count = body.div_ceil(step);
    if count == 0 || count > u64::from(u32::MAX) || body - (count - 1) * step < over { fail!("{bad}"); }
    let mut v = Vault { sealed: h.sealed, meta: json!({"made": h.made, "app": h.app}), entries: Vec::new(), file: open, path: file.into(), start, body, count: count as u32, total: body - count * over, codec, held: None, index: HashMap::new(), bad };
    let (entries, meta) = v.check(stop)?;
    v.index = entries.iter().enumerate().map(|(i, e)| (e.name.clone(), i)).collect();
    v.entries = entries;
    if let (Some(m), Value::Object(more)) = (v.meta.as_object_mut(), meta) { m.extend(more); }
    Ok(v)
}
impl Vault {
    pub fn path(&self) -> &Path { &self.path }
    fn chunk(&mut self, n: u32) -> Res<&[u8]> {
        if self.held.as_ref().map(|h| h.0) != Some(n) {
            let step = (CHUNK + self.codec.overhead()) as u64;
            let at = u64::from(n) * step;
            let mut stored = vec![0; step.min(self.body - at) as usize];
            self.file.seek(SeekFrom::Start(self.start + at))?;
            self.file.read_exact(&mut stored).map_err(|_| Fail::new(self.bad))?;
            let Some(plain) = self.codec.open(n, n == self.count - 1, stored) else { fail!("{}", self.bad) };
            self.held = Some((n, plain));
        }
        Ok(self.held.as_ref().map_or(&[], |h| &h.1))
    }
    /// The plain text between two offsets, as pieces of authenticated chunks.
    fn span(&mut self, mut at: u64, length: u64, stop: &dyn Fn() -> bool, each: &mut dyn FnMut(&[u8]) -> Res<()>) -> Res<()> {
        let end = at + length;
        if end > self.total { fail!("{}", self.bad); }
        while at < end {
            go_on(stop)?;
            let from = (at % CHUNK as u64) as usize;
            let bad = self.bad;
            let all = self.chunk((at / CHUNK as u64) as u32)?;
            let piece = &all[from.min(all.len())..all.len().min(from + (end - at).min(CHUNK as u64) as usize)];
            if piece.is_empty() { fail!("{bad}"); }
            at += piece.len() as u64;
            each(piece)?;
        }
        Ok(())
    }
    fn whole(&mut self, at: u64, length: u64, stop: &dyn Fn() -> bool) -> Res<Vec<u8>> { let mut out = Vec::new(); self.span(at, length, stop, &mut |p| { out.extend_from_slice(p); Ok(()) })?; Ok(out) }
    /// Every chunk, every entry's hash and the end mark.
    fn check(&mut self, stop: &dyn Fn() -> bool) -> Res<(Vec<Held>, Value)> {
        self.held = None;
        let bad = self.bad;
        let (mut found, mut seen, mut at): (Vec<Held>, HashSet<String>, u64) = (Vec::new(), HashSet::new(), 0);
        loop {
            let head = self.whole(at, 4, stop)?;
            let length = u32::from_be_bytes([head[0], head[1], head[2], head[3]]) as usize;
            if length > MAX_SUMMARY { fail!("{bad}"); }
            let text = self.whole(at + 4, length as u64, stop)?;
            let Some(v) = js::parse(&String::from_utf8_lossy(&text)) else { fail!("{bad}") };
            at += 4 + length as u64;
            if v["end"] == true {
                let same = v["sha256"].as_array().is_some_and(|l| l.len() == found.len() && l.iter().zip(&found).all(|(h, f)| *h == f.sha256));
                if at != self.total || v["count"].as_f64() != Some(found.len() as f64) || !same { fail!("{bad}"); }
                return Ok((found, v["meta"].clone()));
            }
            let named = v["name"].as_str().filter(|n| length <= MAX_INDEX && valid_name(n)).zip(js::safe_int(&v["size"]).filter(|n| *n >= 0));
            let Some((name, size)) = named.filter(|(n, _)| found.len() < MAX_ENTRIES && seen.insert(fold(n))) else { fail!("{bad}") };
            let mut hash = Sha256::new();
            self.span(at, size as u64, stop, &mut |p| { hash.update(p); Ok(()) })?;
            found.push(Held { name: name.into(), size: size as u64, x: v["x"] == true, sha256: hex(hash.finalize()), at });
            at += size as u64;
        }
    }
    /// Checks all of it once more.
    pub fn verify(&mut self) -> Res<()> { self.check(&|| false).map(|_| ()) }
    /// The bytes of one entry, a piece at a time. A piece is authentic; that all of them are what was
    /// written is known when this returns.
    pub fn pieces(&mut self, name: &str, stop: &dyn Fn() -> bool, each: &mut dyn FnMut(&[u8]) -> Res<()>) -> Res<()> {
        let Some(e) = self.index.get(name).map(|i| self.entries[*i].clone()) else { fail!("The backup has no such file.") };
        let mut hash = Sha256::new();
        self.span(e.at, e.size, stop, &mut |p| { hash.update(p); each(p) })?;
        if hex(hash.finalize()) != e.sha256 { fail!("{}", self.bad); }
        Ok(())
    }
    pub fn extract(&mut self, name: &str) -> Res<Vec<u8>> { let mut out = Vec::new(); self.pieces(name, &|| false, &mut |p| { out.extend_from_slice(p); Ok(()) })?; Ok(out) }
}
