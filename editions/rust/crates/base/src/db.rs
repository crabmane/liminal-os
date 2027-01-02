//! SQLite the way the JavaScript stores use it: rows come back as objects in column order, and
//! numbers are bound as real numbers and take the column's affinity, as node:sqlite does.
use crate::{js, Fail, Map, Res, Value};
use rusqlite::types::{Assign, ValueRef};
use rusqlite::{params_from_iter, Connection, OpenFlags, ToSql};
use std::path::Path;

pub struct Db(Connection);
pub struct Ran { pub changes: usize, pub last_id: i64 }

struct Bind<'a>(&'a Value);
impl ToSql for Bind<'_> {
    fn to_sql(&self, a: Assign) -> rusqlite::Result<()> {
        match self.0 {
            Value::Null => ValueRef::Null.to_sql(a),
            Value::Number(n) => ValueRef::Real(n.as_f64().unwrap_or(0.0)).to_sql(a),
            Value::String(s) => ValueRef::Text(s.as_bytes()).to_sql(a),
            other => Err(rusqlite::Error::ToSqlConversionFailure(format!("A {other} cannot be stored in a column.").into())),
        }
    }
}
fn read(v: ValueRef<'_>) -> Value {
    match v {
        ValueRef::Null => Value::Null,
        ValueRef::Integer(i) => Value::from(i),
        ValueRef::Real(f) => js::num(f),
        ValueRef::Text(t) => Value::from(String::from_utf8_lossy(t).into_owned()),
        ValueRef::Blob(b) => Value::from(b.to_vec()),
    }
}

impl Db {
    pub fn open(file: &Path) -> Res<Self> { Ok(Self(Connection::open(file)?)) }
    pub fn memory() -> Res<Self> { Ok(Self(Connection::open_in_memory()?)) }
    /// Opens for reading only: SQLite refuses every write on this connection.
    pub fn read_only(file: &Path) -> Res<Self> {
        Ok(Self(Connection::open_with_flags(file, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX)?))
    }
    pub fn raw(&self) -> &Connection { &self.0 }
    pub fn exec(&self, sql: &str) -> Res<()> { Ok(self.0.execute_batch(sql)?) }
    pub fn all(&self, sql: &str, args: &[Value]) -> Res<Vec<Map<String, Value>>> {
        let mut q = self.0.prepare_cached(sql)?;
        let names: Vec<String> = q.column_names().into_iter().map(str::to_owned).collect();
        let mut rows = q.query(params_from_iter(args.iter().map(Bind)))?;
        let mut out = Vec::new();
        while let Some(row) = rows.next()? {
            let mut m = Map::new();
            for (i, name) in names.iter().enumerate() { m.insert(name.clone(), read(row.get_ref(i)?)); }
            out.push(m);
        }
        Ok(out)
    }
    pub fn get(&self, sql: &str, args: &[Value]) -> Res<Option<Map<String, Value>>> { Ok(self.all(sql, args)?.into_iter().next()) }
    /// The first column of the first row, or null.
    pub fn value(&self, sql: &str, args: &[Value]) -> Res<Value> {
        Ok(self.get(sql, args)?.and_then(|m| m.into_iter().next()).map_or(Value::Null, |(_, v)| v))
    }
    pub fn int(&self, sql: &str, args: &[Value]) -> Res<i64> { Ok(self.value(sql, args)?.as_i64().unwrap_or(0)) }
    pub fn run(&self, sql: &str, args: &[Value]) -> Res<Ran> {
        let changes = self.0.prepare_cached(sql)?.execute(params_from_iter(args.iter().map(Bind)))?;
        Ok(Ran { changes, last_id: self.0.last_insert_rowid() })
    }
    /// All or nothing: an error, whatever it is, leaves the file as it was.
    pub fn transaction<T>(&self, work: impl FnOnce() -> Res<T>) -> Res<T> {
        self.exec("BEGIN IMMEDIATE")?;
        match work() {
            Ok(v) => match self.exec("COMMIT") { Ok(()) => Ok(v), Err(e) => { let _ = self.exec("ROLLBACK"); Err(e) } },
            Err(e) => { self.exec("ROLLBACK")?; Err(e) }
        }
    }
    pub fn has_column(&self, table: &str, column: &str) -> Res<bool> {
        Ok(self.all(&format!("PRAGMA table_info({table})"), &[])?.iter().any(|c| c["name"] == column))
    }
    /// Every table with its SQL and rows, for comparing a file with what another edition wrote.
    pub fn dump(&self) -> Res<Value> {
        let mut out = Map::new();
        for t in self.all("SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name", &[])? {
            let name = t["name"].as_str().ok_or_else(|| Fail::new("A table has no name."))?.to_owned();
            // A table without rowids is read in the order of its key.
            let order = if t["sql"].as_str().is_some_and(|s| s.ends_with("WITHOUT ROWID")) { "" } else { " ORDER BY rowid" };
            let rows = self.all(&format!("SELECT * FROM \"{name}\"{order}"), &[])?;
            out.insert(name, serde_json::json!({ "sql": t["sql"], "rows": rows }));
        }
        Ok(Value::Object(out))
    }
}
