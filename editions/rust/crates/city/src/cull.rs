//! Which blocks of the loaded city the camera can see (src/ui/city/cull.mjs). A block is left out only
//! when all eight corners of its box lie beyond one and the same side of the view, so nothing visible
//! is ever missing.

/// A corner counts as off a side only when it is a little beyond it: the low-resolution looks snap
/// corners to whole pixels, which can move one half a pixel inwards.
const EDGE: f64 = 1.02;
/// A block's ground and how high and how low its solids reach.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bounds { pub x0: f64, pub z0: f64, pub x1: f64, pub z1: f64, pub top: f64, pub low: f64 }
/// `view` is the 4x4 the renderer gives the shader, column-major.
pub fn out_of_view(view: &[f32; 16], b: &Bounds) -> bool {
    let m = view.map(f64::from);
    let mut off = [0; 6];
    for i in 0..8 {
        let (x, y, z) = (if i & 1 != 0 { b.x1 } else { b.x0 }, if i & 2 != 0 { b.top } else { b.low }, if i & 4 != 0 { b.z1 } else { b.z0 });
        let [cx, cy, cz, cw]: [f64; 4] = std::array::from_fn(|r| m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]);
        for (n, beyond) in off.iter_mut().zip([cx + EDGE * cw < 0.0, cx - EDGE * cw > 0.0, cy + EDGE * cw < 0.0, cy - EDGE * cw > 0.0, cz + cw < 0.0, cz - cw > 0.0]) { *n += i32::from(beyond); }
    }
    off.contains(&8)
}
/// A block in the renderer's buffers: its first instance and how many it has, per unit solid.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Loaded { pub bounds: Bounds, pub at: [usize; 4], pub n: [usize; 4] }
/// The runs of instances to draw per unit solid, as first and count, and how many blocks are in view.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Seen { pub runs: [Vec<(usize, usize)>; 4], pub seen: usize, pub total: usize }
pub fn runs_in_view(view: &[f32; 16], blocks: &[Loaded]) -> Seen {
    let mut out = Seen { total: blocks.len(), ..Seen::default() };
    for b in blocks.iter().filter(|b| !out_of_view(view, &b.bounds)) {
        out.seen += 1;
        for (list, (&at, &n)) in out.runs.iter_mut().zip(b.at.iter().zip(&b.n)) {
            if n == 0 { continue; }
            // Neighbours in the buffer are joined into one run.
            match list.last_mut() { Some(last) if last.0 + last.1 == at => last.1 += n, _ => list.push((at, n)) }
        }
    }
    out
}
