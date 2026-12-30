//! Files one edition seals and the other opens, against what the original JavaScript wrote. In a
//! recorded case the keys, salts and nonces are counted, so both must make the same bytes.
#![cfg(unix)]
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{json, Fail, Map, Res, Value};
use liminal_core::mall::Mall;
use liminal_core::sealed_receipt::{list_sealed_receipts, read_receipt_file, seal_receipt, ReceiptInbox};
use liminal_core::vault::{self, read_vault, write_vault, Entry, How};
use std::path::PathBuf;

fn text(v: &Value) -> &str { v.as_str().unwrap_or("") }
fn hex(b: &[u8]) -> String { b.iter().map(|b| format!("{b:02x}")).collect() }
fn unhex(s: &str) -> Vec<u8> { (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).expect("hex")).collect() }
fn link(op: &str, from: PathBuf, to: PathBuf) -> Res<Value> { if op == "link" { std::os::unix::fs::symlink(from, to)?; } else { std::fs::hard_link(from, to)?; } Ok(Value::Null) }

struct Files(PathBuf);
impl Subject for Files {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(x.dir.clone())) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let at = |i: usize| self.0.join(text(&a[i]));
        let how = a.get(1).unwrap_or(&Value::Null);
        let limit = |v: &Value| v["limitBytes"].as_u64().unwrap_or(vault::DEFAULT_LIMIT);
        let n = |v: &Value| v.as_u64().expect("number") as usize;
        Ok(match op {
            "write" => {
                let mut entries = a[1].as_array().expect("entries").iter().map(|e| {
                    let data = text(&e[1]).repeat(e[2].as_u64().unwrap_or(1) as usize).into_bytes();
                    let size = match &e[4] { Value::Null => data.len() as u64, s => s.as_u64().ok_or_else(|| Fail::new("A file has no size."))? }; // a size here is always a whole number
                    Ok(Entry { size, x: e[3] == true, ..Entry::bytes(text(&e[0]), data) })
                });
                let w = write_vault(&at(0), &mut entries, How { passphrase: a[2]["passphrase"].as_str(), meta: a[2]["meta"].clone(), limit: limit(&a[2]), stop: &|| false, on_piece: &mut |_| ()})?;
                json!({"bytes": w.bytes, "entries": w.entries, "sha256": w.sha256})
            }
            "open" => {
                let mut v = read_vault(&at(0), how["passphrase"].as_str(), limit(how), &|| false)?;
                v.verify()?;
                let mut texts = Map::new();
                for e in v.entries.clone().into_iter().filter(|e| e.size < 100) { let t = v.extract(&e.name)?; texts.insert(e.name, String::from_utf8_lossy(&t).into()); }
                let entries: Vec<Value> = v.entries.iter().map(|e| json!({"name": e.name, "size": e.size, "x": e.x, "sha256": e.sha256})).collect();
                json!({"sealed": v.sealed, "meta": v.meta, "entries": entries, "texts": texts})
            }
            "other" => { read_vault(&at(0), None, vault::DEFAULT_LIMIT, &|| false)?.extract("nothing")?; Value::Null }
            "peek" => vault::peek_vault(&at(0), limit(how))?,
            "hex" => hex(&std::fs::read(at(0))?).into(),
            "put" => { std::fs::write(at(0), unhex(text(&a[1])))?; Value::Null }
            "flip" => { let mut b = std::fs::read(at(0))?; let i = a[1].as_i64().expect("at"); let i = if i < 0 { b.len() - i.unsigned_abs() as usize } else { i as usize }; b[i] ^= 1; std::fs::write(at(2), b)?; Value::Null }
            "cut" => { let b = std::fs::read(at(0))?; std::fs::write(at(2), &b[..n(&a[1])])?; Value::Null }
            "swap" => { let (b, s, n) = (std::fs::read(at(0))?, n(&a[1][0]), n(&a[1][1])); std::fs::write(at(2), [&b[..s], &b[s + n..s + 2 * n], &b[s..s + n], &b[s + 2 * n..]].concat())?; Value::Null }
            "link" | "twin" => link(op, at(0), at(1))?,
            "names" => { let mut l: Vec<String> = std::fs::read_dir(&self.0)?.map(|e| Ok(e?.file_name().to_string_lossy().into_owned())).collect::<Res<_>>()?; l.sort(); json!(l) }
            "words" => json!([vault::CHANGED, vault::DAMAGED, vault::CHUNK, vault::MIN_PASSPHRASE]),
            "validName" => vault::valid_name(text(&a[0])).into(),
            "fold" => vault::fold(text(&a[0])).into(),
            "checkPassphrase" => { vault::check_passphrase(text(&a[0]))?; Value::Null }
            _ => panic!("no call {op}"),
        })
    }
}
struct Receipts(PathBuf, Mall, ReceiptInbox);
impl Subject for Receipts {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(x.dir.clone(), Mall::open(&x.dir, x.clock.clone())?, ReceiptInbox::new(x.clock.clone()))) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let Self(dir, mall, inbox) = self;
        let at = |i: usize| dir.join(text(&a[i]));
        let project = a.first().map_or("", text);
        Ok(match op {
            "claim" => Value::Object(mall.claim(project)?),
            "run" => { let r = mall.run(project, true, None, None)?; json!({"id": r["id"], "project": r["project"], "status": r["status"]}) }
            "seal" => { let s = seal_receipt(mall, &a[0], a[1] == true)?; json!({"file": hex(&s.file), "code": [&s.code[..22], &s.code[22..]]}) }
            "preview" => {
                let how = &a[2];
                let mut file = unhex(how["file"].as_str().unwrap_or(text(&a[1]["file"])));
                if let Some(i) = how["flip"].as_u64() { file[i as usize] ^= 1; }
                if let Some(n) = how["cut"].as_u64() { file.truncate(n as usize); }
                let own = format!("{}{}", text(&a[1]["code"][0]), text(&a[1]["code"][1]));
                let (first, last) = (text(&how["first"]), text(&how["last"]));
                let code = how["code"].as_str().map_or_else(|| format!("{first}{}{last}", &own[first.len()..43 - last.len()]), str::to_owned);
                inbox.preview(mall, project, &file, &code, how["approved"] == true)?
            }
            "import" => { let how = &a[2]; json!({"alreadyImported": inbox.import(mall, project, how["token"].as_str().unwrap_or(text(&a[1]["token"])), how["fingerprint"].as_str().unwrap_or(text(&a[1]["fingerprint"])), how["approved"] == true)?}) }
            "discard" => { inbox.discard(mall, project, text(&a[1]))?; true.into() }
            "clear" => { inbox.clear(); Value::Null }
            "list" => list_sealed_receipts(mall, project)?.into(),
            "put" => { std::fs::write(at(0), vec![7; a[1].as_u64().expect("size") as usize])?; Value::Null }
            "read" => read_receipt_file(&at(0))?.len().into(),
            "link" | "twin" => link(op, at(0), at(1))?,
            _ => panic!("no call {op}"),
        })
    }
}
#[test] fn vaults_are_the_same_bytes_and_answers() { assert_eq!(run::<Files>(include_str!("../../../cases/vault.json")), 10); }
#[test] fn sealed_receipts_are_the_same_bytes_and_answers() { assert_eq!(run::<Receipts>(include_str!("../../../cases/sealed-receipt.json")), 8); }

fn temp() -> PathBuf { let d = std::env::temp_dir().join(format!("liminal-sealed-{}", liminal_base::ids::uuid())); std::fs::create_dir(&d).expect("temp folder"); d }
#[test]
fn a_stopped_backup_leaves_no_file_and_keys_are_not_repeated() {
    let dir = temp();
    let write = |name: &str, stop: &dyn Fn() -> bool| write_vault(&dir.join(name), &mut [Ok(Entry::bytes("a", vec![7; 100]))].into_iter(), How { passphrase: None, meta: json!({}), limit: 1 << 20, stop, on_piece: &mut |_| () });
    let asked = std::cell::Cell::new(0);
    for after in 0..5 {
        asked.set(0);
        assert_eq!(write("x", &|| { asked.set(asked.get() + 1); asked.get() > after }).expect_err("stopped").0, vault::STOPPED);
        assert_eq!(std::fs::read_dir(&dir).expect("folder").count(), 0, "stopped after {after}");
    }
    assert_ne!(write("x", &|| false).expect("x").sha256, write("y", &|| false).expect("y").sha256);
    std::fs::remove_dir_all(&dir).expect("remove");
}
#[test]
fn the_same_letters_typed_in_another_unicode_form_open_it() {
    let dir = temp();
    write_vault(&dir.join("z"), &mut std::iter::empty(), How { passphrase: Some("ｃａｆé-passphrase"), meta: json!({}), limit: 1 << 20, stop: &|| false, on_piece: &mut |_| () }).expect("sealed");
    for same in ["café-passphrase", "cafe\u{301}-passphrase"] { read_vault(&dir.join("z"), Some(same), 1 << 20, &|| false).map(|_| ()).expect(same); }
    assert_eq!(read_vault(&dir.join("z"), Some("cafe-passphrase"), 1 << 20, &|| false).map(|_| ()).expect_err("other letters").0, vault::CHANGED);
    std::fs::remove_dir_all(&dir).expect("remove");
}
