//! One city block, or one room, as renderer instances (src/ui/city/scene.mjs): ground, roads, buildings
//! and props, each a unit solid, so a whole district is a handful of draw calls. Also the hour's light.
use crate::{atmosphere::{blend, season_look, Env}, data::{self, hypot, real, text, yes}, districts::{district, CHUNK, ROAD}, generate::{Block, Building}, interior::Room, kit::{part, place, slot_default}, looks::{look_of, paint, theme, Theme}, meshes::mesh_id, spaces::{has_tank, id_number, roof_of}, types::{opens_of, type_of}};
use std::f64::consts::PI;
use std::sync::OnceLock;

/// Numbers per instance: place, size, colour, turn about y, kind, two of its own, and one spare.
pub const STRIDE: usize = 14;
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Paint { Plain = 0, Building = 1, Road = 2, Glow = 3, Water = 4 }
type Rgb = [f64; 3];
/// Instances by unit solid, in the order of MESH_IDS.
pub type Lists = [Vec<f32>; 4];

/// How the city is drawn. `height` 0 is the window's own.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Preset { pub id: &'static str, pub label: &'static str, /** Drawn by the second pipeline, up to `lines` rows of pixels. */ pub fine: bool, pub lines: i64, pub height: i64, pub dpr: Option<f64>, pub snap: bool, pub dither: bool, pub smooth: bool, pub windows: bool, pub props: bool, pub radius: i64, pub fog: f64, pub labels: i64, pub drops: Option<i64> }
pub const AUTO: &str = "auto";
pub const DEFAULT_PRESET: &str = "ps2";
pub fn presets() -> &'static [Preset] {
    static ALL: OnceLock<Vec<Preset>> = OnceLock::new();
    ALL.get_or_init(|| data::map("presets").values().map(|p| Preset { id: text(&p["id"]), label: text(&p["label"]), fine: yes(&p["fine"]), lines: data::whole(&p["lines"]), height: data::whole(&p["height"]), dpr: p["dpr"].as_f64(), snap: yes(&p["snap"]), dither: yes(&p["dither"]), smooth: yes(&p["smooth"]),
        windows: p["windows"] != false, props: p["props"] != false, radius: data::whole(&p["radius"]), fog: real(&p["fog"]), labels: data::whole(&p["labels"]), drops: p["drops"].as_i64() }).collect())
}
pub fn preset(id: &str) -> Option<&'static Preset> { presets().iter().find(|p| p.id == id) }

pub fn hex_rgb(hex: &str) -> Rgb { std::array::from_fn(|i| hex.get(1 + 2 * i..3 + 2 * i).and_then(|h| u8::from_str_radix(h, 16).ok()).map_or(0.0, |v| f64::from(v) / 255.0)) }
/// A colour of the city's palette.
fn ink(name: &str) -> Rgb { hex_rgb(paint(name).unwrap_or("#000000")) }
fn shade(c: Rgb, f: f64) -> Rgb { c.map(|v| v * f) }
fn mul(c: Rgb, m: Rgb) -> Rgb { std::array::from_fn(|i| (c[i] * m[i]).min(1.0)) }

/// One solid: the centre of its base, its size, its colour and turn, what it is, and two numbers of its own.
struct Put { at: [f64; 3], size: [f64; 3], c: Rgb, rot: f64, kind: Paint, a: f64, b: f64 }
fn put(list: &mut Vec<f32>, p: Put) {
    let ([x, y, z], [sx, sy, sz], [r, g, b]) = (p.at, p.size, p.c);
    list.extend([x, y, z, sx, sy, sz, r, g, b, p.rot, p.kind as u8 as f64, p.a, p.b, 0.0].map(|v| v as f32));
}
fn solid(at: [f64; 3], size: [f64; 3], c: Rgb) -> Put { Put { at, size, c, rot: 0.0, kind: Paint::Plain, a: 0.0, b: 0.0 } }
fn glow(at: [f64; 3], size: [f64; 3], c: Rgb) -> Put { Put { kind: Paint::Glow, ..solid(at, size, c) } }
/// The part colours a placer names; the kit's own for the rest.
type Slots<'a> = &'a [(&'a str, Rgb)];
/// The theme colours the lamps, the season the leaves and the lawns.
#[derive(Clone, Copy)]
struct Tones { lamp: Rgb, leaf: Rgb, grass: Rgb }
fn tones(theme: &Theme, season: &str) -> Tones { let (leaf, grass) = season_look(season); Tones { lamp: hex_rgb(theme.lamp), leaf: mul(ink("leaf"), leaf), grass: mul(ink("grass"), grass) } }
fn put_toned(out: &mut Lists, id: &str, at: [f64; 3], quarter: i64, slots: Slots, tones: Option<Tones>) {
    let colour = |name: &'static str| match (slots.iter().find(|s| s.0 == name), tones, name) {
        (Some(s), ..) => s.1, (_, Some(t), "lamp") => t.lamp, (_, Some(t), "leaf") => t.leaf, (_, Some(t), "grass") => t.grass,
        _ => slot_default(name).map_or_else(|| ink(name), hex_rgb),
    };
    for s in place(id, at, quarter, colour) {
        let kind = match s.kind { Some("glow") => Paint::Glow, Some("water") => Paint::Water, _ => Paint::Plain };
        put(&mut out[mesh_id(s.mesh)], Put { rot: -(s.turn as f64) * PI / 2.0, kind, ..solid(s.at, s.size, s.colour) });
    }
}
/// One part of the kit as instances.
pub fn put_part(out: &mut Lists, id: &str, at: [f64; 3], quarter: i64, slots: Slots) { put_toned(out, id, at, quarter, slots, None); }

/// How a block is drawn. `lit` answers the share of lit windows from real activity, or `None` for
/// scenery. `full` draws everything; without it a block far from the camera keeps its buildings,
/// roofs, signs and streetlights.
pub struct Draw<'a> { pub windows: bool, pub full: bool, pub theme: &'a Theme, pub season: &'a str, pub lit: &'a dyn Fn(&Building) -> Option<f64> }
impl<'a> Draw<'a> {
    pub fn new(preset: &Preset, near: bool, lit: &'a dyn Fn(&Building) -> Option<f64>) -> Self { Self { windows: preset.windows, full: near && preset.props, theme: theme("standard").expect("the standard theme"), season: "summer", lit } }
}
pub fn build_block(block: &Block, draw: &Draw) -> Lists {
    let mut out = Lists::default();
    let (d, tones) = (district(&block.district_id), tones(draw.theme, draw.season));
    let (ground, accent) = d.map_or_else(|| (ink("outerGround"), ink("outerAccent")), |d| (hex_rgb(d.ground), hex_rgb(d.color)));
    let (side, road, asphalt, paving) = (CHUNK as f64, ROAD as f64, ink("asphalt"), ink("paving"));
    let (x0, z0, mid, bm, bs) = ((block.cx * CHUNK) as f64, (block.cz * CHUNK) as f64, side / 2.0, road + (side - road) / 2.0, side - road);
    let plain = |out: &mut Lists, at, size, c| put(&mut out[0], solid(at, size, c));
    plain(&mut out, [x0 + mid, -0.3, z0 + mid], [side, 0.3, side], asphalt);
    // Its two streets: asphalt with a centre line, or paving where they are closed to traffic.
    let (street, kind) = if block.walk { (paving, Paint::Plain) } else { (asphalt, Paint::Road) };
    put(&mut out[0], Put { kind, ..solid([x0 + road / 2.0, 0.0, z0 + mid], [road, 0.05, side], street) });
    put(&mut out[0], Put { kind, ..solid([x0 + mid, 0.0, z0 + road / 2.0], [side, 0.05, road], street) });
    plain(&mut out, [x0 + bm, 0.0, z0 + bm], [bs, 0.18, bs], ink("concrete"));
    let inner = match block.pattern { "park" => tones.grass, "plaza" => paving, _ => shade(ground, 1.15) };
    plain(&mut out, [x0 + bm, 0.18, z0 + bm], [bs - 4.0, 0.04, bs - 4.0], inner);
    for b in &block.buildings { build_building(&mut out, b, accent, draw); }
    for p in &block.props {
        let Some(k) = part(p.part).filter(|_| draw.full || p.part == "streetlight") else { continue };
        put_toned(&mut out, p.part, [p.x as f64, if k.on_road { 0.06 } else { 0.2 }, p.z as f64], p.rot, &[("$accent", accent)], Some(tones));
    }
    out
}
fn build_building(out: &mut Lists, b: &Building, accent: Rgb, draw: &Draw) {
    let (look, full) = (look_of(&b.style), draw.full);
    let wall = mul(hex_rgb(look.wall[(b.tint % 4) as usize]), draw.theme.wall);
    let (bx, bz, w, d) = (b.x as f64, b.z as f64, b.w as f64, b.d as f64);
    let (cx, cz, n, top) = (bx + w / 2.0, bz + d / 2.0, id_number(&b.id), 0.2 + b.h as f64);
    let slots = [("$wall", wall), ("$trim", shade(wall, 0.55)), ("$accent", accent)];
    let share = (draw.lit)(b).unwrap_or(look.lit);
    put(&mut out[0], Put { kind: if look.windows && draw.windows { Paint::Building } else { Paint::Plain }, a: share, b: n, ..solid([cx, 0.2, cz], [w, b.h as f64, d], wall) });
    match look.roof {
        "gable" => {
            let along = b.w >= b.d; // the ridge runs along the longer side
            put(&mut out[1], Put { rot: if along { 0.0 } else { PI / 2.0 }, ..solid([cx, top, cz], [if along { w } else { d }, (w.min(d) / 3.0).min(4.0), if along { d } else { w }], shade(wall, 0.62)) });
        }
        "saw" => for i in 0..3 { put(&mut out[1], solid([cx, top, bz + d * (f64::from(i) + 0.5) / 3.0], [w, 2.2, d / 3.0], shade(wall, 0.66))); },
        _ => put(&mut out[0], solid([cx, top, cz], [w + 0.5, 0.5, d + 0.5], shade(wall, 0.7))),
    }
    if look.crown && b.floors >= 6 {
        put(&mut out[0], Put { kind: if look.windows { Paint::Building } else { Paint::Plain }, a: share, b: n + 0.31, ..solid([cx, top + 0.5, cz], [w * 0.5, 5.0, d * 0.5], shade(wall, 0.85)) });
        put_part(out, "antenna", [cx, top + 5.5, cz], 0, &[]);
    }
    if full {
        if look.vents { for i in 0..3 { put_part(out, "roof_unit", [bx + w * (f64::from(i) + 1.0) / 4.0, top + 0.5, cz], 0, &[("$trim", shade(wall, 1.2)), ("$wall", wall), ("$accent", accent)]); } }
        // The view leaves the tank off every crowned style, the roof only off a crowned building.
        if has_tank(b, look) && !look.crown { put_part(out, "water_tank", [bx + w * 0.3, top + 0.5, bz + d * 0.3], 0, &[]); }
        // A roof the walker can stand on has a lift head and, on some, a small garden; drawn here so
        // they are there from the street as well.
        for p in roof_of(b).iter().flat_map(|r| &r.parts).filter(|p| !p.drawn) { put_part(out, p.part, [p.x, top + 0.5, p.z], p.rot, &slots); }
    }
    // The door, and over it a lit sign in the district's colour when the building opens something.
    let (dx, dz, ns) = (b.door.0 as f64, b.door.1 as f64, b.rot == 0 || b.rot == 2);
    let (ox, oz) = match b.rot { 0 => (0.0, -1.0), 1 => (1.0, 0.0), 2 => (0.0, 1.0), _ => (-1.0, 0.0) };
    if full { put_part(out, "door_frame", [dx + ox * 0.9, 0.2, dz + oz * 0.9], b.rot, &slots); }
    else { put(&mut out[0], solid([dx + ox * 0.9, 0.2, dz + oz * 0.9], if ns { [2.2, 2.7, 0.3] } else { [0.3, 2.7, 2.2] }, ink("door"))); }
    if opens_of(b).is_some() {
        let size = if ns { [(w - 1.0).min(6.0), 0.9, 0.25] } else { [0.25, 0.9, (d - 1.0).min(6.0)] };
        put(&mut out[0], glow([dx + ox * 0.85, 3.2, dz + oz * 0.85], size, if type_of(&b.kind).is_some_and(|k| k.fiction) { ink("fiction") } else { accent }));
    }
    if look.canopy && full { put_part(out, "awning", [dx + ox * 0.2, 4.4, dz + oz * 0.2], b.rot, &slots); }
    // Balconies up the street side of a home, beside the door.
    if look.balcony && full && (if ns { b.w } else { b.d }) >= 10 {
        for f in 1..b.floors.min(6) { put_part(out, "balcony", [dx + ox * 0.4 + if ns { 3.0 } else { 0.0 }, 0.2 + f as f64 * 4.0, dz + oz * 0.4 + if ns { 0.0 } else { 3.0 }], b.rot, &slots); }
    }
}
/// The hour's light under a city theme: its air tints the fog and the sky, its glow the ambient light.
pub fn themed_env(env: Env, theme: &Theme) -> Env {
    if theme.id == "standard" { return env; }
    Env { fog: mul(env.fog, theme.air), zenith: mul(env.zenith, theme.air), ambient: env.ambient.map(|v| (v * theme.glow).min(1.0)), ..env }
}
/// The light inside a building: even, cool, fluorescent, the same at every hour.
pub const INDOOR: Env = Env { sun: [0.19, 0.95, 0.24], sun_color: [0.42, 0.42, 0.4], ambient: [0.56, 0.57, 0.56], fog: [0.03, 0.03, 0.04], zenith: [0.03, 0.03, 0.04], fog_density: 0.006, night: 0.55, wet: 0.0 };
/// A room as instances: floor, walls, ceiling with lit panels, and its parts. The camera is always inside.
pub fn build_room(room: &Room) -> Lists {
    let (mut out, t, wall, w, d, h) = (Lists::default(), 0.3, hex_rgb(room.wall), room.w, room.d, room.h);
    for (at, size, c) in [
        ([w / 2.0, -0.3, d / 2.0], [w + 2.0 * t, 0.3, d + 2.0 * t], hex_rgb(room.floor)), ([w / 2.0, h, d / 2.0], [w + 2.0 * t, 0.3, d + 2.0 * t], hex_rgb(room.ceiling)),
        ([w / 2.0, 0.0, -t / 2.0], [w + 2.0 * t, h, t], wall), ([w / 2.0, 0.0, d + t / 2.0], [w + 2.0 * t, h, t], wall),
        ([-t / 2.0, 0.0, d / 2.0], [t, h, d], shade(wall, 0.9)), ([w + t / 2.0, 0.0, d / 2.0], [t, h, d], shade(wall, 0.9)),
        ([w / 2.0, 0.0, 0.02], [w, 0.12, 0.04], shade(wall, 0.5)), // a skirting line along the far wall
    ] { put(&mut out[0], solid(at, size, c)); }
    let mut x = 2.5;
    while x < w - 1.0 { let mut z = 2.5; while z < d - 1.0 { put(&mut out[0], glow([x, h - 0.06, z], [1.6, 0.06, 0.5], ink("lamp"))); z += room.lamp_step; } x += room.lamp_step; }
    let slots = [("$accent", hex_rgb(room.accent)), ("$wall", hex_rgb(room.slot_wall))];
    for p in &room.parts { put_part(&mut out, p.part, [p.x, p.y, p.z], p.rot, &slots); }
    out
}
/// Rain or snow as instances: thin streaks or small flakes. `drops` is `precipitation`'s list.
pub fn put_drops(list: &mut Vec<f32>, drops: &[[f64; 4]], snow: bool, thin: f64) {
    for &[x, y, z, len] in drops { let s = (if snow { 0.07 } else { 0.025 }) * thin; put(list, solid([x, y, z], [s, if snow { len * thin } else { len }, s], if snow { [0.93, 0.95, 0.98] } else { [0.62, 0.68, 0.78] })); }
}
/// Light and sky for an hour of the day (0 to 24): overcast days, deep nights.
pub fn env_at(hours: f64) -> Env {
    let sun_up = ((hours - 6.0) / 12.0 * PI).sin();
    let day = (sun_up * 2.2 + 0.25).clamp(0.0, 1.0);
    let night = 1.0 - day;
    let dusk = (1.0 - sun_up.abs() * 3.5).max(0.0) * if hours > 4.0 && hours < 21.0 { 1.0 } else { 0.0 };
    let fog = blend(blend([0.045, 0.055, 0.09], [0.6, 0.66, 0.72], day), [0.78, 0.5, 0.42], dusk * 0.55);
    let zenith = blend(blend([0.012, 0.018, 0.045], [0.34, 0.45, 0.6], day), [0.3, 0.26, 0.45], dusk * 0.5);
    let az = (hours / 24.0) * PI * 2.0;
    let sun = [az.cos() * 0.6, sun_up.abs().max(0.12), az.sin() * 0.6];
    let l = hypot(&sun);
    Env { sun: sun.map(|v| v / l), sun_color: blend([0.1, 0.12, 0.2], blend([0.85, 0.82, 0.76], [1.0, 0.62, 0.42], dusk * 0.7), day), ambient: blend([0.16, 0.17, 0.24], [0.5, 0.52, 0.56], day), fog, zenith, fog_density: 0.0045 + night * 0.002, night, wet: 0.0 }
}
