//! The city's tables as the original has them (data.json, generated), and short ways to read them.
use serde_json::{Map, Value};
use std::sync::OnceLock;

/// One table by name. The file is part of the program, so a missing one is a build mistake.
pub fn table(name: &str) -> &'static Value {
    static DATA: OnceLock<Value> = OnceLock::new();
    &DATA.get_or_init(|| serde_json::from_str(include_str!("data.json")).expect("data.json is valid"))[name]
}
pub fn map(name: &str) -> &'static Map<String, Value> { table(name).as_object().expect("a table by id") }
pub fn rows(name: &str) -> &'static [Value] { table(name).as_array().expect("a list") }
/// The names in a list of names.
pub fn names(name: &str) -> impl Iterator<Item = &'static str> { rows(name).iter().filter_map(Value::as_str) }
pub(crate) fn text(v: &'static Value) -> &'static str { v.as_str().unwrap_or("") }
pub(crate) fn whole(v: &Value) -> i64 { v.as_i64().unwrap_or(0) }
pub(crate) fn real(v: &Value) -> f64 { v.as_f64().unwrap_or(0.0) }
pub(crate) fn reals<const N: usize>(v: &Value) -> [f64; N] { std::array::from_fn(|i| real(&v[i])) }
pub(crate) fn yes(v: &Value) -> bool { v.as_bool().unwrap_or(false) }
/// What JavaScript takes for true.
pub(crate) fn truthy(v: &Value) -> bool {
    match v { Value::Null => false, Value::Bool(b) => *b, Value::Number(n) => n.as_f64() != Some(0.0), Value::String(s) => !s.is_empty(), _ => true }
}
/// A number to two decimals, `Math.round(v * 100) / 100`.
pub(crate) fn q(v: f64) -> f64 { liminal_base::js::round(v * 100.0) / 100.0 }
/// `Math.hypot` as V8 works it out, a compensated sum over the largest part, so a distance is the
/// same to the last bit on every computer.
pub(crate) fn hypot(parts: &[f64]) -> f64 {
    let max = parts.iter().fold(0.0f64, |m, v| m.max(v.abs()));
    if max == 0.0 { return 0.0; }
    let (mut sum, mut lost) = (0.0, 0.0);
    for v in parts { let n = v.abs() / max; let term = n * n - lost; let next = sum + term; lost = (next - sum) - term; sum = next; }
    sum.sqrt() * max
}
