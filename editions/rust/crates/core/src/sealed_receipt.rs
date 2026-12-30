//! A receipt's summary, sealed for another installation (src/core/sealed-receipt.js): one small file
//! under AES-256-GCM, and the code that opens it, shown once and kept nowhere. The summary holds an
//! id, a number, a state, a time and two counts, and nothing of the project itself.
use crate::mall::Mall;
use aes_gcm::{aead::AeadInOut, Aes256Gcm, Key, KeyInit, Nonce, Tag};
use liminal_base::pattern::Pattern;
use liminal_base::{fail, files, ids, js, json, plain, Clock, Res, Value};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

const MAGIC: &[u8] = b"LIMINAL-RECEIPT-1\n";
pub const MAX_BYTES: usize = 2048;
const NONCE: usize = 12;
const TAG: usize = 16;
const MAX_IMPORTS: i64 = 500;
const MOST: u64 = 2048;

/// The file, and the 43 characters that open it.
pub struct Sealed { pub file: Vec<u8>, pub code: String }
fn exact(v: &Value, keys: &[&str]) -> bool { v.as_object().is_some_and(|m| m.len() == keys.len() && keys.iter().all(|k| m.contains_key(*k))) }
fn hash(project: &str, summary: &Value) -> String { js::sha256(js::stringify(&json!({"project": project, "summary": summary}))) }
fn counts(list: &Value) -> Res<Value> {
    if list.is_null() { return Ok(Value::Null); }
    let Some(l) = list.as_array().filter(|l| l.len() as u64 <= MOST && l.iter().all(|x| x["exists"].is_boolean())) else { fail!("Unsupported evidence counts.") };
    Ok(json!({"checked": l.len(), "broken": l.iter().filter(|x| x["exists"] == false).count()}))
}
fn normalize(v: &Value) -> Res<Value> {
    static UUID: LazyLock<Pattern> = LazyLock::new(|| Pattern::new("^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$"));
    let ok = exact(v, &["id", "receipt", "status", "checkedAt", "before", "after"]) && v["id"].as_str().is_some_and(|i| UUID.test(i)) && js::safe_int(&v["receipt"]) >= Some(1)
        && ["review", "choice", "blocked"].iter().any(|s| v["status"] == *s) && js::safe_int(&v["checkedAt"]).is_some_and(|t| (0..=8_640_000_000_000_000).contains(&t));
    if !ok { fail!("Unsupported receipt summary."); }
    let count = |x: &Value| {
        if x.is_null() { return Ok(Value::Null); }
        let n = |k: &str, most: i64| js::safe_int(&x[k]).filter(|n| (0..=most).contains(n));
        match n("checked", MOST as i64).and_then(|c| Some((c, n("broken", c)?))).filter(|_| exact(x, &["checked", "broken"])) { Some((c, b)) => Ok(json!({"checked": c, "broken": b})), None => fail!("Unsupported receipt counts.") }
    };
    Ok(json!({"id": v["id"], "receipt": js::safe_int(&v["receipt"]), "status": v["status"], "checkedAt": js::safe_int(&v["checkedAt"]), "before": count(&v["before"])?, "after": count(&v["after"])?}))
}
pub fn seal_receipt(mall: &Mall, receipt: &Value, approved: bool) -> Res<Sealed> {
    if !approved { fail!("Approve exporting this receipt summary first."); }
    let id = ids::uuid();
    let Some(n) = js::safe_int(receipt).filter(|n| *n >= 1) else { fail!("Choose a receipt.") };
    let r = mall.receipt(n)?;
    mall.project(r["project"].as_str().unwrap_or(""))?;
    let summary = normalize(&json!({"id": id, "receipt": r["id"], "status": r["status"], "checkedAt": r["created"], "before": counts(&r["before"])?, "after": counts(&r["after"])?}))?;
    let mut key = ids::bytes::<32>();
    let nonce = ids::bytes::<NONCE>();
    let mut text = js::stringify(&summary).into_bytes();
    let tag = Aes256Gcm::new(&Key::<Aes256Gcm>::from(key)).encrypt_inout_detached(&Nonce::from(nonce), MAGIC, text.as_mut_slice().into());
    let code = js::to_base64url(&key);
    key.fill(0);
    let Ok(tag) = tag else { fail!("The summary could not be sealed.") };
    Ok(Sealed { file: [MAGIC, &nonce, &tag, &text].concat(), code })
}
fn open_receipt(file: &[u8], code: &str) -> Res<Value> {
    let end = MAGIC.len() + NONCE + TAG;
    if file.len() <= end || file.len() > MAX_BYTES || !file.starts_with(MAGIC) { fail!("Choose a supported encrypted receipt file (at most 2 KiB)."); }
    if code.len() != 43 || !code.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-')) { fail!("Enter the 43-character receipt code."); }
    let read = || {
        let mut key: [u8; 32] = js::from_base64(code).try_into().ok()?;
        let one_way = js::to_base64url(&key) == code; // the last letter has spare bits, and one code opens one file
        let cipher = Aes256Gcm::new(&Key::<Aes256Gcm>::from(key));
        key.fill(0);
        let nonce: [u8; NONCE] = file[MAGIC.len()..MAGIC.len() + NONCE].try_into().ok()?;
        let tag: [u8; TAG] = file[MAGIC.len() + NONCE..end].try_into().ok()?;
        let mut text = file[end..].to_vec();
        cipher.decrypt_inout_detached(&Nonce::from(nonce), MAGIC, text.as_mut_slice().into(), &Tag::from(tag)).ok().filter(|()| one_way)?;
        normalize(&js::parse(&String::from_utf8_lossy(&text))?).ok()
    };
    match read() { Some(v) => Ok(v), None => fail!("The receipt file or code did not authenticate as a supported summary.") }
}
/// Reads a file the person chose: an ordinary one with one name, and no larger than a summary can be.
pub fn read_receipt_file(file: &Path) -> Res<Vec<u8>> {
    let allowed = |m: &fs::Metadata| m.is_file() && files::links(m) == 1 && (1..=MAX_BYTES as u64).contains(&m.len());
    let read = || {
        let named = fs::symlink_metadata(file).ok().filter(allowed)?;
        let open = plain::open(fs::OpenOptions::new().read(true), file).ok()?;
        let opened = open.metadata().ok().filter(allowed)?;
        #[cfg(unix)]
        { use std::os::unix::fs::MetadataExt; if (named.dev(), named.ino()) != (opened.dev(), opened.ino()) { return None; } }
        #[cfg(not(unix))]
        let _ = named;
        let mut bytes = Vec::new();
        open.take(MAX_BYTES as u64 + 1).read_to_end(&mut bytes).ok()?;
        (bytes.len() as u64 == opened.len()).then_some(bytes)
    };
    match read() { Some(b) => Ok(b), None => fail!("Choose a regular encrypted receipt file of at most 2 KiB.") }
}
/// The newest 25 summaries brought into a project, each checked against its fingerprint.
pub fn list_sealed_receipts(mall: &Mall, project: &str) -> Res<Vec<Value>> {
    mall.project(project)?;
    if mall.db().get("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='sealed_receipts'", &[])?.is_none() { return Ok(Vec::new()); }
    mall.db().all("SELECT summary,fingerprint FROM sealed_receipts WHERE project=? ORDER BY rowid DESC LIMIT 25", &[project.into()])?.iter().map(|r| {
        let summary = normalize(&js::read(r["summary"].as_str().unwrap_or(""))?)?;
        if r["fingerprint"] != hash(project, &summary) { fail!("An imported summary failed its fingerprint check."); }
        Ok(json!({"summary": summary, "fingerprint": r["fingerprint"]}))
    }).collect()
}
struct Pending { token: String, world: PathBuf, project: String, summary: Value, fingerprint: String, expires: i64 }
/// Opened summaries that wait, for five minutes, for the person to bring them into the project they were
/// opened for. A preview belongs to the world folder it was made in.
pub struct ReceiptInbox { clock: Clock, pending: Vec<Pending> }
impl ReceiptInbox {
    pub fn new(clock: Clock) -> Self { Self { clock, pending: Vec::new() } }
    pub fn clear(&mut self) { self.pending.clear(); }
    fn sweep(&mut self) { let now = self.clock.now(); self.pending.retain(|p| p.expires > now); }
    /// `{token, fingerprint, summary}`.
    pub fn preview(&mut self, mall: &Mall, project: &str, file: &[u8], code: &str, approved: bool) -> Res<Value> {
        if !approved { fail!("Approve opening the selected receipt summary first."); }
        mall.project(project)?;
        self.sweep();
        if self.pending.len() >= 8 { fail!("Too many waiting previews. Cancel one or restart the app."); }
        let summary = open_receipt(file, code)?;
        let (fingerprint, token) = (hash(project, &summary), ids::uuid());
        let said = json!({"token": token, "fingerprint": fingerprint, "summary": summary});
        self.pending.push(Pending { token, world: mall.root.clone(), project: project.into(), summary, fingerprint, expires: self.clock.now() + 5 * 60_000 });
        Ok(said)
    }
    fn lookup(&mut self, mall: &Mall, project: &str, token: &str) -> Res<usize> {
        self.sweep();
        match self.pending.iter().position(|p| p.token == token && p.world == mall.root && p.project == project) { Some(i) => Ok(i), None => fail!("Receipt preview expired or belongs to another project.") }
    }
    pub fn discard(&mut self, mall: &Mall, project: &str, token: &str) -> Res<()> { let at = self.lookup(mall, project, token)?; self.pending.remove(at); Ok(()) }
    /// Answers whether it was here already.
    pub fn import(&mut self, mall: &Mall, project: &str, token: &str, fingerprint: &str, approved: bool) -> Res<bool> {
        if !approved { fail!("Approve importing the preview into this project."); }
        mall.project(project)?;
        let at = self.lookup(mall, project, token)?;
        if self.pending[at].fingerprint != fingerprint { fail!("Preview the exact receipt for this project again."); }
        let (id, summary) = (self.pending[at].summary["id"].clone(), Value::from(js::stringify(&self.pending[at].summary)));
        let db = mall.db();
        let already = db.transaction(|| {
            db.exec("CREATE TABLE IF NOT EXISTS sealed_receipts(
        id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id), fingerprint TEXT NOT NULL,
        summary TEXT NOT NULL
      )")?;
            if let Some(p) = db.get("SELECT project,summary,fingerprint FROM sealed_receipts WHERE id=?", std::slice::from_ref(&id))? {
                if p["project"] != project || p["fingerprint"] != fingerprint || p["summary"] != summary { fail!("This package already belongs to a different import in this world."); }
                return Ok(true);
            }
            if db.int("SELECT COUNT(*) n FROM sealed_receipts", &[])? >= MAX_IMPORTS { fail!("This world reached the encrypted summary import limit."); }
            db.run("INSERT INTO sealed_receipts(id,project,fingerprint,summary) VALUES(?,?,?,?)", &[id.clone(), project.into(), fingerprint.into(), summary.clone()])?;
            mall.audit("sealed-receipt.imported", Some(project), None)?;
            Ok(false)
        })?;
        self.pending.remove(at);
        Ok(already)
    }
}
