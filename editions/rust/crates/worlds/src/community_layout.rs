//! community_layout.gd: a community room as a grid of letters, checked and measured. It is never a
//! path, a scene, a script or a request for a permission. Schema 1 knows walls, schema 2 furniture and
//! schema 3 doors to other rooms and notices to read.
use crate::{exact_text, gd, gd::text, profile::Profile, world_packages};
use liminal_base::{fail, json, Fail, Map, Res, Value};

pub const LIMIT: usize = 960;
/// A schema 3 map has words of its own, so it may be longer.
pub const LONG: usize = 2400;
/// The pieces a schema 2 map may place, one letter each.
pub const KIT: [(char, &str); 8] = [('T', "a table"), ('B', "a bench"), ('L', "a lamp"), ('P', "a plant"), ('K', "a bookcase"), ('C', "some crates"), ('W', "still water"), ('R', "a rug")];
const COUNTED: [(char, &str, &str); 8] = [('T', "table", "tables"), ('B', "bench", "benches"), ('L', "lamp", "lamps"), ('P', "plant", "plants"), ('K', "bookcase", "bookcases"), ('C', "stack of crates", "stacks of crates"), ('W', "tile of still water", "tiles of still water"), ('R', "tile of rug", "tiles of rug")];
/// What is walked on. Everything else in a map stands in the way.
pub const FLOOR: &str = ".SER1234";
pub const DOORS: &str = "1234";
pub const NOTICES: &str = "abcdef";
pub const NOTICE_LIMIT: usize = 160;
pub const UP: At = (0, -1);
pub const DOWN: At = (0, 1);
pub const LEFT: At = (-1, 0);
pub const RIGHT: At = (1, 0);
pub const DIRECTIONS: [At; 4] = [UP, DOWN, LEFT, RIGHT];
/// Tiles to the right and down.
pub type At = (i64, i64);

#[derive(Clone, Debug, PartialEq)]
pub struct Room { pub rows: Vec<Vec<char>>, pub start: At, pub exit: At, pub wide: usize, pub manifest: Value, pub schema: i64, pub doors: Map<String, Value>, pub notices: Map<String, Value>, pub marks: Vec<(char, At)> }
impl Room {
    pub fn lines(&self) -> Vec<String> { self.rows.iter().map(|r| r.iter().collect()).collect() }
    /// The room as the original's dictionary, a place as the engine prints it.
    pub fn told(&self) -> Value {
        let at = |q: At| format!("({}, {})", q.0, q.1);
        let marks: Map<String, Value> = self.marks.iter().map(|(c, q)| (c.to_string(), json!(at(*q)))).collect();
        json!({"rows": self.lines(), "start": at(self.start), "exit": at(self.exit), "wide": self.wide, "manifest": self.manifest, "schema": self.schema, "doors": self.doors, "notices": self.notices, "marks": marks})
    }
    fn mark(&self, c: char) -> Option<At> { self.marks.iter().find(|(m, _)| *m == c).map(|(_, q)| *q) }
}
fn one(mark: &str, of: &str) -> Option<char> { let mut c = mark.chars(); c.next().filter(|m| c.next().is_none() && of.contains(*m)) }

/// None for a map that is not valid for this package or whose exit cannot be reached.
pub fn parse_layout(raw: &str, manifest: &Value) -> Option<Room> {
    if gd::map(manifest).is_empty() || raw.len() > LONG { return None; }
    let value = gd::parse(raw)?;
    let fields = value.as_object()?;
    // An older build refuses what it does not know, so each schema names what it uses.
    let schema = match fields.get("schema") { None => 1, Some(v) => [2, 3].into_iter().find(|n| exact_text::is_number(Some(v), *n))? };
    if schema < 3 && raw.len() > LIMIT { return None; }
    let part = |k: &str| fields.get(k).and_then(Value::as_object).cloned();
    let (doors, notices) = if schema == 3 { (part("doors")?, part("notices")?) } else { Default::default() };
    if fields.len() != [3, 4, 6][schema as usize - 1] || fields.get("id")? != &manifest["id"] || !exact_text::is_number(fields.get("version"), manifest["version"].as_i64()?) { return None; }
    let rows: Vec<Vec<char>> = fields.get("rows")?.as_array()?.iter().map(|r| r.as_str().map(|s| s.chars().collect())).collect::<Option<_>>()?;
    if !(3..=10).contains(&rows.len()) || !(3..=12).contains(&rows[0].len()) || rows.iter().any(|r| r.len() != rows[0].len()) { return None; }
    let (mut start, mut exit, mut marks) = (None, None, Vec::<(char, At)>::new());
    for (y, row) in rows.iter().enumerate() {
        for (x, c) in row.iter().enumerate() {
            let q = (x as i64, y as i64);
            match c {
                'S' => if start.replace(q).is_some() { return None; },
                'E' => if exit.replace(q).is_some() { return None; },
                '#' | '.' => {}
                c if schema == 3 && (DOORS.contains(*c) || NOTICES.contains(*c)) && !marks.iter().any(|(m, _)| m == c) => marks.push((*c, q)),
                c => if schema == 1 || !KIT.iter().any(|(k, _)| k == c) { return None; },
            }
        }
    }
    let (start, exit) = (start?, exit?);
    let mut reached = vec![start];
    let mut at = 0;
    while at < reached.len() {
        for d in DIRECTIONS { let next = step(&rows, reached[at], d); if !reached.contains(&next) { reached.push(next); } }
        at += 1;
    }
    if !reached.contains(&exit) { return None; }
    // Each mark in the map has its entry and each entry its mark, and all of them can be used.
    if doors.len() + notices.len() != marks.len() { return None; }
    let room = Room { wide: rows[0].len(), rows, start, exit, manifest: manifest.clone(), schema, doors, notices, marks };
    for (mark, to) in &room.doors { if !room.mark(one(mark, DOORS)?).is_some_and(|q| reached.contains(&q)) || !world_packages::allows_id(Some(to)) || *to == manifest["id"] { return None; } }
    for (mark, said) in &room.notices {
        let q = room.mark(one(mark, NOTICES)?)?;
        if !readable(said) || !DIRECTIONS.iter().any(|d| reached.contains(&(q.0 + d.0, q.1 + d.1))) { return None; }
    }
    Some(room)
}
/// One line of plain words that cannot well be taken for the application's own.
fn readable(words: &Value) -> bool { world_packages::display(Some(words), NOTICE_LIMIT) && words.as_str().is_some_and(exact_text::plain_words) }

/// What the map has at a place; everything outside it is wall.
pub fn letter(rows: &[Vec<char>], q: At) -> char { usize::try_from(q.1).ok().and_then(|y| rows.get(y)).and_then(|r| r.get(usize::try_from(q.0).ok()?)).copied().unwrap_or('#') }
pub fn passable(rows: &[Vec<char>], q: At) -> bool { FLOOR.contains(letter(rows, q)) }
pub fn step(rows: &[Vec<char>], from: At, d: At) -> At {
    let next = (from.0 + d.0, from.1 + d.1);
    if DIRECTIONS.contains(&d) && passable(rows, next) { next } else { from }
}
/// The shortest way from one place to another, without the first; empty when there is none.
pub fn path(rows: &[Vec<char>], from: At, goal: At) -> Vec<At> {
    let mut seen = vec![(from, 0)];
    let mut at = 0;
    while at < seen.len() && !seen.iter().any(|(q, _)| *q == goal) {
        for d in DIRECTIONS { let next = step(rows, seen[at].0, d); if !seen.iter().any(|(q, _)| *q == next) { seen.push((next, at)); } }
        at += 1;
    }
    let mut way = vec![];
    if let Some(mut i) = seen.iter().position(|(q, _)| *q == goal) { while i != 0 { way.push(seen[i].0); i = seen[i].1; } }
    way.reverse();
    way
}
/// The door at a place, as its mark.
pub fn door(room: &Room, q: At) -> Option<char> { Some(letter(&room.rows, q)).filter(|c| room.doors.contains_key(&c.to_string())) }
/// The words of the notices that can be read from a place: those on the four tiles beside it.
pub fn read(room: &Room, q: At) -> Vec<String> { DIRECTIONS.iter().filter_map(|d| room.notices.get(&letter(&room.rows, (q.0 + d.0, q.1 + d.1)).to_string())?.as_str().map(String::from)).collect() }
/// The doors and notices of a map in words, for whoever has to approve it. `known` gives the title of
/// a room that is there. Titles are not unique, so the ID is always told.
pub fn words(room: &Room, known: impl Fn(&str) -> String) -> Vec<String> {
    let said = |list: &Map<String, Value>, m: char| list.get(&m.to_string()).and_then(Value::as_str).map(String::from);
    let doors = DOORS.chars().filter_map(|m| { let id = said(&room.doors, m)?; let title = known(&id); Some(if title.is_empty() { format!("Door {m} leads to {}.", place(&id, "")) } else { format!("Door {m} leads to {title} ({id}).") }) });
    doors.chain(NOTICES.chars().filter_map(|m| Some(format!("Notice {m} says: “{}”", said(&room.notices, m)?)))).collect()
}
/// What else can be wrong in a refused layout that has doors or notices.
pub fn hint(layout: &Value) -> &'static str {
    if layout.get("doors").is_some() || layout.get("notices").is_some() { " Doors need another package's ID and a mark that can be reached; notices need one line of plain words, with single spaces and no double quotation marks." } else { "" }
}
/// Where someone stands who comes from the room with this ID: at the first door that leads back
/// there, or at the start.
pub fn arrival(room: &Room, from: &str) -> At { DOORS.chars().find(|m| room.doors.get(&m.to_string()).is_some_and(|id| id == from)).and_then(|m| room.mark(m)).unwrap_or(room.start) }
/// `where` in the original.
pub fn place(id: &str, title: &str) -> String { if title.is_empty() { format!("{id}, which has no room here") } else { title.into() } }
/// What a map places, counted.
pub fn furniture(rows: &[Vec<char>]) -> String {
    let parts: Vec<String> = COUNTED.iter().filter_map(|(c, name, many)| {
        let n = rows.iter().flatten().filter(|x| *x == c).count();
        (n > 0).then(|| format!("{n} {}", if n == 1 { name } else { many }))
    }).collect();
    if parts.is_empty() { "No furniture.".into() } else { format!("Furniture: {}.", parts.join(", ")) }
}

/// The room and the proof that it is this text and this installed package that were looked at.
pub fn preview(p: &Profile, id: &str, raw: &str) -> Res<(Room, String)> {
    let Some(room) = world_packages::installed_manifest(p, id).and_then(|m| parse_layout(raw, &m)) else {
        fail!("Invalid or unreachable layout for this installed package version.{}", gd::parse(raw).as_ref().map_or("", hint))
    };
    let proof = gd::sha256(&gd::stringify(&json!(["community-layout-v1", room.manifest, raw]), ""));
    Ok((room, proof))
}
pub fn save(p: &mut Profile, id: &str, raw: &str, proof: &str) -> Res<()> {
    if preview(p, id, raw)?.1 != proof { fail!("The exact layout or installed package changed. Preview again."); }
    p.set_value("world_layouts", id, json!(raw)).map_err(|_| Fail::new("Could not save the local layout."))
}
/// Whether anything is saved as this package's room, readable here or not.
pub fn saved(p: &Profile, id: &str) -> bool { p.section("world_layouts").contains_key(id) }
pub fn load_room(p: &Profile, id: &str) -> Option<Room> { parse_layout(p.section("world_layouts").get(id)?.as_str()?, &world_packages::installed_manifest(p, id)?) }
/// The title of an installed package, for `words`.
pub fn title(p: &Profile, id: &str) -> String { world_packages::installed_manifest(p, id).map_or(String::new(), |m| text(&m, "title").into()) }
