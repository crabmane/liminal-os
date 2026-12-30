//! The gate for 3D models an owner brings in: the reading half of src/core/city/glb.mjs. It takes
//! only static triangle meshes with positions and optional colours, follows no link out of the file,
//! and refuses anything oversized, sparse, compressed or malformed. Writing a kit part as a file
//! is `liminal_city::glb`.
use liminal_base::{js, Fail, Res, Value};
use std::collections::HashSet;

pub struct Limits { pub bytes: usize, pub triangles: usize, pub nodes: usize, pub depth: usize, pub extent: f64, pub side: f64 }
/// Nine numbers per triangle in each list; the middle of the model's base is at the origin.
#[derive(Clone, Debug, PartialEq)]
pub struct Mesh { pub positions: Vec<f32>, pub colors: Vec<f32>, pub triangles: usize, pub size: [f64; 3] }
type Try<T> = Result<T, String>;
type Matrix = [f64; 16];

macro_rules! no { ($($t:tt)*) => { return Err(format!($($t)*)) } }
/// Whatever is wrong with a file in a way no check names.
fn damaged<T>() -> Try<T> { Err("it is damaged.".into()) }
fn word(b: &[u8], at: usize) -> Try<u32> { b.get(at..at + 4).and_then(|s| s.try_into().ok()).map(u32::from_le_bytes).map_or_else(damaged, Ok) }
fn list(v: Option<&Value>) -> Try<&[Value]> { match v { None => Ok(&[]), Some(Value::Array(a)) => Ok(a), _ => damaged() } }
/// `items[index]`, where the index is whatever the file says.
fn pick<'a>(items: &'a [Value], index: Option<&Value>) -> Option<&'a Value> { index.and_then(js::safe_int).and_then(|i| items.get(usize::try_from(i).ok()?)).filter(|v| js::truthy(v)) }
fn floats(v: &Value) -> Option<Vec<f64>> { v.as_array()?.iter().map(Value::as_f64).collect() }
/// A number that may be missing. Anything else there is not a number at all.
fn number(v: Option<&Value>, missing: f64) -> f64 { match v { None | Some(Value::Null) => missing, Some(v) => v.as_f64().unwrap_or(f64::NAN) } }

fn times(a: &Matrix, b: &Matrix) -> Matrix {
    let mut o = [0.0; 16];
    for c in 0..4 { for r in 0..4 { o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; } }
    o
}
fn local(node: &Value) -> Try<Matrix> {
    if let Some(m) = node.get("matrix") { return floats(m).and_then(|m| m.try_into().ok()).ok_or_else(|| "a node has a bad matrix.".into()); }
    fn part<const N: usize>(v: &Value, rest: [f64; N]) -> Try<[f64; N]> { if v.is_null() { return Ok(rest); } floats(v).and_then(|v| v.try_into().ok()).ok_or_else(|| "a node has a bad transform.".into()) }
    let (t, [x, y, z, w], s) = (part(&node["translation"], [0.0; 3])?, part(&node["rotation"], [0.0, 0.0, 0.0, 1.0])?, part(&node["scale"], [1.0; 3])?);
    Ok([(1.0 - 2.0 * (y * y + z * z)) * s[0], 2.0 * (x * y + z * w) * s[0], 2.0 * (x * z - y * w) * s[0], 0.0,
        2.0 * (x * y - z * w) * s[1], (1.0 - 2.0 * (x * x + z * z)) * s[1], 2.0 * (y * z + x * w) * s[1], 0.0,
        2.0 * (x * z + y * w) * s[2], 2.0 * (y * z - x * w) * s[2], (1.0 - 2.0 * (x * x + y * y)) * s[2], 0.0, t[0], t[1], t[2], 1.0])
}
/// Bytes of one number of a component type.
fn width(kind: i64) -> Option<usize> { match kind { 5120 | 5121 => Some(1), 5122 | 5123 => Some(2), 5125 | 5126 => Some(4), _ => None } }

struct Reader<'a> {
    file: &'a Value, limits: &'a Limits, bin: &'a [u8], views: &'a [Value], accessors: &'a [Value], meshes: &'a [Value], nodes: &'a [Value],
    /// Every number read counts against one budget, so a file that names one small mesh a great many times ends too.
    work: f64, seen: HashSet<i64>, positions: Vec<f64>, colors: Vec<f64>, min: [f64; 3], max: [f64; 3],
}
impl Reader<'_> {
    fn read(&mut self, index: Option<&Value>, want: &str, float_only: bool) -> Try<Vec<f32>> {
        let Some(a) = pick(self.accessors, index).filter(|a| a.get("sparse").is_none()) else { no!("it uses data this app does not read.") };
        let kind = js::safe_int(&a["componentType"]).unwrap_or(0);
        let shape = a["type"].as_str().unwrap_or("");
        let count = match shape { "SCALAR" => 1, "VEC2" => 2, "VEC3" => 3, "VEC4" => 4, "MAT4" => 16, _ => 0 };
        let (Some(bytes), Some(v), true) = (width(kind), pick(self.views, a.get("bufferView")), count > 0 && (shape == want || want == "VEC3" && shape == "VEC4")) else { no!("a mesh attribute has an unexpected type.") };
        if float_only && kind != 5126 { no!("positions must be floating point."); }
        let most = self.limits.triangles as f64 * 3.0;
        let Some(n) = js::safe_int(&a["count"]).filter(|n| *n >= 0 && *n as f64 <= most) else { no!("it is too large.") };
        self.work += n as f64 + 1.0;
        if self.work > most * 16.0 { no!("it is too large."); }
        let whole = (bytes * count) as f64;
        let (stride, from) = (number(v.get("byteStride"), whole), number(v.get("byteOffset"), 0.0));
        let start = from + number(a.get("byteOffset"), 0.0);
        let past = n > 0 && start + (n - 1) as f64 * stride + whole > from + number(v.get("byteLength"), f64::NAN);
        if start.fract() != 0.0 || start < 0.0 || stride < whole || from + number(v.get("byteLength"), 0.0) > self.bin.len() as f64 || past { no!("a mesh reads past the end of its data."); }
        let scale = match kind { 5121 if js::truthy(&a["normalized"]) => 255.0, 5123 if js::truthy(&a["normalized"]) => 65535.0, _ => 1.0 };
        let mut out = vec![0f32; n as usize * 3];
        for i in 0..n as usize {
            for k in 0..count.min(3) {
                let at = start + i as f64 * stride + (k * bytes) as f64;
                let Some(b) = Some(at).filter(|at| at.is_finite()).and_then(|at| self.bin.get(at as usize..at as usize + bytes)) else { return damaged() };
                let value = match kind {
                    5120 => f64::from(b[0] as i8), 5121 => f64::from(b[0]),
                    5122 => f64::from(i16::from_le_bytes([b[0], b[1]])), 5123 => f64::from(u16::from_le_bytes([b[0], b[1]])),
                    5125 => f64::from(u32::from_le_bytes([b[0], b[1], b[2], b[3]])), _ => f64::from(f32::from_le_bytes([b[0], b[1], b[2], b[3]])),
                };
                out[i * 3 + k] = (value / scale) as f32;
            }
        }
        Ok(out)
    }
    fn visit(&mut self, index: &Value, parent: &Matrix, depth: usize) -> Try<()> {
        let Some(node) = pick(self.nodes, Some(index)).filter(|_| depth <= self.limits.depth && self.seen.insert(js::safe_int(index).unwrap_or(-1))) else { no!("its node tree is damaged.") };
        let world = times(parent, &local(node)?);
        let name = js::head(node["name"].as_str().unwrap_or(""), 80);
        let collision = name.ends_with("-col") || name.ends_with("-colonly") || name.starts_with("UCX_");
        if !collision && node.get("mesh").is_some() {
            let Some(parts) = pick(self.meshes, node.get("mesh")).and_then(|m| m["primitives"].as_array()) else { no!("a node names a mesh that is not there.") };
            for p in parts { self.primitive(p, &world)?; }
        }
        match &node["children"] { Value::Null => Ok(()), Value::Array(c) => c.iter().try_for_each(|c| self.visit(c, &world, depth + 1)), _ => damaged() }
    }
    fn primitive(&mut self, p: &Value, w: &Matrix) -> Try<()> {
        if p.is_null() { return damaged(); }
        if number(p.get("mode"), 4.0) != 4.0 { no!("only triangle meshes are read."); }
        let Some(at) = p["attributes"].get("POSITION") else { no!("a mesh has no positions.") };
        let pos = self.read(Some(at), "VEC3", true)?;
        let col = p["attributes"].get("COLOR_0").map(|at| self.read(Some(at), "VEC3", false)).transpose()?;
        let base = self.file["materials"].as_array().and_then(|m| pick(m, p.get("material"))).and_then(|m| m["pbrMetallicRoughness"]["baseColorFactor"].as_array())
            .filter(|b| b.iter().take(3).all(Value::is_number)).map(|b| [0, 1, 2].map(|i| b.get(i).and_then(Value::as_f64).unwrap_or(f64::NAN)));
        let tint = base.unwrap_or([1.0; 3]);
        let order = match p.get("indices") {
            None => None,
            Some(i) => {
                if !pick(self.accessors, Some(i)).is_some_and(|a| a["type"] == "SCALAR" && [5121, 5123, 5125].iter().any(|k| a["componentType"] == *k)) { no!("a mesh has bad indices."); }
                Some(self.read(Some(i), "SCALAR", false)?)
            }
        };
        let points = pos.len() / 3;
        let count = order.as_ref().map_or(points, |o| o.len() / 3);
        if count % 3 != 0 { no!("a mesh is not made of whole triangles."); }
        if self.positions.len() / 9 + count / 3 > self.limits.triangles { no!("it has more than {} triangles.", self.limits.triangles); }
        for i in 0..count {
            let v = order.as_ref().map_or(i as f64, |o| f64::from(o[i * 3]));
            if !(v >= 0.0 && v < points as f64) { no!("a mesh index is out of range."); }
            // Half an index, from a file that calls its indices normalized, names no point.
            let at = |k: usize| if v.fract() == 0.0 { f64::from(pos[v as usize * 3 + k]) } else { f64::NAN };
            let (x, y, z) = (at(0), at(1), at(2));
            for k in 0..3 {
                let q = w[k] * x + w[4 + k] * y + w[8 + k] * z + w[12 + k];
                if !q.is_finite() || q.abs() > self.limits.extent { no!("a point lies outside any sensible size."); }
                self.min[k] = self.min[k].min(q);
                self.max[k] = self.max[k].max(q);
                self.positions.push(q);
            }
            for k in 0..3 {
                let c = col.as_ref().map_or(1.0, |c| f64::from(c[v as usize * 3 + k])) * tint[k];
                self.colors.push(if c.is_finite() { c.clamp(0.0, 1.0) } else { 1.0 });
            }
        }
        Ok(())
    }
}
/// A refused extension's name as the refusal may quote it.
fn quoted(v: &Value) -> String {
    let text = match v { Value::String(s) => s.clone(), Value::Object(_) => "[object Object]".into(), v => js::stringify(v) };
    text.encode_utf16().take(40).map(|c| if (0x20..=0x7e).contains(&c) { c as u8 as char } else { '?' }).collect()
}
fn check(bytes: &[u8], limits: &Limits) -> Try<Mesh> {
    if bytes.len() < 28 || bytes.len() > limits.bytes { no!("it must be a GLB of at most {} MB.", js::round(limits.bytes as f64 / 1_048_576.0)); }
    if word(bytes, 0)? != 0x4654_6c67 || word(bytes, 4)? != 2 { no!("it is not binary glTF 2.0."); }
    if word(bytes, 8)? as usize != bytes.len() { no!("its stated length is wrong."); }
    let end = 20 + word(bytes, 12)? as usize;
    if word(bytes, 16)? != 0x4e4f_534a || end > bytes.len() { no!("its first chunk is not JSON."); }
    let text = std::str::from_utf8(&bytes[20..end]).ok().map(|t| t.strip_prefix('\u{feff}').unwrap_or(t));
    let Some(file) = text.and_then(js::parse) else { no!("its JSON cannot be read.") };
    if file["asset"]["version"] != "2.0" { no!("it is not glTF 2.0."); }
    if let Some(e) = file["extensionsRequired"].as_array().and_then(|e| e.first()) { no!("it needs an extension ({}).", quoted(e)); }
    let buffers = list(file.get("buffers"))?;
    if buffers.len() > 1 || buffers.iter().any(|b| b.get("uri").is_some()) { no!("it refers to data outside the file."); }
    if list(file.get("images"))?.iter().any(|i| i.get("uri").is_some()) { no!("it refers to an image outside the file."); }
    let mut bin: &[u8] = &[];
    if end + 8 <= bytes.len() {
        let len = word(bytes, end)? as usize;
        if word(bytes, end + 4)? != 0x004e_4942 || end + 8 + len > bytes.len() { no!("its data chunk is damaged."); }
        bin = &bytes[end + 8..end + 8 + len];
    }
    let nodes = list(file.get("nodes"))?;
    let mut r = Reader { limits, bin, views: list(file.get("bufferViews"))?, accessors: list(file.get("accessors"))?, meshes: list(file.get("meshes"))?, nodes, file: &file, work: 0.0, seen: HashSet::new(), positions: vec![], colors: vec![], min: [f64::INFINITY; 3], max: [f64::NEG_INFINITY; 3] };
    if nodes.len() > limits.nodes { no!("it has too many nodes."); }
    // A node has one parent, so a tree has fewer links than nodes.
    let mut linked = HashSet::new();
    let mut links = 0;
    for n in nodes { for c in list(n.get("children"))? { links += 1; if links > nodes.len() { no!("its node tree is damaged."); } linked.insert(js::safe_int(c)); } }
    let scene = file["scenes"].as_array().and_then(|s| pick(s, Some(&file["scene"]).filter(|s| !s.is_null()).or(Some(&Value::from(0)))));
    let roots = match scene.map_or(&Value::Null, |s| &s["nodes"]) {
        Value::Null => (0..nodes.len() as i64).filter(|i| !linked.contains(&Some(*i))).map(Value::from).collect(),
        Value::Array(a) => a.clone(),
        _ => return damaged(),
    };
    for root in &roots { r.visit(root, &[1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0], 0)?; }
    if r.positions.is_empty() { no!("it holds no triangles."); }
    let size = [0, 1, 2].map(|i| r.max[i] - r.min[i]);
    let most = size.iter().copied().fold(0.0, f64::max);
    if most > limits.side { no!("it is {} m across; a model in the city is at most {} m. Scale it down in the program that made it.", most.ceil(), limits.side); }
    if most < 0.05 { no!("it is smaller than 5 cm."); }
    let off = [(r.min[0] + r.max[0]) / 2.0, r.min[1], (r.min[2] + r.max[2]) / 2.0];
    let positions: Vec<f32> = r.positions.iter().enumerate().map(|(i, v)| (f64::from(*v as f32) - off[i % 3]) as f32).collect();
    // The file keeps colours in linear light; the city draws in display values.
    let colors = r.colors.iter().map(|c| { let c = f64::from(*c as f32); (if c <= 0.003_130_8 { c * 12.92 } else { 1.055 * c.powf(1.0 / 2.4) - 0.055 }) as f32 }).collect();
    Ok(Mesh { triangles: positions.len() / 9, positions, colors, size: size.map(|v| js::round(v * 100.0) / 100.0) })
}
/// A `.glb` file as the city keeps it, or a plain reason why not.
pub fn from_glb(bytes: &[u8], max_bytes: usize, max_triangles: usize, max_side: f64) -> Res<Mesh> {
    check(bytes, &Limits { bytes: max_bytes, triangles: max_triangles, nodes: 500, depth: 16, extent: 1000.0, side: max_side }).map_err(|why| Fail(format!("This 3D file cannot be used: {why}")))
}
#[cfg(test)]
mod tests {
    use super::*;
    /// Every part the city writes comes through the same gate as a stranger's file, collision boxes left out.
    #[test]
    fn a_part_the_city_wrote_is_read_back() {
        for p in liminal_city::kit::kit() {
            let bytes = liminal_city::glb::part_to_glb(p.id, &[]).unwrap();
            let m = from_glb(&bytes, 8 << 20, 100_000, 100.0).unwrap_or_else(|e| panic!("{}: {}", p.id, e.0));
            assert!(m.triangles >= p.solids.len() * 8 && m.size.iter().all(|s| *s <= 60.0), "{}", p.id);
            assert!(from_glb(&bytes[..bytes.len() - 4], 8 << 20, 100_000, 100.0).is_err());
        }
    }
}
