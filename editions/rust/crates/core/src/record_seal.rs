//! A seal over a world's activity record (src/core/record-seal.js). Every event is hashed with the
//! hash of the one before it, so changing, removing or slipping in one event changes every hash
//! after it. It is no secret: whoever can rewrite both the record and the seal can make them agree
//! again, and only a code copied out earlier catches that. The original yields between pages so a
//! long record never holds the app; here the caller is asked between pages, and stops it with an error.
use liminal_base::{fail, js, json, Db, Res, Value};
use std::sync::LazyLock;

pub const STEP: i64 = 100;
const PAGE: usize = 500;
const BREAKS: usize = 20;
static START: LazyLock<String> = LazyLock::new(|| js::sha256("liminal activity record seal, version 1"));

/// An event and the hash of the record up to it.
pub type Mark = (i64, String);
/// Asked after every full page of 500 events.
pub type Between<'a> = &'a mut dyn FnMut() -> Res<()>;
#[derive(Clone, PartialEq, Debug)]
pub struct Seal { pub begun_at: i64, pub begun_with: i64, pub points: Vec<Mark>, pub head: Option<Mark>, pub sealed_at: Option<i64>, pub breaks: Vec<Value> }
/// The stretch of events that holds the first difference: after the last hash that matched, up to
/// the first that did not.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Stretch { pub after: i64, pub up_to: i64 }

fn walk(db: &Db, from: Option<&Mark>, up_to: i64, between: Between, mut each: impl FnMut(i64, &str) -> bool) -> Res<Option<Mark>> {
    // No id JavaScript can hold comes before this one.
    let (mut id, mut hash) = from.cloned().unwrap_or((-9_007_199_254_740_991, START.clone()));
    let mut seen = from.is_some();
    loop {
        let rows = db.all("SELECT id, at, type, agent_id, task_id, data FROM events WHERE id>? AND id<=? ORDER BY id LIMIT ?", &[json!(id), json!(up_to), json!(PAGE)])?;
        for e in &rows {
            hash = js::sha256(hash + &js::stringify(&json!([e["id"], e["at"], e["type"], e["agent_id"], e["task_id"], e["data"]])));
            id = e["id"].as_i64().unwrap_or(0);
            seen = true;
            if each(id, &hash) { return Ok(Some((id, hash))); }
        }
        if rows.len() < PAGE { return Ok(seen.then_some((id, hash))); }
        between()?;
    }
}
/// Nothing when every kept hash still matches.
pub fn verify(db: &Db, seal: &Seal, between: Between) -> Res<Option<Stretch>> {
    let Some(head) = &seal.head else { return Ok(None) };
    let marks: Vec<&Mark> = seal.points.iter().chain([head]).collect();
    let (mut next, mut good, mut bad) = (0, 0, None);
    walk(db, None, head.0, between, |id, hash| {
        let Some(mark) = marks.get(next) else { return true };
        if mark.0 == id && mark.1 == hash {
            while marks.get(next).is_some_and(|m| m.0 == id) { next += 1; }
            good = id;
            return false;
        }
        if mark.0 > id { return false; }
        bad = Some(Stretch { after: good, up_to: mark.0 });
        true
    })?;
    Ok(bad.or_else(|| marks.get(next).map(|m| Stretch { after: good, up_to: m.0 })))
}
/// Seals what was recorded after the last sealed event; the same seal when nothing is new.
pub fn extend(db: &Db, seal: &Seal, at: i64, between: Between) -> Res<Seal> {
    let mut points = seal.points.clone();
    let mut last = points.last().map_or(0, |p| p.0);
    let head = walk(db, seal.head.as_ref(), 9_007_199_254_740_991, between, |id, hash| {
        if id - last >= STEP { points.push((id, hash.into())); last = id; }
        false
    })?;
    if head == seal.head { return Ok(seal.clone()); }
    Ok(Seal { points, head, sealed_at: Some(at), ..seal.clone() })
}
/// Whether the record still gives the code that was copied out earlier.
pub fn matches(db: &Db, code: &Mark, between: Between) -> Res<bool> { Ok(walk(db, None, code.0, between, |_, _| false)?.as_ref() == Some(code)) }

fn hash(s: &str) -> bool { s.len() == 64 && s.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c)) }
fn whole(v: &Value) -> Option<i64> { js::safe_int(v).filter(|n| *n >= 0) }
fn mark(v: &Value) -> Option<Mark> {
    let [id, at] = v.as_array()?.as_slice() else { return None };
    Some((whole(id)?, at.as_str().filter(|h| hash(h))?.into()))
}
fn found(b: &Value) -> bool {
    b.is_object() && whole(&b["foundAt"]).is_some() && match b.get("after") { Some(Value::Null) => b.get("upTo") == Some(&Value::Null), Some(after) => whole(after).is_some() && whole(&b["upTo"]).is_some(), None => false }
}
impl Seal {
    /// `breaks` are the differences found before; the newest twenty are kept.
    pub fn begin(at: i64, last_id: i64, breaks: &[Value]) -> Self {
        Self { begun_at: at, begun_with: last_id, points: Vec::new(), head: None, sealed_at: None, breaks: breaks[breaks.len().saturating_sub(BREAKS)..].to_vec() }
    }
    pub fn read(v: &Value) -> Res<Self> {
        let read = || {
            if v["version"].as_f64() != Some(1.0) { return None; }
            let points = v["points"].as_array()?.iter().map(mark).collect::<Option<Vec<_>>>()?;
            if points.windows(2).any(|p| p[1].0 <= p[0].0) { return None; }
            let (head, sealed_at) = match (v.get("head")?, v.get("sealedAt")?) {
                (Value::Null, Value::Null) if points.is_empty() => (None, None),
                (h, at) => (Some(mark(h)?), Some(whole(at)?)),
            };
            if let (Some(p), Some(h)) = (points.last(), &head) { if p.0 > h.0 || p.0 == h.0 && p.1 != h.1 { return None; } }
            let breaks = v["breaks"].as_array().filter(|b| b.len() <= BREAKS && b.iter().all(found))?.clone();
            Some(Self { begun_at: whole(&v["begunAt"])?, begun_with: whole(&v["begunWith"])?, points, head, sealed_at, breaks })
        };
        match read() { Some(seal) => Ok(seal), None => fail!("The seal file is damaged.") }
    }
    pub fn json(&self) -> Value { json!({"version": 1, "begunAt": self.begun_at, "begunWith": self.begun_with, "points": self.points, "head": self.head, "sealedAt": self.sealed_at, "breaks": self.breaks}) }
    /// What the owner copies out: the last event and its hash.
    pub fn code(&self) -> Option<String> { self.head.as_ref().map(|(id, hash)| format!("{id}.{hash}")) }
}
pub fn parse(code: &str) -> Res<Mark> {
    let code: String = code.chars().filter(|c| !js::is_space(*c)).collect();
    match code.split_once('.') {
        Some((id, h)) if (1..=15).contains(&id.len()) && id.bytes().all(|c| c.is_ascii_digit()) && hash(h) => Ok((id.parse().unwrap_or(0), h.into())),
        _ => fail!("That is not a seal code. It is an event number, a dot and 64 letters and digits."),
    }
}
