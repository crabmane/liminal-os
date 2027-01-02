//! atlas.gd: the twelve districts, the services between them and how to ride from one to another.
use crate::{gd, gd::text};
use liminal_base::Value;

pub struct Atlas { pub data: Value }
impl Default for Atlas { fn default() -> Self { Self::new() } }
type Stop = (usize, String, usize, Vec<String>);
impl Atlas {
    pub fn new() -> Self { Self { data: gd::parse(include_str!("data/atlas.json")).expect("the bundled atlas") } }
    pub fn district(&self, id: &str) -> Option<&Value> { self.data["districts"].as_array()?.iter().find(|d| d["id"] == id) }
    fn lines(&self) -> Vec<(Vec<&str>, bool)> {
        self.data["services"].as_array().into_iter().flatten().map(|s| (s["stops"].as_array().into_iter().flatten().filter_map(Value::as_str).collect(), s["loop"] == true)).collect()
    }
    /// The stops from one district to another, both ends included: fewest stops first, then fewest
    /// changes. Which of several equal ways it is depends on the engine's own sort.
    pub fn ride(&self, from: &str, to: &str) -> Vec<String> {
        if from == to || self.district(from).is_none() || self.district(to).is_none() { return vec![]; }
        let lines = self.lines();
        let mut queue: Vec<Stop> = vec![];
        let mut best: Vec<(String, usize, usize)> = vec![];
        for (i, (stops, _)) in lines.iter().enumerate() { if stops.contains(&from) { queue.push((0, from.into(), i, vec![from.into()])); best.push((from.into(), i, 0)); } }
        let enqueue = |queue: &mut Vec<Stop>, best: &mut Vec<(String, usize, usize)>, cost: usize, stop: &str, line: usize, path: Vec<String>| {
            match best.iter_mut().find(|(s, l, _)| s == stop && *l == line) {
                Some(b) if cost < b.2 => b.2 = cost,
                Some(_) => return,
                None => best.push((stop.into(), line, cost)),
            }
            queue.push((cost, stop.into(), line, path));
        };
        while !queue.is_empty() {
            gd::sort(&mut queue, |a, b| a.0 < b.0);
            let (cost, stop, line, path) = queue.remove(0);
            if best.iter().any(|(s, l, c)| *s == stop && *l == line && *c != cost) { continue; }
            if stop == to { return path; }
            let (stops, ring) = &lines[line];
            let at = stops.iter().position(|s| *s == stop).map_or(-1, |i| i as i64);
            for step in [-1, 1] {
                let n = stops.len() as i64;
                let next = if *ring { (at + step).rem_euclid(n) } else { at + step };
                if (0..n).contains(&next) {
                    let there = stops[next as usize];
                    enqueue(&mut queue, &mut best, cost + 100, there, line, path.iter().cloned().chain([there.to_owned()]).collect());
                }
            }
            for (other, (stops, _)) in lines.iter().enumerate() { if other != line && stops.contains(&stop.as_str()) { enqueue(&mut queue, &mut best, cost + 1, &stop, other, path.clone()); } }
        }
        vec![]
    }
    pub fn short(&self, id: &str) -> &str { self.district(id).map_or("", |d| text(d, "short")) }
}
/// The light of an hour of the day.
pub fn phase(hour: i64) -> &'static str { match hour { ..6 | 20.. => "Night", 6 => "Dawn", 7..18 => "Day", _ => "Dusk" } }
