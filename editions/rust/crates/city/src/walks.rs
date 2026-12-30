//! How a character gets from where it was to where its recorded state puts it now (src/core/city/walks.mjs).
//! A walk is scenery between two recorded states: it begins when the state changes, ends at the new place,
//! and is never a state of its own. Nothing here reads or writes anything; it is geometry.
use crate::{data::hypot, generate::Building, interior::{room_solid, Room}, people::Place};
use std::collections::{HashMap, HashSet};

/// Metres a second.
pub const WALK_PACE: f64 = 1.5;
/// The longest way walked on the street; a farther move is a cut.
pub const WALK_LIMIT: f64 = 140.0;
/// Grid cells looked at before a search gives up.
pub const BUDGET: usize = 8000;
type Spot = (f64, f64);
fn metres(p: &[Spot]) -> f64 { p.windows(2).map(|w| hypot(&[w[1].0 - w[0].0, w[1].1 - w[0].1])).sum() }

/// Where a search may go: within `pad` metres of its two ends, or inside a box.
#[derive(Clone, Copy, Debug)]
pub enum Field { Around(f64), Inside([f64; 4]) }
/// A small binary heap of cost and cell. Written out, because which of two equal ways is taken depends on it.
#[derive(Default)]
struct Heap(Vec<(f64, usize)>);
impl Heap {
    fn push(&mut self, f: f64, n: usize) {
        self.0.push((f, n));
        let mut k = self.0.len() - 1;
        while k > 0 { let up = (k - 1) >> 1; if self.0[up].0 <= self.0[k].0 { break; } self.0.swap(up, k); k = up; }
    }
    fn pop(&mut self) -> Option<usize> {
        let last = self.0.pop()?;
        let Some(top) = self.0.first_mut().map(|t| std::mem::replace(t, last)) else { return Some(last.1) };
        let mut k = 0;
        loop {
            let (l, mut m) = (2 * k + 1, k);
            for c in [l, l + 1] { if c < self.0.len() && self.0[c].0 < self.0[m].0 { m = c; } }
            if m == k { return Some(top.1); }
            self.0.swap(m, k); k = m;
        }
    }
}
/// A way from one point to another that keeps clear of whatever `solid` names, over a grid of `step`
/// metres: its corners, from the first point to the last. None when there is no way inside the field or
/// the budget. The two ends may stand in something (a seat at a desk); everything between them is clear.
pub fn path_on(solid: &dyn Fn(f64, f64) -> bool, from: Spot, to: Spot, step: f64, field: Field, budget: usize) -> Option<Vec<Spot>> {
    let [x0, z0, x1, z1] = match field { Field::Inside(b) => b, Field::Around(p) => [from.0.min(to.0) - p, from.1.min(to.1) - p, from.0.max(to.0) + p, from.1.max(to.1) + p] };
    let cells = |a: f64, b: f64| liminal_base::js::round((b - a) / step).max(1.0) + 1.0;
    let (cols, rows) = (cells(x0, x1), cells(z0, z1));
    if !(cols * rows <= 400_000.0) { return None; }
    let (cols, rows) = (cols as i64, rows as i64);
    let snap = |v: f64, lo: f64, n: i64| (liminal_base::js::round((v - lo) / step) as i64).clamp(0, n - 1);
    let (goal_i, goal_j) = (snap(to.0, x0, cols), snap(to.1, z0, rows));
    let (start, goal) = ((snap(from.1, z0, rows) * cols + snap(from.0, x0, cols)) as usize, (goal_j * cols + goal_i) as usize);
    if start == goal { return Some(vec![from, to]); }
    let point = |c: usize| (x0 + (c as i64 % cols) as f64 * step, z0 + (c as i64 / cols) as f64 * step);
    let mut blocked: HashMap<usize, bool> = HashMap::new();
    let mut free = |i: i64, j: i64| { let n = (j * cols + i) as usize; n == start || n == goal || !*blocked.entry(n).or_insert_with(|| { let p = point(n); solid(p.0, p.1) }) };
    let guess = |i: i64, j: i64| { let (dx, dz) = ((i - goal_i).abs() as f64, (j - goal_j).abs() as f64); dx.max(dz) + 0.4142 * dx.min(dz) };
    let (mut heap, mut cost, mut came, mut done) = (Heap::default(), HashMap::from([(start, 0.0)]), HashMap::<usize, usize>::new(), HashSet::new());
    heap.push(guess(start as i64 % cols, start as i64 / cols), start);
    let mut looked = 0;
    while let Some(n) = heap.pop() {
        if !done.insert(n) { continue; }
        if n == goal {
            let mut points: Vec<Spot> = std::iter::successors(Some(goal), |at| came.get(at).copied()).map(point).collect();
            points.reverse();
            let last = points.len() - 1;
            points[0] = from; points[last] = to;
            return Some(straighten(&points));
        }
        looked += 1;
        if looked > budget { return None; }
        let (i, j, g) = (n as i64 % cols, n as i64 / cols, cost[&n]);
        for dj in -1..=1 { for di in -1..=1 {
            let (a, b) = (i + di, j + dj);
            if (di == 0 && dj == 0) || a < 0 || b < 0 || a >= cols || b >= rows || !free(a, b) { continue; }
            // No cutting a corner between two solids.
            if di != 0 && dj != 0 && (!free(i + di, j) || !free(i, j + dj)) { continue; }
            let (m, ng) = ((b * cols + a) as usize, g + if di != 0 && dj != 0 { 1.4142 } else { 1.0 });
            if ng < cost.get(&m).copied().unwrap_or(f64::INFINITY) { cost.insert(m, ng); came.insert(m, n); heap.push(ng + guess(a, b), m); }
        } }
    }
    None
}
/// Points in a straight line with their neighbours are dropped, so a way is its corners.
fn straighten(p: &[Spot]) -> Vec<Spot> {
    let mut out = vec![p[0]];
    for w in p[1..].windows(2) {
        let (a, b, c) = (out[out.len() - 1], w[0], w[1]);
        if ((b.0 - a.0) * (c.1 - b.1) - (b.1 - a.1) * (c.0 - b.0)).abs() > 1e-9 { out.push(b); }
    }
    out.push(p[p.len() - 1]);
    out
}
/// The spot on the walk just outside a building's door.
pub fn door_step(b: &Building) -> Spot { let o = outward(b); (b.door.0 as f64 + o.0 * 0.9, b.door.1 as f64 + o.1 * 0.9) }
/// The unit direction out of a building's door.
pub fn outward(b: &Building) -> Spot { match b.rot { 0 => (0.0, 1.0), 2 => (0.0, -1.0), 1 => (-1.0, 0.0), _ => (1.0, 0.0) } }

/// One stretch of a walk in one space: the street, or the room of a building in that room's coordinates.
#[derive(Clone, Debug, PartialEq)]
pub struct Leg { pub room: Option<String>, pub points: Vec<Spot>, pub metres: f64 }
fn leg(room: Option<String>, points: Vec<Spot>) -> Leg { Leg { room, metres: metres(&points), points } }
/// The city as a walk asks about it.
pub struct Ground<'a> { pub building: &'a dyn Fn(&str) -> Option<Building>, /** Whether something stands there on the street. */ pub street: &'a dyn Fn(f64, f64) -> bool, pub room: &'a dyn Fn(&Building) -> Option<Room> }
/// The way from one place to another. None when there is nothing to walk, when a building is unknown, or
/// when the street part is too far or has no way: the character is then simply at its new place.
pub fn walk_between(prev: &Place, next: &Place, g: &Ground) -> Option<Vec<Leg>> {
    let same = |a: &Place, b: &Place| a.inside == b.inside && a.building_id == b.building_id && a.x == b.x && a.z == b.z && a.seated == b.seated;
    if same(prev, next) { return None; }
    let (a, b) = ((g.building)(&prev.building_id)?, (g.building)(&next.building_id)?);
    let (at, end) = ((prev.x, prev.z), (next.x, next.z));
    let in_room = |of: &Building, r: &Room, from: Spot, to: Spot| leg(Some(of.id.clone()), path_on(&|x, z| room_solid(r, x, z, 0.3), from, to, 0.5, Field::Inside([0.0, 0.0, r.w, r.d]), BUDGET).unwrap_or_else(|| vec![from, to]));
    let exit = |r: &Room| r.points.iter().find(|p| p.kind == "exit").map(|p| (p.x, p.z));
    // Within one room: another pose on the same spot is no walk at all, and another spot is walked across
    // the room, not out by the door and in again.
    if prev.inside && next.inside && prev.building_id == next.building_id {
        if hypot(&[end.0 - at.0, end.1 - at.1]) < 0.05 { return None; }
        return Some(vec![in_room(&a, &(g.room)(&a)?, at, end)]);
    }
    let (mut legs, mut from) = (Vec::new(), at);
    if prev.inside { let r = (g.room)(&a)?; legs.push(in_room(&a, &r, at, exit(&r)?)); from = door_step(&a); }
    let into = if next.inside { let r = (g.room)(&b)?; let e = exit(&r)?; Some((r, e)) } else { None };
    let to = if into.is_some() { door_step(&b) } else { end };
    let far = hypot(&[to.0 - from.0, to.1 - from.1]);
    if far > WALK_LIMIT { return None; }
    if far >= 0.05 { legs.push(leg(None, path_on(g.street, from, to, 1.0, Field::Around(14.0), BUDGET)?)); }
    if let Some((r, e)) = into { legs.push(in_room(&b, &r, e, end)); }
    Some(legs).filter(|l| !l.is_empty())
}
pub fn walk_length(legs: &[Leg]) -> f64 { legs.iter().map(|l| l.metres).sum() }
#[derive(Clone, Debug, PartialEq)]
pub struct Step<'a> { pub room: Option<&'a str>, pub x: f64, pub z: f64, pub yaw: f64, pub done: bool }
/// Where a walker is after so many metres along its legs. Past the end it stands at the last point.
pub fn walk_at(legs: &[Leg], metres: f64) -> Option<Step<'_>> {
    let mut left = metres.max(0.0);
    for (n, l) in legs.iter().enumerate() {
        let last = n + 1 == legs.len();
        if left > l.metres && !last { left -= l.metres; continue; }
        for (i, w) in l.points.windows(2).enumerate() {
            let (dx, dz, end) = (w[1].0 - w[0].0, w[1].1 - w[0].1, i + 2 == l.points.len());
            let d = hypot(&[dx, dz]);
            if left <= d || end { let t = if d > 0.0 { (left / d).min(1.0) } else { 1.0 }; return Some(Step { room: l.room.as_deref(), x: w[0].0 + dx * t, z: w[0].1 + dz * t, yaw: dx.atan2(-dz), done: last && end && left >= d }); }
            left -= d;
        }
        return Some(Step { room: l.room.as_deref(), x: l.points[0].0, z: l.points[0].1, yaw: 0.0, done: last });
    }
    None
}
