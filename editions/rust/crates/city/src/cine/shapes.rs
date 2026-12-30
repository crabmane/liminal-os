//! The Cinematic look's shapes (cine/meshes.mjs): the city's four plain solids with normals to be lit
//! by, a box with its edges taken off, and finer shapes for what is seen closest: trees, grass,
//! vehicles, lamps and people. All are made here from numbers; none is read from a file. A shape fills
//! the same unit box as the solids and is sized by its instance. A corner is ten numbers: place, tint,
//! normal. The tint's fourth number says how the first three are read (`solid` in cine.wgsl).
use super::{materials::Mat, unit};
use crate::meshes::unit_mesh;
use libm::{cbrt, cos, pow, sin, sqrt};
use std::f64::consts::PI;

pub const CORNER: usize = 10;
type P = [f64; 3];
type Tint = [f64; 4];
type Out = Vec<f64>;
/// The instance's own colour and material.
const OWN: Tint = [1.0, 1.0, 1.0, -1.0];
/// A fixed colour and material for a shape's own detail.
const fn fixed(r: f64, g: f64, b: f64, m: Mat) -> Tint { [r, g, b, m as u8 as f64] }
fn sub(a: P, b: P) -> P { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
fn cross(a: P, b: P) -> P { [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }
fn dot(a: P, b: P) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn corner(out: &mut Out, p: P, t: Tint, n: P) { out.extend(p); out.extend(t); out.extend(n); }
fn tri(out: &mut Out, p: [P; 3], n: [P; 3], t: Tint) { for i in 0..3 { corner(out, p[i], t, n[i]); } }
fn quad(out: &mut Out, [a, b, c, d]: [P; 4], [na, nb, nc, nd]: [P; 4], t: Tint) { tri(out, [a, b, c], [na, nb, nc], t); tri(out, [a, c, d], [na, nc, nd], t); }
fn flat(out: &mut Out, p: [P; 4], t: Tint) { let n = unit(cross(sub(p[1], p[0]), sub(p[2], p[0]))); quad(out, p, [n; 4], t); }
/// The angles of both edges of each of `n` sides.
fn around(n: usize) -> impl Iterator<Item = (f64, f64)> { (0..n).map(move |s| (s as f64 / n as f64 * PI * 2.0, (s + 1) as f64 / n as f64 * PI * 2.0)) }

/// A plain solid of the kit with a flat normal on every face.
fn plain(list: &[f64]) -> Out {
    let mut out = Vec::new();
    for t in list.chunks_exact(9) { let [a, b, c] = [0, 3, 6].map(|i| [t[i], t[i + 1], t[i + 2]]); let n = unit(cross(sub(b, a), sub(c, a))); tri(&mut out, [a, b, c], [n; 3], OWN); }
    out
}
/// A surface turned about the upright axis: `profile` is [radius, height] from the bottom up.
fn lathe(out: &mut Out, profile: &[[f64; 2]], sides: usize, t: Tint, at: P) {
    let last = profile.len() - 1;
    let nr: Vec<P> = (0..=last).map(|i| { let (a, b) = (profile[i.saturating_sub(1)], profile[(i + 1).min(last)]); unit([b[1] - a[1], -(b[0] - a[0]), 0.0]) }).collect();
    let p = |i: usize, x: f64| [at[0] + profile[i][0] * cos(x), at[1] + profile[i][1], at[2] - profile[i][0] * sin(x)];
    let n = |i: usize, x: f64| unit([nr[i][0] * cos(x), nr[i][1], -nr[i][0] * sin(x)]);
    for (a, b) in around(sides) { for i in 0..last { quad(out, [p(i, a), p(i, b), p(i + 1, b), p(i + 1, a)], [n(i, a), n(i, b), n(i + 1, b), n(i + 1, a)], t); } }
}
/// A round column with flat ends and a smooth side.
fn column(sides: usize) -> Out {
    let (mut out, up, down) = (Vec::new(), [0.0, 1.0, 0.0], [0.0, -1.0, 0.0]);
    let p = |a: f64, y: f64| [0.5 * cos(a), y, -0.5 * sin(a)];
    for (a, b) in around(sides) {
        let (na, nb) = ([cos(a), 0.0, -sin(a)], [cos(b), 0.0, -sin(b)]);
        quad(&mut out, [p(a, 0.0), p(b, 0.0), p(b, 1.0), p(a, 1.0)], [na, nb, nb, na], OWN);
        tri(&mut out, [up, p(a, 1.0), p(b, 1.0)], [up; 3], OWN); tri(&mut out, [[0.0; 3], p(b, 0.0), p(a, 0.0)], [down; 3], OWN);
    }
    out
}
fn spire(sides: usize) -> Out {
    let mut out = Vec::new();
    let (p, n) = (|x: f64| [0.5 * cos(x), 0.0, -0.5 * sin(x)], |x: f64| unit([cos(x), 0.5, -sin(x)]));
    for (a, b) in around(sides) { tri(&mut out, [p(a), p(b), [0.0, 1.0, 0.0]], [n(a), n(b), n((a + b) / 2.0)], OWN); tri(&mut out, [[0.0; 3], p(b), p(a)], [[0.0, -1.0, 0.0]; 3], OWN); }
    out
}
/// A box whose edges are taken off by a few centimetres and shaded round. The corner's tint says along
/// which axes the shader draws it in, so the edge is the same width on a box of any size.
fn bevelled() -> Out {
    type C = (P, Tint, P);
    let mut out = Vec::new();
    let at = |s: P, k: usize| -> C { let mut t = [1.0, 1.0, 1.0, -2.0]; t[k] = 0.0; let mut n = [0.0; 3]; n[k] = s[k]; ([s[0] * 0.5, s[1] * 0.5 + 0.5, s[2] * 0.5], t, n) };
    let sign = |v: f64| if v == 0.0 { 0.0 } else { v.signum() };
    let mut put = |c: [C; 3]| {
        let e = c.map(|v| -> P { std::array::from_fn(|i| v.0[i] - sign(v.0[i] - if i == 1 { 0.5 } else { 0.0 }) * v.1[i] * 0.05) });
        let m = c.iter().fold([0.0; 3], |a, v| [a[0] + v.2[0], a[1] + v.2[1], a[2] + v.2[2]]);
        let order = if dot(cross(sub(e[1], e[0]), sub(e[2], e[0])), m) >= 0.0 { [0, 1, 2] } else { [0, 2, 1] };
        for i in order { corner(&mut out, c[i].0, c[i].1, c[i].2); }
    };
    let spot = |k: usize, along: f64, a: f64, b: f64| -> P { let mut q = [0.0; 3]; q[k] = along; q[(k + 1) % 3] = a; q[(k + 2) % 3] = b; q };
    const ENDS: [f64; 2] = [-1.0, 1.0];
    for k in 0..3 { for s in ENDS { let c = [(-1.0, -1.0), (1.0, -1.0), (1.0, 1.0), (-1.0, 1.0)].map(|(a, b)| at(spot(k, s, a, b), k)); put([c[0], c[1], c[2]]); put([c[0], c[2], c[3]]); } }
    for k in 0..3 { for a in ENDS { for b in ENDS { let (u, v, s) = ((k + 1) % 3, (k + 2) % 3, |e| spot(k, e, a, b)); let c = [at(s(-1.0), u), at(s(1.0), u), at(s(1.0), v), at(s(-1.0), v)]; put([c[0], c[1], c[2]]); put([c[0], c[2], c[3]]); } } }
    for x in ENDS { for y in ENDS { for z in ENDS { put([0, 1, 2].map(|k| at([x, y, z], k))); } } }
    out
}
/// A mesh made in metres, brought into the unit box of the size it was made at.
fn fit(mut list: Out, [w, h, d]: P) -> Out {
    for c in list.chunks_exact_mut(CORNER) { c[0] /= w; c[1] /= h; c[2] /= d; let n = unit([c[7] * w, c[8] * h, c[9] * d]); c[7..10].copy_from_slice(&n); }
    list
}
/// Even numbers from 0 to 1 that follow from a seed.
struct Dice(u32);
impl Dice { fn roll(&mut self) -> f64 { let s = self.0; self.0 = (s ^ (s >> 15)).wrapping_mul(2_246_822_519).wrapping_add(3_266_489_917); f64::from(self.0 ^ (self.0 >> 13)) / 4_294_967_296.0 } }

/// A limb of wood from a to b, thinner at the end.
fn stick(out: &mut Out, a: P, b: P, (ra, rb): (f64, f64), sides: usize, t: Tint) {
    let d = unit(sub(b, a));
    let u = unit(cross(if d[1].abs() < 0.9 { [0.0, 1.0, 0.0] } else { [1.0, 0.0, 0.0] }, d));
    let v = cross(d, u);
    let p = |c: P, r: f64, x: f64| -> P { std::array::from_fn(|i| c[i] + r * (u[i] * cos(x) + v[i] * sin(x))) };
    let n = |x: f64| -> P { std::array::from_fn(|i| u[i] * cos(x) + v[i] * sin(x)) };
    for (x, y) in around(sides) { quad(out, [p(a, ra, x), p(a, ra, y), p(b, rb, y), p(b, rb, x)], [n(x), n(y), n(y), n(x)], t); }
}
/// A card with a spray of leaves on it, facing roughly out of the crown. Its normals are the crown's,
/// so the tree is lit as one round thing and not as a heap of cards.
fn card(out: &mut Out, c: P, outward: P, size: f64, r: &mut Dice, shade: f64) {
    let f = unit([outward[0] + (r.roll() - 0.5) * 1.5, outward[1] + (r.roll() - 0.5) * 1.5, outward[2] + (r.roll() - 0.5) * 1.5]);
    let u0 = unit(cross(f, if f[1].abs() < 0.9 { [0.0, 1.0, 0.0] } else { [1.0, 0.0, 0.0] }));
    let v0 = cross(f, u0);
    let a = r.roll() * PI * 2.0;
    let u: P = std::array::from_fn(|i| u0[i] * cos(a) + v0[i] * sin(a));
    let v: P = std::array::from_fn(|i| v0[i] * cos(a) - u0[i] * sin(a));
    let q = [(-1.0, -1.0), (1.0, -1.0), (1.0, 1.0), (-1.0, 1.0)].map(|(x, y)| -> (P, Tint) { (std::array::from_fn(|i| c[i] + (u[i] * x + v[i] * y) * size), [x * 0.5 + 0.5, y * 0.5 + 0.5, shade, 100.0]) });
    for k in [0, 1, 2, 0, 2, 3] { corner(out, q[k].0, q[k].1, outward); }
}
/// A broad tree: a trunk that forks, and a crown of leafy clumps. Made 5.2 m wide and 9.4 m tall.
fn broad_tree(seed: u32, cards: usize, clumps: usize) -> Out {
    let (mut out, mut r, bark) = (Vec::new(), Dice(seed), fixed(0.30, 0.24, 0.19, Mat::Bark));
    let fork = 2.7 + r.roll() * 0.5;
    lathe(&mut out, &[[0.40, 0.0], [0.27, 0.35], [0.21, 1.2], [0.18, fork]], 9, bark, [0.0; 3]);
    let heads: Vec<[f64; 4]> = (0..clumps).map(|i| {
        let a = i as f64 * 2.399 + r.roll() * 0.7;
        let k = i as f64 / (clumps - 1) as f64;
        let y = 3.6 + k * 4.4 + (r.roll() - 0.5) * 0.5;
        let reach = (if i == clumps - 1 { 0.15 } else { 1.35 * sin(PI * (0.22 + 0.62 * k)) + 0.25 }) * (0.85 + r.roll() * 0.35);
        [cos(a) * reach, y, sin(a) * reach, 0.95 + r.roll() * 0.45]
    }).collect();
    for h in &heads { let m = [h[0] * 0.35, fork + (h[1] - fork) * 0.45, h[2] * 0.35]; stick(&mut out, [0.0, fork - 0.15, 0.0], m, (0.12, 0.07), 5, bark); stick(&mut out, m, [h[0], h[1], h[2]], (0.07, 0.02), 4, bark); }
    for i in 0..cards {
        let h = heads[i % heads.len()];
        let u = r.roll() * 2.0 - 1.0;
        let a = r.roll() * PI * 2.0;
        let s = sqrt(1.0 - u * u);
        let d = [s * cos(a), u, s * sin(a)];
        let k = 0.55 + 0.45 * cbrt(r.roll());
        let c = [h[0] + d[0] * h[3] * k, h[1] + d[1] * h[3] * k * 0.82, h[2] + d[2] * h[3] * k];
        let n = unit([c[0] * 0.55 + d[0] * 0.8, (c[1] - 5.6) * 0.5 + d[1] * 0.9 + 0.25, c[2] * 0.55 + d[2] * 0.8]);
        let deep = (crate::data::hypot(&[c[0], (c[1] - 5.8) * 0.7, c[2]]) / 2.3).min(1.0);
        // The size is rolled first and the shade next, before the card rolls its own turn.
        let size = 0.42 + r.roll() * 0.22;
        let shade = (0.42 + 0.62 * deep) * (0.85 + r.roll() * 0.3);
        card(&mut out, c, n, size, &mut r, shade);
    }
    fit(out, [5.2, 9.4, 5.2])
}
/// A clipped hedge or a planter's green: leaf cards over a box of green.
fn bush(cards: usize) -> Out {
    let (mut out, mut r) = (Vec::new(), Dice(77));
    for i in 0..cards {
        let f = i % 5;
        let (a, b) = (r.roll() - 0.5, r.roll() - 0.5);
        let n: P = [[1.0, 0.0, 0.0], [-1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0], [0.0, 0.0, -1.0]][f];
        let c = match f { 0 | 1 => [n[0] * 0.47, b + 0.5, a], 2 => [a, 0.96, b], _ => [a, b + 0.5, n[2] * 0.47] };
        card(&mut out, c, unit([n[0] + a * 0.7, n[1] + 0.35, n[2] + b * 0.7]), 0.13, &mut r, 0.55 + 0.5 * c[1]);
    }
    out
}
/// Blades of grass: a square metre or so of them, each a bent strip.
fn turf(blades: usize) -> Out {
    let (mut out, mut r) = (Vec::new(), Dice(5));
    for _ in 0..blades {
        let (x, z, a) = (r.roll() - 0.5, r.roll() - 0.5, r.roll() * PI * 2.0);
        let (w, h, lean) = (0.006 + r.roll() * 0.006, 0.45 + r.roll() * 0.55, 0.05 + r.roll() * 0.12);
        let (dx, dz, tone) = (cos(a), sin(a), 0.7 + r.roll() * 0.6);
        let n = unit([-dz * 0.35 + (r.roll() - 0.5) * 0.4, 1.0, dx * 0.35 + (r.roll() - 0.5) * 0.4]);
        let mut v = |y: f64, s: f64| { let b = lean * y * y; corner(&mut out, [x - dz * b + dx * w * s * (1.0 - y * 0.75), y * h, z + dx * b + dz * w * s * (1.0 - y * 0.75)], [s, y, tone, 101.0], n); };
        for (y0, y1) in [(0.0, 0.5), (0.5, 0.85)] { v(y0, -1.0); v(y0, 1.0); v(y1, 1.0); v(y0, -1.0); v(y1, 1.0); v(y1, -1.0); }
        v(0.85, -1.0); v(0.85, 1.0); v(1.0, 0.0);
    }
    out
}

// ---- vehicles -----------------------------------------------------------------------------------------
/// Skins a row of cross-sections with a smooth surface. Each is its place along the vehicle and the
/// points [x, y] of the right half from the bottom to the middle of the top; the left half mirrors it.
fn hull(out: &mut Out, sections: &[(f64, Vec<[f64; 2]>)], t: impl Fn(i64, i64) -> Tint, crease: f64) {
    let full: Vec<Vec<P>> = sections.iter().map(|(z, half)| half.iter().map(|p| [p[0], p[1], *z]).chain(half.iter().rev().map(|p| [-p[0], p[1], *z])).collect()).collect();
    let m = full[0].len();
    let mut faces = Vec::new();
    let mut normals: Vec<Vec<P>> = vec![Vec::new(); full.len() * m];
    for i in 0..full.len() - 1 { for j in 0..m - 1 {
        let g = cross(sub(full[i][j + 1], full[i + 1][j]), sub(full[i + 1][j + 1], full[i][j]));
        if crate::data::hypot(&g) < 1e-9 { continue; }
        faces.push(([(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)], unit(g)));
    } }
    for (at, n) in &faces { for (i, j) in at { normals[i * m + j].push(*n); } }
    let soft = |(i, j): (usize, usize), n: P| { let mut s = [0.0; 3]; for v in &normals[i * m + j] { if dot(*v, n) > crease { for k in 0..3 { s[k] += v[k]; } } } unit(s) };
    for (at, n) in &faces { quad(out, at.map(|(i, j)| full[i][j]), at.map(|k| soft(k, *n)), t(at[0].0 as i64, at[0].1 as i64)); }
    for (e, s) in [(0, -1.0), (full.len() - 1, 1.0)] {
        let ring = &full[e];
        let (n, mid) = ([0.0, 0.0, s], [0.0, ring.iter().fold(0.0, |v, p| v + p[1]) / m as f64, ring[0][2]]);
        for j in 0..m { let (a, b) = (ring[j], ring[(j + 1) % m]); tri(out, if s < 0.0 { [mid, b, a] } else { [mid, a, b] }, [n; 3], t(if s < 0.0 { 0 } else { e as i64 - 1 }, -1)); }
    }
}
fn wheel(out: &mut Out, [x, y, z]: P, big: f64, w: f64) {
    let side = x.signum();
    let (tyre, metal, dark) = (fixed(0.02, 0.02, 0.022, Mat::Rubber), fixed(0.62, 0.63, 0.65, Mat::Chrome), fixed(0.03, 0.03, 0.035, Mat::Iron));
    let p = |r: f64, a: f64, o: f64| [x + o * side, y + r * sin(a), z + r * cos(a)];
    let sx = [side, 0.0, 0.0];
    let half = w / 2.0;
    for (s, (a, b)) in around(20).enumerate() {
        let (na, nb) = ([0.0, sin(a), cos(a)], [0.0, sin(b), cos(b)]);
        let mut face = |[a, b, c, d]: [P; 4], [na, nb, nc, nd]: [P; 4], t| if side > 0.0 { quad(out, [a, b, c, d], [na, nb, nc, nd], t); } else { quad(out, [d, c, b, a], [nd, nc, nb, na], t); };
        let mix = |v: P| unit([side, v[1] * 0.8, v[2] * 0.8]);
        face([p(big, a, half - 0.03), p(big, b, half - 0.03), p(big, b, -w / 2.0), p(big, a, -w / 2.0)], [na, nb, nb, na], tyre);
        face([p(big * 0.92, a, half), p(big * 0.92, b, half), p(big, b, half - 0.03), p(big, a, half - 0.03)], [sx, sx, mix(nb), mix(na)], tyre);
        face([p(big * 0.66, a, half - 0.005), p(big * 0.66, b, half - 0.005), p(big * 0.92, b, half), p(big * 0.92, a, half)], [sx; 4], tyre);
        let spoke = s % 4 < 2;
        let (i, o) = if spoke { (half - 0.015, half - 0.02) } else { (half - 0.06, half - 0.07) };
        face([p(big * 0.16, a, i), p(big * 0.16, b, i), p(big * 0.66, b, o), p(big * 0.66, a, o)], [sx; 4], if spoke { metal } else { dark });
        face([p(0.0, a, half), p(0.0, b, half), p(big * 0.16, b, half - 0.01), p(big * 0.16, a, half - 0.01)], [sx; 4], metal);
    }
}
/// A small lit or dark plate on the outside of a vehicle.
fn plate(out: &mut Out, [x0, x1, y0, y1]: [f64; 4], z: f64, s: f64, t: Tint) { flat(out, if s > 0.0 { [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]] } else { [[x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z]] }, t); }
fn arch(out: &mut Out, x: f64, z: f64, r: f64) {
    let t = fixed(0.012, 0.012, 0.014, Mat::Iron);
    let p = |v: f64| [x, 0.33 + r * sin(v), z + r * cos(v)];
    for s in 0..14 { let (a, b, c) = (f64::from(s) / 14.0 * PI, f64::from(s + 1) / 14.0 * PI, [x, 0.33, z]); if x > 0.0 { tri(out, [c, p(b), p(a)], [[1.0, 0.0, 0.0]; 3], t); } else { tri(out, [c, p(a), p(b)], [[-1.0, 0.0, 0.0]; 3], t); } }
}
fn car() -> Out {
    const L: f64 = 4.2;
    let mut out = Vec::new();
    let belt = |z: f64| 0.84 + 0.05 * cos((z + 0.3) * 0.9) - if z > 1.2 { (z - 1.2) * 0.16 } else { 0.0 } - if z < -1.6 { (-1.6 - z) * 0.12 } else { 0.0 };
    let wide = |z: f64| 0.90 - 0.10 * pow(z.abs() / 2.1, 5.0);
    let low = |z: f64| 0.20 + if z.abs() > 1.8 { (z.abs() - 1.8) * 0.22 } else { 0.0 };
    let rows: Vec<_> = [-2.1, -2.06, -1.9, -1.6, -1.2, -0.8, -0.3, 0.2, 0.7, 1.1, 1.5, 1.8, 2.0, 2.07, 2.1f64].iter().map(|&z| {
        let end = z.abs() > 2.08;
        let (w, b, l, e) = (wide(z) * if end { 0.93 } else { 1.0 }, belt(z), low(z), if end { 0.07 } else { 0.0 });
        (z, vec![[w * 0.80, l + e], [w * 0.97, l + 0.10 + e], [w, l + 0.26], [w * 0.985, b - 0.17], [w * 0.94, b - 0.05 - e], [w * 0.80, b - e], [w * 0.40, b + 0.035 - e], [0.0, b + 0.045 - e]])
    }).collect();
    hull(&mut out, &rows, |_, _| OWN, 0.72);
    // The cabin: glass all round between slim pillars, and a painted roof.
    let roof = |z: f64| 1.43 - 0.10 * pow((z + 0.35) / 0.9, 2.0);
    let cabin: Vec<_> = [(-1.72, 0.0), (-1.05, 1.0), (-0.35, 1.0), (0.12, 1.0), (0.95, 0.0)].iter().map(|&(z, up)| {
        let b = belt(z) - 0.01;
        let (y, k) = if up > 0.0 { (roof(z), 0.72) } else { (b + 0.012, 0.99) };
        let w = wide(z) * 0.86;
        (z, vec![[w, b], [w * (k + 0.10 * up), b + (y - b) * 0.55], [w * k, y - 0.07 * up], [w * (k - 0.10), y - 0.012 * up], [w * 0.35, y + 0.012 * up], [0.0, y + 0.018 * up]])
    }).collect();
    hull(&mut out, &cabin, |i, j| if (3..=7).contains(&j) && (1..=2).contains(&i) { OWN } else { fixed(0.02, 0.025, 0.03, Mat::Glass) }, 0.6);
    for s in [-1.0, 1.0] { for (z, z2) in [(-1.05, -1.0), (-0.33, -0.27), (0.12, 0.16)] {
        let p = |z: f64, y: f64, o: f64| { let (b, w, r) = (belt(z), wide(z) * 0.86, roof(z)); [s * (w * (1.0 - 0.28 * ((y - b) / (r - b))) + o), y, z] };
        let (a, b, c, d) = (p(z, belt(z), 0.008), p(z2, belt(z2), 0.008), p(z2, roof(z2) - 0.06, 0.02), p(z, roof(z) - 0.06, 0.02));
        flat(&mut out, if s > 0.0 { [b, a, d, c] } else { [a, b, c, d] }, OWN);
    } }
    let chrome = |v: [f64; 3]| fixed(v[0], v[1], v[2], Mat::Chrome);
    for s in [-1.0, 1.0] {
        let right = s > 0.0;
        let (x0, x1) = if right { (0.50, 0.82) } else { (-0.82, -0.50) };
        plate(&mut out, [x0, x1, 0.55, 0.67], 2.112, 1.0, fixed(1.0, 0.96, 0.86, Mat::Lit)); plate(&mut out, [x0, x1, 0.62, 0.74], -2.112, -1.0, fixed(0.95, 0.06, 0.04, Mat::Lit));
        flat(&mut out, if right { [[0.86, 0.86, 0.72], [1.0, 0.86, 0.66], [1.0, 0.98, 0.66], [0.86, 0.98, 0.72]] } else { [[-1.0, 0.86, 0.66], [-0.86, 0.86, 0.72], [-0.86, 0.98, 0.72], [-1.0, 0.98, 0.66]] }, OWN);
        flat(&mut out, if right { [[1.0, 0.86, 0.60], [0.86, 0.86, 0.64], [0.86, 0.98, 0.64], [1.0, 0.98, 0.60]] } else { [[-0.86, 0.86, 0.64], [-1.0, 0.86, 0.60], [-1.0, 0.98, 0.60], [-0.86, 0.98, 0.64]] }, chrome([0.4, 0.42, 0.45]));
        for z in [1.3, -1.3] { arch(&mut out, s * 0.906, z, 0.37); wheel(&mut out, [s * 0.81, 0.32, z], 0.32, 0.22); }
        for z in [0.35, -0.55] { flat(&mut out, if right { [[0.905, 0.70, z], [0.905, 0.70, z - 0.16], [0.905, 0.73, z - 0.16], [0.905, 0.73, z]] } else { [[-0.905, 0.70, z - 0.16], [-0.905, 0.70, z], [-0.905, 0.73, z], [-0.905, 0.73, z - 0.16]] }, chrome([0.5, 0.5, 0.52])); }
    }
    let dark = fixed(0.02, 0.02, 0.022, Mat::Iron);
    plate(&mut out, [-0.46, 0.46, 0.42, 0.60], 2.112, 1.0, fixed(0.015, 0.015, 0.018, Mat::Iron)); plate(&mut out, [-0.62, 0.62, 0.27, 0.36], 2.112, 1.0, dark); plate(&mut out, [-0.26, 0.26, 0.44, 0.55], -2.114, -1.0, fixed(0.72, 0.72, 0.66, Mat::Plain)); plate(&mut out, [-0.7, 0.7, 0.26, 0.36], -2.112, -1.0, dark);
    fit(out, [1.8, 1.5, L])
}
/// A long vehicle with rounded shoulders and a band of glass: a bus, a van, a carriage.
struct Coach { size: P, base: f64, sill: f64, glass: f64, nose: f64, wheels: [f64; 2], r: f64, bars: usize, rails: bool }
impl Coach {
    fn make(self) -> Out {
        let ([wide, h, l], base, sill, glass) = (self.size, self.base, self.sill, self.glass);
        let (mut out, w) = (Vec::new(), wide / 2.0 - 0.01);
        let rows: Vec<_> = [-l / 2.0 + 0.02, -l / 2.0 + 0.10, -l / 2.0 + 0.35, 0.0, l / 2.0 - self.nose, l / 2.0 - self.nose * 0.35, l / 2.0 - 0.02].iter().enumerate().map(|(i, &z)| {
            let e = match i { 0 | 6 => 0.12, 1 | 5 => 0.035, _ => 0.0 };
            let k = w - e;
            (z, vec![[k * 0.9, base + e], [k, base + 0.12 + e], [k, sill], [k, glass], [k, h - 0.28], [k * 0.94, h - 0.10 - e * 0.5], [k * 0.78, h - 0.02 - e], [0.0, h - e]])
        }).collect();
        hull(&mut out, &rows, |_, _| OWN, 0.72);
        let n = liminal_base::js::round((l - 1.2) / 1.5).max(2.0);
        let (z0, step, dark) = (-l / 2.0 + 0.55, (l - 1.1) / n, fixed(0.015, 0.02, 0.025, Mat::Glass));
        for s in [-1.0, 1.0] {
            for i in 0..n as i32 { let i = f64::from(i); let (a, b, x) = (z0 + i * step + 0.05, z0 + (i + 1.0) * step - 0.05, s * (w + 0.006)); flat(&mut out, if s > 0.0 { [[x, sill, b], [x, sill, a], [x, glass, a], [x, glass, b]] } else { [[x, sill, a], [x, sill, b], [x, glass, b], [x, glass, a]] }, dark); }
            for z in self.wheels.into_iter().filter(|z| *z != 0.0) { arch(&mut out, s * (w + 0.004), z, self.r * 1.16); wheel(&mut out, [s * (w - 0.10), self.r, z], self.r, 0.26); }
        }
        plate(&mut out, [-w * 0.88, w * 0.88, sill - 0.12, glass + 0.06], l / 2.0 - 0.005, 1.0, dark); plate(&mut out, [-w * 0.8, w * 0.8, sill, glass], -l / 2.0 + 0.005, -1.0, dark);
        for s in [-1.0, 1.0] {
            let across = |near: f64| if s > 0.0 { (w * near, w * 0.9) } else { (-w * 0.9, -w * near) };
            let ((a, b), (c, d)) = (across(0.55), across(0.62));
            plate(&mut out, [a, b, base + 0.22, base + 0.38], l / 2.0 - 0.004, 1.0, fixed(1.0, 0.96, 0.88, Mat::Lit)); plate(&mut out, [c, d, base + 0.24, base + 0.38], -l / 2.0 + 0.004, -1.0, fixed(0.95, 0.06, 0.04, Mat::Lit));
        }
        plate(&mut out, [-w * 0.5, w * 0.5, h - 0.42, h - 0.20], l / 2.0 - 0.003, 1.0, fixed(1.0, 0.62, 0.16, Mat::Lit));
        if self.rails { for z in [-l * 0.36, l * 0.36] { for s in [-1.0, 1.0] { for o in [-0.7, 0.7] { wheel(&mut out, [s * w * 0.72, 0.36, z + o], 0.36, 0.12); } } } }
        for i in 0..self.bars {
            let z = -l * 0.3 + i as f64 * l * 0.6 / self.bars.saturating_sub(1).max(1) as f64;
            let a = [[-0.6, z - 0.7], [0.6, z - 0.7], [0.6, z + 0.7], [-0.6, z + 0.7]];
            flat(&mut out, [3, 2, 1, 0].map(|k| [a[k][0], h + 0.16, a[k][1]]), fixed(0.55, 0.56, 0.57, Mat::Panel));
            for k in 0..4 { let (p, q) = (a[k], a[(k + 1) % 4]); flat(&mut out, [[q[0], h - 0.03, q[1]], [p[0], h - 0.03, p[1]], [p[0], h + 0.16, p[1]], [q[0], h + 0.16, q[1]]], fixed(0.5, 0.51, 0.52, Mat::Panel)); }
        }
        fit(out, self.size)
    }
}

// ---- street and people ----------------------------------------------------------------------------------
fn streetlamp() -> Out {
    let (mut out, dark, o) = (Vec::new(), fixed(0.045, 0.048, 0.052, Mat::Iron), [0.0; 3]);
    lathe(&mut out, &[[0.20, 0.0], [0.20, 0.06], [0.14, 0.10], [0.12, 0.42], [0.085, 0.50], [0.07, 2.6], [0.055, 4.95], [0.075, 5.0], [0.075, 5.06], [0.05, 5.10]], 12, dark, o); lathe(&mut out, &[[0.05, 5.08], [0.24, 5.13], [0.27, 5.17]], 14, dark, o);
    lathe(&mut out, &[[0.255, 5.17], [0.235, 5.42], [0.0, 5.42]], 14, OWN, o); lathe(&mut out, &[[0.31, 5.42], [0.29, 5.47], [0.14, 5.56], [0.03, 5.58], [0.0, 5.6]], 14, dark, o); lathe(&mut out, &[[0.31, 5.42], [0.0, 5.41]], 14, dark, o);
    fit(out, [0.7, 5.6, 0.7])
}
/// A rounded length of arm or leg, hung from its top: y = 1 is the shoulder or the hip.
fn limb(profile: &[[f64; 2]], sides: usize) -> Out { let mut out = Vec::new(); lathe(&mut out, profile, sides, OWN, [0.0; 3]); out }
/// A soft body of rows of [y, half width, half depth, forward].
fn body(rows: &[[f64; 4]], sides: usize, t: Tint) -> Out {
    let mut out = Vec::new();
    let sign = |v: f64| if v == 0.0 { 0.0 } else { v.signum() };
    let p = |i: usize, a: f64| { let ([y, w, d, f], c, s) = (rows[i], cos(a), sin(a)); [w * sign(c) * pow(c.abs(), 0.72), y, -d * sign(s) * pow(s.abs(), 0.72) + f] };
    let n = |i: usize, a: f64| unit(cross(sub(p(i, a + 0.05), p(i, a - 0.05)), sub(p((i + 1).min(rows.len() - 1), a), p(i.saturating_sub(1), a))));
    for (a, b) in around(sides) { for i in 0..rows.len() - 1 { quad(&mut out, [p(i, a), p(i, b), p(i + 1, b), p(i + 1, a)], [n(i, a), n(i, b), n(i + 1, b), n(i + 1, a)], t); } }
    out
}
fn head() -> Out {
    let mut out = body(&[[0.0, 0.17, 0.17, -0.02], [0.10, 0.20, 0.20, -0.02], [0.16, 0.24, 0.27, -0.04], [0.24, 0.33, 0.38, -0.05], [0.38, 0.40, 0.44, -0.02], [0.55, 0.43, 0.46, 0.0], [0.72, 0.43, 0.47, 0.02], [0.86, 0.38, 0.42, 0.03], [0.95, 0.27, 0.30, 0.03], [1.0, 0.001, 0.001, 0.03]], 16, OWN);
    let ball = |out: &mut Out, at: P, r: f64, t: Tint| lathe(out, &[[0.001, -r], [r * 0.7, -r * 0.7], [r, 0.0], [r * 0.7, r * 0.7], [0.001, r]], 8, t, at);
    for s in [-1.0, 1.0] {
        ball(&mut out, [s * 0.16, 0.52, -0.40], 0.060, fixed(0.92, 0.91, 0.88, Mat::Plain)); ball(&mut out, [s * 0.16, 0.52, -0.435], 0.032, fixed(0.05, 0.04, 0.035, Mat::Plain)); ball(&mut out, [s * 0.43, 0.48, 0.02], 0.075, OWN);
        flat(&mut out, [[s * 0.16 + 0.085, 0.605, -0.468], [s * 0.16 - 0.085, 0.605, -0.468], [s * 0.16 - 0.08, 0.632, -0.462], [s * 0.16 + 0.08, 0.632, -0.462]], fixed(0.10, 0.075, 0.06, Mat::Plain));
    }
    stick(&mut out, [0.0, 0.54, -0.44], [0.0, 0.42, -0.53], (0.035, 0.055), 6, OWN);
    flat(&mut out, [[0.10, 0.285, -0.430], [-0.10, 0.285, -0.430], [-0.10, 0.315, -0.436], [0.10, 0.315, -0.436]], fixed(0.42, 0.20, 0.17, Mat::Skin));
    out
}

/// The shapes in the order the renderer keeps them: the first four are the city's own solids.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Fine { Box, Wedge, Cyl, Cone, Block, TreeA, TreeB, TreeFar, Bush, Turf, Car, Van, Bus, Carriage, Monorail, Streetlamp, Torso, Leg, Arm, Hand, Head, Hair, Round }
pub const SHAPES: usize = 23;
/// Every shape's corners, in that order.
pub fn make_shapes() -> [Vec<f32>; SHAPES] {
    let mut leg = limb(&[[0.001, 0.10], [0.30, 0.10], [0.36, 0.30], [0.33, 0.44], [0.37, 0.52], [0.44, 0.72], [0.48, 0.90], [0.44, 0.98], [0.001, 1.02]], 12);
    leg.extend(body(&[[0.0, 0.46, 0.60, -0.18], [0.045, 0.48, 0.64, -0.20], [0.09, 0.42, 0.46, -0.06], [0.12, 0.34, 0.34, 0.02]], 10, fixed(0.045, 0.04, 0.038, Mat::Leather)));
    let coach = Coach { size: [2.0, 2.4, 5.4], base: 0.3, sill: 1.35, glass: 1.95, nose: 1.0, wheels: [1.75, -1.7], r: 0.36, bars: 0, rails: false };
    let mut round = Vec::new();
    lathe(&mut round, &[[0.001, 0.0], [0.19, 0.04], [0.35, 0.15], [0.46, 0.31], [0.5, 0.5], [0.46, 0.69], [0.35, 0.85], [0.19, 0.96], [0.001, 1.0]], 18, OWN, [0.0; 3]);
    [
        plain(&unit_mesh(0)), plain(&unit_mesh(1)), column(24), spire(18), bevelled(), broad_tree(11, 520, 11), broad_tree(4242, 480, 9), broad_tree(11, 90, 8), bush(150), turf(34), car(), coach.make(),
        Coach { size: [2.64, 3.2, 11.04], base: 0.32, sill: 1.25, glass: 2.45, nose: 0.4, wheels: [3.6, -3.4], r: 0.48, bars: 2, rails: false }.make(),
        Coach { size: [3.06, 3.8, 18.04], base: 0.62, sill: 1.7, glass: 2.8, nose: 0.5, wheels: [0.0; 2], r: 0.45, bars: 3, rails: true }.make(), Coach { size: [2.84, 3.2, 12.04], base: 0.75, sill: 1.6, glass: 2.65, nose: 1.6, wheels: [0.0; 2], r: 0.45, bars: 0, rails: false }.make(),
        streetlamp(),
        body(&[[-0.03, 0.001, 0.001, 0.0], [-0.02, 0.33, 0.38, 0.0], [0.03, 0.355, 0.42, 0.0], [0.10, 0.345, 0.41, 0.0], [0.24, 0.305, 0.36, 0.0], [0.40, 0.30, 0.35, 0.0], [0.58, 0.345, 0.40, -0.02], [0.74, 0.40, 0.42, -0.03], [0.84, 0.435, 0.38, -0.01], [0.895, 0.40, 0.33, 0.0], [0.945, 0.27, 0.26, 0.0], [0.985, 0.155, 0.21, 0.0], [1.02, 0.13, 0.18, 0.0], [1.03, 0.001, 0.001, 0.0]], 20, OWN),
        leg, limb(&[[0.001, 0.10], [0.28, 0.10], [0.33, 0.28], [0.37, 0.46], [0.36, 0.52], [0.43, 0.72], [0.47, 0.84], [0.44, 0.92], [0.33, 0.985], [0.15, 1.02], [0.001, 1.025]], 14),
        limb(&[[0.001, -0.045], [0.17, -0.035], [0.27, 0.0], [0.31, 0.045], [0.25, 0.09], [0.23, 0.13]], 10), head(),
        body(&[[0.36, 0.44, 0.30, 0.20], [0.52, 0.465, 0.36, 0.15], [0.66, 0.475, 0.44, 0.08], [0.78, 0.465, 0.485, 0.03], [0.90, 0.41, 0.45, 0.03], [1.0, 0.29, 0.33, 0.03], [1.055, 0.001, 0.001, 0.03]], 16, OWN), round,
    ].map(|v| v.into_iter().map(|x| x as f32).collect())
}
