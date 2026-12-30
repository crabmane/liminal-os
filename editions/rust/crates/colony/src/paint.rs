use crate::data::{district, Point};
use crate::js::hypot;
fn edge(a: &str, b: &str) -> [Point; 2] { [a, b].map(|id| district(id).map_or([0.0; 2], |d| d.at)) }
fn beside([p, q]: [Point; 2], off: f64) -> [Point; 2] {
    let (dx, dy) = (q[0] - p[0], q[1] - p[1]);
    let n = hypot(&[dx, dy]);
    let (ox, oy) = (-dy / n * off, dx / n * off);
    [[p[0] + ox, p[1] + oy], [q[0] + ox, q[1] + oy]]
}
fn lerp(a: Point, b: Point, t: f64) -> Point { [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] }
fn n1(n: f64) -> f64 { crate::js::round(n * 10.0) / 10.0 }
/// Where the case's one mark stands, beside the 08-12 link.
pub fn case_at() -> Point { let [a, b] = beside(edge("botanical", "hypernet"), -13.0); lerp(a, b, 0.5).map(n1) }
