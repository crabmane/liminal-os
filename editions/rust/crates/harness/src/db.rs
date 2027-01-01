//! The harness database: one harness.db per world. Forward-only migrations numbered by
//! `PRAGMA user_version`, each in its own transaction. A file newer than this code is refused and
//! left untouched. Rust counterpart of `src/harness/db.js`; the steps are its SQL, word for word,
//! because SQLite keeps that text in the file. The original makes no copy before an upgrade.
use crate::events::tx;
use liminal_base::{fail, js, Db, Fail, Res};
use rusqlite::ErrorCode;
use std::path::Path;
use std::time::{Duration, Instant};

pub const MIGRATIONS: &[&str] = &[
    include_str!("migrations/01.sql"),
    include_str!("migrations/02.sql"),
    include_str!("migrations/03.sql"),
    include_str!("migrations/04.sql"),
    include_str!("migrations/05.sql"),
    include_str!("migrations/06.sql"),
    include_str!("migrations/07.sql"),
    include_str!("migrations/08.sql"),
    include_str!("migrations/09.sql"),
    include_str!("migrations/10.sql"),
    include_str!("migrations/11.sql"),
    include_str!("migrations/12.sql"),
    include_str!("migrations/13.sql"),
    include_str!("migrations/14.sql"),
    include_str!("migrations/15.sql"),
    include_str!("migrations/16.sql"),
    include_str!("migrations/17.sql"),
    include_str!("migrations/18.sql"),
    include_str!("migrations/19.sql"),
    include_str!("migrations/20.sql"),
    include_str!("migrations/21.sql"),
    include_str!("migrations/22.sql"),
    include_str!("migrations/23.sql"),
    include_str!("migrations/24.sql"),
    include_str!("migrations/25.sql"),
    include_str!("migrations/26.sql"),
    include_str!("migrations/27.sql"),
];
pub const SCHEMA: i64 = MIGRATIONS.len() as i64;

fn refuse_newer(db: &Db, known: i64) -> Res<i64> {
    let have = db.int("PRAGMA user_version", &[])?;
    if have > known { fail!("This harness.db uses schema {have}, newer than this app understands ({known}). Update LIMINAL OS; the file was left unchanged."); }
    Ok(have)
}

/// Brings a file up to the last of `steps`, one transaction each, so an interrupted upgrade goes on
/// from the last whole step.
pub fn migrate(db: &Db, steps: &[&str]) -> Res<i64> {
    let known = steps.len() as i64;
    for v in refuse_newer(db, known)?..known {
        tx(db, || {
            if refuse_newer(db, known)? > v { return Ok(()); } // another process took this step while this one waited
            db.exec(steps[v as usize])?;
            db.exec(&format!("PRAGMA user_version={}", v + 1))
        })?;
    }
    Ok(known)
}

/// A damaged file is refused when the world opens, not halfway through a task, and left as it is.
fn damaged(e: Fail) -> Fail {
    let low = e.0.to_lowercase();
    if !["not a database", "malformed", "corrupt", "damaged"].iter().any(|w| low.contains(w)) { return e; }
    // These words reach the window as they are, so a detail that names a path is left out.
    let detail = if e.0.contains(['\\', '/']) { String::new() } else { format!(" ({})", js::head(&e.0, 120)) };
    Fail(format!("This world's harness.db is damaged{detail}. It was left unchanged. Restore a world backup, or move harness.db aside to start the harness empty."))
}

/// The change to WAL fails at once while another process has the file, whatever busy_timeout says,
/// so it is asked for again for as long as other writes would wait.
fn use_wal(db: &Db) -> Res<()> {
    let start = Instant::now();
    loop {
        match db.raw().execute_batch("PRAGMA journal_mode=WAL") {
            Ok(()) => return Ok(()),
            Err(e) if e.sqlite_error_code() != Some(ErrorCode::DatabaseBusy) || start.elapsed() > Duration::from_secs(5) => return Err(e.into()),
            Err(_) => std::thread::sleep(Duration::from_millis(25)),
        }
    }
}

pub fn open_harness_db(file: &Path) -> Res<Db> { open_with(file, MIGRATIONS) }
pub fn open_with(file: &Path, steps: &[&str]) -> Res<Db> {
    let open = || -> Res<Db> {
        let db = Db::open(file)?;
        db.exec("PRAGMA busy_timeout=5000")?; // first, and it writes nothing: another process may hold the file for a moment
        refuse_newer(&db, steps.len() as i64)?; // before any pragma that would rewrite the file header
        db.exec("BEGIN; SELECT 1 FROM sqlite_schema")?; // one read: the check fails while another process changes the schema
        let found = db.value("PRAGMA quick_check(1)", &[])?;
        if found != "ok" { fail!("damaged: {}", found.as_str().unwrap_or("undefined")); }
        db.exec("COMMIT")?;
        use_wal(&db)?;
        db.exec("PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF;")?;
        migrate(&db, steps)?;
        Ok(db)
    };
    open().map_err(damaged)
}

/// The database did not take a write, and may take the same one later: another process holds it, it
/// cannot be written now, the disk failed or is full. Whatever was refused has not happened.
pub fn refused_write(e: &Fail) -> bool { ["database is locked", "attempt to write a readonly database", "disk I/O error", "database or disk is full"].contains(&e.0.as_str()) }
