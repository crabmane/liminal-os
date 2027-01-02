#![forbid(unsafe_code)]
//! The Infinite City's shared core: pure data and functions, one module per file of src/core/city.
//! It does not read profiles, dispatch work, or grant permissions.
//! Its tables are data.json, written from the original by scripts/rust-city.mjs.
pub mod atmosphere;
pub mod brakes;
mod contract;
pub mod cine;
pub mod cull;
pub mod data;
pub mod depths;
pub mod districts;
pub mod folk;
pub mod furnish;
pub mod game;
pub mod generate;
pub mod glb;
pub mod interior;
pub mod kit;
pub mod live;
pub mod looks;
pub mod meshes;
pub mod people;
pub mod records;
pub mod registry;
pub mod rides;
pub mod scene;
pub mod scenes;
pub mod schema;
pub mod spaces;
pub mod templates;
pub mod transit;
pub mod types;
pub mod walk;
pub mod walks;
pub use contract::{CHUNK, DEFAULT_SEED, DISTRICT_CHUNKS, DISTRICTS, ORIGIN, PANELS};
pub const GRID_LIMIT: i32 = 4000;

pub fn hash_text(text: &str) -> u32 {
    // JS charCodeAt reads UTF-16 code units, including surrogate pairs.
    text.encode_utf16().fold(0x811c9dc5, |h, c| (h ^ u32::from(c)).wrapping_mul(0x01000193))
}
pub fn mix(mut h: u32, values: &[i32]) -> u32 {
    for &v in values {
        h ^= v as u32;
        h = (h ^ (h >> 16)).wrapping_mul(0x85ebca6b);
        h = (h ^ (h >> 13)).wrapping_mul(0xc2b2ae35);
        h ^= h >> 16;
    }
    h
}
/// `mix` over whole JavaScript numbers: each is cut to 32 bits, as `| 0` does.
pub(crate) fn mixed(h: u32, values: &[i64]) -> u32 { values.iter().fold(h, |h, &v| mix(h, &[v as i32])) }
pub struct Rng(u32);
impl Rng {
    /// The next draw taken modulo a small count.
    pub(crate) fn below(&mut self, n: usize) -> usize { self.next_u32() as usize % n }
    pub fn new(seed: u32) -> Self { Self(if seed == 0 { 0x9e3779b9 } else { seed }) }
    pub fn next_u32(&mut self) -> u32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 17;
        self.0 ^= self.0 << 5;
        self.0
    }
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Grid { pub x: i32, pub z: i32 }
impl Grid {
    pub fn new(x: i32, z: i32) -> Result<Self, &'static str> {
        if !(-GRID_LIMIT..=GRID_LIMIT).contains(&x) || !(-GRID_LIMIT..=GRID_LIMIT).contains(&z) {
            return Err("district coordinates must be between -4000 and 4000");
        }
        Ok(Self { x, z })
    }
}
fn district_id(g: Grid) -> String {
    match DISTRICTS.iter().find(|d| d.2 == g.x && d.3 == g.z) {
        Some(d) => d.0.to_owned(),
        None => format!("outer_{}_{}", g.x, g.z),
    }
}
pub fn district_name(seed: &str, g: Grid) -> String {
    if let Some(d) = DISTRICTS.iter().find(|d| d.2 == g.x && d.3 == g.z) {
        return d.1.to_owned();
    }
    let h = mix(hash_text(&format!("{seed}:district")), &[g.x,g.z]);
    format!("{} {}", contract::OUTER_A[h as usize % contract::OUTER_A.len()],
        contract::OUTER_B[(h >> 8) as usize % contract::OUTER_B.len()])
}
#[derive(Debug, PartialEq, Eq)]
pub struct DistrictAt { pub id: String, pub grid: Grid, pub i: i32, pub j: i32 }
pub fn district_at(cx: i32, cz: i32) -> Result<DistrictAt, &'static str> {
    let n = i64::from(DISTRICT_CHUNKS);
    let x = i64::from(cx) - i64::from(ORIGIN.0);
    let z = i64::from(cz) - i64::from(ORIGIN.1);
    // i32 inputs and division by 3 guarantee the quotients fit in i32.
    let grid = Grid::new(x.div_euclid(n) as i32, z.div_euclid(n) as i32)?;
    Ok(DistrictAt { id: district_id(grid), grid, i: x.rem_euclid(n) as i32, j: z.rem_euclid(n) as i32 })
}
fn row(n: i32) -> String { if n >= 0 { format!("Line {}", i64::from(n)+1) } else { format!("Line R{n}") } }
fn column(n: i32) -> String {
    if (0..26).contains(&n) { format!("Line {}", (b'A' + n as u8) as char) } else { format!("Line N{n}") }
}
#[derive(Debug, PartialEq, Eq)]
pub struct Station { pub id: String, pub name: String, pub x: i64, pub z: i64, pub lines: [String;2] }
pub fn station(seed: &str, grid: Grid) -> Station {
    let name = if DISTRICTS.iter().any(|d| d.2 == grid.x && d.3 == grid.z) {
        let name = district_name(seed,grid);
        let name = name.strip_prefix("The ").unwrap_or(&name);
        name.strip_suffix(" District").unwrap_or(name).to_owned()
    } else { district_name(seed,grid) };
    let centre = |n: i32, origin: i32| (i64::from(origin)+i64::from(n)*i64::from(DISTRICT_CHUNKS)+1)*i64::from(CHUNK)+i64::from(CHUNK)/2;
    Station { id: format!("st_{}_{}",grid.x,grid.z), name, x: centre(grid.x,ORIGIN.0), z: centre(grid.z,ORIGIN.1), lines: [column(grid.x),row(grid.z)] }
}
#[derive(Debug, PartialEq, Eq)]
pub struct Leg { pub line: String, pub toward: &'static str, pub stops: u32, pub to: Grid }
#[derive(Debug, PartialEq, Eq)]
pub struct Trip { pub legs: Vec<Leg>, pub stops: u32, pub tenths: u32 }
pub fn trip(from: Grid, to: Grid) -> Result<Trip, &'static str> {
    Grid::new(from.x,from.z)?;
    Grid::new(to.x,to.z)?;
    let dx = to.x-from.x;
    let dz = to.z-from.z;
    let mut legs = Vec::with_capacity(2);
    if dx != 0 { legs.push(Leg { line: row(from.z), toward: if dx>0 {"east"} else {"west"}, stops: dx.unsigned_abs(), to: Grid { x:to.x,z:from.z } }); }
    if dz != 0 { legs.push(Leg { line: column(to.x), toward: if dz>0 {"south"} else {"north"}, stops: dz.unsigned_abs(), to }); }
    let stops = dx.unsigned_abs()+dz.unsigned_abs();
    // 1.5 minutes per boarding, .75 per stop, round to nearest tenth
    // with half up; exact integer math matches the positive JS Math.round.
    let tenths = (30*legs.len() as u32 + 15*stops).div_ceil(2);
    Ok(Trip { legs, stops, tenths })
}
impl Trip {
    pub fn words(&self) -> String {
        if self.legs.is_empty() { return "You are already there".to_owned(); }
        self.legs.iter().map(|l| format!("{} {}, {} {}",l.line,l.toward,l.stops,if l.stops==1 {"stop"} else {"stops"})).collect::<Vec<_>>().join(", then ")
    }
}
pub fn find_panels(query: &str) -> Vec<(&'static str,&'static str,&'static str)> {
    let needle=query.trim().to_lowercase();
    PANELS.iter().filter(|p| [p.0,p.1,p.2,p.3].iter().any(|s| s.to_lowercase().contains(&needle)))
        .map(|p| (p.0,p.1,p.2)).collect()
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn hash_matches_existing_contract() {
        for &(s,h) in contract::HASHES { assert_eq!(hash_text(s),h,"{s}"); }
        for &(h,v,r) in contract::MIXES { assert_eq!(mix(h,v),r); }
        let mut rng=Rng::new(mix(hash_text("liminal-city"),&[3,-7]));
        for &value in contract::RNG { assert_eq!(rng.next_u32(),value); }
    }
    #[test] fn district_grid_matches_existing_contract() {
        for &(x,z,id,gx,gz,i,j) in contract::DISTRICT_CASES {
            assert_eq!(district_at(x,z).unwrap(), DistrictAt {id:id.to_owned(),grid:Grid{x:gx,z:gz},i,j});
        }
        for &(seed,x,z,name) in contract::OUTER_CASES {
            assert_eq!(district_name(seed,Grid::new(x,z).unwrap()),name);
        }
        assert!(district_at(i32::MIN,i32::MAX).is_err());
    }
    #[test] fn stations_match_existing_contract() {
        for &(seed,x,z,id,name,mx,mz,a,b) in contract::STATIONS {
            let s=station(seed,Grid::new(x,z).unwrap());
            assert_eq!(s,Station{id:id.to_owned(),name:name.to_owned(),x:i64::from(mx),z:i64::from(mz),lines:[a.to_owned(),b.to_owned()]});
        }
    }
    #[test] fn transit_matches_existing_contract() {
        for &(x,z,tx,tz,stops,tenths,words) in contract::TRIPS {
            let t=trip(Grid::new(x,z).unwrap(),Grid::new(tx,tz).unwrap()).unwrap();
            assert_eq!((t.stops,t.tenths,t.words()),(stops,tenths,words.to_owned()));
            assert_eq!(t.legs.last().map(|l| l.to).unwrap_or(Grid{x,z}),Grid{x:tx,z:tz});
        }
        assert!(trip(Grid{x:i32::MAX,z:0},Grid{x:0,z:0}).is_err());
    }
    #[test] fn panel_directory_is_real_and_unique() {
        let ids:std::collections::HashSet<_>=PANELS.iter().map(|p| p.0).collect();
        assert_eq!(ids.len(),PANELS.len());
        assert!(find_panels("treasury").iter().any(|p| p.0=="treasury"));
        assert!(find_panels("websites").iter().any(|p| p.0=="web"));
        assert!(find_panels("xyz-unsupported").is_empty());
    }
}
