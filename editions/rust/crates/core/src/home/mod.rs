//! The rules of the owner's own room (src/core/home/room.mjs): one document, checked here and nowhere
//! else, so what is saved is what is seen. It is a private place: nothing in it starts work, grants
//! anything or stands for a real record.
//!
//! Metres. x runs west to east from 0 to size.w, z from the far, north wall (0) to the near one
//! (size.d), y is up. A thing's place is the centre of its base. A quarter turn: 0 faces south, 1 west,
//! 2 north, 3 east. A room is kept as JSON, because the order of its fields is part of what is saved.
pub mod catalog;
pub mod ideas;
use catalog::{find, Part, Sits, FLOORS, MOODS, VIEWS, WALLS};
use liminal_base::{fail, js, json, Fail, Map, Res, Value};

pub const FORMAT: &str = "liminal-room/1";
pub const MAX_THINGS: usize = 240;
pub const MAX_PICTURES: i64 = 40;
pub const MAX_NOTES: i64 = 60;
pub const MAX_MESSAGE: usize = 2000;
const HEIGHTS: [f64; 4] = [2.6, 3.0, 3.6, 4.4];
/// The owner's radius when walking about the room.
pub const WALKER: f64 = 0.25;
type Fields = Map<String, Value>;

// ---- plain values
fn keys_of<'a>(v: &'a Value, allowed: &[&str], what: &str) -> Res<&'a Fields> {
    let Some(m) = v.as_object() else { fail!("That is not {what}.") };
    if let Some(odd) = m.keys().find(|k| !allowed.contains(&k.as_str())) {
        fail!("{}{} has no \"{}\".", what[..1].to_uppercase(), &what[1..], js::head(odd, 30));
    }
    Ok(m)
}
fn color(v: Option<&Value>) -> Res<String> {
    let s = v.and_then(Value::as_str).unwrap_or("").to_lowercase();
    if s.len() != 7 || !s.starts_with('#') || !s.bytes().skip(1).all(|c| c.is_ascii_hexdigit()) { fail!("A colour is written as # and six digits."); }
    Ok(s)
}
/// One line of the owner's own words: no control or direction marks, spaces tidied.
fn line(v: Option<&Value>, what: &str, max: usize, empty: bool) -> Res<String> {
    let odd = |c: char| matches!(c, '\0'..='\u{1f}' | '\u{7f}'..='\u{9f}' | '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}');
    let Some(s) = v.and_then(Value::as_str).filter(|s| !s.contains(odd)) else { fail!("{what} is one line of plain text.") };
    let s = s.split(js::is_space).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ");
    if s.is_empty() && !empty || js::len(&s) > max { fail!("{what} has {} {max} characters.", if empty { "at most" } else { "1 to" }); }
    Ok(s)
}
fn metres(v: Option<&Value>, what: &str) -> Res<f64> { v.and_then(Value::as_f64).filter(|n| n.abs() <= 1000.0).ok_or_else(|| Fail::new(format!("{what} is a number of metres."))) }
fn thousandths(v: f64) -> f64 { js::round(v * 1000.0) / 1000.0 }
fn snap(v: f64) -> f64 { thousandths(js::round(v / 0.01) * 0.01) }
fn clamp(v: f64, lo: f64, hi: f64) -> f64 { if hi < lo { (lo + hi) / 2.0 } else { hi.min(lo.max(v)) } }
fn listed<T: Copy>(list: &[T], id: impl Fn(&T) -> &'static str, v: Option<&Value>, what: &str) -> Res<T> { list.iter().find(|x| v.is_some_and(|v| v == id(x))).copied().ok_or_else(|| Fail::new(format!("Choose a listed {what}."))) }
fn numbered(v: Option<&Value>, letter: char) -> bool { v.and_then(Value::as_str).and_then(|s| s.strip_prefix(letter)).is_some_and(|n| (1..=6).contains(&n.len()) && !n.starts_with('0') && n.bytes().all(|c| c.is_ascii_digit())) }
/// `{...v}`.
fn spread(v: Option<&Value>) -> Fields {
    match v {
        Some(Value::Object(m)) => m.clone(),
        Some(Value::Array(a)) => a.iter().enumerate().map(|(i, x)| (i.to_string(), x.clone())).collect(),
        Some(Value::String(s)) => s.chars().enumerate().map(|(i, c)| (i.to_string(), c.to_string().into())).collect(),
        _ => Map::new(),
    }
}
fn number(v: &Value, key: &str) -> f64 { v[key].as_f64().unwrap_or(0.0) }

// ---- the pieces of a room
const HATS: [&str; 4] = ["none", "cap", "beanie", "brim"];
fn default_me() -> Value { json!({"skin": "#dbb899", "hair": "#2b211d", "top": "#e0a34a", "bottom": "#33384d", "hat": "none", "hatColor": "#7a4fd0"}) }
fn valid_me(v: &Value) -> Res<Value> {
    let m = keys_of(v, &["skin", "hair", "top", "bottom", "hat", "hatColor"], "your look")?;
    let hat = listed(&HATS, |h| h, m.get("hat"), "hat")?;
    Ok(json!({"skin": color(m.get("skin"))?, "hair": color(m.get("hair"))?, "top": color(m.get("top"))?, "bottom": color(m.get("bottom"))?, "hat": hat, "hatColor": color(m.get("hatColor"))?}))
}
#[derive(Clone, Copy)]
struct Size { w: f64, d: f64, h: f64 }
fn valid_size(v: &Value) -> Res<Size> {
    let m = keys_of(v, &["w", "d", "h"], "a room size")?;
    let half = |k: &str, lo: f64, hi: f64| m.get(k).and_then(Value::as_f64).filter(|n| *n >= lo && *n <= hi && (n * 2.0).fract() == 0.0);
    let Some(w) = half("w", 4.0, 14.0) else { fail!("A room is 4 to 14 metres wide, in half metres.") };
    let Some(d) = half("d", 4.0, 12.0) else { fail!("A room is 4 to 12 metres deep, in half metres.") };
    let Some(h) = m.get("h").and_then(Value::as_f64).filter(|h| HEIGHTS.contains(h)) else { fail!("Choose a listed ceiling height.") };
    Ok(Size { w, d, h })
}
fn size_of(room: &Value) -> Size { let s = &room["size"]; Size { w: number(s, "w"), d: number(s, "d"), h: number(s, "h") } }
fn surface(list: &[(&'static str, &'static str, &'static str)], v: Option<&Value>, what: &str) -> Res<Value> {
    let m = keys_of(v.unwrap_or(&Value::Null), &["id", "a", "b"], &format!("a {what}"))?;
    let id = listed(list, |f| f.0, m.get("id"), what)?.0;
    Ok(json!({"id": id, "a": color(m.get("a"))?, "b": color(m.get("b"))?}))
}
fn valid_finish(v: &Value) -> Res<Value> {
    let m = keys_of(v, &["wall", "floor", "trim", "ceiling"], "a finish")?;
    Ok(json!({"wall": surface(WALLS, m.get("wall"), "wall")?, "floor": surface(FLOORS, m.get("floor"), "floor")?, "trim": color(m.get("trim"))?, "ceiling": color(m.get("ceiling"))?}))
}
const THING: [&str; 10] = ["id", "part", "x", "z", "y", "rot", "on", "c", "text", "pic"];
fn part_of(t: &Value) -> Res<&'static Part> { t["part"].as_str().and_then(find).ok_or_else(|| Fail::new("There is no such thing in the catalogue.")) }
fn valid_thing(v: &Value) -> Res<Value> {
    let m = keys_of(v, &THING, "a thing")?;
    let p = part_of(v)?;
    if !numbered(m.get("id"), 't') { fail!("That thing has no proper number."); }
    let (x, z) = (snap(metres(m.get("x"), "Its place")?), snap(metres(m.get("z"), "Its place")?));
    let given = |k: &str| m.get(k).filter(|v| !v.is_null());
    let Some(rot) = given("rot").map_or(Some(0.0), Value::as_f64).filter(|r| r.fract() == 0.0) else { fail!("A thing turns by quarter turns.") };
    let mut out = json!({"id": m["id"], "part": p.id, "x": js::num(x), "z": js::num(z), "rot": js::num(rot.rem_euclid(4.0))});
    if p.sits == Sits::Wall { out["y"] = js::num(snap(given("y").map_or(Ok(p.y), |y| metres(Some(y), "Its height"))?)); }
    else if m.contains_key("y") { fail!("Only a thing on a wall has a height of its own."); }
    if let Some(on) = m.get("on") {
        let (Some(on), Some(starts)) = (on.as_bool(), p.switch) else { fail!("{} has no switch.", p.name) };
        if on != starts { out["on"] = on.into(); }
    }
    if let Some(c) = m.get("c") {
        let slots: Vec<&str> = p.colors.iter().map(|c| c.0).collect();
        let mut own = Map::new();
        for (slot, hex) in keys_of(c, &slots, "the colours of this thing")? {
            let hex = color(Some(hex))?;
            if !p.colors.contains(&(slot.as_str(), hex.as_str())) { own.insert(slot.clone(), hex.into()); }
        }
        if !own.is_empty() { out["c"] = own.into(); }
    }
    if let Some(text) = m.get("text") {
        if !p.text { fail!("{} has nowhere to write.", p.name); }
        let text = line(Some(text), "What it says", 60, true)?;
        if !text.is_empty() { out["text"] = text.into(); }
    }
    if let Some(pic) = given("pic") {
        if !p.picture { fail!("{} holds no picture.", p.name); }
        if !numbered(Some(pic), 'p') { fail!("Choose one of your pictures."); }
        out["pic"] = pic.clone();
    }
    Ok(out)
}

// ---- where a thing may be
fn turn(t: &Value) -> i64 { t["rot"].as_i64().unwrap_or(0) }
fn sideways(t: &Value) -> bool { turn(t) % 2 != 0 }
/// Half its width and depth on the floor, turned.
fn halves(p: &Part, sideways: bool) -> (f64, f64) { let (w, d) = (p.size[0] / 2.0, p.size[2] / 2.0); if sideways { (d, w) } else { (w, d) } }
/// West, north, east and south edge of a thing on the floor.
pub fn footprint(t: &Value) -> Res<[f64; 4]> { let (hx, hz) = halves(part_of(t)?, sideways(t)); let (x, z) = (number(t, "x"), number(t, "z")); Ok([x - hx, z - hz, x + hx, z + hz]) }
/// The thing moved the least that keeps it in the room: inside the walls, or flat against one.
fn settle(size: Size, t: &Value) -> Res<Value> {
    let p = part_of(t)?;
    let (hx, hz) = halves(p, sideways(t));
    let (mut x, mut z) = (clamp(number(t, "x"), hx, size.w - hx), clamp(number(t, "z"), hz, size.d - hz));
    let mut out = t.clone();
    if p.sits == Sits::Wall {
        match turn(t) { 0 => z = hz, 1 => x = size.w - hx, 2 => z = size.d - hz, _ => x = hx }
        out["y"] = js::num(snap(clamp(number(t, "y"), 0.0, size.h - p.size[1])));
    }
    out["x"] = js::num(thousandths(x));
    out["z"] = js::num(thousandths(z));
    Ok(out)
}
/// Which way a wall thing has to face to hang on the wall nearest a point of the floor.
pub fn nearest_wall(room: &Value, x: f64, z: f64) -> i64 {
    let s = size_of(room);
    [(z, 0), (s.w - x, 1), (s.d - z, 2), (x, 3)].into_iter().reduce(|a, b| if b.0 < a.0 { b } else { a }).map_or(0, |w| w.1)
}
fn turned(x: f64, z: f64, rot: i64) -> (f64, f64) { match rot { 0 => (x, z), 1 => (-z, x), 2 => (-x, -z), _ => (z, -x) } }
/// A box of a thing, `[x, z, w, d]` in its own metres, as its edges in the room.
fn edges(t: &Value, x: f64, z: f64, w: f64, d: f64) -> [f64; 4] {
    let (dx, dz) = turned(x, z, turn(t));
    let (cx, cz) = (number(t, "x") + dx, number(t, "z") + dz);
    let (a, b) = if sideways(t) { (d / 2.0, w / 2.0) } else { (w / 2.0, d / 2.0) };
    [cx - a, cz - b, cx + a, cz + b]
}
pub struct Level { pub id: String, pub y: f64, pub under: Option<String> }
/// How high each thing stands. A small thing rests on the highest surface under its middle: a desk, a
/// shelf, another small thing with a flat top placed before it. Everything else has one answer.
pub fn levels(room: &Value) -> Res<Vec<Level>> {
    let height = size_of(room).h;
    let things = room["things"].as_array().map_or(&[][..], Vec::as_slice);
    let id = |t: &Value| t["id"].as_str().unwrap_or("").to_owned();
    let mut tops: Vec<([f64; 4], f64, String)> = Vec::new();
    let mut out: Vec<Level> = Vec::new();
    for small in [false, true] {
        for t in things {
            let p = part_of(t)?;
            if (p.sits == Sits::Top) != small { continue; }
            let (mut y, mut under) = (match p.sits { Sits::Wall => number(t, "y"), Sits::Ceiling => height - p.size[1], _ => 0.0 }, None);
            if small {
                let (x, z) = (number(t, "x"), number(t, "z"));
                for ([x0, z0, x1, z1], h, on) in &tops {
                    if x >= *x0 && x <= *x1 && z >= *z0 && z <= *z1 && *h > y && h + 0.05 < height { y = *h; under = Some(on.clone()); }
                }
            }
            for [ox, oz, w, d, h] in p.tops { tops.push((edges(t, *ox, *oz, *w, *d), y + h, id(t))); }
            out.push(Level { id: id(t), y, under });
        }
    }
    Ok(out)
}
/// What the owner, `r` metres round, would stand in: `wall`, the id of something solid, or nothing.
pub fn blocked(room: &Value, x: f64, z: f64, r: f64, but: Option<&str>) -> Res<Option<String>> {
    let s = size_of(room);
    if x - r < 0.0 || z - r < 0.0 || x + r > s.w || z + r > s.d { return Ok(Some("wall".into())); }
    for t in room["things"].as_array().into_iter().flatten() {
        let p = part_of(t)?;
        if !p.blocks() || t["id"].as_str() == but { continue; }
        let whole = [[0.0, 0.0, p.size[0], p.size[2]]];
        for [ox, oz, w, d] in if p.feet.is_empty() { &whole } else { p.feet } {
            let [x0, z0, x1, z1] = edges(t, *ox, *oz, *w, *d);
            if x + r > x0 && x - r < x1 && z + r > z0 && z - r < z1 { return Ok(t["id"].as_str().map(str::to_owned)); }
        }
    }
    Ok(None)
}

// ---- the whole document
pub fn empty_room() -> Value {
    json!({"name": "My room", "size": {"w": 7, "d": 6, "h": 3}, "finish": {"wall": {"id": WALLS[0].0, "a": WALLS[0].1, "b": WALLS[0].2}, "floor": {"id": FLOORS[0].0, "a": FLOORS[0].1, "b": FLOORS[0].2}, "trim": "#e8dcc6", "ceiling": "#d9d2c4"},
        "mood": "warm", "view": "city", "me": default_me(), "things": []})
}
pub fn valid_room(v: &Value) -> Res<Value> {
    let m = keys_of(v, &["name", "size", "finish", "mood", "view", "me", "things"], "a room")?;
    let at = |k: &str| m.get(k).unwrap_or(&Value::Null);
    let size = valid_size(at("size"))?;
    let (mood, view) = (listed(MOODS, |x| x, m.get("mood"), "light")?, listed(VIEWS, |x| x, m.get("view"), "view")?);
    let Some(things) = at("things").as_array().filter(|t| t.len() <= MAX_THINGS) else { fail!("A room holds at most {MAX_THINGS} things.") };
    let things = things.iter().map(|t| settle(size, &valid_thing(t)?)).collect::<Res<Vec<_>>>()?;
    if things.iter().enumerate().any(|(i, t)| things[..i].iter().any(|o| o["id"] == t["id"])) { fail!("Two things in this room have the same number."); }
    Ok(json!({"name": line(m.get("name"), "A room name", 40, false)?, "size": {"w": js::num(size.w), "d": js::num(size.d), "h": js::num(size.h)}, "finish": valid_finish(at("finish"))?, "mood": mood, "view": view, "me": valid_me(at("me"))?, "things": things}))
}

// ---- changes
fn things(room: &Value) -> Vec<Value> { room["things"].as_array().cloned().unwrap_or_default() }
fn with(room: &Value, key: &str, v: impl Into<Value>) -> Value { let mut out = room.clone(); out[key] = v.into(); out }
/// `{...onto, ...op}`, with only these fields taken from `op`.
fn over(onto: &Value, op: &Value, keys: &[&str]) -> Value {
    let mut out = onto.clone();
    for k in keys { if let Some(v) = op.get(k) { out[*k] = v.clone(); } }
    out
}
fn add(room: &Value, thing: &Value) -> Res<Value> {
    let mut all = things(room);
    if all.len() >= MAX_THINGS { fail!("Your room holds {MAX_THINGS} things. Put something away first."); }
    let last = all.iter().filter_map(|t| t["id"].as_str()?[1..].parse::<i64>().ok()).max().unwrap_or(0);
    let mut made = over(&json!({}), thing, &THING[1..]);
    made["id"] = format!("t{}", last + 1).into();
    all.push(valid_thing(&made)?);
    Ok(with(room, "things", all))
}
fn move_thing(room: &Value, at: usize, op: &Value) -> Res<Value> {
    let mut all = things(room);
    let t = all[at].clone();
    let p = part_of(&t)?;
    let next = valid_thing(&over(&t, op, &["x", "z", "y", "rot"]))?;
    let there = settle(size_of(room), &next)?;
    all[at] = next.clone();
    // What rests on it goes along, turned with it.
    let mut goes = vec![t["id"].as_str().unwrap_or("").to_owned()];
    if !p.tops.is_empty() {
        let levels = levels(room)?;
        let mut i = 0;
        while i < goes.len() {
            for l in &levels { if l.under.as_ref() == Some(&goes[i]) && !goes.contains(&l.id) { goes.push(l.id.clone()); } }
            i += 1;
        }
        let by = (turn(&next) - turn(&t) + 4) % 4;
        for o in all.iter_mut().filter(|o| goes[1..].iter().any(|id| o["id"] == *id)) {
            let (dx, dz) = turned(number(o, "x") - number(&t, "x"), number(o, "z") - number(&t, "z"), by);
            o["x"] = js::num(number(&there, "x") + dx);
            o["z"] = js::num(number(&there, "z") + dz);
            o["rot"] = ((turn(o) + by) % 4).into();
        }
    }
    // A small thing that is moved, and what it carries, comes last: it rests on what was there before it.
    if p.sits == Sits::Top && ["x", "z", "rot"].iter().any(|k| there[k].as_f64() != t[k].as_f64()) {
        let (moved, mut kept): (Vec<_>, Vec<_>) = all.into_iter().partition(|o| goes.iter().any(|id| o["id"] == *id));
        kept.extend(moved);
        all = kept;
    }
    Ok(with(room, "things", all))
}
fn copy(room: &Value, t: &Value) -> Res<Value> {
    let p = part_of(t)?;
    let ((hx, hz), size) = (halves(p, sideways(t)), size_of(room));
    let mut to = t.clone();
    if p.sits == Sits::Wall && sideways(t) {
        let (z, step) = (number(t, "z"), hz * 2.0);
        to["z"] = js::num(if z + step + step / 2.0 <= size.d { z + step } else { z - step });
    } else {
        let (x, step) = (number(t, "x"), hx * 2.0);
        to["x"] = js::num(if x + step + hx <= size.w { x + step } else { x - step });
    }
    add(room, &to)
}
/// One change, as the window asks for it. Answers a new room; a refusal changes nothing.
pub fn change(room: &Value, op: &Value) -> Res<Value> {
    let kind = op["do"].as_str().unwrap_or("");
    let fields: &[&str] = match kind {
        "add" => &["do", "part", "x", "z", "y", "rot", "on", "c", "text", "pic"], "move" => &["do", "id", "x", "z", "y", "rot"], "change" => &["do", "id", "on", "c", "text", "pic"], "remove" | "copy" => &["do", "id"],
        "finish" => &["do", "wall", "floor", "trim", "ceiling"], "setting" => &["do", "name", "mood", "view", "size", "me"], "clear" => &["do"],
        _ => fail!("Your room has no such change."),
    };
    keys_of(op, fields, "this change")?;
    let mut all = things(room);
    let at = || all.iter().position(|t| t["id"] == op["id"]).ok_or_else(|| Fail::new("That thing is not in your room any more."));
    let next = match kind {
        "add" => add(room, op)?,
        "move" => move_thing(room, at()?, op)?,
        "change" => {
            let at = at()?;
            let mut next = over(&all[at], op, &["on", "text", "pic"]);
            if let Some(c) = op.get("c") { let mut own = spread(next.get("c")); own.extend(spread(Some(c))); next["c"] = own.into(); }
            all[at] = valid_thing(&next)?; // no picture is written as null, which a thing leaves out
            with(room, "things", all)
        }
        "remove" => { all.remove(at()?); with(room, "things", all) }
        "copy" => copy(room, &all[at()?])?,
        "finish" => with(room, "finish", valid_finish(&over(&room["finish"], op, &["wall", "floor", "trim", "ceiling"]))?),
        "setting" => {
            let mut next = over(room, op, &["name", "mood", "view"]);
            for k in ["size", "me"] { if let Some(v) = op.get(k) { let mut own = spread(room.get(k)); own.extend(spread(Some(v))); next[k] = own.into(); } }
            if op.get("size").is_some() { valid_size(&next["size"])?; }
            if op.get("me").is_some() { valid_me(&next["me"])?; }
            next
        }
        _ => with(room, "things", Vec::<Value>::new()),
    };
    valid_room(&next)
}
/// A lamp's switch is kept, but is no step to undo.
pub fn is_quiet(op: &Value) -> bool { op["do"] == "change" && op.as_object().is_some_and(|m| m.keys().all(|k| ["do", "id", "on"].contains(&k.as_str()))) }

// ---- pictures, notes and the PC's own look
/// A square of small dots, each one of 32 colours, written as one character a dot; `.` is no colour.
pub struct Picture { pub name: String, pub side: i64, pub dots: String }
pub fn valid_picture(v: &Value) -> Res<Picture> {
    let m = keys_of(v, &["id", "name", "side", "dots"], "a picture")?;
    let Some(side) = m.get("side").and_then(js::safe_int).filter(|s| [16, 24, 32].contains(s)) else { fail!("A picture is 16, 24 or 32 dots wide.") };
    let dots = m.get("dots").and_then(Value::as_str).filter(|d| d.len() as i64 == side * side && d.bytes().all(|c| matches!(c, b'0'..=b'9' | b'a'..=b'v' | b'.')));
    let Some(dots) = dots else { fail!("That is not a picture this room can read.") };
    Ok(Picture { name: line(m.get("name"), "A picture name", 40, false)?, side, dots: dots.into() })
}
/// The title and the text of a note.
pub fn valid_note(v: &Value) -> Res<(String, String)> {
    let m = keys_of(v, &["id", "title", "text"], "a note")?;
    let odd = |c: char| matches!(c, '\0'..='\u{8}' | '\u{b}' | '\u{c}' | '\u{e}'..='\u{1f}' | '\u{7f}');
    let Some(text) = m.get("text").and_then(Value::as_str).filter(|t| js::len(t) <= 8000 && !t.contains(odd)) else { fail!("A note has at most 8000 characters of plain text.") };
    Ok((line(m.get("title"), "A note's title", 60, false)?, text.replace("\r\n", "\n").replace('\r', "\n")))
}
const PAPERS: [&str; 6] = ["skyline", "dunes", "grid", "rain", "static", "plain"];
const ACCENTS: [&str; 6] = ["amber", "mint", "orchid", "ice", "ember", "bone"];
pub fn default_desk() -> Value { json!({"name": "NIGHTDESK", "paper": "skyline", "accent": "amber", "scan": true, "picture": null, "icons": {}, "look": "3d", "light": "auto"}) }
pub fn valid_desk(v: &Value) -> Res<Value> {
    let m = keys_of(v, &["name", "paper", "accent", "scan", "picture", "icons", "look", "light"], "the PC's settings")?;
    let (paper, accent) = (listed(&PAPERS, |p| p, m.get("paper"), "wallpaper")?, listed(&ACCENTS, |a| a, m.get("accent"), "colour")?);
    let Some(scan) = m.get("scan").and_then(Value::as_bool) else { fail!("The screen lines are on or off.") };
    let Ok(look) = listed(&["3d", "2d", "first"], |l| l, m.get("look"), "") else { fail!("The room is seen in 3D, in 2D or in first person.") };
    let light = listed(&["auto", "fine", "simple"], |l| l, m.get("light"), "kind of light")?;
    if m.get("picture") != Some(&Value::Null) && !numbered(m.get("picture"), 'p') { fail!("Choose one of your pictures."); }
    let Some(icons) = m.get("icons").and_then(Value::as_object) else { fail!("That is not the icon places.") };
    let named = |id: &str| (1..=20).contains(&id.len()) && id.as_bytes()[0].is_ascii_lowercase() && id.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b':');
    let placed = |at: &Value| at.as_array().is_some_and(|a| a.len() == 2 && a.iter().all(|n| js::safe_int(n).is_some_and(|n| (0..100).contains(&n))));
    if icons.len() > 120 || !icons.iter().all(|(id, at)| named(id) && placed(at)) { fail!("An icon has a place on the desktop."); }
    Ok(json!({"name": line(m.get("name"), "The PC's name", 16, false)?, "paper": paper, "accent": accent, "scan": scan, "picture": m["picture"], "icons": icons, "look": look, "light": light}))
}
