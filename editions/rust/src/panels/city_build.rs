//! City Hall's building tools (src/ui/city/build.mjs): everything an owner can arrange, as ordinary forms.
//! Each button is one change of the city's own store, which checks it and can undo it. No tool is locked:
//! there is no currency in the city. A file is read or written only at a path the owner types here, where
//! the original opened a system dialog, and nothing is ever written over.
use super::city::{store, View};
use super::parts::{button, fold, main_button, number, options, pick, quiet, s, Form};
use super::{shared, Ctx};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{fail, js, Res, Value};
use liminal_city::data;
use liminal_city::districts::{district, district_at, outer_name, zones, CHUNK};
use liminal_city::furnish::{room_pieces, Listed};
use liminal_city::generate::{block_of, building_by_id, zone_of, Block, Building, Origin, SPAWN};
use liminal_city::interior::{interior, room_kinds};
use liminal_city::kit::{kit, part};
use liminal_city::looks::themes;
use liminal_city::schema::{limit, room_parts};
use liminal_city::spaces::room_of;
use liminal_city::templates::{example_of, examples, template_of, templates};
use liminal_city::types::{opens_of, plugin_types, type_of, Opens};
use liminal_city::PANELS;
use liminal_core::chosen_file::read_chosen;
use serde_json::json;

/// Metres a placed building moves per press.
const STEP: i64 = 2;
/// Road and sidewalk pieces are four metres square and go down on a four-metre grid, so pieces laid one after another join up.
const GROUND: [&str; 2] = ["road_piece", "walk_piece"];
const FACES: [(&str, &str); 4] = [("0", "South"), ("1", "West"), ("2", "North"), ("3", "East")];
/// What each kind of zoning is called in the district tool.
fn zone_words(id: &str) -> &str {
    match id { "civic" => "Civic buildings", "office" => "Office towers", "housing" => "Apartments", "campus" => "Campus and laboratories", "stacks" => "Archives", "industry" => "Data centres and warehouses",
        "studio" => "Studios", "retail" => "Shops and malls", "suburb" => "Houses", "leisure" => "Venues", "transit" => "Stations and garages", "forgotten" => "Abandoned towers", id => id }
}

/// Where the walker stands: the street, a spot three metres ahead of it, and, in a building's own room,
/// that building and the half-metre spot a step and a half ahead. Indoors the street is the one by the door.
#[derive(Clone, Debug, PartialEq)]
pub struct Here { pub at: (f64, f64), pub ahead: (f64, f64), pub room: Option<(String, (f64, f64))> }
impl Here {
    pub fn json(&self) -> Value { json!({ "x": self.at.0, "z": self.at.1, "ax": self.ahead.0, "az": self.ahead.1, "room": self.room.as_ref().map(|r| &r.0), "rx": self.room.as_ref().map(|r| r.1.0), "rz": self.room.as_ref().map(|r| r.1.1) }) }
    fn read(v: &Value) -> Self {
        let n = |k: &str| v[k].as_f64();
        let at = n("x").zip(n("z")).unwrap_or((SPAWN.0, SPAWN.1));
        Self { at, ahead: n("ax").zip(n("az")).unwrap_or(at), room: v["room"].as_str().map(str::to_owned).zip(n("rx").zip(n("rz"))) }
    }
    fn block(&self) -> (i64, i64) { let on = |v: f64| (v / CHUNK as f64).floor() as i64; (on(self.at.0), on(self.at.1)) }
}
fn whole(v: f64) -> Value { js::num(js::round(v)) }
fn quarter(t: &str) -> Value { number(t) }

// ---- what the buttons do ----

/// `kind` is a starter's id, or "type:" and a plugin's building type. It is placed around the spot.
pub fn place(d: &mut Desk, kind: &str, name: &str, (x, z): (f64, f64)) -> Res<String> {
    let (kind, style, floors, w, deep, label) = match kind.strip_prefix("type:") {
        Some(id) => { let Some(k) = type_of(id) else { fail!("That building type comes from a plugin that is not switched on.") }; (id.to_owned(), k.style.clone(), k.floors, 14, 12, k.label.clone()) }
        None => { let Some(t) = template_of(kind) else { fail!("Choose a building to place.") }; (t.kind.into(), t.style.into(), t.floors, t.w, t.d, t.label.into()) }
    };
    let name = if name.trim().is_empty() { &label } else { name };
    store(d)?.place(&json!({ "name": name, "type": kind, "style": style, "floors": floors, "w": w, "d": deep, "x": whole(x - w as f64 / 2.0), "z": whole(z - deep as f64 / 2.0) }))?;
    Ok("Building placed.".into())
}
/// A file from outside, sized and read through one opened handle.
fn chosen(path: &str, most: &str, refusal: &str) -> Res<Vec<u8>> {
    let p = shared::whole(path)?;
    let Some(bytes) = read_chosen(&p, limit(most) as u64) else { fail!("{refusal}") };
    Ok(bytes)
}
fn chosen_text(path: &str, most: &str, refusal: &str) -> Res<Value> {
    match String::from_utf8(chosen(path, most, refusal)?) { Ok(t) => Ok(t.trim_start_matches('\u{feff}').into()), Err(_) => fail!("That file is not text. Nothing was changed.") }
}
pub fn place_file(d: &mut Desk, path: &str, (x, z): (f64, f64)) -> Res<String> {
    let text = chosen_text(path, "templateBytes", "Choose a building template file under 64 KB.")?;
    store(d)?.place_template(&text, &json!({ "x": whole(x), "z": whole(z) }))?;
    Ok("Building placed from the template, with its room.".into())
}
pub fn save_building(d: &mut Desk, id: &str, path: &str) -> Res<String> {
    let text = store(d)?.export_building(&id.into())?;
    shared::save(path, text, "save the building template")?;
    Ok("Template saved: the building and its room, without its place or its app.".into())
}
pub fn add_part(d: &mut Desk, id: &str, (x, z): (f64, f64), rot: &str) -> Res<String> {
    let ground = GROUND.contains(&id);
    let at = |v: f64| if ground { js::num(js::round(v / 4.0) * 4.0) } else { whole(v) };
    store(d)?.add_prop(&json!({ "part": id, "x": at(x), "z": at(z), "rot": quarter(rot) }))?;
    Ok(if ground { "Piece laid." } else { "Part placed." }.into())
}
pub fn remove_part(d: &mut Desk, id: &str) -> Res<String> { store(d)?.remove_prop(&id.into())?; Ok("Part removed.".into()) }
/// The name a model gets from its file: plain letters, digits and signs only.
fn model_name(path: &str) -> String {
    let file = std::path::Path::new(path.trim()).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let bare = if file.to_lowercase().ends_with(".glb") { &file[..file.len() - 4] } else { &file[..] };
    let clean: String = bare.chars().map(|c| if c.is_ascii_alphanumeric() || " _.-".contains(c) { c } else { ' ' }).collect();
    let clean: String = clean.trim().chars().take(60).collect();
    if clean.is_empty() { "Model".into() } else { clean }
}
pub fn import_model(d: &mut Desk, path: &str) -> Res<String> {
    let bytes = chosen(path, "assetBytes", "Choose a .glb file of at most 2 MB.")?;
    store(d)?.add_model(&model_name(path).into(), Some(&bytes))?;
    Ok("Model imported. Stand it in the city below.".into())
}
pub fn stand_model(d: &mut Desk, id: &str, name: &str, (x, z): (f64, f64), scale: &str) -> Res<String> {
    store(d)?.place_model(&json!({ "asset": id, "x": whole(x), "z": whole(z), "scale": number(scale) }))?;
    Ok(format!("{name} placed."))
}
pub fn take_model(d: &mut Desk, id: &str) -> Res<String> { store(d)?.unplace_model(&id.into())?; Ok("Model taken off the street.".into()) }
pub fn delete_model(d: &mut Desk, id: &str, name: &str) -> Res<String> { store(d)?.remove_model(&id.into())?; Ok(format!("{name} deleted from this world.")) }
/// `change` is null to give the block back to the seed.
pub fn block(d: &mut Desk, (cx, cz): (i64, i64), change: Value, done: &str) -> Res<String> { store(d)?.landscape(&cx.into(), &cz.into(), &change)?; Ok(done.into()) }
/// A name and a zoning for a district past the first twelve; an empty zone is the seed's. The colour an
/// earlier choice gave it stays.
pub fn name_district(d: &mut Desk, id: &str, name: &str, zone: &str) -> Res<String> {
    let c = store(d)?;
    let mut to = json!({ "name": name });
    if let Some(color) = c.read()?.edits.districts.get(id).and_then(|o| o.color.clone()) { to["color"] = color.into(); }
    if !zone.is_empty() { to["zone"] = zone.into(); }
    c.name_district(&id.into(), &to)?;
    Ok(if zone.is_empty() { "District saved.".into() } else { format!("District saved. Its blocks are built as {} now; what you placed stayed.", zone_words(zone).to_lowercase()) })
}
pub fn free_district(d: &mut Desk, id: &str) -> Res<String> { store(d)?.name_district(&id.into(), &Value::Null)?; Ok("The district has its generated name and zoning again.".into()) }
/// What a building's form says now, against the building as it stands: only what differs is changed.
/// `app` is "" to leave it, "none" for nothing, or a tool's id; an empty room is left as it is.
pub fn alter(d: &mut Desk, b: &Building, [name, style, floors, room, app]: [&str; 5]) -> Res<String> {
    let mut to = json!({});
    if !name.trim().is_empty() && name.trim() != b.name { to["name"] = name.into(); }
    if style != b.style { to["style"] = style.into(); }
    if floors.trim() != b.floors.to_string() { to["floors"] = number(floors); }
    if !room.is_empty() && b.room.as_deref() != Some(room) { to["room"] = room.into(); }
    if app == "none" { to["app"] = Value::Null; } else if !app.is_empty() { to["app"] = json!({ "panel": app }); }
    if to == json!({}) { return Ok("Nothing was changed.".into()); }
    store(d)?.alter(&b.id.as_str().into(), &to)?;
    Ok(format!("{} changed.", b.name))
}
pub fn shift(d: &mut Desk, b: &Building, (dx, dz): (i64, i64), words: &str) -> Res<String> {
    store(d)?.move_to(&b.id.as_str().into(), &json!({ "x": b.x + dx, "z": b.z + dz }))?;
    Ok(format!("{} moved {STEP} m {}.", b.name, words.to_lowercase()))
}
pub fn turn(d: &mut Desk, b: &Building) -> Res<String> { store(d)?.move_to(&b.id.as_str().into(), &json!({ "rot": (b.rot + 1) % 4 }))?; Ok("Door turned.".into()) }
pub fn remove(d: &mut Desk, b: &Building) -> Res<String> { store(d)?.remove(&b.id.as_str().into())?; Ok(format!("{} removed. Undo brings it back.", b.name)) }
pub fn furnish(d: &mut Desk, room: &str, id: &str, (x, z): (f64, f64), rot: &str) -> Res<String> { store(d)?.furnish(&room.into(), &json!({ "part": id, "x": js::num(x), "z": js::num(z), "rot": quarter(rot) }))?; Ok("Furniture placed.".into()) }
pub fn move_piece(d: &mut Desk, room: &str, p: &Listed, (x, z): (f64, f64)) -> Res<String> { store(d)?.refurnish(&room.into(), &p.at.as_str().into(), &json!({ "x": js::num(x), "z": js::num(z) }))?; Ok(format!("{} moved.", p.name)) }
pub fn turn_piece(d: &mut Desk, room: &str, p: &Listed) -> Res<String> {
    let snap = |v: f64| js::num(js::round(v * 2.0) / 2.0);
    let to = if p.own { json!({ "rot": (p.rot + 1) % 4 }) } else { json!({ "x": snap(p.x), "z": snap(p.z), "rot": (p.rot + 1) % 4 }) };
    store(d)?.refurnish(&room.into(), &p.at.as_str().into(), &to)?;
    Ok(format!("{} turned.", p.name))
}
pub fn take_piece(d: &mut Desk, room: &str, p: &Listed) -> Res<String> { store(d)?.unfurnish(&room.into(), &p.at.as_str().into())?; Ok(format!("{} taken out. Undo brings it back.", p.name)) }
pub fn clear_room(d: &mut Desk, room: &str) -> Res<String> { store(d)?.clear_room(&room.into())?; Ok("The room is as it was generated. Undo brings your furniture back.".into()) }
/// Each of top, trousers and hat is a choice, or "" to stay as the agent's HR avatar has it.
pub fn dress(d: &mut Desk, agent: &str, name: &str, [top, bottom, hat]: [&str; 3]) -> Res<String> {
    let mut wear = json!({});
    if !top.is_empty() { wear["top"] = number(top); }
    if !bottom.is_empty() { wear["bottom"] = number(bottom); }
    if !hat.is_empty() { wear["hat"] = hat.into(); }
    let any = wear != json!({});
    store(d)?.dress(&agent.into(), if any { &wear } else { &Value::Null })?;
    Ok(if any { format!("{name} is dressed as you chose.") } else { format!("{name} is dressed as its HR avatar again.") })
}
pub fn save_layout(d: &mut Desk, path: &str) -> Res<String> {
    let text = store(d)?.export(&"City layout".into())?;
    shared::save(path, text, "export the city layout")?;
    Ok("Layout saved.".into())
}
pub fn load_layout(d: &mut Desk, path: &str) -> Res<String> {
    let text = chosen_text(path, "importBytes", "Choose a city layout file under 512 KB.")?;
    let left = store(d)?.import(&text)?["roomsDropped"].as_i64().unwrap_or(0);
    let one = left == 1;
    Ok(if left > 0 { format!("Layout loaded. {left} furnished {} did not fit this city and {} left as generated.", if one { "room" } else { "rooms" }, if one { "was" } else { "were" }) } else { "Layout loaded.".into() })
}
/// An example's changes over this city's own seed.
pub fn example(d: &mut Desk, id: &str) -> Res<String> {
    let Some(e) = example_of(id) else { fail!("No such example layout.") };
    let c = store(d)?;
    let seed = c.read()?.seed;
    c.import(&json!({ "format": liminal_city::schema::FORMAT, "seed": seed, "name": e.layout.name, "edits": e.layout.edits.json() }).to_string().into())?;
    Ok("Example loaded. Undo brings your own changes back.".into())
}
pub fn seed(d: &mut Desk, to: &str) -> Res<String> { store(d)?.set_seed(&to.into())?; Ok("The streets were grown again from the new seed. Named buildings and your changes stayed.".into()) }
pub fn clear(d: &mut Desk) -> Res<String> { store(d)?.reset()?; Ok("Every change was cleared. Undo brings them back.".into()) }

// ---- the forms ----

fn style_names() -> impl Iterator<Item = &'static str> { data::names("styles") }
fn room_name(id: &str) -> &'static str { data::table("rooms")[id]["name"].as_str().unwrap_or("Room") }
fn wear_names(list: &str) -> Vec<(String, String)> {
    std::iter::once((String::new(), "As its avatar".to_owned())).chain(data::table("wear")[list].as_array().into_iter().flatten().enumerate().map(|(i, w)| if list == "hats" { (s2(&w[0]), s2(&w[1])) } else { (i.to_string(), s2(&w[0])) })).collect()
}
fn s2(v: &Value) -> String { v.as_str().unwrap_or("").to_owned() }
fn part_name(id: &str) -> &str { part(id).map_or(id, |k| k.name) }
fn opens_words(b: &Building) -> String {
    match opens_of(b) { None => "nothing".into(), Some(Opens::Panel { panel, .. }) => PANELS.iter().find(|p| p.0 == panel).map_or(panel.clone(), |p| p.2.to_owned()), Some(Opens::Action { action, .. }) => action }
}

/// What was typed and chosen in the forms.
#[derive(Default)]
pub struct Build { form: Form, /** The building the form below is filled from, and at which revision. */ filled: (String, i64), models: Option<(i64, Res<Vec<Value>>)> }
impl Build {
    pub fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, v: &View) {
        let can = c.can();
        let here = Here::read(&c.hand.get("city.here").cloned().unwrap_or(Value::Null));
        let (seed_now, e) = (&v.saved.seed, &v.saved.edits);
        let block = block_of(seed_now, here.block().0, here.block().1, Some(e));
        if let Some((id, spot)) = &here.room { if let Some(b) = building_by_id(seed_now, Some(e), id) { self.room(ui, c, v, &b, *spot); } }
        fold(ui, "city-theme", "Theme", false, |ui| {
            quiet(ui, "One look for the whole city. It tints the walls, the lamps and the air; it changes no building and no app.");
            if let Some(t) = pick(ui, can, "City theme", &options(themes().iter().map(|t| (t.id, format!("{} · {}", t.name, t.about)))), e.theme) { c.act(|d| super::city::set_theme(d, &t)); }
        });
        fold(ui, "city-block", "This block", false, |ui| self.block(ui, c, v, &here, &block));
        fold(ui, "city-place", "Place a building", false, |ui| {
            quiet(ui, "It is placed around the spot where you stand, inside one block and clear of the streets. Give it a name; assign it an app below.");
            let kinds: Vec<_> = templates().map(|t| (t.id.to_owned(), format!("{} · {} by {} m, {} floors", t.label, t.w, t.d, t.floors))).chain(plugin_types().iter().map(|(id, t)| (format!("type:{id}"), format!("{} · from the plugin {}", t.label, t.plugin.as_deref().unwrap_or("?"))))).collect();
            let kind = self.form.pick(ui, can, "Building to place", &kinds, &kinds[0].0);
            let name = self.form.line(ui, can, "Name of the new building", 60, "", "");
            if button(ui, can, "Place it where I stand", "Place it where I stand") && c.act(|d| place(d, &kind, &name, here.at)) { self.form.set("Name of the new building", ""); }
            quiet(ui, "A building you saved as a template file (“Change a building” below) is placed the same way, with its room as it was furnished. A template is checked before anything is placed and carries no app.");
            let path = self.form.line(ui, can, "Template file to place, whole path", 1000, "", "");
            if button(ui, can && !path.trim().is_empty(), "Place a building from this template file", "Place a building from this template file") { c.act(|d| place_file(d, &path, here.at)); }
        });
        fold(ui, "city-parts", "Street furniture, trees, vehicles, road and sidewalk", false, |ui| {
            quiet(ui, "Stand a part of the kit three metres in front of you: a bench, a tree, a parked car. It is scenery; a vehicle placed here does not drive. A road piece or a sidewalk piece is four metres square and snaps to a four-metre grid: walk on and lay the next to draw a lane or a path across a block. Traffic keeps to the streets the city grew.");
            let parts = options(kit().iter().filter(|p| ["street", "nature", "vehicle"].contains(&p.category)).map(|p| (p.id, p.name)));
            let id = self.form.pick(ui, can, "Part to place", &parts, "bench");
            let rot = self.form.pick(ui, can, "Facing", &options(FACES), "0");
            if button(ui, can, "Place it in front of me", "Place the part in front of me") { c.act(|d| add_part(d, &id, here.ahead, &rot)); }
            let mine: Vec<_> = block.props.iter().filter(|p| p.owner).collect();
            if !mine.is_empty() { quiet(ui, "Placed on this block:"); }
            for p in mine {
                let words = format!("{} at {}, {}", part_name(p.part), p.x, p.z);
                ui.label(&words);
                if let Some(id) = &p.id { if button(ui, can, "Remove", &format!("Remove the {words}")) { c.act(|d| remove_part(d, id)); } }
            }
        });
        fold(ui, "city-models", "Your own 3D models", false, |ui| self.models(ui, c, v, &here));
        fold(ui, "city-change", "Change a building", false, |ui| self.change(ui, c, v));
        if !v.staff.is_empty() { fold(ui, "city-people", "Where the agents work and live, and what they wear", false, |ui| self.people(ui, c, v)); }
        fold(ui, "city-layouts", "Layouts", false, |ui| self.layouts(ui, c, v));
    }
    /// Furniture is arranged from where you stand, like street parts: no dragging, every piece a row with its own buttons.
    fn room(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, v: &View, b: &Building, spot: (f64, f64)) {
        let (can, e) = (c.can(), &v.saved.edits);
        let Some(room) = room_of(&v.saved.seed, Some(e), b) else { return };
        fold(ui, "city-room", "This room", true, |ui| {
            quiet(ui, format!("You stand in {}: {}, {} by {} m. Stand furniture a step and a half in front of you, move a piece there, turn it or take it out. Doors and agents' seats stay, and a piece that would block a door, the terminal or a seat is refused. Furniture is scenery: it changes nothing an agent does.", b.name, room.name, room.w, room.d));
            let id = self.form.pick(ui, can, "Furniture to place", &options(room_parts().map(|p| (p, part_name(p)))), "sofa");
            let rot = self.form.pick(ui, can, "Facing of the furniture", &options(FACES), "0");
            if button(ui, can, "Place it in front of me", "Place the furniture in front of me") { c.act(|d| furnish(d, &b.id, &id, spot, &rot)); }
            let pieces = room_pieces(&room);
            let stay = pieces.iter().filter(|p| p.fixed.is_some()).count();
            quiet(ui, if stay == 0 { "In this room:".into() } else { format!("In this room ({stay} {} not listed):", if stay == 1 { "door or seat stays and is" } else { "doors and seats stay and are" }) });
            for p in pieces.iter().filter(|p| p.fixed.is_none()) {
                let what = format!("{} at {}, {}", p.name, p.x, p.z);
                ui.label(format!("{what}{}", if p.own { " · placed by you" } else { "" }));
                ui.horizontal_wrapped(|ui| {
                    if !p.raised && room_parts().any(|k| k == p.part) {
                        if button(ui, can, "Move it in front of me", &format!("Move the {what} in front of me")) { c.act(|d| move_piece(d, &b.id, p, spot)); }
                        if button(ui, can, "Turn", &format!("Turn the {what}")) { c.act(|d| turn_piece(d, &b.id, p)); }
                    }
                    if button(ui, can, "Take it out", &format!("Take out the {what}")) { c.act(|d| take_piece(d, &b.id, p)); }
                });
            }
            if e.rooms.get(&b.id).is_some() && button(ui, can, "Give the room back as it was generated", "Give the room back as it was generated") { c.act(|d| clear_room(d, &b.id)); }
        });
    }
    fn block(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, v: &View, here: &Here, b: &Block) {
        let (can, e, seed) = (c.can(), &v.saved.edits, &v.saved.seed);
        let (at, spot) = (here.block(), district_at(b.cx, b.cz));
        let (own, made) = (e.districts.get(&spot.id), outer_name(seed, spot.grid.0, spot.grid.1));
        let name = district(&spot.id).map_or_else(|| own.map_or(made.clone(), |o| o.name.clone()), |d| d.name.to_owned());
        let named = b.buildings.iter().any(|b| b.origin == Origin::Landmark);
        quiet(ui, format!("You stand on block {}, {} in {name}. {}", b.cx, b.cz, if named { "It holds a named building, so its plan stays as it is." } else { "Its generated buildings can give way to a park or a plaza; named buildings and yours always stay." }));
        ui.horizontal_wrapped(|ui| {
            if !named {
                if button(ui, can, "Make it a park", "Make this block a park") { c.act(|d| block(d, at, json!({ "pattern": "park" }), "This block is a park now.")); }
                if button(ui, can, "Make it a plaza", "Make this block a plaza") { c.act(|d| block(d, at, json!({ "pattern": "plaza" }), "This block is a plaza now.")); }
            }
            if b.walk { ui.label("Its streets are for people only."); }
            else if button(ui, can, "Close its streets to traffic", "Close this block's streets to traffic") { c.act(|d| block(d, at, json!({ "street": "walk" }), "The two streets of this block are for people only.")); }
            if e.blocks.get(&format!("{},{}", b.cx, b.cz)).is_some() && button(ui, can, "Give the block back to the seed", "Give the block back to the seed") { c.act(|d| block(d, at, Value::Null, "The block is as the seed made it.")); }
        });
        if b.core { return; }
        // A district past the first twelve: its name and what is built there are the owner's to choose.
        quiet(ui, "Districts past the first twelve are yours to name and to zone. Zoning grows other buildings on the district's nine blocks. What you placed stays where it is, and a change to a generated building stays as long as its lot does.");
        // Typed words belong to the district they were typed for.
        let label = format!("District name ({})", spot.id.trim_start_matches("outer_").replace('_', ", "));
        let typed = self.form.line(ui, can, &label, 60, own.map_or(&made, |o| &o.name), "");
        let kinds: Vec<_> = std::iter::once((String::new(), format!("As the seed chose · {}", zone_words(zone_of(seed, b.cx, b.cz))))).chain(zones().iter().map(|z| (z.0.to_owned(), zone_words(z.0).to_owned()))).collect();
        let zone = self.form.pick(ui, can, &label.replace("District name", "Zoning of this district"), &kinds, own.and_then(|o| o.zone.as_deref()).unwrap_or(""));
        if button(ui, can, "Save this district", "Save this district") { let name = if typed.trim().is_empty() { &made } else { &typed }; c.act(|d| name_district(d, &spot.id, name, &zone)); }
        if own.is_some() && button(ui, can, "Give the district back to the seed", "Give the district back to the seed") && c.act(|d| free_district(d, &spot.id)) { self.form.clear(); }
    }
    fn models(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, v: &View, here: &Here) {
        let can = c.can();
        quiet(ui, "Import a .glb file you made or have the right to use. It is checked before anything is kept: plain triangles only, at most 2 MB, 20,000 triangles and 60 m across; a file that points outside itself or needs an extension is refused. A model is scenery: it runs nothing.");
        let path = self.form.line(ui, can, "Model file to import, whole path", 1000, "", "");
        if button(ui, can && !path.trim().is_empty(), "Import this .glb file", "Import this .glb file") { c.act(|d| import_model(d, &path)); self.models = None; }
        if self.models.as_ref().is_none_or(|m| m.0 != v.saved.revision) { self.models = Some((v.saved.revision, store(c.desk).and_then(|s| s.models()).map(|m| m.into_iter().map(Value::Object).collect()))); }
        let list = match &self.models { Some((_, Ok(l))) => l.clone(), Some((_, Err(e))) => { ui.label(&e.0); return; } None => return };
        for m in &list {
            let (id, name, placed) = (s(m, "id"), s(m, "name"), m["placed"].as_i64().unwrap_or(0));
            let size = m["size"].as_array().map(|a| a.iter().map(Value::to_string).collect::<Vec<_>>().join(" × ")).unwrap_or_default();
            ui.label(format!("{name} · {size} m, {} triangles, stands in the city {}", m["triangles"], if placed == 1 { "once".into() } else { format!("{placed} times") }));
            let scale = self.form.pick(ui, can, &format!("Size of {name}"), &options([("50", "Half size"), ("100", "As made"), ("200", "Double size")]), "100");
            ui.horizontal_wrapped(|ui| {
                if button(ui, can, "Stand it in front of me", &format!("Stand {name} in front of me")) { c.act(|d| stand_model(d, id, name, here.ahead, &scale)); }
                if button(ui, can, "Delete the model", &format!("Delete the model {name}")) { c.act(|d| delete_model(d, id, name)); self.models = None; }
            });
        }
        let on = |v: i64| v.div_euclid(CHUNK);
        let stood: Vec<_> = v.saved.edits.models.iter().filter(|m| (on(m.x), on(m.z)) == here.block()).collect();
        if !stood.is_empty() { quiet(ui, "Standing on this block:"); }
        for p in stood {
            let words = format!("{} at {}, {}", list.iter().find(|m| m["id"] == p.asset).map_or("A model this world does not have", |m| s(m, "name")), p.x, p.z);
            ui.label(&words);
            if button(ui, can, "Take it away", &format!("Take away {words}")) { c.act(|d| take_model(d, &p.id)); }
        }
    }
    fn change(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, v: &View) {
        let can = c.can();
        quiet(ui, "Rename, restyle, give it a room and an app. A named building can be changed but not moved or removed: it is a door to an app.");
        let all = options(v.all.iter().map(|b| (b.id.as_str(), format!("{}{}", b.name, if b.origin == Origin::User { " · placed by you" } else if b.edited { " · changed by you" } else { "" }))));
        let first = v.all.iter().find(|b| b.origin == Origin::User).or(v.all.first()).map_or("", |b| &b.id);
        let id = self.form.pick(ui, can, "Building to change", &all, first);
        let Some(b) = v.all.iter().find(|b| b.id == id).or(v.all.iter().find(|b| b.id == first)) else { return };
        // Another building, or a changed city, fills the form again.
        let key = (b.id.clone(), v.saved.revision);
        if self.filled != key { self.filled = key; for (l, t) in [("Building name", b.name.as_str()), ("Style", &b.style), ("Floors", &b.floors.to_string()), ("Room inside", b.room.as_deref().unwrap_or("")), ("App behind the door", "")] { self.form.set(l, t); } }
        let name = self.form.line(ui, can, "Building name", 60, &b.name, "");
        let style = self.form.pick(ui, can, "Style", &options(style_names().map(|s| (s, s))), &b.style);
        let floors = self.form.line(ui, can, "Floors", 2, &b.floors.to_string(), "");
        let rooms: Vec<_> = std::iter::once((String::new(), "As its use suggests".to_owned())).chain(room_kinds().map(|k| (k.to_owned(), room_name(k).to_owned()))).collect();
        let room = self.form.pick(ui, can, "Room inside", &rooms, b.room.as_deref().unwrap_or(""));
        let apps: Vec<_> = [("", "Leave as it is"), ("none", "Nothing")].into_iter().chain(PANELS.iter().map(|p| (p.0, p.2.strip_prefix("the ").unwrap_or(p.2)))).map(|(a, b)| (a.to_owned(), b.to_owned())).collect();
        let app = self.form.pick(ui, can, "App behind the door", &apps, "");
        let inside = interior(b).is_some();
        quiet(ui, format!("Opens now: {}{}", opens_words(b), if inside { "" } else { " · a street kiosk has no inside" }));
        ui.horizontal_wrapped(|ui| {
            if main_button(ui, can, "Save changes", "Save changes to this building") { c.act(|d| alter(d, b, [&name, &style, &floors, &room, &app])); }
            if b.origin == Origin::User {
                for (label, by) in [("North", (0, -STEP)), ("South", (0, STEP)), ("West", (-STEP, 0)), ("East", (STEP, 0))] { let words = format!("Move {}", label.to_lowercase()); if button(ui, can, &words, &words) { c.act(|d| shift(d, b, by, label)); } }
                if button(ui, can, "Turn the door", "Turn the door") { c.act(|d| turn(d, b)); }
            }
            if b.origin != Origin::Landmark && button(ui, can, "Remove", "Remove this building") { c.act(|d| remove(d, b)); }
        });
        if inside {
            let path = self.form.line(ui, can, "New template file, whole path", 1000, "", "liminal-building.json");
            if button(ui, can && !path.trim().is_empty(), "Save as a template file", "Save this building as a template file") { c.act(|d| save_building(d, &b.id, &path)); }
        }
    }
    fn people(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, v: &View) {
        let (can, e) = (c.can(), &v.saved.edits);
        quiet(ui, "Each agent has a workplace by its profession, a home where the city houses its staff, and the clothes of its HR avatar. You can give it another workplace, a home of its own, and a top, trousers and a hat. That changes where its character stands and how it looks, and nothing about what the agent is or may do.");
        let staff = options(v.staff.iter().map(|p| (p.id.as_str(), p.name.as_str())));
        let id = self.form.pick(ui, can, "Agent to settle", &staff, &staff[0].0);
        let Some(p) = v.staff.iter().find(|p| p.id == id) else { return };
        let any = |first: &str, inside: bool| -> Vec<(String, String)> { std::iter::once((String::new(), first.to_owned())).chain(v.all.iter().filter(|b| !inside || interior(b).is_some()).map(|b| (b.id.clone(), b.name.clone()))).collect() };
        quiet(ui, format!("{} · now at {}", p.profession, v.all.iter().find(|b| b.id == p.work_id).map_or("its workplace", |b| &b.name)));
        if let Some(b) = pick(ui, can, "Workplace", &any("By its profession", true), e.posts.get(&p.id).map_or("", |b| b)) { c.act(|d| super::city::settle(d, &p.id, &b, false)); }
        if let Some(b) = pick(ui, can, "Home", &any("Where the city houses its staff", false), e.homes.get(&p.id).map_or("", |b| b)) { c.act(|d| super::city::settle(d, &p.id, &b, true)); }
        let worn = e.wear.get(&p.id).cloned().unwrap_or_default();
        let n = |i: Option<usize>| i.map_or(String::new(), |i| i.to_string());
        let now = [n(worn.top), n(worn.bottom), worn.hat.unwrap_or_default()];
        for (i, (label, list)) in [("Top", "tops"), ("Trousers", "bottoms"), ("Hat", "hats")].into_iter().enumerate() {
            if let Some(to) = pick(ui, can, label, &wear_names(list), &now[i]) { let mut next = now.clone(); next[i] = to; c.act(|d| dress(d, &p.id, &p.name, [&next[0], &next[1], &next[2]])); }
        }
    }
    fn layouts(&mut self, ui: &mut Ui, c: &mut Ctx<'_>, v: &View) {
        let can = c.can();
        quiet(ui, "Your changes are one small document. Save it as a file, load one, or start from an example. Loading replaces your changes; Undo brings them back.");
        let to = self.form.line(ui, can, "New layout file, whole path", 1000, "", "liminal-city.json");
        if button(ui, can && !to.trim().is_empty(), "Save the layout as a file", "Save the layout as a file") { c.act(|d| save_layout(d, &to)); }
        let from = self.form.line(ui, can, "Layout file to load, whole path", 1000, "", "");
        if button(ui, can && !from.trim().is_empty(), "Load this layout file", "Load this layout file") { c.act(|d| load_layout(d, &from)); }
        let list = options(examples().iter().map(|e| (e.id, format!("{} · {}", e.layout.name, e.about))));
        let id = self.form.pick(ui, can, "Example layout", &list, &list[0].0);
        if button(ui, can, "Load this example", "Load this example") { c.act(|d| example(d, &id)); }
        let to = self.form.line(ui, can, "City seed", 32, &v.saved.seed, "");
        ui.horizontal_wrapped(|ui| {
            if button(ui, can, "Grow the city from this seed", "Grow the city from this seed") { c.act(|d| seed(d, &to)); }
            if button(ui, can, "Clear every change", "Clear every change") && c.act(clear) { self.form.clear(); }
        });
    }
}
#[cfg(test)]
#[path = "city_build_tests.rs"]
mod tests;
