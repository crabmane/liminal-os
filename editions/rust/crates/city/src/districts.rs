//! The twelve districts, the grid they stand on, and what lies past them (src/core/city/districts.mjs).
use crate::{contract, data, hash_text, mixed, types::Opens};
use std::sync::OnceLock;

pub const CHUNK: i64 = contract::CHUNK as i64; // metres per block side
pub const ROAD: i64 = 8; // road strip along a block's west and north edge
pub const DISTRICT_CHUNKS: i64 = contract::DISTRICT_CHUNKS as i64;
pub const ORIGIN: (i64, i64) = (contract::ORIGIN.0 as i64, contract::ORIGIN.1 as i64);
pub const FLOOR: i64 = 4; // metres per floor

/// A lot inside a block: x, z, width, depth in metres.
pub type Lot = [i64; 4];
pub struct Zone { pub floors: (i64, i64), pub styles: Vec<&'static str>, pub patterns: Vec<&'static str> }
pub struct Landmark { pub slug: &'static str, pub kind: &'static str, pub at: (i64, i64, usize), pub name: Option<&'static str>, pub style: Option<&'static str>, pub floors: Option<i64>, pub opens: Option<Opens> }
pub struct District {
    pub id: &'static str, pub n: &'static str, pub name: &'static str, pub grid: (i64, i64), pub colony: &'static str, pub zone: &'static str,
    pub color: &'static str, pub ground: &'static str, pub blurb: &'static str, pub plan: Vec<Vec<&'static str>>, pub landmarks: Vec<Landmark>,
}
struct Tables { patterns: Vec<(&'static str, Vec<Lot>)>, zones: Vec<(&'static str, Zone)>, districts: Vec<District> }
fn tables() -> &'static Tables {
    static T: OnceLock<Tables> = OnceLock::new();
    T.get_or_init(|| {
        let list = |v: &'static serde_json::Value| v.as_array().into_iter().flatten().map(data::text).collect::<Vec<_>>();
        let whole = |v: &serde_json::Value, i: usize| data::whole(&v[i]);
        Tables {
            patterns: data::map("patterns").iter().map(|(k, v)| (k.as_str(), v.as_array().into_iter().flatten().map(|l| std::array::from_fn(|i| whole(l, i))).collect())).collect(),
            zones: data::map("zones").iter().map(|(k, v)| (k.as_str(), Zone { floors: (whole(&v["floors"], 0), whole(&v["floors"], 1)), styles: list(&v["styles"]), patterns: list(&v["patterns"]) })).collect(),
            districts: data::rows("districts").iter().map(|d| District {
                id: data::text(&d["id"]), n: data::text(&d["n"]), name: data::text(&d["name"]), grid: (whole(&d["grid"], 0), whole(&d["grid"], 1)), colony: data::text(&d["colony"]), zone: data::text(&d["zone"]),
                color: data::text(&d["color"]), ground: data::text(&d["ground"]), blurb: data::text(&d["blurb"]), plan: d["plan"].as_array().into_iter().flatten().map(list).collect(),
                landmarks: d["landmarks"].as_array().into_iter().flatten().map(|m| Landmark { slug: data::text(&m["slug"]), kind: data::text(&m["type"]), at: (whole(&m["at"], 0), whole(&m["at"], 1), whole(&m["at"], 2) as usize),
                    name: m["name"].as_str(), style: m["style"].as_str(), floors: m["floors"].as_i64(), opens: Opens::read(&m["opens"]) }).collect(),
            }).collect(),
        }
    })
}
pub fn districts() -> &'static [District] { &tables().districts }
pub fn district(id: &str) -> Option<&'static District> { districts().iter().find(|d| d.id == id) }
/// The lots of a block pattern; one nobody knows has none.
pub fn lots(pattern: &str) -> &'static [Lot] { tables().patterns.iter().find(|p| p.0 == pattern).map_or(&[], |p| &p.1) }
pub fn zones() -> &'static [(&'static str, Zone)] { &tables().zones }
pub fn zone(id: &str) -> Option<&'static Zone> { zones().iter().find(|z| z.0 == id).map(|z| &z.1) }

/// Where a block is: its district, that district's place on the grid, and the block's place in it.
pub struct Where { pub id: String, pub core: Option<&'static District>, pub grid: (i64, i64), pub i: i64, pub j: i64 }
pub fn district_at(cx: i64, cz: i64) -> Where {
    let (x, z) = (cx - ORIGIN.0, cz - ORIGIN.1);
    let grid = (x.div_euclid(DISTRICT_CHUNKS), z.div_euclid(DISTRICT_CHUNKS));
    let core = districts().iter().find(|d| d.grid == grid);
    Where { id: core.map_or_else(|| format!("outer_{}_{}", grid.0, grid.1), |d| d.id.to_owned()), core, grid, i: x.rem_euclid(DISTRICT_CHUNKS), j: z.rem_euclid(DISTRICT_CHUNKS) }
}
/// The grid place in an id like `outer_4_-1`.
pub fn outer_grid(id: &str) -> Option<(i64, i64)> { let (x, z) = id.strip_prefix("outer_")?.split_once('_')?; Some((digits(x)?, digits(z)?)) }
/// `-?\d+` as a number. More digits than a number holds is no place in the city.
pub(crate) fn digits(s: &str) -> Option<i64> { s.strip_prefix('-').unwrap_or(s).bytes().all(|c| c.is_ascii_digit()).then(|| s.parse().ok()).flatten() }
/// The name a district past the twelve has until its owner gives it one.
pub fn outer_name(seed: &str, dx: i64, dz: i64) -> String {
    let h = mixed(hash_text(&format!("{seed}:district")), &[dx, dz]) as usize;
    format!("{} {}", contract::OUTER_A[h % contract::OUTER_A.len()], contract::OUTER_B[(h >> 8) % contract::OUTER_B.len()])
}
/// The blocks of a district, both corners included; or, from `district_bounds`, its metres.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Span { pub x0: i64, pub z0: i64, pub x1: i64, pub z1: i64 }
impl Span { /// Row by row, west to east.
    pub fn each(self) -> impl Iterator<Item = (i64, i64)> { (self.z0..=self.z1).flat_map(move |z| (self.x0..=self.x1).map(move |x| (x, z))) } }
pub fn district_chunks(grid: (i64, i64)) -> Span {
    let (x0, z0) = (ORIGIN.0 + grid.0 * DISTRICT_CHUNKS, ORIGIN.1 + grid.1 * DISTRICT_CHUNKS);
    Span { x0, z0, x1: x0 + DISTRICT_CHUNKS - 1, z1: z0 + DISTRICT_CHUNKS - 1 }
}
pub fn district_bounds(grid: (i64, i64)) -> Span {
    let c = district_chunks(grid);
    Span { x0: c.x0 * CHUNK, z0: c.z0 * CHUNK, x1: (c.x1 + 1) * CHUNK, z1: (c.z1 + 1) * CHUNK }
}
