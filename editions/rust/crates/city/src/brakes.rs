//! Traffic that gives way (src/core/city/brakes.mjs). The vehicles of transit.rs run on the clock alone;
//! this keeps, for each one that had to slow down, how far it is held back from where the clock would
//! have it. Once its lane is free it makes the way up again. Scenery: nothing is saved.
use crate::{districts::{CHUNK, ROAD}, kit::part, transit::{Held, Vehicle}};

/// Metres, metres a second, metres a second squared.
const SEES: f64 = 18.0;
const WIDTH: f64 = 1.75;
const GAP: f64 = 1.1;
const BRAKE: f64 = 16.0;
const PULL: f64 = 3.5;
const HURRY: f64 = 1.35;
/// A vehicle's quarter turn as a direction.
const HEADING: [(f64, f64); 4] = [(0.0, 1.0), (-1.0, 0.0), (0.0, -1.0), (1.0, 0.0)];
/// Seconds a driver waits before the first honk.
pub const HORN_AFTER: f64 = 2.5;

/// Whoever has to stop does not stop on a crossing, where the other street's traffic would run into the
/// side: with the nose still before it, the vehicle waits there. Answers the gap it takes.
fn before_crossing(nose: f64, dir: f64, long: f64, gap: f64) -> f64 {
    let (chunk, road) = (CHUNK as f64, ROAD as f64);
    let first = ((if dir > 0.0 { nose } else { -nose - road }) / chunk).floor() - 1.0;
    for i in 0..4 {
        let k = first + f64::from(i);
        let from = if dir > 0.0 { k * chunk } else { -(k * chunk + road) };
        if nose < from && nose + gap > from && nose + gap - long < from + road { return (from - nose - 0.4).min(gap).max(0.0); }
    }
    gap
}
struct Late { id: String, lane: String, back: f64, v: f64, waited: f64, horn: f64 }
#[derive(Default)]
pub struct Brakes(Vec<Late>);
impl Held for Brakes {
    /// How far the most held-back vehicle of a lane is behind the clock.
    fn lane(&self, id: &str) -> f64 { self.0.iter().filter(|h| h.lane == id).fold(0.0, |m, h| h.back.max(m)) }
    fn of(&self, id: &str) -> f64 { self.0.iter().find(|h| h.id == id).map_or(0.0, |h| h.back) }
}
struct One<'a> { v: &'a Vehicle, f: (f64, f64), at: f64, half: f64 }
impl Brakes {
    pub fn len(&self) -> usize { self.0.len() }
    pub fn is_empty(&self) -> bool { self.0.is_empty() }
    pub fn clear(&mut self) { self.0.clear(); }
    /// One moment of the street: `vehicles` as `traffic` placed them with these brakes, and who walks
    /// there. Answers the places in `vehicles` of those that sound the horn now.
    pub fn step(&mut self, dt: f64, vehicles: &[Vehicle], walkers: &[(f64, f64)]) -> Vec<usize> {
        let mut lanes: Vec<(&str, Vec<One>)> = Vec::new();
        for v in vehicles {
            let f = HEADING[v.rot.rem_euclid(4) as usize];
            let one = One { v, f, at: v.x * f.0 + v.z * f.1, half: part(v.part).map_or(4.0, |p| p.size[2]) / 2.0 };
            match lanes.iter_mut().find(|l| l.0 == v.lane) { Some(l) => l.1.push(one), None => lanes.push((&v.lane, vec![one])) }
        }
        let mut horns = Vec::new();
        for (_, list) in &mut lanes {
            list.sort_by(|a, b| b.at.total_cmp(&a.at)); // the first in the lane first
            let mut ahead: Option<(f64, f64)> = None;
            for One { v, f, at, half } in list.iter() {
                let (mut gap, mut for_walker) = (f64::INFINITY, false);
                for (x, z) in walkers {
                    let (on, off) = (x * f.0 + z * f.1 - at, ((x - v.x) * f.1 - (z - v.z) * f.0).abs());
                    if off < WIDTH && on > -half && on - half < SEES && on - half - GAP < gap { gap = on - half - GAP; for_walker = true; }
                }
                if let Some((there, its)) = ahead { let room = there - its - at - half - 2.0; if room < gap { gap = room; for_walker = false; } }
                ahead = Some((*at, *half));
                if gap < SEES { gap = before_crossing(at + half, f.0 + f.1, half * 2.0, gap.max(0.0)); }
                let known = self.0.iter().position(|h| h.id == v.id);
                if gap >= SEES && known.is_none() { continue; }
                let i = known.unwrap_or_else(|| { self.0.push(Late { id: v.id.clone(), lane: v.lane.clone(), back: 0.0, v: v.speed, waited: 0.0, horn: 0.0 }); self.0.len() - 1 });
                let now = &mut self.0[i];
                let most = if now.back > 0.0 { v.speed * HURRY } else { v.speed };
                // Never further than the gap in one step, however long the step.
                let want = if gap <= 0.0 { 0.0 } else { most.min((BRAKE * gap).sqrt()).min(if dt > 0.0 { gap / dt } else { most }) };
                now.v = if want < now.v { if gap <= 0.2 { 0.0 } else { want.max(now.v - BRAKE * 1.6 * dt) } } else { want.min(now.v + PULL * dt) };
                now.back = (now.back + (v.speed - now.v) * dt).max(0.0);
                if for_walker && now.v < 0.3 {
                    now.waited += dt;
                    if now.waited > HORN_AFTER + now.horn * 5.0 { now.horn += 1.0; horns.extend(vehicles.iter().position(|o| std::ptr::eq(o, *v))); }
                } else if now.v > 1.0 { now.waited = 0.0; now.horn = 0.0; }
                if now.back <= 0.0 && now.v >= v.speed - 0.01 { self.0.remove(i); }
            }
        }
        // Out of view it makes up its time too, so it is never suddenly somewhere else when it is seen again.
        self.0.retain_mut(|h| {
            if vehicles.iter().any(|v| v.id == h.id) { return true; }
            h.v = 0.0; h.waited = 0.0; h.back -= PULL * dt;
            h.back > 0.0
        });
        horns
    }
}
