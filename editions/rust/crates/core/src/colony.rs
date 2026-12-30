//! The colony simulation of one world (src/core/colony.js), in `colony.db`. Everything here is a
//! game: needs, jobs, resources, events and factions are simulated. Real sessions are read from the
//! staff desk's summary and only nudge the simulation; the simulation never changes real work.
use crate::staff::{clean, only};
use liminal_base::{fail, files, ids, js, json, Clock, Db, Map, Res, Value};
use std::cmp::Ordering;
use std::fs;
use std::path::Path;

pub const TICK_MS: i64 = 30_000;
/// The most ticks run at once, so a long absence is not replayed.
const CATCH_UP: i64 = 120;
const CHAT_KEEP: i64 = 40;
const MAX_FACTIONS: i64 = 6;
const EVENT_KEEP: i64 = 60;
pub const JOBS: [(&str, &str); 5] = [("auto", "Role default"), ("hydroponics", "Hydroponics"), ("generator", "Generator"), ("workshop", "Workshop"), ("archive", "Archive")];
const SEEDS: [(&str, &str, &str, &str); 3] = [
    ("lantern", "Lantern Guild", "#ffcf6e", "We keep the lights on."),
    ("tidewater", "Tidewater Circle", "#6ee7d8", "Slow water carves stone."),
    ("choir", "Static Choir", "#c792ff", "Every signal is a song."),
];
const SEED_RELATIONS: [(&str, &str, i64); 3] = [("lantern", "tidewater", 10), ("choir", "lantern", -10), ("choir", "tidewater", 0)];
fn role_job(role: &str) -> &'static str { match role { "Builder" => "workshop", "Reviewer" => "generator", "Researcher" => "hydroponics", _ => "archive" } }
fn role_faction(role: &str) -> Option<&'static str> { Some(match role { "Coordinator" | "Builder" => "lantern", "Reviewer" => "tidewater", "Researcher" => "choir", _ => return None }) }
type Row = Map<String, Value>;

/// Two ids in JavaScript's order, the way a pair is stored.
pub(crate) fn pair<'a>(a: &'a str, b: &'a str) -> (&'a str, &'a str) { if js::cmp(a, b) == Ordering::Less { (a, b) } else { (b, a) } }
/// FNV-1a over UTF-16 units.
pub(crate) fn hash(text: &str) -> u32 { text.encode_utf16().fold(0x811c_9dc5, |h, u| (h ^ u32::from(u)).wrapping_mul(0x0100_0193)) }
/// mulberry32: a small seeded generator, so a project's colony replays the same way.
struct Random(u32);
impl Random {
    fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x6d2b_79f5);
        let mut t = self.0;
        t = (t ^ (t >> 15)).wrapping_mul(t | 1);
        t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
        f64::from(t ^ (t >> 14)) / 4_294_967_296.0
    }
    fn pick(&mut self, n: usize) -> usize { (self.next() * n as f64) as usize }
}

struct Crew { id: String, label: String, role: String, faction: Option<String>, working: bool, energy: f64, mood: f64, social: f64, duty: String, job: String }
struct State { tick: i64, rations: f64, power: f64, parts: f64, crew: Vec<Crew>, relations: Vec<(String, String, f64)>, factions: Vec<(String, String)> }
impl State {
    fn relation(&self, a: &str, b: &str) -> f64 {
        if a == b { return 0.0; }
        let (a, b) = pair(a, b);
        self.relations.iter().find(|r| r.0 == a && r.1 == b).map_or(0.0, |r| r.2)
    }
    fn bump(&mut self, a: Option<&str>, b: Option<&str>, by: f64) {
        let (Some(a), Some(b)) = (a, b) else { return };
        if a == b { return; }
        let value = (self.relation(a, b) + by).clamp(-100.0, 100.0);
        let (a, b) = pair(a, b);
        match self.relations.iter_mut().find(|r| r.0 == a && r.1 == b) { Some(r) => r.2 = value, None => self.relations.push((a.into(), b.into(), value)) }
    }
    fn name(&self, id: &str) -> String { self.factions.iter().find(|f| f.0 == id && !f.1.is_empty()).map_or(id, |f| &f.1).to_owned() }
    /// One simulated tick, and the event line it made, if any. Real work always wins over a duty here.
    fn step(&mut self, random: &mut Random) -> Option<String> {
        let mut said = None;
        let mut social = Vec::new();
        for i in 0..self.crew.len() {
            let c = &mut self.crew[i];
            if c.working { c.duty = "work".into(); c.energy -= 3.0; c.social -= 1.0; continue; }
            let duty = if c.duty == "rest" && c.energy < 90.0 || c.energy < 25.0 { "rest" } else if c.social < 25.0 { "socialize" } else if c.mood < 15.0 { "wander" } else { "job" };
            c.duty = duty.into();
            match duty {
                "rest" => c.energy += 8.0,
                "socialize" => { c.social += 10.0; c.mood += 1.0; social.push(c.faction.clone()); }
                "wander" => { c.mood += 4.0; c.energy -= 1.0; }
                _ => {
                    c.energy -= 2.0; c.social -= 1.0;
                    match if c.job == "auto" { role_job(&c.role) } else { &c.job } {
                        "hydroponics" => self.rations += 3.0,
                        "generator" => self.power += 4.0,
                        "workshop" => self.parts += 1.0,
                        _ => if let Some(f) = c.faction.clone() { for o in self.crew.iter_mut().filter(|o| o.faction.as_ref() == Some(&f)) { o.mood += 1.0; } },
                    }
                }
            }
        }
        for two in social.windows(2) { self.bump(two[0].as_deref(), two[1].as_deref(), 1.0); }
        let (all, working) = (self.crew.len() as f64, self.crew.iter().filter(|c| c.working).count() as f64);
        self.rations -= 0.5 * all;
        self.power -= 0.5 * all + working;
        for i in 0..self.crew.len() {
            let others = || self.crew.iter().enumerate().filter(move |(j, _)| *j != i).filter_map(|(_, o)| o.faction.as_deref());
            let mut mood = self.crew[i].mood;
            if let Some(mine) = self.crew[i].faction.as_deref() {
                if others().any(|f| f == mine) { mood += 1.0; }
                let foreign: Vec<f64> = others().filter(|f| *f != mine).map(|f| self.relation(mine, f)).collect();
                if !foreign.is_empty() { mood += (foreign.iter().fold(0.0, |t, v| t + v) / foreign.len() as f64 / 50.0).clamp(-1.0, 1.0); }
            }
            let (hungry, dark) = (self.rations <= 0.0, self.power <= 0.0);
            let c = &mut self.crew[i];
            if hungry { mood -= 3.0; }
            if dark { mood -= 2.0; c.energy -= 1.0; }
            if c.energy < 15.0 { mood -= 2.0; }
            if c.social < 15.0 { mood -= 1.0; }
            c.mood = mood;
            c.social -= 1.0;
        }
        if !self.crew.is_empty() && random.next() < 0.06 {
            let roll = random.next();
            let here = |f: &str| self.crew.iter().any(|c| c.faction.as_deref() == Some(f));
            let pairs: Vec<_> = self.relations.iter().filter(|r| here(&r.0) && here(&r.1)).cloned().collect();
            let sour: Vec<_> = pairs.iter().filter(|r| r.2 < 0.0).collect();
            let warm: Vec<_> = pairs.iter().filter(|r| r.2 >= 30.0).collect();
            let felt = |s: &mut Self, r: &(String, String, f64), by: f64, mood: f64| {
                s.bump(Some(&r.0), Some(&r.1), by);
                for c in s.crew.iter_mut().filter(|c| c.faction.as_ref().is_some_and(|f| *f == r.0 || *f == r.1)) { c.mood += mood; }
                format!("{} and {}", s.name(&r.0), s.name(&r.1))
            };
            if roll < 0.25 { self.rations += 15.0; self.parts += 2.0; said = Some("A supply drop docked: rations and spare parts.".into()); }
            else if roll < 0.4 { self.power -= 10.0; said = Some("A power surge tripped the breakers.".into()); }
            else if roll < 0.55 {
                if self.parts >= 2.0 { self.parts -= 2.0; said = Some("A pump broke down; spare parts fixed it.".into()); }
                else { self.power -= 15.0; for c in &mut self.crew { c.mood -= 3.0; } said = Some("A pump broke down and there were no parts to fix it.".into()); }
            } else if roll < 0.75 {
                let at = random.pick(self.crew.len());
                self.crew[at].mood += 15.0;
                said = Some(format!("{} had a burst of inspiration.", self.crew[at].label));
            } else if roll < 0.9 && !sour.is_empty() {
                let r = sour[random.pick(sour.len())];
                said = Some(felt(self, r, -5.0, -4.0) + " quarreled in the commons.");
            } else if !warm.is_empty() {
                let r = warm[random.pick(warm.len())];
                said = Some(felt(self, r, 5.0, 3.0) + " shared a meal.");
            }
        }
        for c in &mut self.crew { for v in [&mut c.energy, &mut c.mood, &mut c.social] { *v = v.clamp(0.0, 100.0); } }
        for v in [&mut self.rations, &mut self.power, &mut self.parts] { *v = v.clamp(0.0, 999.0); }
        self.tick += 1;
        said
    }
}
fn list<'a>(staff: &'a Value, key: &str) -> impl Iterator<Item = &'a Value> { staff[key].as_array().into_iter().flatten() }
fn text<'a>(v: &'a Value, key: &str) -> &'a str { v[key].as_str().unwrap_or("") }
fn real(r: &Row, key: &str) -> f64 { r[key].as_f64().unwrap_or(0.0) }
fn known(x: &Value, keys: &[&str]) -> Res<()> { if only(x, keys) { Ok(()) } else { fail!("Invalid colony action.") } }

/// `staff` is always the staff desk's summary of the same project.
pub struct Colony { db: Db, clock: Clock }

impl Colony {
    pub fn open(profile: &Path, clock: Clock) -> Res<Self> {
        fs::create_dir_all(profile)?;
        let db = Db::open(&files::real(profile)?.join("colony.db"))?;
        db.exec("
      PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS colony_state(project TEXT PRIMARY KEY, tick INTEGER NOT NULL, at INTEGER NOT NULL,
        rations REAL NOT NULL, power REAL NOT NULL, parts REAL NOT NULL);
      CREATE TABLE IF NOT EXISTS crew_needs(project TEXT NOT NULL, staff TEXT NOT NULL, energy REAL NOT NULL, mood REAL NOT NULL,
        social REAL NOT NULL, duty TEXT NOT NULL, job TEXT NOT NULL, PRIMARY KEY(project,staff));
      CREATE TABLE IF NOT EXISTS factions(project TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL COLLATE NOCASE,
        color TEXT NOT NULL, motto TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(project,id), UNIQUE(project,name));
      CREATE TABLE IF NOT EXISTS faction_members(project TEXT NOT NULL, staff TEXT NOT NULL, faction TEXT NOT NULL, PRIMARY KEY(project,staff));
      CREATE TABLE IF NOT EXISTS faction_relations(project TEXT NOT NULL, a TEXT NOT NULL, b TEXT NOT NULL, value REAL NOT NULL,
        PRIMARY KEY(project,a,b), CHECK(a<b));
      CREATE TABLE IF NOT EXISTS colony_events(id INTEGER PRIMARY KEY, project TEXT NOT NULL, tick INTEGER NOT NULL, at INTEGER NOT NULL,
        kind TEXT NOT NULL CHECK(kind IN ('sim','real')), text TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS colony_seen(project TEXT NOT NULL, session TEXT NOT NULL, status TEXT NOT NULL, PRIMARY KEY(project,session));
      CREATE TABLE IF NOT EXISTS crew_chat(id INTEGER PRIMARY KEY, project TEXT NOT NULL, staff TEXT NOT NULL, at INTEGER NOT NULL,
        who TEXT NOT NULL CHECK(who IN ('you','crew')), route TEXT NOT NULL, model TEXT NOT NULL, text TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS colony_events_project ON colony_events(project,id);
      CREATE INDEX IF NOT EXISTS crew_chat_staff ON crew_chat(project,staff,id);
    ")?;
        Ok(Self { db, clock })
    }
    pub fn db(&self) -> &Db { &self.db }
    fn log(&self, project: &str, tick: i64, kind: &str, text: &str) -> Res<()> {
        self.db.run("INSERT INTO colony_events(project,tick,at,kind,text) VALUES(?,?,?,?,?)", &[project.into(), tick.into(), self.clock.now().into(), kind.into(), js::head(text, 240).into()])?;
        self.db.run("DELETE FROM colony_events WHERE project=? AND id NOT IN (SELECT id FROM colony_events WHERE project=? ORDER BY id DESC LIMIT ?)", &[project.into(), project.into(), EVENT_KEEP.into()])?;
        Ok(())
    }
    /// Brings the colony in line with the real roster, folds in real session changes, then runs the
    /// ticks owed since the last visit.
    pub fn sync(&self, project: Option<&str>, staff: &Value) -> Res<Value> {
        let Some(project) = project else { return Ok(Value::Null) };
        self.change(project, staff, || Ok(()))
    }
    fn change(&self, project: &str, staff: &Value, work: impl FnOnce() -> Res<()>) -> Res<Value> {
        self.db.transaction(|| { self.settle(project, staff)?; work()?; self.view(project, staff) })
    }
    fn saved(&self, project: &str) -> Res<Option<Row>> { self.db.get("SELECT * FROM colony_state WHERE project=?", &[project.into()]) }
    fn settle(&self, project: &str, staff: &Value) -> Res<()> {
        let (db, now, p) = (&self.db, self.clock.now(), Value::from(project));
        if self.saved(project)?.is_none() {
            db.run("INSERT INTO colony_state(project,tick,at,rations,power,parts) VALUES(?,0,?,40,40,6)", &[p.clone(), now.into()])?;
            for (i, (id, name, color, motto)) in (0..).zip(SEEDS) { db.run("INSERT INTO factions VALUES(?,?,?,?,?,?)", &[p.clone(), id.into(), name.into(), color.into(), motto.into(), (now + i).into()])?; }
            for (a, b, v) in SEED_RELATIONS { db.run("INSERT INTO faction_relations VALUES(?,?,?,?)", &[p.clone(), a.into(), b.into(), v.into()])?; }
        }
        let Some(st) = self.saved(project)? else { fail!("The colony could not be started.") };
        let tick = st["tick"].as_i64().unwrap_or(0);
        for row in db.all("SELECT staff FROM crew_needs WHERE project=?", std::slice::from_ref(&p))? {
            if list(staff, "profiles").any(|x| x["id"] == row["staff"]) { continue; }
            for t in ["crew_needs", "faction_members", "crew_chat"] { db.run(&format!("DELETE FROM {t} WHERE project=? AND staff=?"), &[p.clone(), row["staff"].clone()])?; }
        }
        let factions = db.all("SELECT id FROM factions WHERE project=?", std::slice::from_ref(&p))?;
        for x in list(staff, "profiles") {
            let who = [p.clone(), x["id"].clone()];
            if db.get("SELECT 1 FROM crew_needs WHERE project=? AND staff=?", &who)?.is_none() { db.run("INSERT INTO crew_needs VALUES(?,?,80,60,60,'job','auto')", &who)?; }
            if factions.is_empty() || db.get("SELECT 1 FROM faction_members WHERE project=? AND staff=?", &who)?.is_some() { continue; }
            let pick = match role_faction(text(x, "role")).filter(|w| factions.iter().any(|f| f["id"] == *w)) {
                Some(want) => want.into(),
                None => db.value("SELECT f.id FROM factions f LEFT JOIN faction_members m ON m.project=f.project AND m.faction=f.id WHERE f.project=? GROUP BY f.id ORDER BY COUNT(m.staff),f.created,f.id LIMIT 1", std::slice::from_ref(&p))?,
            };
            db.run("INSERT INTO faction_members VALUES(?,?,?)", &[p.clone(), x["id"].clone(), pick])?;
        }
        // Real work: react once to each session whose status changed since it was last seen.
        let label = |id: &Value| list(staff, "profiles").find(|x| x["id"] == *id).map(|x| text(x, "label")).filter(|l| !l.is_empty()).unwrap_or("Crew");
        let member = |id: &Value| db.value("SELECT faction FROM faction_members WHERE project=? AND staff=?", &[p.clone(), id.clone()]);
        for s in list(staff, "sessions") {
            let seen = db.get("SELECT status FROM colony_seen WHERE project=? AND session=?", &[p.clone(), s["id"].clone()])?;
            if seen.as_ref().is_some_and(|r| r["status"] == s["status"]) { continue; }
            db.run("INSERT INTO colony_seen VALUES(?,?,?) ON CONFLICT(project,session) DO UPDATE SET status=excluded.status", &[p.clone(), s["id"].clone(), s["status"].clone()])?;
            if seen.is_none() { continue; }
            let who = [p.clone(), s["staff"].clone()];
            if s["status"] == "done" {
                db.run("UPDATE crew_needs SET mood=MIN(100,mood+20) WHERE project=? AND staff=?", &who)?;
                self.log(project, tick, "real", &format!("{} finished a real session: {}", label(&s["staff"]), text(s, "title")))?;
                for h in list(s, "history").filter(|h| h["kind"] == "handoff" && js::truthy(&h["prior"])) {
                    let (Value::String(a), Value::String(b)) = (member(&h["prior"])?, member(&h["staff"])?) else { continue };
                    if a.is_empty() || b.is_empty() || a == b { continue; }
                    let (x, y) = pair(&a, &b);
                    db.run("INSERT INTO faction_relations VALUES(?,?,?,6) ON CONFLICT(project,a,b) DO UPDATE SET value=MIN(100,value+6)", &[p.clone(), x.into(), y.into()])?;
                }
            } else if s["status"] == "blocked" {
                db.run("UPDATE crew_needs SET mood=MAX(0,mood-8) WHERE project=? AND staff=?", &who)?;
                self.log(project, tick, "real", &format!("{} hit a block in a real session: {}", label(&s["staff"]), text(s, "title")))?;
            }
        }
        let since = st["at"].as_i64().unwrap_or(0);
        let due = (now - since).div_euclid(TICK_MS);
        if due <= 0 { return Ok(()); }
        let mut s = self.state(project, staff, &st)?;
        for _ in 0..due.min(CATCH_UP) {
            let said = s.step(&mut Random(hash(&format!("{project}:{}", s.tick))));
            if let Some(said) = said { self.log(project, s.tick, "sim", &said)?; }
        }
        db.run("UPDATE colony_state SET tick=?,at=?,rations=?,power=?,parts=? WHERE project=?", &[s.tick.into(), (since + due * TICK_MS).into(), js::num(s.rations), js::num(s.power), js::num(s.parts), p.clone()])?;
        for c in &s.crew { db.run("UPDATE crew_needs SET energy=?,mood=?,social=?,duty=? WHERE project=? AND staff=?", &[js::num(c.energy), js::num(c.mood), js::num(c.social), c.duty.as_str().into(), p.clone(), c.id.as_str().into()])?; }
        for (a, b, v) in &s.relations { db.run("INSERT INTO faction_relations VALUES(?,?,?,?) ON CONFLICT(project,a,b) DO UPDATE SET value=excluded.value", &[p.clone(), a.as_str().into(), b.as_str().into(), js::num(*v)])?; }
        Ok(())
    }
    fn state(&self, project: &str, staff: &Value, st: &Row) -> Res<State> {
        let p = [Value::from(project)];
        let needs = self.db.all("SELECT * FROM crew_needs WHERE project=?", &p)?;
        let members = self.db.all("SELECT staff,faction FROM faction_members WHERE project=?", &p)?;
        let own = |r: &Row, k: &str| r[k].as_str().unwrap_or("").to_owned();
        let mut crew = Vec::new();
        for x in list(staff, "profiles") {
            let Some(n) = needs.iter().find(|n| n["staff"] == x["id"]) else { fail!("A crew member has no colony record.") };
            crew.push(Crew { id: text(x, "id").into(), label: text(x, "label").into(), role: text(x, "role").into(),
                faction: members.iter().find(|m| m["staff"] == x["id"]).map(|m| own(m, "faction")).filter(|f| !f.is_empty()),
                working: list(staff, "sessions").any(|s| s["status"] == "active" && s["staff"] == x["id"]),
                energy: real(n, "energy"), mood: real(n, "mood"), social: real(n, "social"), duty: own(n, "duty"), job: own(n, "job") });
        }
        crew.sort_by(|a, b| js::cmp(&a.id, &b.id));
        let relations = self.db.all("SELECT a,b,value FROM faction_relations WHERE project=?", &p)?.iter().map(|r| (own(r, "a"), own(r, "b"), real(r, "value"))).collect();
        let factions = self.db.all("SELECT id,name FROM factions WHERE project=?", &p)?.iter().map(|r| (own(r, "id"), own(r, "name"))).collect();
        Ok(State { tick: st["tick"].as_i64().unwrap_or(0), rations: real(st, "rations"), power: real(st, "power"), parts: real(st, "parts"), crew, relations, factions })
    }
    fn view(&self, project: &str, staff: &Value) -> Res<Value> {
        let p = [Value::from(project)];
        let st = self.saved(project)?.unwrap_or_default();
        let s = self.state(project, staff, &st)?;
        let whole = |f: f64| js::num(js::round(f));
        let crew: Vec<Value> = s.crew.iter().map(|c| json!({"id": c.id, "label": c.label, "role": c.role, "faction": c.faction, "working": c.working, "duty": if c.working { "work" } else { &c.duty }, "job": c.job,
            "energy": whole(c.energy), "mood": whole(c.mood), "social": whole(c.social)})).collect();
        let counts = self.db.all("SELECT faction,COUNT(*) n FROM faction_members WHERE project=? GROUP BY faction", &p)?;
        let mut factions = self.db.all("SELECT id,name,color,motto FROM factions WHERE project=? ORDER BY created,id", &p)?;
        for f in &mut factions { let n = counts.iter().find(|c| c["faction"] == f["id"]).map_or(0.into(), |c| c["n"].clone()); f.insert("members".into(), n); }
        let relations: Vec<Value> = self.db.all("SELECT a,b,value FROM faction_relations WHERE project=? ORDER BY a,b", &p)?.iter().map(|r| json!({"a": r["a"], "b": r["b"], "value": whole(real(r, "value"))})).collect();
        Ok(json!({"simulation": true, "tick": s.tick, "tickMs": TICK_MS, "jobs": JOBS.iter().map(|(k, v)| (k.to_string(), Value::from(*v))).collect::<Row>(),
            "resources": {"rations": whole(s.rations), "power": whole(s.power), "parts": whole(s.parts)}, "crew": crew, "factions": factions, "relations": relations,
            "events": self.db.all("SELECT id,tick,at,kind,text FROM colony_events WHERE project=? ORDER BY id DESC LIMIT 20", &p)?}))
    }
    fn crew_in(staff: &Value, id: &Value) -> Res<Value> {
        if !id.is_string() || !list(staff, "profiles").any(|p| p["id"] == *id) { fail!("Choose a crew member in this project."); }
        Ok(id.clone())
    }
    fn faction_in<'a>(&self, project: &str, id: &'a Value) -> Res<&'a str> {
        match id.as_str() { Some(f) if self.db.get("SELECT 1 FROM factions WHERE project=? AND id=?", &[project.into(), id.clone()])?.is_some() => Ok(f), _ => fail!("Choose a faction in this project.") }
    }
    /// `x` is `{staff, job}`.
    pub fn assign_job(&self, project: &str, staff: &Value, x: &Value) -> Res<Value> {
        known(x, &["staff", "job"])?;
        self.change(project, staff, || {
            let id = Self::crew_in(staff, &x["staff"])?;
            if !JOBS.iter().any(|(k, _)| x["job"] == *k) { fail!("Choose a colony job."); }
            self.db.run("UPDATE crew_needs SET job=? WHERE project=? AND staff=?", &[x["job"].clone(), project.into(), id])?;
            Ok(())
        })
    }
    /// `x` is `{name, color, motto}`; the motto may be left out.
    pub fn create_faction(&self, project: &str, staff: &Value, x: &Value) -> Res<Value> {
        known(x, &["name", "color", "motto"])?;
        self.change(project, staff, || {
            let (db, p) = (&self.db, Value::from(project));
            let name = clean(&x["name"], "a faction name", 40)?;
            let motto = match x.get("motto") { None => "", Some(m) if m == "" => "", Some(m) => clean(m, "a motto", 80)? };
            let color = x["color"].as_str().filter(|c| c.len() == 7 && c.starts_with('#') && c.bytes().skip(1).all(|b| b.is_ascii_hexdigit()));
            let Some(color) = color else { fail!("Choose a faction color.") };
            if db.int("SELECT COUNT(*) n FROM factions WHERE project=?", std::slice::from_ref(&p))? >= MAX_FACTIONS { fail!("A colony holds up to {MAX_FACTIONS} factions."); }
            if db.get("SELECT 1 FROM factions WHERE project=? AND name=?", &[p.clone(), name.into()])?.is_some() { fail!("That faction already exists."); }
            let id = format!("f-{}", &ids::uuid()[..8]);
            db.run("INSERT INTO factions VALUES(?,?,?,?,?,?)", &[p.clone(), id.as_str().into(), name.into(), color.to_ascii_lowercase().into(), motto.into(), self.clock.now().into()])?;
            for o in db.all("SELECT id FROM factions WHERE project=? AND id<>?", &[p.clone(), id.as_str().into()])? {
                let (a, b) = pair(&id, o["id"].as_str().unwrap_or(""));
                db.run("INSERT INTO faction_relations VALUES(?,?,?,0)", &[p.clone(), a.into(), b.into()])?;
            }
            self.log(project, db.int("SELECT tick FROM colony_state WHERE project=?", &[p])?, "sim", &format!("A new faction formed: {name}."))
        })
    }
    /// `x` is `{staff, faction}`.
    pub fn assign_faction(&self, project: &str, staff: &Value, x: &Value) -> Res<Value> {
        known(x, &["staff", "faction"])?;
        self.change(project, staff, || {
            let (id, faction) = (Self::crew_in(staff, &x["staff"])?, self.faction_in(project, &x["faction"])?);
            self.db.run("INSERT INTO faction_members VALUES(?,?,?) ON CONFLICT(project,staff) DO UPDATE SET faction=excluded.faction", &[project.into(), id, faction.into()])?;
            Ok(())
        })
    }
    /// `x` is `{a, b}`. A truce is bought with rations, so it is a choice with a cost, not a free reset.
    pub fn truce(&self, project: &str, staff: &Value, x: &Value) -> Res<Value> {
        known(x, &["a", "b"])?;
        self.change(project, staff, || {
            let (a, b) = (self.faction_in(project, &x["a"])?, self.faction_in(project, &x["b"])?);
            if a == b { fail!("Choose two different factions."); }
            let st = self.saved(project)?.unwrap_or_default();
            if real(&st, "rations") < 10.0 { fail!("A truce feast needs 10 rations."); }
            let (a, b) = pair(a, b);
            let key = [Value::from(project), a.into(), b.into()];
            self.db.run("UPDATE colony_state SET rations=rations-10 WHERE project=?", &key[..1])?;
            self.db.run("UPDATE faction_relations SET value=MIN(100,value+15) WHERE project=? AND a=? AND b=?", &key)?;
            let names: Vec<String> = self.db.all("SELECT name FROM factions WHERE project=? AND id IN (?,?) ORDER BY id", &key)?.iter().map(|r| r["name"].as_str().unwrap_or("").to_owned()).collect();
            self.log(project, st["tick"].as_i64().unwrap_or(0), "sim", &format!("You hosted a truce feast for {}.", names.join(" and ")))
        })
    }
    /// A crew member's conversation with the user, oldest first. Only replies a real model gave are stored.
    pub fn chat_log(&self, project: Option<&str>, staff: &Value, id: &Value) -> Res<Vec<Row>> {
        let Some(project) = project else { return Ok(Vec::new()) };
        let who = Self::crew_in(staff, id)?;
        let mut rows = self.db.all("SELECT who,route,model,text,at FROM crew_chat WHERE project=? AND staff=? ORDER BY id DESC LIMIT ?", &[project.into(), who, CHAT_KEEP.into()])?;
        rows.reverse();
        Ok(rows)
    }
    /// Keeps what was said and the reply `{route, model, text}`. Being talked to is company: a small
    /// simulated lift, never a change to real work.
    pub fn chat_save(&self, project: &str, staff: &Value, id: &Value, said: &str, reply: &Value) -> Res<Vec<Row>> {
        self.db.transaction(|| {
            self.settle(project, staff)?;
            let (p, who, at) = (Value::from(project), Self::crew_in(staff, id)?, Value::from(self.clock.now()));
            for (from, words) in [("you", said.into()), ("crew", reply["text"].clone())] {
                self.db.run("INSERT INTO crew_chat(project,staff,at,who,route,model,text) VALUES(?,?,?,?,?,?,?)", &[p.clone(), who.clone(), at.clone(), from.into(), reply["route"].clone(), reply["model"].clone(), words])?;
            }
            self.db.run("DELETE FROM crew_chat WHERE project=? AND staff=? AND id NOT IN (SELECT id FROM crew_chat WHERE project=? AND staff=? ORDER BY id DESC LIMIT ?)", &[p.clone(), who.clone(), p.clone(), who.clone(), CHAT_KEEP.into()])?;
            self.db.run("UPDATE crew_needs SET social=MIN(100,social+15),mood=MIN(100,mood+2) WHERE project=? AND staff=?", &[p, who])?;
            self.chat_log(Some(project), staff, id)
        })
    }
}
