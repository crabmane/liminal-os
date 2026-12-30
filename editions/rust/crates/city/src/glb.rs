//! Writing a kit part as a self-contained 3D file (the half of src/core/city/glb.mjs that writes). The
//! same bytes every time for the same part and colours, and the same as the original's. Reading a file
//! back is liminal-core's `city_model`, the gate for whatever a person brings in.
use crate::{data::hypot, kit::{hex_colour, part, place}, meshes::{mesh_id, unit_mesh}};
use liminal_base::js;
use serde_json::{json, Value};

fn linear(hex: &str) -> [f64; 3] {
    [1, 3, 5].map(|i| { let c = f64::from(hex.get(i..i + 2).and_then(|h| u8::from_str_radix(h, 16).ok()).unwrap_or(0)) / 255.0; if c <= 0.04045 { c / 12.92 } else { ((c + 0.055) / 1.055).powf(2.4) } })
}
fn r6(n: f64) -> Value { js::num(js::round(n * 1e6) / 1e6) }
#[derive(Default)]
struct Group { key: String, pos: Vec<f64>, nor: Vec<f64>, col: Vec<f64>, glow: Option<[f64; 3]> }
impl Group {
    /// Adds one solid's triangles, in the part's space.
    fn add(&mut self, mesh: &str, at: [f64; 3], size: [f64; 3], turned: bool) -> usize {
        let from = self.pos.len();
        for u in unit_mesh(mesh_id(mesh)).chunks_exact(3) {
            let (x, z) = (u[0] * size[0], u[2] * size[2]);
            self.pos.extend([at[0] + if turned { -z } else { x }, at[1] + u[1] * size[1], at[2] + if turned { x } else { z }]);
        }
        for t in self.pos[from..].chunks_exact(9) {
            let (a, b) = ([t[3] - t[0], t[4] - t[1], t[5] - t[2]], [t[6] - t[0], t[7] - t[1], t[8] - t[2]]);
            let n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
            let l = hypot(&n);
            let n = n.map(|v| v / if l == 0.0 { 1.0 } else { l });
            self.nor.extend(n.iter().chain(&n).chain(&n));
        }
        (self.pos.len() - from) / 3
    }
}
/// The data of the file so far, with what the file says of each list in it.
#[derive(Default)]
struct Parts { views: Vec<Value>, accessors: Vec<Value>, data: Vec<u8> }
impl Parts {
    fn add(&mut self, list: &[f64], bounds: bool) -> usize {
        self.views.push(json!({ "buffer": 0, "byteOffset": self.data.len(), "byteLength": list.len() * 4, "target": 34962 }));
        let mut about = json!({ "bufferView": self.views.len() - 1, "componentType": 5126, "count": list.len() / 3, "type": "VEC3" });
        if bounds {
            let edge = |from: f64, f: fn(f64, f64) -> f64| (0..3).map(|k| r6(list.iter().skip(k).step_by(3).fold(from, |m, v| f(m, *v)))).collect::<Value>();
            about["min"] = edge(f64::INFINITY, f64::min); about["max"] = edge(f64::NEG_INFINITY, f64::max);
        }
        self.accessors.push(about);
        self.data.extend(list.iter().flat_map(|v| (*v as f32).to_le_bytes()));
        self.accessors.len() - 1
    }
}
/// One root node named after the part with its mesh (a painted primitive with vertex colours, and one
/// primitive per lit colour), and a child "<id>-colonly" with the boxes that stand in the way.
/// `slots` are colours chosen in place of the kit's own.
pub fn part_to_glb(id: &str, slots: &[(&str, &'static str)]) -> Result<Vec<u8>, String> {
    let p = part(id).ok_or_else(|| format!("Unknown kit part: {id}"))?;
    let mut groups: Vec<Group> = Vec::new();
    for s in place(id, [0.0; 3], 0, |c| hex_colour(c, slots)) {
        let glow = s.kind == Some("glow");
        let key = if glow { format!("glow {}", s.colour) } else { "paint".into() };
        let at = groups.iter().position(|g| g.key == key).unwrap_or_else(|| { groups.push(Group { key, glow: glow.then(|| linear(s.colour)), ..Group::default() }); groups.len() - 1 });
        let points = groups[at].add(s.mesh, s.at, s.size, s.turn.rem_euclid(2) == 1);
        for _ in 0..points { groups[at].col.extend(linear(s.colour)); }
    }
    let mut solid = Group::default();
    for b in &p.collision { solid.add("box", [b[0], b[1], b[2]], [b[3], b[4], b[5]], false); }

    let mut parts = Parts::default();
    let paint = |name: String, c: Value| json!({ "name": name, "pbrMetallicRoughness": { "baseColorFactor": c, "metallicFactor": 0, "roughnessFactor": 1 } });
    let (mut materials, mut primitives) = (vec![paint("city_paint".into(), json!([1, 1, 1, 1]))], Vec::new());
    for g in &groups {
        let mut attributes = json!({ "POSITION": parts.add(&g.pos, true), "NORMAL": parts.add(&g.nor, false) });
        let material = if let Some(c) = g.glow {
            let c = c.map(r6);
            let mut m = paint(format!("city_{}", g.key.replacen(" #", "_", 1)), json!([c[0], c[1], c[2], 1]));
            m["emissiveFactor"] = json!(c);
            materials.push(m);
            materials.len() - 1
        } else { attributes["COLOR_0"] = json!(parts.add(&g.col, false)); 0 };
        primitives.push(json!({ "attributes": attributes, "material": material, "mode": 4 }));
    }
    let mut meshes = vec![json!({ "name": id, "primitives": primitives })];
    let mut nodes = vec![json!({ "name": id, "mesh": 0, "extras": { "liminalCityKit": 1, "category": p.category, "title": p.name, "size": p.size.map(js::num) } })];
    if !solid.pos.is_empty() {
        meshes.push(json!({ "name": format!("{id}-col"), "primitives": [{ "attributes": { "POSITION": parts.add(&solid.pos, true), "NORMAL": parts.add(&solid.nor, false) }, "mode": 4 }] }));
        nodes.push(json!({ "name": format!("{id}-colonly"), "mesh": 1 }));
        nodes[0]["children"] = json!([1]);
    }
    let mut head = js::stringify(&json!({ "asset": { "version": "2.0", "generator": "LIMINAL OS city kit" }, "scene": 0, "scenes": [{ "name": id, "nodes": [0] }], "nodes": nodes, "meshes": meshes, "materials": materials,
        "accessors": parts.accessors, "bufferViews": parts.views, "buffers": [{ "byteLength": parts.data.len() }] }));
    while head.encode_utf16().count() % 4 != 0 { head.push(' '); }
    let mut out = Vec::with_capacity(28 + head.len() + parts.data.len());
    for n in [0x4654_6c67, 2, 28 + head.len() as u32 + parts.data.len() as u32, head.len() as u32, 0x4e4f_534a] { out.extend(u32::to_le_bytes(n)); }
    out.extend(head.as_bytes());
    for n in [parts.data.len() as u32, 0x004e_4942] { out.extend(u32::to_le_bytes(n)); }
    out.extend(parts.data);
    Ok(out)
}
