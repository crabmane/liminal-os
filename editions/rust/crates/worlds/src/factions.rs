//! factions.gd: the factions of the colony simulation, the desktop's of core/colony.rs. They are a game:
//! which faction a crew member is in changes moods and events in the simulation, and nothing else. What
//! differs from the desktop: a colony has none until the person forms them, and one without them runs as
//! it did before; they are saved beside the colony; no word that cannot be seen may stand in a name.
use crate::{exact_text::{is_number, unseen}, gd, gd::text};
use liminal_base::{ids, json, Map, Value};

pub const SECTION: &str = "colony_factions";
const MOST: usize = 6;
const NAME_LIMIT: usize = 40;
const MOTTO_LIMIT: usize = 80;
/// Rations that a truce costs.
pub const FEAST: f64 = 10.0;
/// ID, name, motto and first member, by the role each has in the crew.
const FIRST: [(&str, &str, &str, &str); 3] = [("lantern", "Lantern Guild", "We keep the lights on.", "kit"), ("tidewater", "Tidewater Circle", "Slow water carves stone.", "moss"), ("choir", "Static Choir", "Every signal is a song.", "june")];
const FIRST_RELATIONS: [(&str, f64); 3] = [("choir|lantern", -10.0), ("choir|tidewater", 0.0), ("lantern|tidewater", 10.0)];

#[derive(Clone, Debug, PartialEq)]
pub struct Faction { pub id: String, pub name: String, pub motto: String }
/// Members and relations keep the order they were made in, since sums and draws go through them.
#[derive(Clone, Debug, PartialEq, Default)]
pub struct Factions { pub list: Vec<Faction>, pub members: Vec<(String, String)>, pub relations: Vec<(String, f64)> }

pub fn pair(a: &str, b: &str) -> String { if a < b { format!("{a}|{b}") } else { format!("{b}|{a}") } }
fn words(v: Option<&Value>, limit: usize) -> bool { v.and_then(Value::as_str).is_some_and(|s| !s.is_empty() && gd::len(s) <= limit && gd::strip(s) == s && unseen(s) == 0 && !s.contains('\n')) }
fn low(s: &str) -> String { s.chars().map(gd::lower).collect() }

impl Factions {
    pub fn fresh() -> Self {
        Self { list: FIRST.iter().map(|f| Faction { id: f.0.into(), name: f.1.into(), motto: f.2.into() }).collect(), members: FIRST.iter().map(|f| (f.3.into(), f.0.into())).collect(), relations: FIRST_RELATIONS.iter().map(|(k, v)| ((*k).into(), *v)).collect() }
    }
    pub fn of(&self, member: &str) -> &str { self.members.iter().find(|m| m.0 == member).map_or("", |m| &m.1) }
    pub fn relation(&self, key: &str) -> Option<f64> { self.relations.iter().find(|r| r.0 == key).map(|r| r.1) }
    /// How two factions stand, from -100 to 100. A crew member of the same faction is no stranger: 0.
    pub fn standing(&self, a: &str, b: &str) -> f64 { if a == b { 0.0 } else { self.relation(&pair(a, b)).unwrap_or(0.0) } }
    pub fn bump(&mut self, a: &str, b: &str, by: f64) {
        if a == b { return; }
        let (key, now) = (pair(a, b), (self.standing(a, b) + by).clamp(-100.0, 100.0));
        match self.relations.iter_mut().find(|r| r.0 == key) { Some(r) => r.1 = now, None => self.relations.push((key, now)) }
    }
    pub fn name_of<'a>(&'a self, id: &'a str) -> &'a str { self.list.iter().find(|f| f.id == id).map_or(id, |f| &f.name) }
    /// Those who do the same thing in one tick grow closer, each with the next.
    pub fn met(&mut self, together: &[String]) { for two in together.windows(2) { let (a, b) = (self.of(&two[0]).to_owned(), self.of(&two[1]).to_owned()); self.bump(&a, &b, 1.0); } }
    /// What the company of the others does to one member's mood.
    pub fn company(&self, id: &str) -> f64 {
        let mine = self.of(id);
        let (mut strangers, mut sum, mut lift) = (0, 0.0, 0.0);
        for (_, theirs) in self.members.iter().filter(|m| m.0 != id) { if theirs == mine { lift = 1.0; } else { strangers += 1; sum += self.standing(mine, theirs); } }
        lift + if strangers > 0 { (sum / f64::from(strangers) / 50.0).clamp(-1.0, 1.0) } else { 0.0 }
    }
    /// A quarrel between two factions on bad terms, or a meal shared by two on good ones, among those with
    /// someone in them: what to tell, and by how much the mood of each of their members moves.
    pub fn event(&mut self, roll: f64, pick: f64) -> Option<(String, f64, [String; 2])> {
        let mut pairs = self.relations.clone();
        pairs.sort_by(|a, b| a.0.cmp(&b.0));
        let kept = |test: &dyn Fn(f64) -> bool| pairs.iter().filter(|r| test(r.1)).filter_map(|r| r.0.split_once('|')).filter(|(a, b)| [a, b].iter().all(|s| self.members.iter().any(|m| m.1 == **s))).map(|(a, b)| [a.to_owned(), b.to_owned()]).collect::<Vec<_>>();
        let (sour, warm) = (kept(&|v| v < 0.0), kept(&|v| v >= 30.0));
        let quarrel = roll < 0.9 && !sour.is_empty();
        let among = if quarrel { sour } else { warm };
        let two = among.get((among.len().checked_sub(1)?).min((pick * among.len() as f64) as usize))?.clone();
        self.bump(&two[0], &two[1], if quarrel { -5.0 } else { 5.0 });
        Some((format!("{} and {} {}.", self.name_of(&two[0]), self.name_of(&two[1]), if quarrel { "quarreled in the commons" } else { "shared a meal" }), if quarrel { -4.0 } else { 3.0 }, two))
    }
    /// Why these words cannot name a new faction, or nothing.
    pub fn refusal(&self, name: &str, motto: &str) -> Option<String> {
        if !words(Some(&json!(name)), NAME_LIMIT) { return Some(format!("Enter a faction name of 1 to {NAME_LIMIT} visible characters.")); }
        if !motto.is_empty() && !words(Some(&json!(motto)), MOTTO_LIMIT) { return Some(format!("Enter a motto of up to {MOTTO_LIMIT} visible characters, or none.")); }
        if self.list.len() >= MOST { return Some(format!("A colony holds up to {MOST} factions.")); }
        self.list.iter().any(|f| low(&f.name) == low(name)).then(|| "That faction already exists.".into())
    }
    pub fn add(&mut self, name: &str, motto: &str) {
        let id = format!("f-{}", ids::hex(4));
        for f in &self.list { self.relations.push((pair(&id, &f.id), 0.0)); }
        self.list.push(Faction { id, name: name.into(), motto: motto.into() });
    }
    /// A newcomer starts in the faction with the fewest, the oldest of those.
    pub fn welcome(&mut self, member: &str) {
        let count = |id: &str| self.members.iter().filter(|m| m.1 == id).count();
        let Some(least) = self.list.iter().min_by_key(|f| count(&f.id)).map(|f| f.id.clone()) else { return };
        self.join(member, &least);
    }
    pub fn join(&mut self, member: &str, faction: &str) { match self.members.iter_mut().find(|m| m.0 == member) { Some(m) => m.1 = faction.into(), None => self.members.push((member.into(), faction.into())) } }
    pub fn leave(&mut self, member: &str) { self.members.retain(|m| m.0 != member); }
    pub fn value(&self) -> Value {
        json!({"version": 1, "list": self.list.iter().map(|f| json!({"id": f.id, "name": f.name, "motto": f.motto})).collect::<Vec<_>>(),
            "members": self.members.iter().map(|(k, v)| (k.clone(), json!(v))).collect::<Map<_, _>>(), "relations": self.relations.iter().map(|(k, v)| (k.clone(), json!(v))).collect::<Map<_, _>>()})
    }
    /// A checked copy of what is saved for this crew: `Some(None)` when no factions were formed, nothing
    /// when it cannot be read.
    pub fn read(raw: &Value, crew: &[&str]) -> Option<Option<Self>> {
        let fields = raw.as_object()?;
        if fields.is_empty() { return Some(None); }
        let (list, members, relations) = (fields.get("list")?.as_array()?, fields.get("members")?.as_object()?, fields.get("relations")?.as_object()?);
        if fields.len() != 4 || !is_number(fields.get("version"), 1) || list.is_empty() || list.len() > MOST || members.len() != crew.len() { return None; }
        let mut made = Self::default();
        for row in list {
            let (id, name, motto) = (row.get("id")?.as_str()?, row.get("name"), row.get("motto")?.as_str()?);
            let known = FIRST.iter().any(|f| f.0 == id) || id.len() == 10 && id.strip_prefix("f-").is_some_and(|h| h.strip_prefix(['+', '-']).unwrap_or(h).bytes().all(|b| b.is_ascii_hexdigit()));
            if gd::map(row).len() != 3 || !words(name, NAME_LIMIT) || !motto.is_empty() && !words(row.get("motto"), MOTTO_LIMIT) || !known { return None; }
            let name = text(row, "name");
            if made.list.iter().any(|f| f.id == id || low(&f.name) == low(name)) { return None; }
            made.list.push(Faction { id: id.into(), name: name.into(), motto: motto.into() });
        }
        for id in crew { let f = members.get(*id)?.as_str()?; if !made.list.iter().any(|l| l.id == f) { return None; } made.members.push(((*id).into(), f.into())); }
        for (i, a) in made.list.iter().enumerate() {
            for b in &made.list[i + 1..] {
                let key = pair(&a.id, &b.id);
                let value = relations.get(&key)?.as_f64().filter(|f| f.is_finite() && f.abs() <= 100.0)?;
                made.relations.push((key, value));
            }
        }
        (relations.len() == made.relations.len()).then_some(Some(made))
    }
}
