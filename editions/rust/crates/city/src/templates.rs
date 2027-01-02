//! Ready-made things to build with: building templates and example layouts (src/core/city/templates.mjs).
use crate::{data::{self, text, whole}, schema::{valid_layout, Layout}};
use std::sync::OnceLock;

/// A starting point: a type, a look and a footprint. The owner names it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Starter { pub id: &'static str, pub label: &'static str, pub kind: &'static str, pub style: &'static str, pub floors: i64, pub w: i64, pub d: i64 }
pub fn templates() -> impl Iterator<Item = Starter> {
    data::rows("templates").iter().map(|t| Starter { id: text(&t["id"]), label: text(&t["label"]), kind: text(&t["type"]), style: text(&t["style"]), floors: whole(&t["floors"]), w: whole(&t["w"]), d: whole(&t["d"]) })
}
pub fn template_of(id: &str) -> Option<Starter> { templates().find(|t| t.id == id) }
/// An arranged city to look at. It passes the same contract as anything an owner makes.
#[derive(Clone, Debug, PartialEq)]
pub struct Example { pub id: &'static str, pub about: &'static str, pub layout: Layout }
pub fn examples() -> &'static [Example] {
    static ALL: OnceLock<Vec<Example>> = OnceLock::new();
    ALL.get_or_init(|| data::rows("examples").iter().filter_map(|e| Some(Example { id: text(&e["id"]), about: text(&e["about"]), layout: valid_layout(&e["layout"]).ok()? })).collect())
}
pub fn example_of(id: &str) -> Option<&'static Example> { examples().iter().find(|e| e.id == id) }
