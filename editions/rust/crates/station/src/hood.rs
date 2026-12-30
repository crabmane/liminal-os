//! The Crew Neighborhood (src/ui/neighborhood.mjs): a hand-built district on the four wing slots
//! south of the atrium, where crew with no open session go.
use crate::geo::{Theme, Tile, Wing, SIZE};

pub const X: i32 = -2;
pub const Y: i32 = 12;
pub const W: i32 = 2 * SIZE;
pub const H: i32 = 2 * SIZE;
pub fn in_hood(cx: i32, cy: i32) -> bool { (cx == -2 || cx == -1) && (cy == 1 || cy == 2) }
pub fn tile(x: i32, y: i32) -> bool { x >= X && y >= Y && x < X + W && y < Y + H }
/// One letter per tile, west to east:
/// = street  . paving  , grass  p porch (walkable); h home  T tree  l lamp  C café  t table
/// b bench  F fountain  g garden bed  e hedge  f flowers  L library  W workshop  P power shed.
const PLAN: [&[u8; 14]; 14] = [
    b"efe=efeefe=efe", b"hTh=CCC,gg=LWP", b"p,p=.t.,..=...", b"==============", b"T,,=T,g,gT=T,T", b"hp,=,b..b,=..,", b"T,l=..FF..=,,,",
    b"T,,=..FF..=,ph", b"hp,=,b..b,=,,,", b"T,,=T,..,T=lph", b"==============", b",,,=......=,,,", b"p,p=T,pp,T=p,p", b"hTh=,ThhT,=hTh",
];
pub fn kind(x: i32, y: i32) -> Option<u8> { tile(x, y).then(|| PLAN[(y - Y) as usize][(x - X) as usize]) }
pub fn open(x: i32, y: i32) -> bool { kind(x, y).is_some_and(|k| b"=.,p".contains(&k)) }
pub const THEME: Theme = Theme { id: "hood", name: "Crew Neighborhood", a: 0x7d8f86, b: 0x687a76, wall: 0x4a4f6b, lamp: 0xffe0a8 };
pub fn wing(cx: i32, cy: i32) -> Wing {
    let (x0, y0) = (X + (cx + 2) * SIZE, Y + (cy - 1) * SIZE);
    let grid = std::array::from_fn(|y| std::array::from_fn(|x| open(x0 + x as i32, y0 + y as i32)));
    Wing { cx, cy, grid, theme: THEME, hub: false, hood: true }
}
const fn at(i: i32, j: i32) -> Tile { (X + i, Y + j) }
/// Homes in the order crew move in: the house and its porch.
pub const HOMES: [(Tile, Tile); 12] = [
    (at(0, 1), at(0, 2)), (at(2, 1), at(2, 2)), (at(13, 7), at(12, 7)), (at(13, 9), at(12, 9)), (at(0, 5), at(1, 5)), (at(0, 8), at(1, 8)),
    (at(6, 13), at(6, 12)), (at(7, 13), at(7, 12)), (at(0, 13), at(0, 12)), (at(2, 13), at(2, 12)), (at(11, 13), at(11, 12)), (at(13, 13), at(13, 12)),
];
pub fn hangout(what: &str) -> Option<&'static [Tile]> {
    const SOCIAL: [Tile; 7] = [at(4, 2), at(6, 2), at(7, 1), at(7, 2), at(4, 3), at(5, 3), at(6, 3)];
    const WANDER: [Tile; 9] = [at(6, 5), at(7, 5), at(5, 6), at(8, 6), at(5, 7), at(8, 7), at(6, 8), at(7, 8), at(5, 9)];
    const ARCHIVE: [Tile; 3] = [at(11, 2), at(11, 3), at(10, 2)];
    const WORKSHOP: [Tile; 2] = [at(12, 2), at(12, 3)];
    const GENERATOR: [Tile; 2] = [at(13, 2), at(13, 3)];
    const HYDRO: [Tile; 4] = [at(8, 2), at(9, 2), at(8, 3), at(9, 3)];
    const OVERFLOW: [Tile; 6] = [at(4, 11), at(5, 11), at(6, 11), at(7, 11), at(8, 11), at(9, 11)];
    Some(match what {
        "socialize" => &SOCIAL, "wander" => &WANDER, "archive" => &ARCHIVE, "workshop" => &WORKSHOP,
        "generator" => &GENERATOR, "hydroponics" => &HYDRO, "overflow" => &OVERFLOW, _ => return None,
    })
}
pub fn role_job(role: &str) -> &'static str { match role { "Builder" => "workshop", "Reviewer" => "generator", "Researcher" => "hydroponics", _ => "archive" } }
/// Signs over a building tile: the words, the tile and the ink.
pub const SIGNS: [(&str, (f64, f64), u32); 4] = [("NIGHT OWL CAFÉ", (3.0, 13.0), 0xffd49d), ("GARDEN PLOTS", (6.5, 13.0), 0xbaf4d1), ("WORK YARD", (10.0, 13.0), 0xd8b4ff), ("PARK", (4.5, 18.5), 0xbaf4d1)];
pub const BANNER: (&str, (f64, f64), u32) = ("CREW NEIGHBORHOOD", (8.0, 15.0), 0xffe0a8);
pub fn name(k: u8) -> Option<&'static str> {
    Some(match k { b'C' => "Night Owl Café", b'g' => "Garden plot (hydroponics job)", b'L' => "Library (archive job)", b'W' => "Workshop (workshop job)",
        b'P' => "Power shed (generator job)", b'F' => "Fountain", _ => return None })
}
