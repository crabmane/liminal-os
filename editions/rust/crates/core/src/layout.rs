//! The housing layout and the passage nooks of one world (src/core/layout.js), in `housing.db`.
//! The other stores that keep places of this world share the same open file through `db()`.
use liminal_base::{fail, files, js, json, Db, Fail, Map, Res, Value};
use std::fs;
use std::path::Path;

const SLOTS: [&str; 4] = ["a", "b", "c", "d"];
pub const FURNISHINGS: [&str; 5] = ["empty", "sofa", "plant", "terminal", "lamp"];
const HISTORY: i64 = 12;
const MAX_IMPORT: usize = 2048;
const MAX_WING_COORD: i64 = 4096;
const MAX_WING_FURNISHINGS: i64 = 256;
const MAX_WING_BULK: usize = 25;
// The Crew Neighborhood keeps no nook. A world furnished before it existed may still hold rows
// there: they are kept, but never offered, counted against the limit or cleared.
const NOOKS: &str = "NOT (x BETWEEN -2 AND -1 AND y BETWEEN 1 AND 2)";
pub(crate) fn in_hood(x: i64, y: i64) -> bool { (-2..=-1).contains(&x) && (1..=2).contains(&y) }
/// A pair of whole numbers inside the supported passage.
pub(crate) fn coordinates(v: &Value) -> Option<(i64, i64)> {
    let [x, y] = v.as_array()?.as_slice() else { return None };
    let at = |v| js::safe_int(v).filter(|n| n.abs() <= MAX_WING_COORD);
    Some((at(x)?, at(y)?))
}

/// Four furnished slots grown from a seed. A value of this type has passed every check.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Layout { pub seed: String, pub rooms: [&'static str; 4] }
impl Default for Layout { fn default() -> Self { Self { seed: "after-hours".into(), rooms: ["lamp", "sofa", "plant", "terminal"] } } }
impl Layout {
    pub fn json(&self) -> Value {
        json!({"version": 1, "seed": self.seed, "rooms": SLOTS.iter().zip(self.rooms).map(|(k, v)| (k.to_string(), v.into())).collect::<Map<String, Value>>()})
    }
    pub fn generate(seed: &Value) -> Res<Self> {
        let seed = valid_seed(seed)?;
        let mut n = seed.bytes().fold(0x811c_9dc5_u32, |n, c| (n ^ u32::from(c)).wrapping_mul(0x0100_0193));
        let rooms = SLOTS.map(|_| {
            n ^= n << 13; n ^= n >> 17; n ^= n << 5;
            FURNISHINGS[n as usize % FURNISHINGS.len()]
        });
        Ok(Self { seed: seed.into(), rooms })
    }
    pub fn parse(serialized: &Value) -> Res<Self> {
        let Some(text) = serialized.as_str().filter(|t| t.len() <= MAX_IMPORT) else { fail!("Paste a layout JSON export no larger than 2 KB.") };
        let value = js::parse(text).ok_or_else(|| Fail::new("That layout is not valid JSON. No changes were made."))?;
        let rooms = (|| {
            let top = value.as_object().filter(|m| m.len() == 3 && m.contains_key("seed") && m.get("version").and_then(js::safe_int) == Some(1))?;
            let rooms = top.get("rooms")?.as_object().filter(|m| m.len() == SLOTS.len())?;
            let mut out = [""; 4];
            for (slot, key) in out.iter_mut().zip(SLOTS) { *slot = furnishing(rooms.get(key)?)?; }
            Some(out)
        })();
        let Some(rooms) = rooms else { fail!("This is not a supported housing layout. Expected four furniture slots in format 1.") };
        Ok(Self { seed: valid_seed(&value["seed"])?.into(), rooms })
    }
}
fn furnishing(v: &Value) -> Option<&'static str> { FURNISHINGS.into_iter().find(|f| v == *f) }
fn valid_seed(v: &Value) -> Res<&str> {
    let ok = |s: &&str| (1..=32).contains(&s.len()) && s.as_bytes()[0].is_ascii_alphanumeric() && !s.ends_with(' ')
        && s.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b' ' | b'_' | b'-'));
    v.as_str().filter(ok).ok_or_else(|| Fail::new("Use 1–32 letters, numbers, spaces, underscores or hyphens for the layout seed."))
}

/// One nook that a bulk change really changes. Coordinates stay as they are stored.
struct Change { x: Value, y: Value, prior: &'static str, next: &'static str }

pub struct LayoutStore { db: Db }

impl LayoutStore {
    pub fn open(profile: &Path) -> Res<Self> {
        fs::create_dir_all(profile)?;
        let db = Db::open(&files::real(profile)?.join("housing.db"))?;
        db.exec("
      PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS layout (singleton INTEGER PRIMARY KEY CHECK(singleton=1), body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS wing_furnishing (
        seed TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL, furnishing TEXT NOT NULL,
        PRIMARY KEY (seed,x,y)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS wing_bulk_undo (
        seed TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL, prior TEXT NOT NULL, applied TEXT NOT NULL,
        PRIMARY KEY (seed,x,y)
      ) WITHOUT ROWID;
    ")?;
        db.run("INSERT OR IGNORE INTO layout(singleton,body) VALUES (1,?)", &[js::stringify(&Layout::default().json()).into()])?;
        Ok(Self { db })
    }
    pub fn db(&self) -> &Db { &self.db }
    pub fn current(&self) -> Res<Layout> { Layout::parse(&self.db.value("SELECT body FROM layout WHERE singleton=1", &[])?) }
    pub fn state(&self) -> Res<Value> {
        let mut out = self.current()?.json();
        out["canUndo"] = self.db.get("SELECT id FROM history ORDER BY id DESC LIMIT 1", &[])?.is_some().into();
        Ok(out)
    }
    pub fn export(&self) -> Res<String> { Ok(js::pretty(&self.current()?.json(), 2)) }
    fn change(&self, make: impl FnOnce(&Layout) -> Layout) -> Res<Value> {
        self.db.transaction(|| {
            let prev = self.current()?;
            let next = make(&prev);
            if prev == next { return Ok(()); }
            self.db.run("INSERT INTO history(body) VALUES (?)", &[js::stringify(&prev.json()).into()])?;
            self.db.run("DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY id DESC LIMIT ?)", &[HISTORY.into()])?;
            self.db.run("UPDATE layout SET body=? WHERE singleton=1", &[js::stringify(&next.json()).into()])?;
            Ok(())
        })?;
        self.state()
    }
    pub fn set(&self, slot: &Value, what: &Value) -> Res<Value> {
        let (Some(at), Some(what)) = (SLOTS.iter().position(|s| slot == *s), furnishing(what)) else { fail!("Choose a marked housing slot and a listed furnishing.") };
        self.change(|prev| { let mut next = prev.clone(); next.rooms[at] = what; next })
    }
    pub fn seed(&self, value: &Value) -> Res<Value> { let made = Layout::generate(value)?; self.change(|_| made) }
    pub fn import(&self, serialized: &Value) -> Res<Value> { let incoming = Layout::parse(serialized)?; self.change(|_| incoming) }
    pub fn undo(&self) -> Res<Value> {
        self.db.transaction(|| {
            let Some(last) = self.db.get("SELECT id,body FROM history ORDER BY id DESC LIMIT 1", &[])? else { return Ok(()) };
            let next = Layout::parse(&last["body"])?;
            self.db.run("UPDATE layout SET body=? WHERE singleton=1", &[js::stringify(&next.json()).into()])?;
            self.db.run("DELETE FROM history WHERE id=?", &[last["id"].clone()])?;
            Ok(())
        })?;
        self.state()
    }
    /// The seed, when it is the one the passage is made from now.
    pub fn wing_seed<'a>(&self, seed: &'a Value) -> Res<&'a str> {
        let seed = valid_seed(seed)?;
        if seed != self.current()?.seed { fail!("The passage seed changed. Re-enter the gate first."); }
        Ok(seed)
    }
    fn wing_coords(&self, seed: &Value, coords: &Value) -> Res<(i64, i64)> {
        self.wing_seed(seed)?;
        let Some((x, y)) = coordinates(coords).filter(|c| *c != (0, 0)) else { fail!("Choose a generated wing inside the supported passage.") };
        if in_hood(x, y) { fail!("The Crew Neighborhood keeps no nook. Choose a generated wing inside the supported passage."); }
        Ok((x, y))
    }
    pub fn wing_state(&self, seed: &Value, coords: &Value) -> Res<&'static str> {
        let (x, y) = self.wing_coords(seed, coords)?;
        let saved = self.db.value("SELECT furnishing FROM wing_furnishing WHERE seed=? AND x=? AND y=?", &[seed.clone(), x.into(), y.into()])?;
        Ok(furnishing(&saved).unwrap_or("empty"))
    }
    fn count(&self, sql: &str, args: &[Value]) -> Res<i64> { self.db.int(sql, args) }
    fn wing_total(&self) -> Res<i64> { self.count(&format!("SELECT COUNT(*) AS total FROM wing_furnishing WHERE {NOOKS}"), &[]) }
    pub fn wing_set(&self, seed: &Value, coords: &Value, what: &Value) -> Res<&'static str> {
        let Some(what) = furnishing(what) else { fail!("Choose a listed passage furnishing.") };
        self.db.transaction(|| {
            let (x, y) = self.wing_coords(seed, coords)?;
            let key = [seed.clone(), x.into(), y.into()];
            if what != "empty" && self.db.get("SELECT 1 FROM wing_furnishing WHERE seed=? AND x=? AND y=?", &key)?.is_none() && self.wing_total()? >= MAX_WING_FURNISHINGS {
                fail!("This world has 256 furnished wings. Clear an existing nook before adding another.");
            }
            self.wing_put(seed, &[Change { x: x.into(), y: y.into(), prior: "", next: what }])?;
            Ok(what)
        })
    }
    fn wing_totals(&self, seed: &Value) -> Res<Map<String, Value>> {
        let seed = std::slice::from_ref(seed);
        Ok([("here", self.count(&format!("SELECT COUNT(*) AS total FROM wing_furnishing WHERE seed=? AND {NOOKS}"), seed)?), ("total", self.wing_total()?),
            ("limit", MAX_WING_FURNISHINGS), ("undo", self.count("SELECT COUNT(*) AS total FROM wing_bulk_undo WHERE seed=?", seed)?)]
            .into_iter().map(|(k, n)| (k.to_owned(), n.into())).collect())
    }
    pub fn wing_overview(&self, seed: &Value) -> Res<Value> { self.wing_seed(seed)?; self.wing_totals(seed).map(Value::Object) }
    /// Refuses the lot if it would not fit.
    fn wing_fit(&self, changes: &[Change], what: &str, advice: &str) -> Res<()> {
        let added = changes.iter().filter(|c| c.prior == "empty" && c.next != "empty").count() as i64;
        let freed = changes.iter().filter(|c| c.prior != "empty" && c.next == "empty").count() as i64;
        let total = self.wing_total()?;
        if added > freed && total + added - freed > MAX_WING_FURNISHINGS {
            fail!("This world can hold {MAX_WING_FURNISHINGS} furnished wings and has {total}. {what} would add {}. {advice}", added - freed);
        }
        Ok(())
    }
    fn wing_put(&self, seed: &Value, changes: &[Change]) -> Res<()> {
        for c in changes {
            let key = [seed.clone(), c.x.clone(), c.y.clone()];
            if c.next == "empty" { self.db.run("DELETE FROM wing_furnishing WHERE seed=? AND x=? AND y=?", &key)?; continue; }
            self.db.run("INSERT INTO wing_furnishing(seed,x,y,furnishing) VALUES (?,?,?,?)
      ON CONFLICT(seed,x,y) DO UPDATE SET furnishing=excluded.furnishing", &[&key[..], &[c.next.into()]].concat())?;
        }
        Ok(())
    }
    fn answer(&self, seed: &Value, changes: &[Change], skipped: Option<usize>) -> Res<Value> {
        let mut out = Map::new();
        out.insert("changed".into(), changes.iter().map(|c| json!([c.x, c.y, c.next])).collect());
        if let Some(n) = skipped { out.insert("skipped".into(), n.into()); }
        out.extend(self.wing_totals(seed)?);
        Ok(Value::Object(out))
    }
    /// Runs inside the caller's transaction. A change of nothing keeps the undo that is already there.
    fn wing_bulk(&self, seed: &Value, changes: &[Change]) -> Res<Value> {
        self.wing_fit(changes, "This change", "Clear some nooks or choose a smaller block.")?;
        if !changes.is_empty() {
            self.db.exec("DELETE FROM wing_bulk_undo")?;
            for c in changes {
                self.db.run("INSERT INTO wing_bulk_undo(seed,x,y,prior,applied) VALUES (?,?,?,?,?)", &[seed.clone(), c.x.clone(), c.y.clone(), c.prior.into(), c.next.into()])?;
            }
            self.wing_put(seed, changes)?;
        }
        self.answer(seed, changes, None)
    }
    pub fn wing_set_many(&self, seed: &Value, list: &Value, what: &Value) -> Res<Value> {
        let Some(next) = furnishing(what) else { fail!("Choose a listed passage furnishing.") };
        let Some(list) = list.as_array().filter(|l| (1..=MAX_WING_BULK).contains(&l.len())) else { fail!("Choose 1 to {MAX_WING_BULK} wings for one bulk change.") };
        self.db.transaction(|| {
            let mut seen = Vec::new();
            let mut changes = Vec::new();
            for coords in list {
                let at = self.wing_coords(seed, coords)?;
                if seen.contains(&at) { fail!("Choose each wing once in a bulk change."); }
                seen.push(at);
                let prior = self.wing_state(seed, coords)?;
                if prior != next { changes.push(Change { x: at.0.into(), y: at.1.into(), prior, next }); }
            }
            self.wing_bulk(seed, &changes)
        })
    }
    pub fn wing_clear(&self, seed: &Value) -> Res<Value> {
        self.db.transaction(|| {
            self.wing_seed(seed)?;
            let rows = self.db.all(&format!("SELECT x,y,furnishing FROM wing_furnishing WHERE seed=? AND {NOOKS} ORDER BY x,y"), std::slice::from_ref(seed))?;
            let changes: Vec<Change> = rows.iter().filter_map(|r| Some(Change { x: r["x"].clone(), y: r["y"].clone(), prior: furnishing(&r["furnishing"]).filter(|f| *f != "empty")?, next: "empty" })).collect();
            self.wing_bulk(seed, &changes)
        })
    }
    /// Puts back only the nooks that still hold what the newest bulk change left there.
    pub fn wing_undo(&self, seed: &Value) -> Res<Value> {
        self.db.transaction(|| {
            self.wing_seed(seed)?;
            let rows = self.db.all("SELECT x,y,prior,applied FROM wing_bulk_undo WHERE seed=? ORDER BY x,y", std::slice::from_ref(seed))?;
            if rows.is_empty() { fail!("There is no bulk nook change to undo for this seed."); }
            let mut back = Vec::new();
            for r in &rows {
                let Some(prior) = furnishing(&r["prior"]) else { continue };
                let now = self.wing_state(seed, &json!([r["x"], r["y"]]))?;
                if r["applied"] == now { back.push(Change { x: r["x"].clone(), y: r["y"].clone(), prior: now, next: prior }); }
            }
            self.wing_fit(&back, "Undo", "Clear some nooks first.")?;
            self.wing_put(seed, &back)?;
            self.db.exec("DELETE FROM wing_bulk_undo")?;
            self.answer(seed, &back, Some(rows.len() - back.len()))
        })
    }
}
