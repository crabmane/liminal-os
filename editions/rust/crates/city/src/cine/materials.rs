//! What the city is made of in the Cinematic look (cine/materials.mjs, and the layers of bake.mjs). A
//! material is a baked surface at a size, how rough it is, and its class: 0 ordinary, 1 metal, 2 leaf,
//! 3 skin, 4 lacquer, 5 glass and water. One without a surface has no pattern, only its roughness.

/// The baked surfaces in their order, with the metres of wall or ground one tile of each covers.
pub const LAYERS: [(&str, f64); 17] = [("concrete", 4.0), ("brick", 2.4), ("ashlar", 3.2), ("stucco", 3.0), ("panel", 3.0), ("wood", 1.2), ("paving", 2.4), ("asphalt", 4.0),
    ("lawn", 3.0), ("bark", 1.0), ("gravel", 2.0), ("shingle", 2.4), ("fabric", 0.6), ("tile", 2.4), ("ceiling", 1.2), ("corrugated", 1.2), ("leaves", 1.0)];
pub fn layer(id: &str) -> Option<usize> { LAYERS.iter().position(|l| l.0 == id) }

/// A material by name; its number is its place in MATERIALS and what an instance carries.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mat { Plain, Concrete, Brick, Stone, Render, Panel, Iron, Wood, Leaves, Lawn, Sidewalk, Asphalt, Glass, Paint, Rubber, Cloth, Skin, Hair, Water, Lit, Chrome, Bark, Gravel, Shingle, Carpet, Tile, Ceiling, Screen, Leather, Sheet, Paving, Marking, Soil }
/// Its name, surface, roughness, class, and the metres of a tile where they are not the surface's own.
pub struct Material { pub id: &'static str, pub layer: Option<&'static str>, pub rough: f64, pub class: u8, pub metres: Option<f64> }
const fn m(id: &'static str, layer: &'static str) -> Material { Material { id, layer: Some(layer), rough: 1.0, class: 0, metres: None } }
const fn sized(id: &'static str, layer: &'static str, rough: f64, metres: f64) -> Material { Material { id, layer: Some(layer), rough, class: 0, metres: Some(metres) } }
const fn bare(id: &'static str, rough: f64, class: u8) -> Material { Material { id, layer: None, rough, class, metres: None } }
pub const MATERIALS: [Material; 33] = [
    bare("plain", 0.58, 0), m("concrete", "concrete"), m("brick", "brick"), m("stone", "ashlar"), m("render", "stucco"), Material { id: "panel", layer: Some("panel"), rough: 1.05, class: 0, metres: None }, bare("iron", 0.44, 0), m("wood", "wood"),
    Material { id: "leaves", layer: Some("leaves"), rough: 1.0, class: 2, metres: None }, m("lawn", "lawn"), sized("sidewalk", "paving", 1.0, 2.0), m("asphalt", "asphalt"), bare("glass", 0.05, 5), bare("paint", 0.30, 4), bare("rubber", 0.82, 0), m("cloth", "fabric"),
    bare("skin", 0.50, 3), bare("hair", 0.46, 0), bare("water", 0.04, 5), bare("lit", 0.25, 0), bare("chrome", 0.17, 1), m("bark", "bark"), m("gravel", "gravel"), m("shingle", "shingle"), sized("carpet", "fabric", 1.0, 1.3), m("tile", "tile"), m("ceiling", "ceiling"),
    bare("screen", 0.08, 0), bare("leather", 0.40, 0), m("sheet", "corrugated"), sized("paving", "paving", 0.9, 2.4), bare("marking", 0.6, 0), sized("soil", "gravel", 1.0, 1.1),
];
/// Surface, metres a tile covers, roughness and class for each, as the shader reads them.
pub fn material_table() -> [[f32; 4]; 40] {
    let mut out = [[0.0; 4]; 40];
    for (o, m) in out.iter_mut().zip(&MATERIALS) {
        let at = m.layer.and_then(layer);
        *o = [at.map_or(-1.0, |i| i as f32), at.map_or(1.0, |i| m.metres.unwrap_or(LAYERS[i].1)) as f32, m.rough as f32, f32::from(m.class)];
    }
    out
}

/// How a building style wears its front: a window every `cell` metres, `open` of it glass, from `sill`
/// to `head` of a floor, set `deep` metres back, in a wall of `wall`; bars 0 none, 1 one mullion, 2 a
/// grid; shop: a glazed ground floor.
#[derive(Debug)]
pub struct Front { pub id: &'static str, pub cell: f64, pub open: f64, pub sill: f64, pub head: f64, pub deep: f64, pub wall: Mat, pub bars: u8, pub shop: u8 }
const fn f(id: &'static str, [cell, open, sill, head, deep]: [f64; 5], wall: Mat, bars: u8, shop: u8) -> Front { Front { id, cell, open, sill, head, deep, wall, bars, shop } }
pub const FRONTS: [Front; 19] = [
    f("tower", [3.0, 0.84, 0.14, 0.90, 0.22], Mat::Stone, 1, 1), f("brutalist", [3.0, 0.70, 0.24, 0.82, 0.55], Mat::Concrete, 1, 0), f("glass", [1.6, 0.955, 0.03, 0.975, 0.07], Mat::Panel, 0, 1), f("hall", [4.0, 0.46, 0.16, 0.86, 0.42], Mat::Stone, 2, 0), f("archive", [2.0, 0.38, 0.12, 0.88, 0.46], Mat::Stone, 0, 0),
    f("datacenter", [3.0, 0.0, 0.0, 0.0, 0.0], Mat::Panel, 1, 0), f("lab", [3.0, 0.97, 0.34, 0.82, 0.18], Mat::Render, 1, 0), f("studio", [4.0, 0.80, 0.18, 0.86, 0.30], Mat::Brick, 2, 1), f("mall", [4.0, 0.82, 0.20, 0.84, 0.24], Mat::Stone, 1, 1), f("shop", [3.2, 0.52, 0.22, 0.80, 0.24], Mat::Brick, 1, 1),
    f("apartment", [3.0, 0.46, 0.22, 0.78, 0.22], Mat::Brick, 1, 0), f("house", [3.4, 0.40, 0.26, 0.76, 0.16], Mat::Render, 1, 0), f("station", [4.0, 0.72, 0.12, 0.88, 0.36], Mat::Stone, 2, 1), f("garage", [3.0, 0.0, 0.0, 0.0, 0.0], Mat::Concrete, 1, 0), f("venue", [4.0, 0.36, 0.24, 0.80, 0.30], Mat::Brick, 1, 1), f("hotel", [3.0, 0.44, 0.18, 0.82, 0.28], Mat::Brick, 1, 1),
    f("abandoned", [3.0, 0.54, 0.22, 0.80, 0.34], Mat::Concrete, 2, 0), f("warehouse", [4.0, 0.0, 0.0, 0.0, 0.0], Mat::Sheet, 1, 0), f("kiosk", [2.0, 0.0, 0.0, 0.0, 0.0], Mat::Panel, 1, 0),
];
/// A style's front and its number; one nobody knows is a plain concrete block's.
pub fn front(style: &str) -> (usize, &'static Front) { let i = FRONTS.iter().position(|f| f.id == style).unwrap_or(1); (i, &FRONTS[i]) }
pub fn front_table() -> [[f32; 4]; 40] {
    let mut out = [[0.0; 4]; 40];
    for (i, f) in FRONTS.iter().enumerate() { out[i * 2] = [f.cell, f.open, f.sill, f.head].map(|v| v as f32); out[i * 2 + 1] = [f.deep as f32, f32::from(f.wall as u8), f32::from(f.bars), f32::from(f.shop)]; }
    out
}
/// How many windows a front `width` metres wide has, and how wide each is: the shader's own rule.
pub fn windows_of(front: &Front, width: f64) -> (i64, f64) { let n = (width / front.cell + 0.5).floor().max(1.0); (n as i64, width / n) }
