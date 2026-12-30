//! Furnished rooms to start from (src/core/home/ideas.mjs). Each is an ordinary room, built with the
//! same changes the owner has.
use super::{change, empty_room};
use liminal_base::{json, Map, Res, Value};

/// A thing: part, x, z, quarter turns, its own colours, and what is written on it. A wall thing only
/// needs to be near its wall. Small things come after what they stand on.
type Placed = (&'static str, f64, f64, i64, &'static [(&'static str, &'static str)], &'static str);
/// A finish and its two colours. An empty text anywhere in a plan means: as it is in an empty room, or in the list.
type Face = Option<(&'static str, &'static str, &'static str)>;
pub struct Plan { title: &'static str, size: [f64; 3], mood: &'static str, view: &'static str, wall: Face, floor: Face, trim: &'static str, ceiling: &'static str, things: &'static [Placed] }
const BARE: Plan = Plan { title: "", size: [7.0, 6.0, 3.0], mood: "", view: "", wall: None, floor: None, trim: "", ceiling: "", things: &[] };
pub struct Idea { pub id: &'static str, pub name: &'static str, pub about: &'static str, room: Plan }
impl Idea { pub fn room(&self) -> Res<Value> { self.room.build() } }
/// The room of a new world.
pub fn starter_room() -> Res<Value> { IDEAS[0].room() }

impl Plan {
    fn build(&self) -> Res<Value> {
        let mut room = empty_room();
        for (key, v) in [("name", self.title), ("mood", self.mood), ("view", self.view)] { if !v.is_empty() { room[key] = v.into(); } }
        let [w, d, h] = self.size.map(liminal_base::js::num);
        room["size"] = json!({"w": w, "d": d, "h": h});
        for (key, face, list) in [("wall", self.wall, super::catalog::WALLS), ("floor", self.floor, super::catalog::FLOORS)] {
            let Some((id, a, b)) = face else { continue };
            let own = list.iter().find(|f| f.0 == id).copied().unwrap_or((id, a, b));
            room["finish"][key] = json!({"id": id, "a": if a.is_empty() { own.1 } else { a }, "b": if b.is_empty() { own.2 } else { b }});
        }
        for (key, v) in [("trim", self.trim), ("ceiling", self.ceiling)] { if !v.is_empty() { room["finish"][key] = v.into(); } }
        for (part, x, z, rot, colors, text) in self.things {
            let mut op = json!({"do": "add", "part": part, "x": x, "z": z, "rot": rot});
            if !colors.is_empty() { op["c"] = colors.iter().map(|(k, v)| (k.to_string(), Value::from(*v))).collect::<Map<_, _>>().into(); }
            if !text.is_empty() { op["text"] = (*text).into(); }
            room = change(&room, &op)?;
        }
        Ok(room)
    }
}
pub const IDEAS: &[Idea] = &[
    Idea { id: "night", name: "Night desk", about: "A small warm room: bed, desk and PC under a window full of city.", room: Plan { title: "My room", size: [6.0, 5.0, 3.0], mood: "night", view: "city", wall: Some(("paint", "", "")), floor: None, trim: "#e8dcc6", ceiling: "", things: &[
        ("window_wide", 3.2, 0.0, 0, &[], ""), ("desk_night", 3.2, 0.4, 0, &[], ""), ("pc_tower", 3.0, 0.36, 0, &[], ""), ("lamp_desk", 3.75, 0.36, 0, &[], ""), ("mug_cocoa", 2.55, 0.55, 0, &[], ""),
        ("chair_desk", 3.0, 1.1, 2, &[], ""), ("bed_single", 0.55, 1.1, 0, &[], ""), ("shelf_wall", 0.0, 1.4, 3, &[], ""), ("poster_square", 0.9, 0.0, 0, &[], ""),
        ("lamp_floor", 5.55, 0.45, 0, &[], ""), ("plant_tall", 5.5, 1.4, 0, &[], ""), ("rug_round", 3.1, 2.6, 0, &[], ""), ("lamp_lantern", 3.1, 2.7, 0, &[("$a", "#ffb070")], ""),
        ("lamp_strings", 0.0, 1.3, 3, &[], ""), ("table_coffee", 0.6, 2.55, 0, &[], ""), ("lamp_mushroom", 0.6, 2.55, 0, &[], ""), ("bookcase_tall", 5.8, 3.1, 1, &[], ""),
        ("door_wood", 4.8, 5.0, 2, &[], ""), ("cat_station", 1.1, 3.2, 0, &[], ""),
    ] } },
    Idea { id: "arcade", name: "Arcade cave", about: "Cabinets, a claw machine, neon and a loud carpet.", room: Plan { title: "Arcade cave", size: [8.0, 6.0, 3.0], mood: "neon", view: "atrium", wall: Some(("paint", "#3a2660", "#241840")), floor: Some(("confetti", "", "")), trim: "#ff5fb0", ceiling: "#2b2440", things: &[
        ("arcade_cabinet", 0.6, 0.45, 0, &[], ""), ("arcade_cabinet", 1.5, 0.45, 0, &[("$a", "#8e2f55"), ("$b", "#f2c14e")], ""),
        ("arcade_cabinet", 2.4, 0.45, 0, &[("$a", "#2f6e5a"), ("$b", "#6fe0ff")], ""), ("neon_sign", 4.3, 0.0, 0, &[], "NIGHT SHIFT"), ("desk_corner", 4.5, 0.4, 0, &[("$a", "#565064")], ""),
        ("terminal_cube", 4.2, 0.35, 0, &[], ""), ("boombox", 5.15, 0.35, 0, &[], ""), ("chair_desk", 4.2, 1.15, 2, &[("$a", "#7a3fa0")], ""), ("claw_machine", 6.4, 0.45, 0, &[], ""),
        ("vending_machine", 7.5, 0.5, 0, &[], ""), ("pinball_table", 0.75, 2.5, 3, &[], ""), ("booth_seat", 7.65, 2.6, 1, &[], ""), ("table_round", 6.7, 2.6, 0, &[], ""),
        ("mug_cocoa", 6.7, 2.6, 0, &[], ""), ("rug_checker", 4.0, 3.3, 0, &[], ""), ("beanbag", 2.2, 4.8, 2, &[], ""), ("lamp_tube", 4.0, 3.0, 0, &[("$a", "#c9a0ff")], ""),
        ("clock_wall", 8.0, 4.4, 1, &[], ""), ("door_station", 4.0, 6.0, 2, &[], ""),
    ] } },
    Idea { id: "greenhouse", name: "Greenhouse den", about: "A desk among leaves, under two forest windows.", room: Plan { title: "Greenhouse den", size: [7.0, 6.0, 3.6], mood: "green", view: "forest", wall: Some(("boards", "#7d9a78", "#6c8a6a")), floor: Some(("garden", "", "")), trim: "#e8dcc6", ceiling: "", things: &[
        ("window_wide", 2.2, 0.0, 0, &[], ""), ("window_wide", 4.9, 0.0, 0, &[("$a", "#d8cfb8"), ("$b", "#5a8f52")], ""), ("desk_night", 2.2, 0.4, 0, &[("$a", "#c79a62"), ("$b", "#5a6b42")], ""),
        ("laptop_chunky", 2.1, 0.4, 0, &[], ""), ("vase_flowers", 2.8, 0.3, 0, &[], ""), ("chair_wood", 2.1, 1.1, 2, &[], ""), ("plant_planter", 4.9, 0.25, 0, &[], ""),
        ("plant_tree", 6.45, 0.6, 0, &[], ""), ("plant_tall", 0.45, 0.5, 0, &[], ""), ("plant_planter", 0.2, 2.2, 3, &[], ""), ("plant_cactus", 0.4, 3.3, 0, &[], ""),
        ("table_work", 6.6, 3.0, 1, &[], ""), ("teapot_set", 6.55, 2.6, 1, &[], ""), ("lamp_mushroom", 6.6, 3.5, 0, &[], ""), ("bench_wait", 3.6, 5.5, 2, &[], ""), ("rug_mats", 3.4, 3.2, 0, &[], ""),
        ("cushion_floor", 3.0, 3.2, 0, &[], ""), ("table_coffee", 4.0, 3.2, 0, &[], ""), ("lamp_candles", 4.0, 3.2, 0, &[], ""), ("plant_hanging", 1.2, 2.0, 0, &[], ""),
        ("plant_hanging", 5.4, 2.2, 0, &[], ""), ("lamp_lantern", 3.5, 3.0, 0, &[("$a", "#ffe08a")], ""), ("cat_station", 1.2, 4.7, 0, &[], ""), ("plant_fern", 6.4, 5.4, 0, &[], ""),
    ] } },
    Idea { id: "station", name: "Station cabin", about: "A crew bunk out past the last stop, with a porthole on the stars.", room: Plan { title: "Station cabin", size: [6.0, 5.0, 2.6], mood: "moon", view: "space", wall: Some(("metal", "", "")), floor: Some(("deck", "", "")), trim: "#c4bccb", ceiling: "#8b8fa4", things: &[
        ("bed_pod", 0.7, 1.2, 0, &[], ""), ("window_porthole", 2.1, 0.0, 0, &[], ""), ("window_porthole", 4.9, 0.0, 0, &[], ""),
        ("desk_corner", 3.5, 0.4, 0, &[("$a", "#c4bccb"), ("$b", "#565064")], ""), ("terminal_cube", 3.2, 0.35, 0, &[], ""), ("lamp_desk", 4.1, 0.35, 0, &[("$a", "#d9953f")], ""),
        ("globe_desk", 2.7, 0.35, 0, &[], ""), ("chair_desk", 3.2, 1.15, 2, &[("$a", "#e0a34a")], ""), ("locker_row", 5.75, 1.3, 1, &[], ""), ("terminal_wall", 6.0, 2.8, 1, &[], ""),
        ("crate_wood", 5.6, 4.5, 0, &[("$a", "#8b8499"), ("$b", "#d9953f")], ""), ("robot_pet", 5.6, 4.5, 0, &[], ""), ("door_station", 3.0, 5.0, 2, &[], ""),
        ("rug_runner", 3.0, 2.9, 1, &[("$a", "#2f6e7a"), ("$b", "#e8dcc6")], ""), ("map_star", 0.0, 3.4, 3, &[], ""), ("shelf_wall", 0.0, 4.4, 3, &[], ""), ("lamp_tube", 3.0, 2.5, 0, &[], ""),
    ] } },
    Idea { id: "library", name: "Library nook", about: "Tall shelves, a soft chair, a lamp and rain on the glass.", room: Plan { title: "Library nook", size: [6.0, 5.5, 3.0], mood: "night", view: "rain", wall: Some(("wainscot", "#4f6a5a", "#6b4630")), floor: Some(("parquet", "", "")), trim: "#d9953f", ceiling: "", things: &[
        ("bookcase_tall", 0.55, 0.2, 0, &[], ""), ("bookcase_tall", 1.55, 0.2, 0, &[], ""), ("window_tall", 2.6, 0.0, 0, &[], ""),
        ("desk_night", 4.0, 0.4, 0, &[("$a", "#6b3a2a"), ("$b", "#3a2620")], ""), ("pc_tower", 3.8, 0.36, 0, &[("$a", "#c9b88a"), ("$b", "#8a7a5a")], ""),
        ("lamp_desk", 4.55, 0.36, 0, &[("$a", "#2f6e4a")], ""), ("chair_wood", 3.8, 1.1, 2, &[], ""), ("bookcase_tall", 5.4, 0.2, 0, &[], ""), ("bookcase_low", 0.2, 2.0, 3, &[], ""),
        ("globe_desk", 0.2, 1.65, 0, &[], ""), ("clock_alarm", 0.2, 2.35, 3, &[], ""), ("frame_square", 0.0, 3.3, 3, &[], ""), ("rug_woven", 3.2, 3.0, 0, &[], ""),
        ("chair_arm", 1.3, 3.6, 3, &[("$a", "#8e4560"), ("$b", "#a85c78")], ""), ("table_coffee", 2.5, 3.6, 1, &[], ""), ("books_stack", 2.5, 3.4, 0, &[], ""), ("mug_cocoa", 2.5, 3.9, 0, &[], ""),
        ("lamp_floor", 0.6, 4.6, 0, &[], ""), ("lamp_lantern", 3.0, 3.0, 0, &[("$a", "#ffc070")], ""), ("lamp_floor", 5.6, 4.55, 0, &[("$a", "#ffc070"), ("$b", "#6b4a30")], ""),
        ("lamp_candles", 2.5, 3.65, 0, &[], ""), ("lamp_desk", 0.2, 2.0, 3, &[("$a", "#2f6e4a")], ""), ("sofa_long", 5.5, 3.3, 1, &[("$a", "#2f5a50"), ("$b", "#3f7a6a")], ""),
        ("clock_wall", 6.0, 1.4, 1, &[], ""), ("plant_fern", 2.4, 5.0, 0, &[], ""), ("cat_station", 3.6, 4.6, 0, &[], ""), ("door_wood", 4.6, 5.5, 2, &[("$a", "#6b3a2a")], ""),
    ] } },
    Idea { id: "vapor", name: "Vapor lounge", about: "Pink dusk, a sea window, a tube television and soft corners.", room: Plan { title: "Vapor lounge", size: [7.0, 6.0, 3.0], mood: "dusk", view: "sea", wall: Some(("sunset", "#ff9ab0", "#6a4a9a")), floor: Some(("checker", "#e8c8e0", "#5ab8c0")), trim: "#6fe0d0", ceiling: "", things: &[
        ("window_wide", 3.5, 0.0, 0, &[("$a", "#f6f0e2"), ("$b", "#3fb5c4")], ""), ("column_round", 1.5, 0.25, 0, &[("$a", "#f4c8d8"), ("$b", "#c367c9")], ""),
        ("column_round", 5.5, 0.25, 0, &[("$a", "#f4c8d8"), ("$b", "#c367c9")], ""), ("plant_tall", 0.5, 0.5, 0, &[("$a", "#2f8f6a"), ("$b", "#f4a8d8")], ""),
        ("plant_tall", 6.5, 0.5, 0, &[("$a", "#2f8f6a"), ("$b", "#f4a8d8")], ""), ("table_coffee", 3.5, 0.5, 0, &[("$a", "#f6f0e2"), ("$b", "#c367c9")], ""),
        ("tv_crt", 3.5, 0.5, 0, &[("$a", "#c4bccb"), ("$b", "#f4a8d8")], ""), ("rug_round", 3.5, 2.6, 0, &[("$a", "#c367c9"), ("$b", "#a4eae0"), ("$c", "#f48b6a")], ""),
        ("sofa_long", 3.5, 3.5, 2, &[("$a", "#3fb5c4"), ("$b", "#7fd0d8"), ("$c", "#f4a8d8")], ""), ("desk_corner", 0.4, 2.8, 3, &[("$a", "#f4a8d8"), ("$b", "#7a3fa0")], ""),
        ("laptop_chunky", 0.4, 2.8, 3, &[], ""), ("lamp_lava", 0.4, 2.05, 0, &[], ""), ("record_player", 0.4, 3.5, 3, &[], ""),
        ("chair_desk", 1.15, 2.8, 1, &[("$a", "#3fb5c4"), ("$b", "#f6f0e2")], ""), ("lamp_floor", 6.5, 3.4, 0, &[("$a", "#ff9ab0"), ("$b", "#7a3fa0")], ""),
        ("neon_sign", 7.0, 2.0, 1, &[("$a", "#6fe0ff"), ("$c", "#ff5fb0")], "stay a while"), ("frame_square", 0.0, 4.6, 3, &[("$a", "#f4a8d8")], ""),
        ("beanbag", 5.8, 4.8, 2, &[("$a", "#f48b6a"), ("$b", "#f9c5a0")], ""), ("bookcase_low", 6.8, 4.5, 1, &[("$a", "#f6f0e2"), ("$b", "#c367c9")], ""), ("tank_fish", 6.8, 4.5, 1, &[], ""),
        ("door_wood", 1.4, 6.0, 2, &[("$a", "#c367c9"), ("$b", "#7a3fa0")], ""),
    ] } },
    Idea { id: "workshop", name: "Workshop", about: "A bench, a tool board, crates and a drawing table by the blinds.", room: Plan { title: "Workshop", size: [7.0, 5.5, 3.0], mood: "warm", view: "suburb", wall: Some(("brick", "", "")), floor: Some(("concrete", "", "")), trim: "#565064", ceiling: "", things: &[
        ("table_work", 1.3, 0.4, 0, &[], ""), ("lamp_desk", 0.8, 0.35, 0, &[("$a", "#e2574c")], ""), ("pegboard_tools", 1.3, 0.0, 0, &[], ""), ("window_square", 3.1, 0.0, 0, &[("$a", "#565064")], ""),
        ("desk_corner", 5.2, 0.4, 0, &[("$a", "#a4713f"), ("$b", "#33363d")], ""), ("pc_tower", 4.9, 0.36, 0, &[], ""), ("radio_desk", 5.9, 0.36, 0, &[], ""),
        ("chair_desk", 4.9, 1.15, 2, &[("$a", "#565064"), ("$b", "#d9953f")], ""), ("letter_board", 5.3, 0.0, 0, &[], "measure twice"), ("cabinet_file", 6.75, 0.3, 0, &[], ""),
        ("table_draw", 6.6, 2.4, 1, &[], ""), ("stool_round", 5.7, 2.4, 0, &[], ""), ("shelf_cube", 0.2, 2.2, 3, &[], ""), ("vase_flowers", 0.2, 1.85, 0, &[], ""),
        ("easel_stand", 0.7, 3.6, 3, &[], ""), ("crate_wood", 6.6, 4.3, 0, &[], ""), ("crate_wood", 6.6, 4.85, 0, &[], ""), ("crate_wood", 6.0, 4.9, 0, &[("$a", "#8a5a34"), ("$b", "#5c3d28")], ""),
        ("rug_woven", 3.5, 3.0, 0, &[("$a", "#565064"), ("$b", "#b59a64"), ("$c", "#d9953f")], ""), ("door_wood", 3.5, 5.5, 2, &[], ""), ("lamp_tube", 2.0, 2.3, 0, &[], ""),
        ("lamp_tube", 5.0, 2.3, 0, &[], ""), ("guitar_stand", 0.4, 4.9, 3, &[], ""),
    ] } },
    Idea { id: "empty", name: "Empty room", about: "Bare walls and a floor.", room: Plan { things: &[
    ], ..BARE } },
];
