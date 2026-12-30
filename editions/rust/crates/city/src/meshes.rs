//! The four unit solids everything in the city is made of (src/core/city/meshes.mjs). x and z run from
//! -0.5 to 0.5 and y from 0 to 1; nine numbers a triangle, counter-clockwise seen from outside.
use liminal_base::js::round;
use std::f64::consts::PI;

pub const MESH_IDS: [&str; 4] = ["box", "wedge", "cyl", "cone"];
type P = [f64; 3];
const X: f64 = 0.5;
fn quad(out: &mut Vec<f64>, a: P, b: P, c: P, d: P) { for p in [a, b, c, a, c, d] { out.extend(p); } }
fn cube() -> Vec<f64> {
    let mut v = Vec::new();
    quad(&mut v, [-X, 0., X], [X, 0., X], [X, 1., X], [-X, 1., X]); quad(&mut v, [X, 0., -X], [-X, 0., -X], [-X, 1., -X], [X, 1., -X]);
    quad(&mut v, [X, 0., X], [X, 0., -X], [X, 1., -X], [X, 1., X]); quad(&mut v, [-X, 0., -X], [-X, 0., X], [-X, 1., X], [-X, 1., -X]);
    quad(&mut v, [-X, 1., X], [X, 1., X], [X, 1., -X], [-X, 1., -X]); quad(&mut v, [-X, 0., -X], [X, 0., -X], [X, 0., X], [-X, 0., X]);
    v
}
/// A gable roof: the ridge runs along x.
fn wedge() -> Vec<f64> {
    let mut v = Vec::new();
    quad(&mut v, [-X, 0., X], [X, 0., X], [X, 1., 0.], [-X, 1., 0.]); quad(&mut v, [X, 0., -X], [-X, 0., -X], [-X, 1., 0.], [X, 1., 0.]);
    for p in [[X, 0., X], [X, 0., -X], [X, 1., 0.], [-X, 0., -X], [-X, 0., X], [-X, 1., 0.]] { v.extend(p); }
    quad(&mut v, [-X, 0., -X], [X, 0., -X], [X, 0., X], [-X, 0., X]);
    v
}
/// An n-sided ring, clockwise seen from above. Rounding to a millionth keeps every computer's sine out of it.
fn ring(n: usize) -> Vec<(f64, f64)> { (0..n).map(|i| { let a = -(i as f64) / n as f64 * PI * 2.0; (round(a.cos() * 5e5) / 1e6, round(a.sin() * 5e5) / 1e6) }).collect() }
fn sides(n: usize, mut each: impl FnMut((f64, f64), (f64, f64))) { let r = ring(n); for i in 0..n { each(r[i], r[(i + 1) % n]); } }
fn cylinder() -> Vec<f64> {
    let mut v = Vec::new();
    sides(8, |(ax, az), (bx, bz)| {
        quad(&mut v, [ax, 0., az], [bx, 0., bz], [bx, 1., bz], [ax, 1., az]);
        for p in [[0., 1., 0.], [ax, 1., az], [bx, 1., bz], [0., 0., 0.], [bx, 0., bz], [ax, 0., az]] { v.extend(p); }
    });
    v
}
fn cone() -> Vec<f64> {
    let mut v = Vec::new();
    sides(6, |(ax, az), (bx, bz)| for p in [[ax, 0., az], [bx, 0., bz], [0., 1., 0.], [0., 0., 0.], [bx, 0., bz], [ax, 0., az]] { v.extend(p); });
    v
}
/// The triangles of a unit solid by its number in MESH_IDS.
pub fn unit_mesh(id: usize) -> Vec<f64> { match id { 0 => cube(), 1 => wedge(), 2 => cylinder(), _ => cone() } }
pub fn mesh_id(name: &str) -> usize { MESH_IDS.iter().position(|m| *m == name).unwrap_or(0) }
