//! world_registry.gd: the eight built-in worlds and the lines between them (data/world_registry.json).
//! Every line starts or ends at ETERNAL TRANSIT.
use crate::{exact_text::is_number, gd, gd::text};
use liminal_base::{Map, Value};

pub const IDS: [&str; 8] = ["mall", "eternal-transit", "somnia", "afterhours", "dead-signal", "crossroads", "abyssal", "poolnet"];
const FIELDS: [&str; 4] = ["id", "name", "description", "accent"];
const HUB: &str = "eternal-transit";

pub struct Registry { pub valid: bool, pub error: String, rows: Map<String, Value>, graph: Vec<(String, Vec<String>)> }
impl Default for Registry { fn default() -> Self { Self::new() } }
impl Registry {
    pub fn new() -> Self {
        let mut r = Self { valid: false, error: String::new(), rows: Map::new(), graph: vec![] };
        r.load_manifest(&gd::parse(include_str!("data/world_registry.json")).unwrap_or_default());
        r
    }
    pub fn load_manifest(&mut self, data: &Value) -> bool {
        let read = checked(data);
        self.valid = read.is_some();
        self.error = if self.valid { "" } else { "Invalid built-in world directory." }.into();
        (self.rows, self.graph) = read.unwrap_or_default();
        self.valid
    }
    pub fn worlds(&self) -> Vec<Value> { IDS.iter().filter_map(|id| self.world(id).cloned()).collect() }
    pub fn world(&self, id: &str) -> Option<&Value> { self.rows.get(id) }
    pub fn connections(&self, id: &str) -> &[String] { self.graph.iter().find(|(w, _)| w == id).map_or(&[], |(_, l)| l) }
    pub fn can_travel(&self, from: &str, to: &str) -> bool { self.connections(from).iter().any(|w| w == to) }
    /// The worlds on the way, both ends included; empty when there is none.
    pub fn route(&self, from: &str, to: &str) -> Vec<String> {
        if self.world(from).is_none() || self.world(to).is_none() { return vec![]; }
        let mut seen = vec![(from.to_owned(), usize::MAX)];
        let mut at = 0;
        while at < seen.len() {
            if seen[at].0 == to {
                let mut way = vec![];
                while at != usize::MAX { way.push(seen[at].0.clone()); at = seen[at].1; }
                way.reverse();
                return way;
            }
            for next in self.connections(&seen[at].0) { if !seen.iter().any(|(w, _)| w == next) { seen.push((next.clone(), at)); } }
            at += 1;
        }
        vec![]
    }
}
type Read = (Map<String, Value>, Vec<(String, Vec<String>)>);
fn checked(data: &Value) -> Option<Read> {
    let fields = data.as_object()?;
    let (worlds, links) = (fields.get("worlds")?.as_array()?, fields.get("links")?.as_array()?);
    if fields.len() != 3 || !is_number(fields.get("version"), 1) || worlds.len() != IDS.len() || links.len() != IDS.len() - 1 { return None; }
    let (mut rows, mut graph) = Read::default();
    for row in worlds {
        if row.as_object()?.len() != FIELDS.len() || FIELDS.iter().any(|f| gd::strip(text(row, f)).is_empty()) { return None; }
        let (id, accent) = (text(row, "id"), text(row, "accent"));
        if !IDS.contains(&id) || rows.contains_key(id) || gd::len(text(row, "name")) > 64 || gd::len(text(row, "description")) > 240 { return None; }
        if accent.len() != 7 || !accent.starts_with('#') || !accent[1..].bytes().all(|b| b.is_ascii_hexdigit()) { return None; }
        rows.insert(id.into(), row.clone());
        graph.push((id.to_owned(), vec![]));
    }
    for edge in links {
        let [a, b] = edge.as_array()?.as_slice() else { return None };
        let (a, b) = (a.as_str()?, b.as_str()?);
        let place = |w: &str| graph.iter().position(|(id, _)| id == w);
        let (i, j) = (place(a)?, place(b)?);
        if a == b || graph[i].1.iter().any(|w| w == b) || a != HUB && b != HUB { return None; }
        graph[i].1.push(b.into());
        graph[j].1.push(a.into());
    }
    (graph.iter().find(|(id, _)| id == HUB)?.1.len() == IDS.len() - 1).then_some((rows, graph))
}
