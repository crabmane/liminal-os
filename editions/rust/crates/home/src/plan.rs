//! The 2D view of the owner's room (src/ui/home/plan.mjs): the same pieces as the 3D one, drawn from
//! above and a little from the front into a small picture of coloured dots. Every dot remembers what it
//! shows, how high that is and which thing it belongs to, so lamps light what is really near them and a
//! press finds the thing under it.
use crate::finish::{floor_rects, view_rects, wall_rects};
use crate::letters::letter_rects;
use crate::pieces::{INKS, MOODS};
use crate::room::{bytes, piece, turned, Album, Kind, Level, Me, Mesh, Mood, Room, Size, Thing};
use liminal_base::js;
use liminal_core::home::catalog::{self, Sits};

/// How far a metre of height lifts a dot, against a metre of floor.
pub const RISE: f64 = 0.55;
/// The walls.
pub const THICK: f64 = 0.16;
/// The near wall is cut down to this, so the room can be seen.
const LOW: f64 = 0.1;
/// What a dot shows when it is not a thing.
pub const NONE: i16 = -1;
pub const WALL: i16 = -2;
pub const FLOOR: i16 = -3;
pub const OWNER: i16 = -4;

pub fn turn_room(s: Size, q: u8) -> Size { if q % 2 == 1 { Size { w: s.d, d: s.w, h: s.h } } else { s } }
pub fn turn_point(s: Size, q: u8, x: f64, z: f64) -> (f64, f64) { match q { 0 => (x, z), 1 => (s.d - z, x), 2 => (s.w - x, s.d - z), _ => (z, s.w - x) } }
pub fn turn_back(s: Size, q: u8, x: f64, z: f64) -> (f64, f64) { match q { 0 => (x, z), 1 => (z, s.d - x), 2 => (s.w - x, s.d - z), _ => (s.w - z, x) } }

/// A solid as it stands in the room, its colour filled in. `ridge` is the quarter turn of a wedge.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Solid { pub mesh: Mesh, pub at: [f64; 3], pub size: [f64; 3], pub color: u32, pub glow: bool, pub ridge: u8 }
fn cube(x: f64, y: f64, z: f64, sx: f64, sy: f64, sz: f64, color: u32) -> Solid { Solid { mesh: Mesh::Box, at: [x, y, z], size: [sx, sy, sz], color, glow: false, ridge: 0 } }

/// What a room is drawn with besides itself: the owner's pictures and the colour of the PC's screen.
#[derive(Clone, Copy, Default)]
pub struct With<'a> { pub pictures: &'a [Album], pub screen: Option<u32> }
fn dim(c: u32) -> u32 { bytes(c).iter().fold(0, |n, v| n << 8 | js::round(v * 0.34 + 18.0) as u32) }
fn color_of(t: &Thing, slot: &str, screen: Option<u32>) -> u32 { match screen { Some(s) if slot == "$screen" => s, _ => t.color(slot) } }
/// The solids of a thing as it stands. What glows on a thing that is off is drawn dark.
pub fn solids_of(t: &Thing, y: f64, view: Option<&str>, with: With) -> Vec<Solid> {
    let (p, q) = (t.piece, t.rot);
    let mut out = Vec::with_capacity(p.solids.len());
    let mut add = |mesh, [ox, oy, oz]: [f64; 3], [sx, sy, sz]: [f64; 3], color, glow| {
        let ((rx, rz), wedge) = (turned(ox, oz, q), mesh == Mesh::Wedge);
        let (sx, sz) = if q % 2 == 1 && !wedge { (sz, sx) } else { (sx, sz) };
        out.push(Solid { mesh, at: [t.x + rx, y + oy, t.z + rz], size: [sx, sy, sz], color, glow, ridge: if wedge { q } else { 0 } });
    };
    for (mesh, [ox, oy, oz, sx, sy, sz], c, kind) in p.solids {
        let (lamp, color) = (*kind == Kind::Glow, color_of(t, c, with.screen));
        add(*mesh, [*ox, *oy, *oz], [*sx, *sy, *sz], if lamp && !t.on { dim(color) } else { color }, lamp && t.on);
    }
    if let (Some([x, py, z, w, h]), Some(view)) = (p.pane, view) {
        for r in view_rects(view, w, h, js::round(t.x * 10.0 + t.z * 7.0)) { add(Mesh::Box, [x - w / 2.0 + r.u + r.su / 2.0, py + r.v, z + 0.004], [r.su, r.sv, 0.006], r.color, r.glow); }
    }
    if let (Some([x, ty, z, w, h]), false) = (p.text, t.text.is_empty()) {
        let (color, glow) = ink_on(t, with.screen);
        for [u, v, su, sv] in letter_rects(&t.text, w * 0.92, h * 0.86) { add(Mesh::Box, [x + u + su / 2.0, ty + h * 0.07 + v, z + 0.004], [su, sv, 0.006], color, glow); }
    }
    if let (Some([x, py, z, w, h]), Some(pic)) = (p.picture, t.pic.as_ref().and_then(|id| with.pictures.iter().find(|p| p.id == *id))) {
        for (u, v, su, sv, color) in dots_of(pic) { add(Mesh::Box, [x + (u - 0.5 + su / 2.0) * w, py + v * h, z + 0.004], [su * w, sv * h, 0.006], color, false); }
    }
    out
}
/// What a board is written in: its own light when it is a sign that is on, else dark on light or light on dark.
fn ink_on(t: &Thing, screen: Option<u32>) -> (u32, bool) {
    let (p, [x, y, z, _, h]) = (t.piece, t.piece.text.unwrap_or_default());
    let front = |s: &[f64; 6]| s[2] + s[5] / 2.0;
    let back = p.solids.iter().filter(|(_, s, ..)| (s[0] - x).abs() <= s[3] / 2.0 && s[1] <= y + h / 2.0 && s[1] + s[4] >= y + h / 2.0 && front(s) <= z + 0.02).reduce(|a, b| if front(&b.1) > front(&a.1) { b } else { a });
    let [r, g, b] = bytes(back.map_or(0xffffff, |s| color_of(t, s.2, screen)));
    if t.part.switch.is_some() && back.is_none_or(|s| s.3 != Kind::Glow) {
        let color = color_of(t, p.solids.iter().find(|s| s.3 == Kind::Glow).map_or("$a", |s| s.2), screen);
        return if t.on { (color, true) } else { (dim(color), false) };
    }
    (if r * 0.3 + g * 0.59 + b * 0.11 > 120.0 { 0x1a1428 } else { 0xf6f0e2 }, false)
}
/// The colour of a dot of a picture, or none where the wall shows through.
pub fn dot_ink(c: u8) -> Option<u32> { match c { b'0'..=b'9' => Some(INKS[(c - b'0') as usize]), b'a'..=b'v' => Some(INKS[(c - b'a') as usize + 10]), _ => None } }
/// A picture as rows of same-coloured dots: `(u, v, width, height, colour)`, each from 0 to 1, v upwards.
pub fn dots_of(pic: &Album) -> Vec<(f64, f64, f64, f64, u32)> {
    let (n, dots, mut out) = (pic.side, pic.dots.as_bytes(), vec![]);
    if dots.len() != n * n { return out; }
    let s = n as f64;
    for r in 0..n {
        let mut x = 0;
        while x < n {
            let (c, mut e) = (dots[r * n + x], x + 1);
            while e < n && dots[r * n + e] == c { e += 1; }
            if let Some(ink) = dot_ink(c) { out.push((x as f64 / s, 1.0 - (r + 1) as f64 / s, (e - x) as f64 / s, 1.0 / s, ink)); }
            x = e;
        }
    }
    out
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Pose { #[default] Stand, Walk, Sit, Lie }
/// The owner in the room. `yaw` 0 looks north; `stride` is the swing of a walk; `y` is what they sit or lie on.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Owner { pub x: f64, pub z: f64, pub y: f64, pub yaw: f64, pub pose: Pose, pub stride: f64 }
/// The quarter turn nearest to a look.
pub fn rot_of(yaw: f64) -> u8 { ((js::round(yaw / std::f64::consts::FRAC_PI_2) as i64 + 2).rem_euclid(4)) as u8 }
pub fn yaw_of(rot: u8) -> f64 { f64::from((rot + 2) % 4) * std::f64::consts::PI / 2.0 }
/// The owner as a few solids that face south, standing at the origin.
pub fn owner_solids(me: &Me, pose: Pose, stride: f64) -> Vec<Solid> {
    let hat = |y: f64| match me.hat.as_str() {
        "cap" => vec![cube(0.0, y, 0.0, 0.32, 0.1, 0.32, me.hat_color), cube(0.0, y, 0.2, 0.28, 0.03, 0.14, me.hat_color)], "beanie" => vec![cube(0.0, y - 0.02, 0.0, 0.33, 0.16, 0.33, me.hat_color)],
        "brim" => vec![cube(0.0, y, 0.0, 0.5, 0.03, 0.5, me.hat_color), cube(0.0, y + 0.03, 0.0, 0.28, 0.12, 0.28, me.hat_color)], _ => vec![],
    };
    match pose {
        Pose::Lie => vec![cube(-0.11, 0.02, 0.5, 0.18, 0.18, 0.78, me.bottom), cube(0.11, 0.02, 0.5, 0.18, 0.18, 0.78, me.bottom), cube(0.0, 0.02, -0.18, 0.48, 0.22, 0.58, me.top), cube(0.0, 0.05, -0.62, 0.27, 0.24, 0.27, me.skin), cube(0.0, 0.05, -0.79, 0.29, 0.26, 0.08, me.hair)],
        Pose::Sit => [vec![cube(-0.12, 0.0, 0.2, 0.18, 0.16, 0.5, me.bottom), cube(0.12, 0.0, 0.2, 0.18, 0.16, 0.5, me.bottom), cube(-0.12, -0.42, 0.38, 0.17, 0.42, 0.18, me.bottom), cube(0.12, -0.42, 0.38, 0.17, 0.42, 0.18, me.bottom),
            cube(0.0, 0.08, 0.0, 0.46, 0.55, 0.26, me.top), cube(-0.28, 0.2, 0.12, 0.12, 0.34, 0.34, me.top), cube(0.28, 0.2, 0.12, 0.12, 0.34, 0.34, me.top), cube(0.0, 0.65, 0.0, 0.27, 0.28, 0.27, me.skin), cube(0.0, 0.87, -0.02, 0.3, 0.09, 0.3, me.hair)], hat(0.94)].concat(),
        Pose::Stand | Pose::Walk => {
            let s = if pose == Pose::Walk { stride.sin() * 0.17 } else { 0.0 };
            [vec![cube(-0.12, 0.0, s, 0.18, 0.72, 0.2, me.bottom), cube(0.12, 0.0, -s, 0.18, 0.72, 0.2, me.bottom), cube(0.0, 0.72, 0.0, 0.46, 0.55, 0.26, me.top), cube(-0.29, 0.75, -s, 0.12, 0.5, 0.15, me.top), cube(0.29, 0.75, s, 0.12, 0.5, 0.15, me.top),
                cube(0.0, 1.29, 0.0, 0.27, 0.28, 0.27, me.skin), cube(0.0, 1.51, -0.02, 0.3, 0.09, 0.3, me.hair)], hat(1.58)].concat()
        }
    }
}
/// A lamp that is on. `rgb` runs from 0 to 1.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Lamp { pub x: f64, pub y: f64, pub z: f64, pub reach: f64, pub power: f64, pub rgb: [f64; 3] }
pub fn lamps_of(room: &Room, lv: &[Level], screen: Option<u32>) -> Vec<Lamp> {
    room.things.iter().zip(lv).filter(|(t, _)| t.on).filter_map(|(t, l)| {
        let [ox, oy, oz, reach, power] = t.piece.light?;
        let lit = t.piece.solids.iter().find(|s| s.3 == Kind::Glow).map_or("#ffd79a", |s| s.2);
        let (rx, rz) = turned(ox, oz, t.rot);
        Some(Lamp { x: t.x + rx, y: l.y + oy, z: t.z + rz, reach, power, rgb: bytes(color_of(t, lit, screen)).map(|v| v / 255.0) })
    }).collect()
}
pub fn mood(id: &str) -> &'static Mood { MOODS.iter().find(|m| m.id == id).unwrap_or(&MOODS[0]) }
/// How much light falls on a place: the room's own, and every lamp near enough. `up` says that it faces up.
pub fn light_at(m: &Mood, lamps: &[Lamp], x: f64, y: f64, z: f64, up: bool) -> [f64; 3] {
    let k = m.base * if up { 1.04 } else { 0.86 } / 255.0;
    let mut out = bytes(m.tint).map(|v| v * k);
    for l in lamps {
        let (dx, dy, dz) = (l.x - x, l.y - y, l.z - z);
        let d2 = dx * dx + dy * dy + dz * dz;
        if d2 >= l.reach * l.reach { continue; }
        let d = if d2 == 0.0 { 0.01 } else { d2.sqrt() };
        let near = 1.0 - d / l.reach;
        let face = (if up { dy / d } else { dz / d }).max(0.0);
        let v = l.power * near * near * (0.35 + 0.65 * face) * 1.5;
        for (o, c) in out.iter_mut().zip(l.rgb) { *o += c * v; }
    }
    out
}

// ---- the picture
#[derive(Clone, Copy, PartialEq, Eq)]
enum Side { Top, Front }
/// A picture being drawn: `scale` dots a metre, with x = 0, z = 0, y = 0 at (`ox`, `oy`).
struct Sheet { w: usize, h: usize, scale: f64, ox: f64, oy: f64, rgb: Vec<[u8; 3]>, high: Vec<f32>, top: Vec<bool>, glow: Vec<bool>, id: Vec<i16> }
impl Sheet {
    fn new(w: usize, h: usize, scale: f64, ox: f64, oy: f64) -> Self { let n = w * h; Self { w, h, scale, ox, oy, rgb: vec![[0; 3]; n], high: vec![-1e9; n], top: vec![true; n], glow: vec![false; n], id: vec![NONE; n] } }
    fn dot(&mut self, i: usize, y: f64, c: [f64; 3], side: Side, glow: bool, id: i16, k: f64) {
        if y < f64::from(self.high[i]) { return; }
        self.high[i] = y as f32; self.top[i] = side == Side::Top; self.glow[i] = glow; self.id[i] = id; self.rgb[i] = c.map(|v| (v * k).min(255.0) as u8);
    }
    /// The dots whose middles lie between two places across.
    fn cols(&self, x0: f64, x1: f64) -> std::ops::Range<usize> { span(x0, x1, self.ox, self.scale, self.w) }
    fn rows(&self, v0: f64, v1: f64) -> impl Iterator<Item = (usize, f64)> + use<> { let (oy, s) = (self.oy, self.scale); span(v0, v1, oy, s, self.h).map(move |r| (r, (r as f64 + 0.5 - oy) / s)) }
    fn solid(&mut self, o: &Solid, id: i16) {
        let ([cx, y0, cz], [sx, sy, sz], c, glow, s, w) = (o.at, o.size, bytes(o.color), o.glow, self.scale, self.w);
        let (y1, x0, z0, z1, ox) = (y0 + sy, cx - sx / 2.0, cz - sz / 2.0, cz + sz / 2.0, self.ox);
        let place = |x: usize| (x as f64 + 0.5 - ox) / s;
        match o.mesh {
            Mesh::Box => {
                for (r, _) in self.rows(z0 - y1 * RISE, z1 - y1 * RISE) { for x in self.cols(x0, x0 + sx) { self.dot(r * w + x, y1, c, Side::Top, glow, id, 1.0); } }
                for (r, v) in self.rows(z1 - y1 * RISE, z1 - y0 * RISE) { let y = (z1 - v) / RISE; for x in self.cols(x0, x0 + sx) { self.dot(r * w + x, y, c, Side::Front, glow, id, 1.0); } }
            }
            Mesh::Cyl => for x in self.cols(x0, x0 + sx) {
                let dx = (place(x) - cx) / (sx / 2.0);
                let (q, k) = ((1.0 - dx * dx).max(0.0).sqrt() * sz / 2.0, 0.82 + 0.26 * (1.0 - (dx + 0.35).abs()).max(0.0));
                for (r, _) in self.rows(cz - q - y1 * RISE, cz + q - y1 * RISE) { self.dot(r * w + x, y1, c, Side::Top, glow, id, 1.0); }
                for (r, v) in self.rows(cz + q - y1 * RISE, cz + q - y0 * RISE) { self.dot(r * w + x, (cz + q - v) / RISE, c, Side::Front, glow, id, if glow { 1.0 } else { k }); }
            },
            Mesh::Cone => {
                let n = ((sy * RISE + sz / 2.0) * s * 1.2).ceil() + 1.0;
                for step in 0..=n as u32 {
                    let t = f64::from(step) / n;
                    let (y, rx, rz) = (y0 + t * sy, sx / 2.0 * (1.0 - t), sz / 2.0 * (1.0 - t));
                    for x in self.cols(cx - rx, cx + rx) {
                        let dx = if rx != 0.0 { (place(x) - cx) / rx } else { 0.0 };
                        let q = (1.0 - dx * dx).max(0.0).sqrt() * rz;
                        for (r, _) in self.rows(cz - q - y * RISE, cz + q - y * RISE) { self.dot(r * w + x, y, c, Side::Top, glow, id, 0.86 + 0.2 * (1.0 - (dx + 0.35).abs()).max(0.0)); }
                    }
                }
            }
            // A wedge whose ridge runs away from the viewer.
            Mesh::Wedge if o.ridge % 2 == 1 => for x in self.cols(x0, x0 + sx) {
                let (y, k) = (y0 + sy * (1.0 - (place(x) - cx).abs() / (sx / 2.0)).max(0.0), if place(x) < cx { 1.05 } else { 0.85 });
                for (r, _) in self.rows(z0 - y * RISE, z1 - y * RISE) { self.dot(r * w + x, y, c, Side::Top, glow, id, k); }
                for (r, v) in self.rows(z1 - y * RISE, z1 - y0 * RISE) { self.dot(r * w + x, (z1 - v) / RISE, c, Side::Front, glow, id, 1.0); }
            },
            // One whose ridge runs across.
            Mesh::Wedge => for (zf, k) in [(z0, 0.9), (z1, 1.0)] {
                let (foot, ridge) = (zf - y0 * RISE, cz - y1 * RISE);
                let dv = ridge - foot;
                for (r, v) in self.rows(foot.min(ridge), foot.max(ridge)) { let t = if dv != 0.0 { (v - foot) / dv } else { 0.0 }; for x in self.cols(x0, x0 + sx) { self.dot(r * w + x, y0 + t * sy, c, Side::Top, glow, id, k); } }
            },
        }
    }
    /// Light, dither and outlines: from what each dot shows to the colour it has.
    fn finish(&self, m: &Mood, lamps: &[Lamp], shade: Option<&[bool]>, chosen: i16, ghost: i16) -> Vec<u8> {
        const MARK: [f64; 3] = [255.0, 231.0, 168.0];
        const DITHER: [f64; 16] = [0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0];
        let (w, h) = (self.w, self.h);
        let mut out = vec![0u8; w * h * 4];
        let mut i = 0;
        for r in 0..h { for x in 0..w {
            let (id, y) = (self.id[i], f64::from(self.high[i]));
            if id == NONE { i += 1; continue; }
            let (v, px) = ((r as f64 + 0.5 - self.oy) / self.scale, (x as f64 + 0.5 - self.ox) / self.scale);
            let l = if self.glow[i] { [1.12; 3] } else {
                let d = ((DITHER[(r & 3) * 4 + (x & 3)] + 0.5) / 16.0 - 0.5) * 0.07;
                let dark = shade.is_some_and(|s| s[i]) && id == FLOOR;
                light_at(m, lamps, px, y, v + y * RISE, self.top[i]).map(|l| { let l = (js::round((l + d) * 14.0) / 14.0).max(0.05); if dark { l * 0.66 } else { l } })
            };
            // An outline runs along the edge of a thing, on the thing's own dots.
            let past = |o: usize| self.id[o] != id && f64::from(self.high[o]) < y + 0.02;
            let edge = (id >= 0 || id == OWNER) && ((x > 0 && past(i - 1)) || (x < w - 1 && past(i + 1)) || (r > 0 && past(i - w)) || (r < h - 1 && past(i + w)));
            let k = if edge && !self.glow[i] { 0.5 } else { 1.0 };
            let clamped = |v: f64| v.clamp(0.0, 255.0).round_ties_even();
            let mut c = if edge && id == chosen && id >= 0 { MARK } else { std::array::from_fn(|n| clamped(f64::from(self.rgb[i][n]) * l[n] * k)) };
            if id == ghost && ghost >= 0 { c = std::array::from_fn(|n| clamped(c[n] * 0.62 + MARK[n] * 0.38)); }
            for (n, v) in c.into_iter().enumerate() { out[i * 4 + n] = v as u8; }
            out[i * 4 + 3] = 255;
            i += 1;
        } }
        out
    }
}
/// The first dot whose middle is at or past a place, up to the first past the end.
fn span(v0: f64, v1: f64, o: f64, s: f64, most: usize) -> std::ops::Range<usize> { let from = |v: f64| (v * s + o - 0.5).ceil().max(0.0) as usize; from(v0)..from(v1).min(most) }

/// A drawn room. `ids` says for every dot which thing it shows, or one of the marks above.
#[derive(Clone, Debug, PartialEq)]
pub struct Plan { pub w: usize, pub h: usize, pub rgba: Vec<u8>, pub ids: Vec<i16>, pub scale: f64, pub ox: f64, pub oy: f64, pub size: Size, pub turn: u8 }
/// How a room is drawn flat: dots a metre, quarter turns of the view, who stands in it, the thing in the hand and the chosen one.
#[derive(Clone, Copy, Default)]
pub struct Ask<'a> { pub scale: f64, pub turn: u8, pub with: With<'a>, pub owner: Option<Owner>, /** The quarter turn the owner faces. */ pub facing: u8, pub ghost: Option<&'a Thing>, pub chosen: Option<&'a str> }
pub fn draw_plan(room: &Room, ask: Ask) -> Plan {
    let (q, s) = (ask.turn % 4, ask.scale);
    let (all, size) = (room.with(ask.ghost), turn_room(room.size, q));
    let up = size.h * RISE + THICK;
    let (w, h) = (((size.w + 2.0 * THICK) * s).ceil() as usize, ((size.d + THICK + up) * s).ceil() as usize);
    let mut sheet = Sheet::new(w, h, s, THICK * s, up * s);
    let (things, lv) = (&all.things, all.levels());
    let turned_thing = |t: &Thing| { let (x, z) = turn_point(room.size, q, t.x, t.z); Thing { x, z, rot: (t.rot + q) % 4, ..t.clone() } };
    // The floor and the four walls: the far one whole, the sides seen from above, the near one cut low.
    for r in floor_rects(&room.floor, room.size.w, room.size.d) {
        let (x, z) = turn_point(room.size, q, r.u + r.su / 2.0, r.v + r.sv / 2.0);
        let (sx, sz) = if q % 2 == 1 { (r.sv, r.su) } else { (r.su, r.sv) };
        sheet.solid(&Solid { glow: r.glow, ..cube(x, -0.02, z, sx, 0.02, sz, r.color) }, FLOOR);
    }
    let (rw, rd, rh) = (size.w, size.d, size.h);
    sheet.solid(&cube(rw / 2.0, 0.0, -THICK / 2.0, rw + 2.0 * THICK, rh, THICK, room.ceiling), WALL);
    for r in wall_rects(&room.wall, rw, rh) { sheet.solid(&Solid { glow: r.glow, ..cube(r.u + r.su / 2.0, r.v, 0.0005, r.su, r.sv, 0.001, r.color) }, WALL); }
    sheet.solid(&cube(rw / 2.0, 0.0, 0.012, rw, 0.12, 0.024, room.trim), WALL);
    sheet.solid(&cube(rw / 2.0, rh - 0.07, 0.02, rw, 0.07, 0.04, room.trim), WALL);
    for x in [-THICK / 2.0, rw + THICK / 2.0] { sheet.solid(&cube(x, 0.0, rd / 2.0 + THICK / 2.0, THICK, rh, rd + THICK, room.ceiling), WALL); }
    sheet.solid(&cube(rw / 2.0, 0.0, rd + THICK / 2.0, rw + 2.0 * THICK, LOW, THICK, room.ceiling), WALL);
    // Where things stand the floor is darker.
    let mut shade = vec![false; w * h];
    for (t, l) in things.iter().zip(&lv) {
        if t.part.sits != Sits::Floor && !(t.part.sits == Sits::Top && l.y == 0.0) { continue; }
        let a = turned_thing(t);
        let (hx, hz) = crate::room::halves(t.part, a.rot);
        for (r, _) in sheet.rows(a.z - hz, a.z + hz + 0.1) { for x in sheet.cols(a.x - hx - 0.03, a.x + hx + 0.09) { shade[r * w + x] = true; } }
    }
    for (i, t) in things.iter().enumerate() {
        let a = turned_thing(t);
        // A thing on the near wall, which is cut low.
        let cut = t.part.sits == Sits::Wall && a.rot == 2 && Some(t.id.as_str()) != ask.chosen && t.id != "ghost";
        for o in solids_of(&a, lv[i].y, Some(&room.view), ask.with) {
            if !cut { sheet.solid(&o, i as i16); } else if o.at[1] < LOW { sheet.solid(&Solid { mesh: Mesh::Box, size: [o.size[0], o.size[1].min(LOW + 0.03 - o.at[1]), o.size[2]], ..o }, i as i16); }
        }
    }
    if let Some(who) = &ask.owner {
        let ((x, z), r) = (turn_point(room.size, q, who.x, who.z), (ask.facing + q) % 4);
        for o in owner_solids(&room.me, who.pose, who.stride) {
            let ((rx, rz), [sx, sy, sz]) = (turned(o.at[0], o.at[2], r), o.size);
            sheet.solid(&Solid { at: [x + rx, who.y + o.at[1], z + rz], size: if r % 2 == 1 { [sz, sy, sx] } else { [sx, sy, sz] }, ..o }, OWNER);
        }
    }
    let lamps: Vec<Lamp> = lamps_of(&all, &lv, ask.with.screen).into_iter().map(|l| { let (x, z) = turn_point(room.size, q, l.x, l.z); Lamp { x, z, ..l } }).collect();
    let chosen = ask.chosen.and_then(|c| all.at(c)).map_or(NONE, |i| i as i16);
    let rgba = sheet.finish(mood(&room.mood), &lamps, Some(&shade), chosen, if ask.ghost.is_some() { things.len() as i16 - 1 } else { NONE });
    Plan { w, h, rgba, ids: sheet.id, scale: s, ox: sheet.ox, oy: sheet.oy, size, turn: q }
}
/// One piece alone on nothing, for the catalogue: `(w, h, rgba)`. With a `side` it is fitted into a square of that many dots.
pub fn draw_piece(id: &str, colors: &[(String, u32)], rot: u8, side: usize, scale: f64) -> Option<(usize, usize, Vec<u8>)> {
    let (part, piece) = (catalog::find(id)?, piece(id)?);
    let t = Thing { id: "t1".into(), part, piece, x: 0.0, z: 0.0, y: 0.0, rot, on: part.switch.unwrap_or(true), colors: colors.to_vec(), text: String::new(), pic: None };
    let (hx, hz) = crate::room::halves(part, rot);
    let tall = part.size[1] * RISE;
    let s = if side > 0 { scale.min((side as f64 - 4.0) / (2.0 * hx).max(2.0 * hz + tall)) } else { scale };
    let (w, h) = if side > 0 { (side, side) } else { ((2.0 * hx * s).ceil() as usize + 4, ((2.0 * hz + tall) * s).ceil() as usize + 4) };
    let mut sheet = Sheet::new(w, h, s, w as f64 / 2.0, h as f64 / 2.0 + tall / 2.0 * s);
    for o in solids_of(&t, 0.0, Some("city"), With::default()) { sheet.solid(&o, 0); }
    Some((w, h, sheet.finish(mood("day"), &[], None, NONE, NONE)))
}
/// What lies under a dot of a drawn room: the thing or the mark, the place on the floor in the room's
/// own directions, how high it would be on the far wall, and how far across.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Under { pub thing: Option<usize>, pub mark: i16, pub x: f64, pub z: f64, pub up: f64, pub across: f64 }
pub fn read_plan(room: &Room, plan: &Plan, px: f64, py: f64) -> Under {
    let inside = px >= 0.0 && py >= 0.0 && px.floor() < plan.w as f64 && py.floor() < plan.h as f64;
    let mark = if inside { plan.ids[py as usize * plan.w + px as usize] } else { NONE };
    let (fx, fz) = ((px - plan.ox) / plan.scale, (py - plan.oy) / plan.scale);
    let (x, z) = turn_back(room.size, plan.turn, fx, fz);
    Under { thing: usize::try_from(mark).ok(), mark, x, z, up: -fz / RISE, across: fx }
}
