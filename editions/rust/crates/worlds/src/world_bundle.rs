//! world_bundle.gd: a package and its room in one text, previewed, installed and exported as a unit.
use crate::{community_layout::{self as layout, Room}, gd, gd::text, profile::Profile, world_packages as packages};
use liminal_base::{fail, json, Fail, Map, Res, Value};

pub const LIMIT: usize = 6144;
/// A furnished room to start from, also printed in docs/multiverse/WORLD_SDK.md.
pub const EXAMPLE: &str = include_str!("data/rain-glass.json");
/// The room behind its door.
pub const NEXT_DOOR: &str = include_str!("data/night-kiosk.json");

pub struct Preview { pub manifest: Value, pub room: Room, pub layout: String, pub action: &'static str, pub replaces_layout: bool, pub proof: String }
impl Preview {
    pub fn told(&self) -> Value {
        json!({"manifest": self.manifest, "rows": self.room.lines(), "doors": self.room.doors, "notices": self.room.notices, "layout": self.layout, "action": self.action, "replaces_layout": self.replaces_layout, "proof": self.proof})
    }
}
pub fn preview(p: &Profile, raw: &str) -> Res<Preview> {
    if raw.len() > LIMIT { fail!("Bundle is over 6 KiB."); }
    let Some(input) = gd::parse(raw) else { fail!("Bundle must be a valid JSON object.") };
    if gd::map(&input).len() != 3 || !crate::exact_text::is_number(input.get("schema"), 1) || !input["manifest"].is_object() || !input["layout"].is_object() { fail!("Bundle must contain schema 1, manifest, and layout only."); }
    let packages::Preview { fingerprint, manifest, action } = packages::preview(p, &gd::stringify(&input["manifest"], ""))?;
    let map = gd::stringify(&input["layout"], "");
    let Some(room) = layout::parse_layout(&map, &manifest) else { fail!("The layout must match the manifest ID and version and have a reachable exit.{}", layout::hint(&input["layout"])) };
    let current = p.section("world_layouts").get(text(&manifest, "id")).cloned().unwrap_or(Value::Null);
    let proof = gd::sha256(&gd::stringify(&json!(["world-bundle-v1", raw, fingerprint, current]), ""));
    Ok(Preview { manifest, room, layout: map, action, replaces_layout: !current.is_null(), proof })
}
pub fn apply(p: &mut Profile, raw: &str, proof: &str) -> Res<()> {
    let ok = preview(p, raw)?;
    if ok.proof != proof { fail!("Bundle, dependencies, or existing layout changed. Preview again."); }
    let id = text(&ok.manifest, "id").to_owned();
    let mut rows: Map<String, Value> = packages::installed(p).into_iter().map(|r| (text(&r, "id").to_owned(), r)).collect();
    let mut layouts = p.section("world_layouts").clone();
    rows.insert(id.clone(), ok.manifest);
    layouts.insert(id, json!(ok.layout));
    p.set_values(vec![(packages::KEY, Value::Object(rows)), ("world_layouts", Value::Object(layouts))]).map_err(|_| Fail::new("Could not save the bundle; the prior catalog and layout were kept."))
}
/// One installed package and its room as a text to pass on; nothing else of the profile is in it.
/// Nothing when there is no valid room, or when it would be longer than a bundle may be.
pub fn export_room(p: &Profile, id: &str) -> Option<String> {
    let room = layout::load_room(p, id)?;
    let mut map = json!({"id": room.manifest["id"], "version": room.manifest["version"], "rows": room.lines()});
    if room.schema > 1 { map["schema"] = json!(room.schema); }
    if room.schema == 3 { map["doors"] = json!(room.doors); map["notices"] = json!(room.notices); }
    Some(gd::stringify(&json!({"schema": 1, "manifest": room.manifest, "layout": map}), "")).filter(|t| t.len() <= LIMIT)
}
/// The text again, if it is still the one that was looked at.
pub fn reviewed_export(p: &Profile, id: &str, previewed: &str) -> Option<String> { export_room(p, id).filter(|t| !previewed.is_empty() && t == previewed) }
