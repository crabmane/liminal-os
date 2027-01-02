//! The arithmetic of the original where Rust's own differs from it.

/// `Math.hypot` as V8 computes it: scaled by the largest part and summed with a correction.
pub fn hypot(parts: &[f64]) -> f64 {
    let max = parts.iter().fold(0.0f64, |m, v| m.max(v.abs()));
    if max == 0.0 { return 0.0; }
    let (mut sum, mut lost) = (0.0, 0.0);
    for v in parts {
        let n = v.abs() / max;
        let term = n * n - lost;
        let next = sum + term;
        lost = (next - sum) - term;
        sum = next;
    }
    sum.sqrt() * max
}
/// `Math.sign`, which is 0 at 0.
pub fn sign(v: f64) -> f64 { if v == 0.0 { 0.0 } else { v.signum() } }
/// `Math.round`.
pub fn round(v: f64) -> f64 { let f = v.floor(); if v - f >= 0.5 { f + 1.0 } else { f } }
pub fn lerp(a: f64, b: f64, t: f64) -> f64 { a + (b - a) * t }
pub fn steps(from: f64, below: f64, by: f64) -> impl Iterator<Item = f64> { std::iter::successors(Some(from), move |v| Some(v + by)).take_while(move |v| *v < below) }
pub fn upto(from: f64, below: f64) -> impl Iterator<Item = f64> { steps(from, below, 1.0) }
