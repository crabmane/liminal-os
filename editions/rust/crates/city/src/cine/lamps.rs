//! Which lamps light a frame of the Cinematic look, and which part of the picture each one reaches
//! (cine/lamps.mjs). The picture is cut into tiles; for each tile the shader is told of the lamps whose
//! light can fall in it. Matrices and lamps in, two tables out.
use crate::{cull::{out_of_view, Bounds}, data::hypot};

pub const TILES: [usize; 2] = [24, 14];
pub const PER_TILE: usize = 32;
pub const MAX_LAMPS: usize = 1024;
/// A lamp of the street or a ceiling, as against a screen or a strip: these get their places first.
const STRONG: f64 = 6.0;
/// A lamp as light: place and reach; colour times strength and how wide it is; the way it points, how
/// narrowly (0 all round, 1 the half below it, more a narrower cone), and whether it burns by day too.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Lamp { pub at: [f64; 3], pub reach: f64, pub color: [f64; 3], pub width: f64, pub dir: [f64; 3], pub cone: f64, pub always: bool }
/// The camera a frame is drawn from. `focus` and `half`: a camera that looks from far off and flat
/// (half set) counts nearness from the spot it looks at, or only the lamps low in the picture would count.
#[derive(Clone, Copy, Debug)]
pub struct Seen { pub view_proj: [f32; 16], pub eye: [f64; 3], pub focus: [f64; 2], pub half: f64, pub night: f64 }
pub struct LampTable { pub data: Vec<f32>, pub tiles: Vec<u16>, pub count: usize }
impl Default for LampTable { fn default() -> Self { Self { data: vec![0.0; MAX_LAMPS * 12], tiles: vec![0; TILES[0] * PER_TILE * TILES[1]], count: 0 } } }
/// How far the lamp is from each edge between columns or rows, and so the first and the last it can
/// reach. An edge is a plane through the eye, or across the view when it is flat.
fn span(planes: &[[f32; 4]], l: &Lamp) -> std::ops::Range<usize> {
    let off = |k: usize| { let p = planes[k].map(f64::from); p[0] * l.at[0] + p[1] * l.at[1] + p[2] * l.at[2] + p[3] };
    let inside = |k: &usize| off(*k) > -l.reach && off(*k + 1) < l.reach;
    let n = planes.len() - 1;
    let first = (0..n).find(inside).unwrap_or(n);
    first..(first..n).rev().find(inside).map_or(first, |last| last + 1)
}
impl LampTable {
    pub fn sort<'a>(&mut self, lamps: impl IntoIterator<Item = &'a Lamp>, seen: &Seen) -> usize {
        let mut near: Vec<(f64, &Lamp, f64)> = Vec::new();
        for l in lamps {
            let gain = if l.always { 1.0 } else { seen.night };
            if gain < 0.02 { continue; }
            let ([x, y, z], r) = (l.at, l.reach);
            let flat = seen.half > 0.0;
            let d = if flat { hypot(&[x - seen.focus[0], z - seen.focus[1]]) } else { hypot(&[x - seen.eye[0], y - seen.eye[1], z - seen.eye[2]]) };
            if !flat && d > 210.0 + r || out_of_view(&seen.view_proj, &Bounds { x0: x - r, z0: z - r, x1: x + r, z1: z + r, top: y + r, low: y - r }) { continue; }
            near.push((d - r, l, gain));
        }
        near.sort_by(|a, b| a.0.total_cmp(&b.0));
        // More than can be kept: those by the cut fade out, so that no line shows where light ends.
        if near.len() > MAX_LAMPS {
            let cut = near[MAX_LAMPS].0;
            let soft = (cut * 0.2).max(1.0);
            near.truncate(MAX_LAMPS);
            for e in &mut near { e.2 *= ((cut - e.0) / soft).clamp(0.0, 1.0); }
        }
        let v = seen.view_proj.map(f64::from);
        let planes = [0, 1].map(|axis| (0..=TILES[axis]).map(|k| {
            let at = 2.0 * k as f64 / TILES[axis] as f64 - 1.0;
            let p: [f64; 4] = std::array::from_fn(|i| v[i * 4 + axis] - at * v[i * 4 + 3]);
            let long = hypot(&p[..3]); let long = if long == 0.0 { 1.0 } else { long };
            p.map(|n| (n / long) as f32)
        }).collect::<Vec<_>>());
        self.tiles.fill(0);
        for (row, (_, l, gain)) in self.data.chunks_exact_mut(12).zip(&near) {
            let ([x, y, z], [r, g, b], [dx, dy, dz]) = (l.at, l.color, l.dir);
            row.copy_from_slice(&[x, y, z, l.reach, r * gain, g * gain, b * gain, l.width, dx, dy, dz, l.cone].map(|v| v as f32));
        }
        for strong in [true, false] { for (i, (_, l, _)) in near.iter().enumerate() {
            if (l.color.iter().sum::<f64>() > STRONG) != strong { continue; }
            for ty in span(&planes[1], l) { for tx in span(&planes[0], l) {
                let tile = &mut self.tiles[(ty * TILES[0] + tx) * PER_TILE..][..PER_TILE];
                let n = usize::from(tile[0]);
                if n < PER_TILE - 1 { tile[1 + n] = i as u16; tile[0] += 1; }
            } }
        } }
        self.count = near.len();
        self.count
    }
}
