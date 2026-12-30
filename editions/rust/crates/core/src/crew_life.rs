//! Crew life (src/core/crew-life.js): friendships, shared scenes and decorations around the agents, kept
//! in the colony save. It is fiction with fixed text. No scene or decoration can start, delay, change or
//! approve a run, and nothing here grants a permission.
use crate::colony::{hash, pair, Colony};
use liminal_base::{fail, js, json, Clock, Db, Map, Res, Value};
use std::rc::Rc;

/// Each part of the story and what the founder may choose for it. All start as `offered`.
pub const PARTS: [(&str, [&str; 2]); 3] = [("scene", ["watched", "skipped"]), ("decoration", ["placed", "stored"]), ("bench", ["held", "skipped"])];
pub const MAX_BONDS: i64 = 60;
const COLUMNS: &str = "SELECT a, b, made_at AS madeAt, scene, decoration, bench FROM crew_bonds";
type Row = Map<String, Value>;

pub fn pair_key(a: &str, b: &str) -> String { let (a, b) = pair(a, b); format!("{a}|{b}") }

struct Shared { title: &'static str, lines: [&'static str; 2], decoration: [&'static str; 2] }
const SHARED: [Shared; 3] = [
    Shared { title: "Supper in the shared kitchen", lines: ["{a} and {b} cook a late supper in the shared kitchen at shift change.", "They go back over the review until it is funny, then wash up in the wrong order."],
        decoration: ["Two mugs on the kitchen shelf", "One each. Nobody else uses them."] },
    Shared { title: "The pool courtyard at shift change", lines: ["{a} and {b} sit by the western pool courtyard while the lights change over.", "They trade the day’s small disasters and agree which ones were worth it."],
        decoration: ["A paper lantern from the courtyard", "Hung in the hall between the two apartments."] },
    Shared { title: "A shelf between two doors", lines: ["{a} and {b} put up a shelf in the corridor between their apartments.", "It is for things worth lending. It fills up in a day."],
        decoration: ["A lending shelf", "In the corridor, a little crooked."] },
];
/// `text.replace(what, with)`: the first place only, where `$$`, `$&`, `` $` `` and `$'` in `with` stand for something.
fn replace(text: &str, what: &str, with: &str) -> String {
    let Some((before, after)) = text.split_once(what) else { return text.into() };
    let mut out = String::from(before);
    let mut rest = with;
    while let Some((plain, tail)) = rest.split_once('$') {
        out.push_str(plain);
        let stands = match tail.as_bytes().first() { Some(b'$') => "$", Some(b'&') => what, Some(b'`') => before, Some(b'\'') => after, _ => { out.push('$'); rest = tail; continue; } };
        out.push_str(stands);
        rest = &tail[1..];
    }
    out + rest + after
}
/// The fiction for a pair of agents `{id, name}`: the same one whichever way the pair is named.
pub fn scene(first: &Value, second: &Value) -> Value {
    let of = |v: &'_ Value, k: &str| v[k].as_str().unwrap_or("").to_owned();
    let (x, y) = if js::cmp(&of(first, "id"), &of(second, "id")).is_lt() { (first, second) } else { (second, first) };
    let names = [of(x, "name"), of(y, "name")];
    let named = |n: &str| names.iter().position(|m| js::trim(m).to_lowercase() == n);
    let bench = json!(["A bench by the rain garden", format!("It faces the station lookout. {} and {} can come back to it.", names[0], names[1])]);
    if let (Some(june), Some(kit)) = (named("june"), named("kit")) {
        return json!({"id": "miniature", "title": "A miniature of the mall",
            "lines": [format!("{} lays the old shop directories out on the kitchen table and {} cuts card to match.", names[june], names[kit]),
                "By the end of the evening the two have built a miniature of the mall, concourse by concourse.", "It has one more platform than the printed directory."],
            "decoration": ["Miniature mall", "A card model on the shelf at home. It has one more platform than the printed directory."], "bench": bench});
    }
    if let Some(moss) = named("moss") {
        return json!({"id": "flowers", "title": "Night flowers on the sill",
            "lines": [format!("{} brings a cutting from the conservatory and {} finds it a pot.", names[moss], names[1 - moss]), "They wait up to see whether it opens. It does, a little after midnight."],
            "decoration": ["A pot of night-blooming flowers", "On the windowsill. It opens after dark."], "bench": bench});
    }
    let at = hash(&pair_key(&of(x, "id"), &of(y, "id"))) as usize % SHARED.len();
    let s = &SHARED[at];
    json!({"id": format!("shared-{at}"), "title": s.title, "lines": s.lines.map(|t| replace(&replace(t, "{a}", &names[0]), "{b}", &names[1])), "decoration": s.decoration, "bench": bench})
}

/// Shares the colony save's open file, which the colony owns.
pub struct CrewLife { colony: Rc<Colony>, clock: Clock }

impl CrewLife {
    pub fn open(colony: Rc<Colony>, clock: Clock) -> Res<Self> {
        colony.db().exec("CREATE TABLE IF NOT EXISTS crew_bonds(
      a TEXT NOT NULL, b TEXT NOT NULL, made_at INTEGER NOT NULL,
      scene TEXT NOT NULL DEFAULT 'offered' CHECK(scene IN ('offered','watched','skipped')),
      decoration TEXT NOT NULL DEFAULT 'offered' CHECK(decoration IN ('offered','placed','stored')),
      bench TEXT NOT NULL DEFAULT 'offered' CHECK(bench IN ('offered','held','skipped')),
      PRIMARY KEY(a, b), CHECK(a < b))")?;
        Ok(Self { colony, clock })
    }
    fn db(&self) -> &Db { self.colony.db() }
    /// The two crew members of `{a, b}`, as a pair is stored.
    pub fn pair(x: &Value) -> Res<[Value; 2]> {
        let name = |k: &str| x[k].as_str().filter(|n| !n.is_empty() && js::len(n) <= 80);
        let (Some(a), Some(b)) = (name("a"), name("b")) else { fail!("Name the two crew members.") };
        if a == b { fail!("Name the two crew members."); }
        let (a, b) = pair(a, b);
        Ok([a.into(), b.into()])
    }
    pub fn bonds(&self) -> Res<Vec<Row>> { self.db().all(&format!("{COLUMNS} ORDER BY made_at, a, b"), &[]) }
    fn bond(&self, at: &[Value; 2]) -> Res<Option<Row>> { self.db().get(&format!("{COLUMNS} WHERE a=? AND b=?"), at) }
    /// Offers the shared scene and the decoration for a pair. Offering twice changes nothing.
    pub fn offer(&self, x: &Value) -> Res<Option<Row>> {
        let at = Self::pair(x)?;
        if self.bond(&at)?.is_none() {
            if self.db().int("SELECT COUNT(*) n FROM crew_bonds", &[])? >= MAX_BONDS { fail!("Up to {MAX_BONDS} friendships are kept. Forget one first."); }
            let [a, b] = at.clone();
            self.db().run("INSERT INTO crew_bonds(a,b,made_at) VALUES(?,?,?)", &[a, b, self.clock.now().into()])?;
        }
        self.bond(&at)
    }
    /// The founder's choice for one part of the story, `{a, b, part, to}`. Any choice can be changed later.
    pub fn choose(&self, x: &Value) -> Res<Option<Row>> {
        let known = match x { Value::Object(m) => m.keys().all(|k| ["a", "b", "part", "to"].contains(&k.as_str())), Value::Array(a) => a.is_empty(), _ => false };
        if !known { fail!("Invalid crew story choice."); }
        let at = Self::pair(x)?;
        let part = PARTS.iter().find(|(part, to)| x["part"] == *part && to.iter().any(|t| x["to"] == *t));
        let Some((part, _)) = part else { fail!("Invalid crew story choice.") };
        if self.bond(&at)?.is_none() { fail!("Nothing has been offered to that pair."); }
        let [a, b] = at.clone();
        self.db().run(&format!("UPDATE crew_bonds SET {part}=? WHERE a=? AND b=?"), &[x["to"].clone(), a, b])?;
        self.bond(&at)
    }
    pub fn forget(&self, x: &Value) -> Res<bool> { Ok(self.db().run("DELETE FROM crew_bonds WHERE a=? AND b=?", &Self::pair(x)?)?.changes > 0) }
    /// Crew Quarters: real records beside the story, each marked as what it is. `given` holds the
    /// harness's `agents`, `tasks`, `reviews` and `pairings`, which are only read.
    pub fn view(&self, given: &Value) -> Res<Value> {
        let list = |k: &str| given[k].as_array().map_or(&[][..], Vec::as_slice);
        let by = |id: &Value| list("agents").iter().rev().find(|a| a["id"] == *id);
        let open = |t: &&&Value| !["done", "failed", "cancelled"].iter().any(|s| t["status"] == *s);
        let brief = |t: Option<&&Value>| t.map(|t| json!({"title": t["title"], "status": t["status"]}));
        let crew: Vec<Value> = list("agents").iter().map(|a| {
            let mine: Vec<&Value> = list("tasks").iter().filter(|t| t["agentId"] == a["id"]).collect();
            json!({"id": a["id"], "name": a["name"], "profession": a["profession"], "state": a["state"], "scripted": js::truthy(&a["scripted"]),
                "job": brief(mine.iter().find(open)), "last": brief(mine.iter().find(|t| !open(t)))})
        }).collect();
        let mut pairs: Vec<Value> = Vec::new();
        let mut set = |a: &Value, b: &Value, field: &str, value: Value| {
            let (Some(_), Some(_), Some(one), Some(two)) = (by(a), by(b), a.as_str(), b.as_str()) else { return };
            let key = pair_key(one, two);
            let at = pairs.iter().position(|p| p["key"] == key).unwrap_or_else(|| {
                let (x, y) = pair(one, two);
                let who = |id: &str| json!({"id": id, "name": by(&id.into()).map(|a| a["name"].clone())});
                pairs.push(json!({"key": key, "a": who(x), "b": who(y), "review": null, "saved": false, "bond": null}));
                pairs.len() - 1
            });
            pairs[at][field] = value;
        };
        for r in list("reviews") { set(&r["a"], &r["b"], "review", json!({"author": r["author"]["name"], "reviewer": r["reviewer"]["name"], "title": r["work"]["title"], "via": r["via"], "count": r["count"]})); }
        for s in list("pairings") { set(&s["a"], &s["b"], "saved", true.into()); }
        for b in self.bonds()? {
            let (Some(x), Some(y)) = (by(&b["a"]), by(&b["b"])) else { continue };
            set(&b["a"], &b["b"], "bond", json!({"scene": b["scene"], "decoration": b["decoration"], "bench": b["bench"], "story": scene(x, y)}));
        }
        Ok(json!({"crew": crew, "pairs": pairs}))
    }
}

/// The world's harness, as far as Crew Quarters reads and changes it. A pairing is a real record: a
/// suggestion for future reviews.
pub trait Records {
    /// `{agents, tasks, reviews, pairings}`, with the newest 200 tasks.
    fn given(&self) -> Res<Value>;
    /// The saved pairings, each `{key, ...}`.
    fn pairings(&self) -> Res<Vec<Value>>;
    fn save_pairing(&self, x: &Value) -> Res<()>;
    fn remove_pairing(&self, x: &Value) -> Res<()>;
}
/// What the window may do in Crew Quarters. The pairing and the friendship (the story) are written by
/// separate calls, so the founder can change either without the other. Each answers the view after it.
pub struct CrewActions<'a, R: Records> { pub records: &'a R, pub life: &'a CrewLife }
impl<R: Records> CrewActions<'_, R> {
    pub fn quarters(&self) -> Res<Value> { self.life.view(&self.records.given()?) }
    /// The record is saved first. If the harness refuses it, nothing is offered.
    pub fn pair(&self, x: &Value) -> Res<Value> { self.records.save_pairing(x)?; self.life.offer(x)?; self.quarters() }
    pub fn unpair(&self, x: &Value) -> Res<Value> { self.records.remove_pairing(x)?; self.quarters() }
    pub fn offer(&self, x: &Value) -> Res<Value> {
        let [a, b] = CrewLife::pair(x)?;
        let key = pair_key(a.as_str().unwrap_or(""), b.as_str().unwrap_or(""));
        if !self.records.pairings()?.iter().any(|p| p["key"] == key) { fail!("A shared scene is offered to a saved pairing. Save the pairing first."); }
        self.life.offer(x)?;
        self.quarters()
    }
    pub fn story(&self, x: &Value) -> Res<Value> { self.life.choose(x)?; self.quarters() }
    pub fn forget(&self, x: &Value) -> Res<Value> { if !self.life.forget(x)? { fail!("Nothing has been offered to that pair."); } self.quarters() }
}
