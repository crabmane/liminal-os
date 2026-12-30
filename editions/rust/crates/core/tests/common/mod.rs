//! The harness as whoever has one gives it to a backup, and what is on the disk, for the tests of both.
use liminal_base::{fail, js, json, Clock, Db, Res, Value};
use liminal_core::backup::{Backups, Records};
use liminal_harness as harness;
use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};

pub struct Own;
impl Records for Own {
    fn steps(&self) -> &[&str] { harness::db::MIGRATIONS }
    fn classes(&self) -> Vec<&str> { harness::classes::CATALOG.iter().map(|c| c.0).collect() }
    fn restore(&self, room: &str, db: &Db, now: i64) -> Res<()> {
        match room {
            "organization" => harness::org::restore_organization(db).map(|_| ()), "personnel" => harness::personnel::restore_personnel(db).map(|_| ()), "academy" => harness::academy::restore_academy(db).map(|_| ()),
            "treasury" => harness::treasury::restore_treasury(db), "library" => harness::library::restore_library(db), "memory bank" => harness::memory::restore_memory_bank(db), "planning" => harness::planning::restore_planning(db),
            "models" => harness::models::restore_models(db), "ledger" => harness::ledger::restore_ledger(db), "campaigns" => harness::campaigns::restore_campaigns(db), "sites" => harness::web_studio::restore_sites(db),
            "media" => harness::media::restore_media(db), "watches" => harness::watch::restore_watches(db), "comms" => harness::comms::restore_comms(db, now),
            _ => fail!("This edition has no rules for the {room} records of another world."),
        }
    }
    fn office(&self, db: &Db) -> Res<Option<Value>> { harness::office::office_backup_record(db) }
    fn event(&self, kind: &str, data: &Value) -> Res<String> { harness::events::check(kind, data) }
}
pub fn desk(clock: &Clock) -> Backups<'static> { Backups { records: &Own, clock: clock.clone(), app: "1" } }
pub fn text(v: &Value) -> &str { v.as_str().unwrap_or("") }
pub fn at(dir: &Path, name: &str) -> PathBuf { name.split('/').fold(dir.to_path_buf(), |p, x| p.join(x)) }
/// Every file below a folder with its text (its hash where it is long) and whether it may be run.
pub fn tree(root: &Path, skip: &[&str]) -> Res<Value> {
    fn walk(root: &Path, dir: &Path, skip: &[&str], out: &mut Vec<(String, Value)>) -> Res<()> {
        for e in fs::read_dir(dir)? {
            let p = e?.path();
            let name = p.strip_prefix(root).expect("inside").to_string_lossy().into_owned();
            if skip.iter().any(|s| name.ends_with(s)) { continue; }
            if p.is_dir() { let n = name + "/"; out.push((n.clone(), json!([n, null]))); walk(root, &p, skip, out)?; continue; }
            let b = fs::read(&p)?;
            let mut row = vec![json!(name), if b.len() > 2000 { js::sha256(&b).into() } else { String::from_utf8_lossy(&b).into() }];
            if fs::metadata(&p)?.permissions().mode() & 0o100 != 0 { row.push("x".into()); }
            out.push((name, row.into()));
        }
        Ok(())
    }
    let mut out = Vec::new();
    walk(root, root, skip, &mut out)?;
    out.sort_by(|a, b| js::cmp(&a.0, &b.0));
    Ok(out.into_iter().map(|r| r.1).collect::<Vec<_>>().into())
}
