//! The Infinite City's saved state for one world (src/core/city-store.js), in the `housing.db` it
//! shares with the layout. Only the owner's edits are kept: every generated block comes back from the
//! seed. Each change is one transaction, checked by the city's contract, with a bounded undo history
//! and a log. A saved city this code cannot read is refused and left as it is.
use crate::city_model::{from_glb, Mesh};
use liminal_base::{fail, ids, js, json, Clock, Db, Fail, Map, Res, Value};
use liminal_city::districts::{CHUNK, ROAD};
use liminal_city::furnish::{check_furnished, check_piece, fixed_piece, furnish, part_key};
use liminal_city::generate::{block_of, building_by_id, chunk, directory, zoning_of, Block, Building, Origin};
use liminal_city::interior::{interior, room_key_of, room_kind, Piece, Room};
use liminal_city::schema::{self as city, limit, Change, Edits, Furniture, Ids, Own, RoomEdit, Table};
use liminal_city::spaces::{passage_of, room_of};
use liminal_city::types::{plugin_types, type_of};

const HISTORY: i64 = 40;
const LOG_KEEP: i64 = 500;
const FOUND_KEEP: i64 = 512;
/// The sidewalk ring inside a block, in metres.
const WALK: i64 = 2;
/// The seed of a new world's city.
pub const DEFAULT_SEED: &str = "liminal-city";
type Row = Map<String, Value>;
type Changed = Res<(Option<String>, Edits)>;

/// A refusal of the city's contract, in the same words.
fn ok<T>(r: Result<T, String>) -> Res<T> { r.map_err(Fail) }
fn chunk_of(v: i64) -> i64 { v.div_euclid(CHUNK) }
fn without<T: Clone>(t: &Table<T>, id: &str) -> Table<T> {
    let mut out = Table::default();
    for (k, v) in t.iter().filter(|(k, _)| *k != id) { out.insert(k.into(), v.clone()); }
    out
}
fn fields(v: &Value) -> Row { v.as_object().cloned().unwrap_or_default() }
/// `{...first, ...input, id}`.
fn made(first: &[(&str, i64)], input: &Value, id: String) -> Value {
    let mut m: Row = first.iter().map(|(k, v)| ((*k).to_owned(), (*v).into())).collect();
    m.extend(fields(input));
    m.insert("id".into(), id.into());
    m.into()
}
/// What of an owner's request goes in the log: the fields that were given.
fn asked(v: &Value, keys: &[&str]) -> Row { keys.iter().filter_map(|k| Some(((*k).to_owned(), v.get(*k)?.clone()))).collect() }
/// `base` with x, z and rot taken from `to` where it gives them.
fn moved(mut base: Value, to: &Value) -> Value { for k in ["x", "z", "rot"] { if !to[k].is_null() { base[k] = to[k].clone(); } } base }
fn short(v: &Value) -> Value { js::head(&v.as_str().map_or_else(|| js::stringify(v), str::to_owned), 60).into() }
fn stood(f: &Furniture) -> Piece { Piece { part: f.part, x: f.x, z: f.z, rot: f.rot, y: 0.0, own: Some(f.id.clone()), drawn: false } }
/// The block in the id of a generated building.
fn block_in(id: &str) -> Option<(i64, i64)> { let mut p = id.strip_prefix("g_")?.split('_').map(|n| n.parse().ok()); Some((p.next()??, p.next()??)) }
fn within(x: i64, z: i64, b: &Building) -> bool { x > b.x && x < b.x + b.w && z > b.z && z < b.z + b.d }
fn unread(text: &str) -> Res<Value> { js::parse(text).ok_or_else(|| Fail(js::json_error(text).unwrap_or_default())) }
/// Whether a refusal says that the saved city is damaged, so that City Hall offers its reset.
pub fn is_damaged(e: &Fail) -> bool { e.0.starts_with("This world's saved city could not be read") }

pub struct Saved { pub seed: String, pub edits: Edits, pub revision: i64 }
pub struct CityStore<'a> { db: &'a Db, clock: Clock }

impl<'a> CityStore<'a> {
    /// `db` is the layout's. Adds the city's tables where they are missing.
    pub fn of(db: &'a Db, clock: Clock) -> Res<Self> {
        db.exec("
      CREATE TABLE IF NOT EXISTS city_state (singleton INTEGER PRIMARY KEY CHECK(singleton=1), seed TEXT NOT NULL, edits TEXT NOT NULL, revision INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS city_history (id INTEGER PRIMARY KEY, seed TEXT NOT NULL, edits TEXT NOT NULL, damaged INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS city_log (id INTEGER PRIMARY KEY, at TEXT NOT NULL, op TEXT NOT NULL, target TEXT, detail TEXT);
      CREATE TABLE IF NOT EXISTS city_assets (id TEXT PRIMARY KEY, name TEXT NOT NULL, bytes INTEGER NOT NULL, triangles INTEGER NOT NULL, size TEXT NOT NULL, data TEXT NOT NULL, added_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS city_found (seed TEXT NOT NULL, id TEXT NOT NULL, found_at TEXT NOT NULL, PRIMARY KEY (seed, id)) WITHOUT ROWID;
    ")?;
        db.run("INSERT OR IGNORE INTO city_state(singleton,seed,edits,revision) VALUES (1,?,?,0)", &[DEFAULT_SEED.into(), js::stringify(&Edits::default().json()).into()])?;
        Ok(Self { db, clock })
    }
    /// The one saved row, checked. Whatever is wrong with it is answered the same way: the damage is
    /// named, nothing is changed, and the reset is the way back.
    pub fn read(&self) -> Res<Saved> {
        let row = self.db.get("SELECT seed,edits,revision FROM city_state WHERE singleton=1", &[])?;
        let read = || -> Res<Saved> {
            let Some(r) = row else { fail!("its record is missing") };
            Ok(Saved { seed: ok(city::valid_seed(r.get("seed")))?, edits: ok(city::valid_edits(Some(&unread(r["edits"].as_str().unwrap_or(""))?)))?, revision: r["revision"].as_i64().unwrap_or(0) })
        };
        read().map_err(|e| {
            let why: String = e.0.encode_utf16().take(120).map(|c| if (0x20..=0x7e).contains(&c) { c as u8 as char } else { '?' }).collect();
            Fail(format!("This world's saved city could not be read ({why}). It was left unchanged. Reset the city in City Hall to start again from the seed; the unreadable copy is kept."))
        })
    }
    pub fn state(&self) -> Res<Value> {
        let s = self.read()?;
        let plugins: Value = plugin_types().iter().map(|(id, k)| { let mut m = Map::from_iter([("id".to_owned(), id.as_str().into())]); m.extend(fields(&k.json())); Value::Object(m) }).collect();
        let found: Value = self.db.all("SELECT id FROM city_found WHERE seed=? ORDER BY found_at,id", &[s.seed.as_str().into()])?.into_iter().map(|r| r["id"].clone()).collect();
        let undo = self.db.get("SELECT id FROM city_history WHERE damaged=0 ORDER BY id DESC LIMIT 1", &[])?.is_some();
        Ok(json!({"format": city::FORMAT, "seed": s.seed, "edits": s.edits.json(), "revision": s.revision, "pluginTypes": plugins, "found": found, "canUndo": undo,
            "counts": {"placed": s.edits.buildings.len(), "changed": s.edits.overrides.len(), "removed": s.edits.removed.list().len()}}))
    }
    fn note(&self, op: &str, target: Value, detail: &Value) -> Res<()> {
        let detail = if detail.is_null() { Value::Null } else { js::head(&js::stringify(detail), 400).into() };
        self.db.run("INSERT INTO city_log(at,op,target,detail) VALUES (?,?,?,?)", &[self.clock.iso().into(), op.into(), target, detail])?;
        self.db.run("DELETE FROM city_log WHERE id NOT IN (SELECT id FROM city_log ORDER BY id DESC LIMIT ?)", &[LOG_KEEP.into()])?;
        Ok(())
    }
    pub fn log(&self, limit: i64) -> Res<Vec<Row>> {
        let mut rows = self.db.all("SELECT at,op,target,detail FROM city_log ORDER BY id DESC LIMIT ?", &[limit.clamp(1, LOG_KEEP).into()])?;
        for r in &mut rows { if let Some(text) = r["detail"].as_str().map(str::to_owned) { r["detail"] = unread(&text)?; } }
        Ok(rows)
    }
    /// `work` gets the seed and the edits and answers what they become. Nothing is saved for no change.
    fn change(&self, op: &str, target: Value, detail: &Value, work: impl FnOnce(&str, Edits) -> Changed) -> Res<Value> {
        self.db.transaction(|| {
            let prev = self.read()?;
            let (seed, edits) = work(&prev.seed, prev.edits.clone())?;
            let seed = ok(city::valid_seed(Some(&seed.unwrap_or_else(|| prev.seed.clone()).into())))?;
            let edits = ok(city::valid_edits(Some(&edits.json())))?;
            let (before, after) = (js::stringify(&prev.edits.json()), js::stringify(&edits.json()));
            if before == after && prev.seed == seed { return self.state(); }
            self.db.run("INSERT INTO city_history(seed,edits) VALUES (?,?)", &[prev.seed.into(), before.into()])?;
            self.db.run("DELETE FROM city_history WHERE damaged=0 AND id NOT IN (SELECT id FROM city_history WHERE damaged=0 ORDER BY id DESC LIMIT ?)", &[HISTORY.into()])?;
            self.db.run("UPDATE city_state SET seed=?, edits=?, revision=revision+1 WHERE singleton=1", &[seed.into(), after.into()])?;
            self.note(op, target, detail)?;
            self.state()
        })
    }
    pub fn block(&self, cx: i64, cz: i64) -> Res<Block> { let s = self.read()?; Ok(block_of(&s.seed, cx, cz, Some(&s.edits))) }
    pub fn directory(&self) -> Res<Vec<Building>> { let s = self.read()?; Ok(directory(&s.seed, Some(&s.edits))) }
    pub fn find(&self, id: &Value) -> Res<Option<Building>> {
        let id = ok(city::valid_id(Some(id)))?;
        let s = self.read()?;
        Ok(building_by_id(&s.seed, Some(&s.edits), &id))
    }
    /// Another seed makes other buildings under the same ids: a room furnished for the old one is given
    /// back wherever the furniture no longer fits.
    pub fn set_seed(&self, seed: &Value) -> Res<Value> {
        self.change("seed", Value::Null, &json!({"seed": seed}), |_, mut edits| { let seed = ok(city::valid_seed(Some(seed)))?; drop_unfit(&seed, &mut edits); Ok((Some(seed), edits)) })
    }
    /// Gives an agent a home of the owner's choosing, or (null) gives the choice back.
    pub fn house(&self, agent: &Value, building: &Value) -> Res<Value> {
        let agent = ok(city::valid_agent_id(Some(agent)))?;
        let to = if building.is_null() { None } else { Some(ok(city::valid_id(Some(building)))?) };
        self.change("house", agent.as_str().into(), &json!({"building": building}), |seed, mut e| {
            let Some(to) = to else { e.homes = without(&e.homes, &agent); return Ok((None, e)) };
            if !directory(seed, Some(&e)).iter().any(|b| b.id == to) { fail!("Choose a named building or one you placed or changed."); }
            if e.homes.get(&agent).is_none() && e.homes.len() as i64 >= limit("homes") { fail!("A city keeps at most {} chosen homes.", limit("homes")); }
            e.homes.insert(agent.clone(), to);
            Ok((None, e))
        })
    }
    /// Dresses an agent's character, or (null) gives it back what its HR avatar has.
    pub fn dress(&self, agent: &Value, wear: &Value) -> Res<Value> {
        let agent = ok(city::valid_agent_id(Some(agent)))?;
        let clean = if wear.is_null() { None } else { Some(ok(city::valid_wear(wear))?) };
        let worn = clean.as_ref().map_or(Value::Null, |w| {
            let mut m = Map::new();
            for (k, v) in [("top", w.top.map(Value::from)), ("bottom", w.bottom.map(Value::from)), ("hat", w.hat.clone().map(Value::from))] { if let Some(v) = v { m.insert(k.into(), v); } }
            m.into()
        });
        self.change("dress", agent.as_str().into(), &json!({"wear": worn}), |_, mut e| {
            let Some(clean) = clean else { e.wear = without(&e.wear, &agent); return Ok((None, e)) };
            if e.wear.get(&agent).is_none() && e.wear.len() as i64 >= limit("wear") { fail!("A city keeps at most {} dressed agents.", limit("wear")); }
            e.wear.insert(agent.clone(), clean);
            Ok((None, e))
        })
    }
    /// Renames, restyles, retypes or reassigns a building. A placed one is changed in place; any other keeps an override.
    pub fn alter(&self, id: &Value, change: &Value) -> Res<Value> {
        let id = ok(city::valid_id(Some(id)))?;
        let c = ok(city::valid_override(change))?;
        let detail = c.json();
        self.change("alter", id.as_str().into(), &detail, |seed, mut e| {
            if let Some(b) = e.buildings.iter_mut().find(|b| b.id == id) {
                let c = c.clone();
                if let Some(v) = c.name { b.name = v; }
                if let Some(v) = c.kind { b.kind = v; }
                if let Some(v) = c.style { b.style = v; }
                if let Some(v) = c.tint { b.tint = v; }
                if let Some(v) = c.floors { b.floors = v; }
                if c.app.is_some() { b.app = c.app; }
                if c.room.is_some() { b.room = c.room; }
            } else {
                if !exists(seed, &id, Some(&e)) { fail!("No such building in this city."); }
                let old = e.overrides.get(&id).cloned().unwrap_or_default();
                let c = c.clone();
                e.overrides.insert(id.clone(), Change { name: c.name.or(old.name), kind: c.kind.or(old.kind), style: c.style.or(old.style), tint: c.tint.or(old.tint), floors: c.floors.or(old.floors), app: c.app.or(old.app), room: c.room.or(old.room) });
            }
            // Another kind of room has other furniture of its own: what the owner stood in it has to fit still.
            if e.rooms.get(&id).is_some() { room_holds(seed, &e, &id).map_err(|w| Fail(format!("{w} This building's room has furniture of yours in it: give the room back as generated first, or keep the building as it is.")))?; }
            Ok((None, e))
        })
    }
    /// Moves or turns a building the owner placed. Any other stays where the seed put it.
    pub fn move_to(&self, id: &Value, to: &Value) -> Res<Value> {
        let id = ok(city::valid_id(Some(id)))?;
        if !to.is_object() { fail!("Say where the building goes."); }
        self.change("move", id.as_str().into(), &asked(to, &["x", "z", "rot"]).into(), |seed, mut e| {
            let Some(at) = e.buildings.iter().position(|b| b.id == id) else { fail!("{}", if exists(seed, &id, Some(&e)) { "Only a building you placed can be moved." } else { "No such building in this city." }) };
            let next = ok(city::valid_building(&moved(e.buildings[at].json(), to)))?;
            fits(seed, &e, &next)?;
            e.buildings[at] = next;
            // A room is generated for where its building stands, so its furniture has to fit the room it becomes there.
            if e.rooms.get(&id).is_some() { room_holds(seed, &e, &id).map_err(|w| Fail(format!("{w} This building's room has furniture of yours in it: give the room back as generated first, or leave the building where it is.")))?; }
            Ok((None, e))
        })
    }
    /// Gives an agent a workplace of the owner's choosing, or (null) gives the choice back to its profession.
    pub fn assign(&self, agent: &Value, building: &Value) -> Res<Value> {
        let agent = ok(city::valid_agent_id(Some(agent)))?;
        let to = if building.is_null() { None } else { Some(ok(city::valid_id(Some(building)))?) };
        self.change("assign", agent.as_str().into(), &json!({"building": building}), |seed, mut e| {
            let Some(to) = to else { e.posts = without(&e.posts, &agent); return Ok((None, e)) };
            let Some(b) = directory(seed, Some(&e)).into_iter().find(|b| b.id == to) else { fail!("Choose a named building or one you placed or changed.") };
            if interior(&b).is_none() { fail!("{} has no inside to work in.", b.name); }
            if e.posts.get(&agent).is_none() && e.posts.len() as i64 >= limit("posts") { fail!("A city keeps at most {} placed agents.", limit("posts")); }
            e.posts.insert(agent.clone(), to);
            Ok((None, e))
        })
    }
    /// Names a district past the first twelve, or (null) gives it back its generated name.
    pub fn name_district(&self, id: &Value, change: &Value) -> Res<Value> {
        let id = ok(city::valid_outer(Some(id)))?;
        let clean = if change.is_null() { None } else { Some(ok(city::valid_district(change))?) };
        let mut one = Edits::default();
        if let Some(c) = &clean { one.districts.insert(id.clone(), c.clone()); }
        self.change("district", id.as_str().into(), &one.json()["districts"][id.as_str()], |_, mut e| {
            let Some(clean) = clean else { e.districts = without(&e.districts, &id); return Ok((None, e)) };
            if e.districts.get(&id).is_none() && e.districts.len() as i64 >= limit("districts") { fail!("A city keeps at most {} renamed districts.", limit("districts")); }
            e.districts.insert(id.clone(), clean);
            Ok((None, e))
        })
    }
    /// Lays a block out as a park or a plaza, closes its streets to traffic, or (null) undoes both.
    /// A block with a named building keeps its plan: those are the doors to the apps.
    pub fn landscape(&self, cx: &Value, cz: &Value, change: &Value) -> Res<Value> {
        let (Some(cx), Some(cz)) = (js::safe_int(cx), js::safe_int(cz)) else { fail!("That is not a block.") };
        let key = ok(city::valid_block_key(Some(&format!("{cx},{cz}").into())))?;
        let clean = if change.is_null() { None } else { Some(ok(city::valid_block(change))?) };
        let mut one = Edits::default();
        if let Some(c) = clean { one.blocks.insert(key.clone(), c); }
        self.change("block", key.as_str().into(), &one.json()["blocks"][key.as_str()], |seed, mut e| {
            let Some(mut clean) = clean else { e.blocks = without(&e.blocks, &key); return Ok((None, e)) };
            if clean.pattern.is_some() && chunk(seed, cx, cz, None).buildings.iter().any(|b| b.origin == Origin::Landmark) { fail!("A block with a named building keeps its plan."); }
            if clean.pattern.is_some() && e.buildings.iter().any(|b| chunk_of(b.x) == cx && chunk_of(b.z) == cz) { fail!("Move or remove the buildings you placed on this block first."); }
            match e.blocks.get(&key) {
                Some(old) => { clean.pattern = clean.pattern.or(old.pattern); clean.walk |= old.walk; }
                None if e.blocks.len() as i64 >= limit("blocks") => fail!("A city keeps at most {} changed blocks.", limit("blocks")),
                None => {}
            }
            e.blocks.insert(key.clone(), clean);
            Ok((None, e))
        })
    }
    pub fn set_theme(&self, id: &Value) -> Res<Value> { self.change("theme", Value::Null, &json!({"theme": id}), |_, mut e| { e.theme = ok(city::valid_theme(id))?; Ok((None, e)) }) }
    /// Stands a street part somewhere: a bench, a tree, a parked car. Not inside a building.
    pub fn add_prop(&self, input: &Value) -> Res<Value> {
        let p = ok(city::valid_prop(&made(&[("rot", 0)], input, format!("k_{}", ids::hex(4)))))?;
        self.change("prop", p.id.as_str().into(), &json!({"part": p.part, "x": p.x, "z": p.z}), |seed, mut e| {
            if e.props.len() as i64 >= limit("props") { fail!("A city keeps at most {} placed parts.", limit("props")); }
            if block_of(seed, chunk_of(p.x), chunk_of(p.z), Some(&e)).buildings.iter().any(|b| within(p.x, p.z, b)) { fail!("A building stands there."); }
            e.props.push(p.clone());
            Ok((None, e))
        })
    }
    pub fn remove_prop(&self, id: &Value) -> Res<Value> {
        self.change("unprop", id.clone(), &Value::Null, |_, mut e| {
            let Some(at) = e.props.iter().position(|p| *id == p.id) else { fail!("No such placed part.") };
            e.props.remove(at);
            Ok((None, e))
        })
    }

    // ---- 3D models the owner imported: a checked file's own bytes, as base64 text --------------------
    pub fn models(&self) -> Res<Vec<Row>> {
        let placed = self.read()?.edits.models;
        self.db.all("SELECT id,name,bytes,triangles,size,added_at FROM city_assets ORDER BY added_at,id", &[])?.into_iter().map(|mut r| {
            r["size"] = unread(r["size"].as_str().unwrap_or(""))?;
            let at = r.shift_remove("added_at").unwrap_or_default();
            r.insert("addedAt".into(), at);
            let used = placed.iter().filter(|m| r["id"] == m.asset).count();
            r.insert("placed".into(), used.into());
            Ok(r)
        }).collect()
    }
    fn mesh(bytes: &[u8]) -> Res<Mesh> { from_glb(bytes, limit("assetBytes") as usize, limit("assetTriangles") as usize, limit("assetSide") as f64) }
    /// `bytes` is the whole file, or None where the owner chose none.
    pub fn add_model(&self, name: &Value, bytes: Option<&[u8]>) -> Res<Value> {
        let name = ok(city::valid_name(Some(name)))?;
        let Some(bytes) = bytes else { fail!("Choose a .glb file.") };
        let made = Self::mesh(bytes)?;
        let id = format!("m_{}", &js::sha256(bytes)[..12]);
        self.db.transaction(|| {
            if self.db.get("SELECT id FROM city_assets WHERE id=?", &[id.as_str().into()])?.is_none() {
                if self.db.int("SELECT COUNT(*) n FROM city_assets", &[])? >= limit("assets") { fail!("A world keeps at most {} imported models. Remove one first.", limit("assets")); }
                let size: Value = made.size.iter().map(|v| js::num(*v)).collect();
                self.db.run("INSERT INTO city_assets(id,name,bytes,triangles,size,data,added_at) VALUES (?,?,?,?,?,?,?)",
                    &[id.as_str().into(), name.as_str().into(), bytes.len().into(), made.triangles.into(), js::stringify(&size).into(), js::to_base64(bytes).into(), self.clock.iso().into()])?;
                self.note("model", id.as_str().into(), &json!({"name": name, "bytes": bytes.len(), "triangles": made.triangles}))?;
            }
            Ok(json!({"id": id, "models": self.models()?}))
        })
    }
    /// The triangles of a model, read again from the stored file every time.
    pub fn model_mesh(&self, id: &Value) -> Res<Mesh> {
        let Value::String(data) = self.db.value("SELECT data FROM city_assets WHERE id=?", &[ok(city::valid_asset_id(Some(id)))?.into()])? else { fail!("No such imported model.") };
        Self::mesh(&js::from_base64(&data))
    }
    pub fn remove_model(&self, id: &Value) -> Res<Value> {
        let id = ok(city::valid_asset_id(Some(id)))?;
        self.db.transaction(|| {
            let used = self.read()?.edits.models.iter().filter(|m| m.asset == id).count();
            if used > 0 { fail!("This model stands in the city {}. Remove it from the street first.", if used == 1 { "once".into() } else { format!("{used} times") }); }
            if self.db.run("DELETE FROM city_assets WHERE id=?", &[id.as_str().into()])?.changes == 0 { fail!("No such imported model."); }
            self.note("unmodel", id.as_str().into(), &Value::Null)?;
            Ok(json!({"models": self.models()?}))
        })
    }
    pub fn place_model(&self, input: &Value) -> Res<Value> {
        let m = ok(city::valid_model(&made(&[("rot", 0), ("scale", 100)], input, format!("q_{}", ids::hex(4)))))?;
        self.change("stand", m.id.as_str().into(), &json!({"asset": m.asset, "x": m.x, "z": m.z}), |seed, mut e| {
            if self.db.get("SELECT id FROM city_assets WHERE id=?", &[m.asset.as_str().into()])?.is_none() { fail!("No such imported model."); }
            if e.models.len() as i64 >= limit("models") { fail!("A city keeps at most {} placed models.", limit("models")); }
            if block_of(seed, chunk_of(m.x), chunk_of(m.z), Some(&e)).buildings.iter().any(|b| within(m.x, m.z, b)) { fail!("A building stands there."); }
            e.models.push(m.clone());
            Ok((None, e))
        })
    }
    pub fn unplace_model(&self, id: &Value) -> Res<Value> {
        self.change("unstand", id.clone(), &Value::Null, |_, mut e| {
            let Some(at) = e.models.iter().position(|m| *id == m.id) else { fail!("No such placed model.") };
            e.models.remove(at);
            Ok((None, e))
        })
    }
    /// The owner walked through this building's unmarked door: remembered for this seed, so fast travel
    /// can list it. Not an edit: nothing to undo, and a reset leaves it.
    pub fn found(&self, id: &Value) -> Res<Value> {
        let id = ok(city::valid_id(Some(id)))?;
        self.db.transaction(|| {
            let s = self.read()?;
            if building_by_id(&s.seed, Some(&s.edits), &id).and_then(|b| passage_of(&s.seed, Some(&s.edits), &b)).is_none() { fail!("There is no unmarked door in that building."); }
            let seed = Value::from(s.seed);
            if self.db.get("SELECT id FROM city_found WHERE seed=? AND id=?", &[seed.clone(), id.as_str().into()])?.is_none() {
                if self.db.int("SELECT COUNT(*) n FROM city_found WHERE seed=?", std::slice::from_ref(&seed))? >= FOUND_KEEP { fail!("A city remembers at most {FOUND_KEEP} found passages."); }
                self.db.run("INSERT INTO city_found(seed,id,found_at) VALUES (?,?,?)", &[seed, id.as_str().into(), self.clock.iso().into()])?;
                self.note("found", id.as_str().into(), &Value::Null)?;
            }
            self.state()
        })
    }
    /// Puts a new building on free ground inside one block.
    pub fn place(&self, input: &Value) -> Res<Value> {
        let b = ok(city::valid_building(&made(&[("tint", 0), ("rot", 0)], input, format!("u_{}", ids::uuid()))))?;
        if type_of(&b.kind).is_none() { fail!("That building type comes from a plugin that is not switched on."); }
        self.change("place", b.id.as_str().into(), &json!({"type": b.kind, "x": b.x, "z": b.z}), |seed, mut e| { stand(seed, &mut e, b.clone())?; Ok((None, e)) })
    }
    /// Takes a building away. A placed one is deleted; a generated one is listed and can be restored.
    /// Named buildings stay: they are the doors to the apps.
    pub fn remove(&self, id: &Value) -> Res<Value> {
        let id = ok(city::valid_id(Some(id)))?;
        self.change("remove", id.as_str().into(), &Value::Null, |seed, mut e| {
            if let Some(at) = e.buildings.iter().position(|b| b.id == id) { e.buildings.remove(at); e.rooms = without(&e.rooms, &id); return Ok((None, e)); }
            if !id.starts_with("g_") { fail!("A named building cannot be removed. Assign it a different app instead."); }
            if !exists(seed, &id, Some(&e)) { fail!("No such building in this city."); }
            e.removed = Ids::new(e.removed.list().iter().cloned().chain([id.clone()]));
            e.overrides = without(&e.overrides, &id);
            e.rooms = without(&e.rooms, &id);
            Ok((None, e))
        })
    }
    /// Gives a generated or named building back its original form.
    pub fn restore(&self, id: &Value) -> Res<Value> {
        let id = ok(city::valid_id(Some(id)))?;
        self.change("restore", id.as_str().into(), &Value::Null, |_, mut e| {
            e.removed = Ids::new(e.removed.list().iter().filter(|x| **x != id).cloned());
            e.overrides = without(&e.overrides, &id);
            e.rooms = without(&e.rooms, &id);
            Ok((None, e))
        })
    }

    // ---- furniture in a room ------------------------------------------------------------------------
    fn furnishing(&self, op: &str, id: &Value, detail: &Value, work: impl FnOnce(&mut RoomEdit, &Room) -> Res<()>) -> Res<Value> {
        let id = ok(city::valid_id(Some(id)))?;
        self.change(op, id.as_str().into(), detail, |seed, mut e| {
            let room = room_for(seed, &e, &id)?;
            let mut edit = e.rooms.get(&id).cloned().unwrap_or_default();
            work(&mut edit, &room)?;
            if edit == RoomEdit::default() { e.rooms = without(&e.rooms, &id); } else {
                if e.rooms.get(&id).is_none() && e.rooms.len() as i64 >= limit("rooms") { fail!("A city keeps at most {} furnished rooms.", limit("rooms")); }
                e.rooms.insert(id.clone(), ok(city::valid_room_edit(&edit.json()))?);
            }
            ok(check_furnished(&room_for(seed, &Edits { rooms: Table::default(), ..e.clone() }, &id)?, &room_for(seed, &e, &id)?))?;
            Ok((None, e))
        })
    }
    /// Stands a piece of the kit in a building's room.
    pub fn furnish(&self, id: &Value, input: &Value) -> Res<Value> {
        let piece = ok(city::valid_furniture(&made(&[("rot", 0)], input, format!("f_{}", ids::hex(4)))))?;
        self.furnishing("furnish", id, &json!({"part": piece.part, "x": js::num(piece.x), "z": js::num(piece.z)}), |edit, room| {
            room_left(edit)?;
            ok(check_piece(room, &stood(&piece), &room.parts))?;
            edit.added.push(piece);
            Ok(())
        })
    }
    /// Moves or turns a piece. One the owner placed is changed in place; a generated one is taken out
    /// and a piece of the same kind is stood where the owner said.
    pub fn refurnish(&self, id: &Value, piece: &Value, to: &Value) -> Res<Value> {
        if !to.is_object() { fail!("Say where the piece goes."); }
        let mut detail = Map::from_iter([("ref".to_owned(), short(piece))]);
        detail.extend(asked(to, &["x", "z", "rot"]));
        self.furnishing("refurnish", id, &detail.into(), |edit, room| {
            if let Some(own) = piece.as_str().filter(|p| p.starts_with("f_")) {
                let at = own_piece(edit, piece)?;
                let next = ok(city::valid_furniture(&moved(edit.json()["added"][at].clone(), to)))?;
                ok(check_piece(room, &stood(&next), room.parts.iter().filter(|p| p.own.as_deref() != Some(own))))?;
                edit.added[at] = next;
                return Ok(());
            }
            let (key, p) = generated_piece(room, piece)?;
            if p.y != 0.0 || !city::room_parts().any(|k| k == p.part) { fail!("That piece can be taken out, but not moved."); }
            room_left(edit)?;
            let mut next = Map::from_iter([("id".to_owned(), Value::from(format!("f_{}", ids::hex(4)))), ("part".into(), p.part.into()), ("rot".into(), if to["rot"].is_null() { p.rot.into() } else { to["rot"].clone() })]);
            next.extend(asked(to, &["x", "z"]));
            let next = ok(city::valid_furniture(&next.into()))?;
            // Checked against the room without the piece itself and without what stands on it.
            let rest = furnish(room.clone(), Some(&RoomEdit { added: vec![], removed: vec![key.clone()] }));
            ok(check_piece(room, &stood(&next), &rest.parts))?;
            if !edit.removed.contains(&key) { edit.removed.push(key); }
            edit.added.push(next);
            Ok(())
        })
    }
    /// Takes a piece out of a room: one the owner placed, or a generated one.
    pub fn unfurnish(&self, id: &Value, piece: &Value) -> Res<Value> {
        self.furnishing("unfurnish", id, &json!({"ref": short(piece)}), |edit, room| {
            if piece.as_str().is_some_and(|p| p.starts_with("f_")) { let at = own_piece(edit, piece)?; edit.added.remove(at); return Ok(()); }
            let (key, _) = generated_piece(room, piece)?;
            if !edit.removed.contains(&key) { edit.removed.push(key); }
            Ok(())
        })
    }
    /// Gives a room back as it was generated.
    pub fn clear_room(&self, id: &Value) -> Res<Value> { self.furnishing("clear-room", id, &Value::Null, |edit, _| { *edit = RoomEdit::default(); Ok(()) }) }

    // ---- one building as a file ---------------------------------------------------------------------
    /// The text of a building template: its look, its size and its room as furnished, and nothing else of this world.
    pub fn export_building(&self, id: &Value) -> Res<String> {
        let id = ok(city::valid_id(Some(id)))?;
        let s = self.read()?;
        let Some(b) = building_by_id(&s.seed, Some(&s.edits), &id) else { fail!("No such building in this city.") };
        // The room can come from the app assigned to it, and the app stays behind: the file names that room.
        let shown = room_kind(&b).filter(|k| Some(*k) != room_kind(&Building { kind: b.kind.clone(), style: b.style.clone(), room: b.room.clone(), ..Building::default() }));
        let mut building = json!({"name": b.name, "type": b.kind, "style": b.style, "tint": b.tint, "floors": b.floors, "w": b.w, "d": b.d});
        if let Some(room) = shown.map(str::to_owned).or_else(|| b.room.clone()) { building["room"] = room.into(); }
        building["roomKey"] = room_key_of(&b).into();
        let mut file = json!({"format": city::BUILDING_FORMAT, "building": building});
        if let Some(room) = s.edits.rooms.get(&id) { file["room"] = room.json(); }
        let made = city::valid_building_template(&file).map_err(|e| Fail(format!("This building cannot be saved as a template: {e}")))?;
        let mut out = fields(&made.json());
        if made.room.is_none() { out.shift_remove("room"); }
        Ok(js::pretty(&out.into(), 2))
    }
    /// Places a building from a template file around a spot. Its furniture has to fit the room the
    /// building gets here, or nothing is placed.
    pub fn place_template(&self, text: &Value, at: &Value) -> Res<Value> {
        let Some(text) = text.as_str().filter(|t| t.len() as i64 <= limit("templateBytes")) else { fail!("A building template file is at most 64 KB.") };
        let t = ok(city::parse_building_template(text))?;
        if !at.is_object() { fail!("Say where the building goes."); }
        let mut b = t.building.json();
        b["id"] = format!("u_{}", ids::uuid()).into();
        let middle = |k: &str, side: i64| { let v = match at.get(k) { Some(Value::Null) => 0.0, v => v.and_then(Value::as_f64).unwrap_or(f64::NAN) }; js::num(js::round(v - side as f64 / 2.0)) };
        (b["x"], b["z"], b["rot"]) = (middle("x", t.building.w), middle("z", t.building.d), 0.into());
        let b = ok(city::valid_building(&b))?;
        if type_of(&b.kind).is_none() { fail!("That building type comes from a plugin that is not switched on."); }
        self.change("place", b.id.as_str().into(), &json!({"type": b.kind, "x": b.x, "z": b.z, "template": true}), |seed, mut e| {
            stand(seed, &mut e, b.clone())?;
            if let Some(room) = &t.room {
                if e.rooms.len() as i64 >= limit("rooms") { fail!("A city keeps at most {} furnished rooms.", limit("rooms")); }
                let added = room.added.iter().map(|f| Furniture { id: format!("f_{}", ids::hex(4)), ..f.clone() }).collect();
                e.rooms.insert(b.id.clone(), RoomEdit { added, removed: room.removed.clone() });
                room_holds(seed, &e, &b.id).map_err(|w| Fail(format!("The template's furniture does not fit its room here: {w} Nothing was placed.")))?;
            }
            Ok((None, e))
        })
    }
    pub fn undo(&self) -> Res<Value> {
        self.db.transaction(|| {
            let Some(last) = self.db.get("SELECT id,seed,edits FROM city_history WHERE damaged=0 ORDER BY id DESC LIMIT 1", &[])? else { return self.state() };
            ok(city::valid_edits(Some(&unread(last["edits"].as_str().unwrap_or(""))?)))?;
            self.db.run("UPDATE city_state SET seed=?, edits=?, revision=revision+1 WHERE singleton=1", &[ok(city::valid_seed(last.get("seed")))?.into(), last["edits"].clone()])?;
            self.db.run("DELETE FROM city_history WHERE id=?", &[last["id"].clone()])?;
            self.note("undo", Value::Null, &Value::Null)?;
            self.state()
        })
    }
    pub fn export(&self, name: &Value) -> Res<String> {
        let s = self.read()?;
        let mut layout = ok(city::valid_layout(&json!({"format": city::FORMAT, "seed": s.seed, "name": name, "edits": s.edits.json()})))?.json();
        // What the owner never used is left out, so a plain city still reads in an earlier version of the app.
        let blank = Edits::default().json();
        if let Some(edits) = layout["edits"].as_object_mut() { edits.retain(|k, v| ["buildings", "overrides", "removed"].contains(&k.as_str()) || *v != blank[k.as_str()]); }
        Ok(js::pretty(&layout, 2))
    }
    /// A room the file furnishes so that it could not be used here is left as generated, and counted in the answer.
    pub fn import(&self, text: &Value) -> Res<Value> {
        let Some(text) = text.as_str().filter(|t| t.len() as i64 <= limit("importBytes")) else { fail!("A city layout file is at most 512 KB.") };
        let mut layout = ok(city::parse_layout(text))?;
        let dropped = drop_unfit(&layout.seed, &mut layout.edits);
        let mut detail = json!({"name": layout.name, "seed": layout.seed});
        if dropped > 0 { detail["roomsDropped"] = dropped.into(); }
        let mut out = self.change("import", Value::Null, &detail, |_, _| Ok((Some(layout.seed.clone()), layout.edits.clone())))?;
        if dropped > 0 { out["roomsDropped"] = dropped.into(); }
        Ok(out)
    }
    /// Starts again from the seed. A readable city goes to the undo history; an unreadable one is kept
    /// in the same table, marked damaged and never offered for undo.
    pub fn reset(&self) -> Res<Value> {
        self.db.transaction(|| {
            let r = self.db.get("SELECT seed,edits FROM city_state WHERE singleton=1", &[])?;
            let seed = r.as_ref().and_then(|r| city::valid_seed(r.get("seed")).ok());
            let readable = seed.is_some() && r.as_ref().and_then(|r| js::parse(r["edits"].as_str()?)).is_some_and(|e| city::valid_edits(Some(&e)).is_ok());
            let (seed, blank) = (Value::from(seed.unwrap_or_else(|| DEFAULT_SEED.into())), Value::from(js::stringify(&Edits::default().json())));
            if let Some(r) = r {
                self.db.run("INSERT INTO city_history(seed,edits,damaged) VALUES (?,?,?)", &[r["seed"].clone(), r["edits"].clone(), i64::from(!readable).into()])?;
                self.db.run("UPDATE city_state SET seed=?, edits=?, revision=revision+1 WHERE singleton=1", &[seed, blank])?;
            } else { self.db.run("INSERT INTO city_state(singleton,seed,edits,revision) VALUES (1,?,?,1)", &[seed, blank])?; }
            self.note("reset", Value::Null, &json!({"readable": readable}))?;
            self.state()
        })
    }
}
/// Where a placed building may stand: inside one block, clear of roads and walks, on free ground.
fn fits(seed: &str, e: &Edits, b: &Own) -> Res<()> {
    let (cx, cz) = (chunk_of(b.x), chunk_of(b.z));
    let (lx, lz) = (b.x - cx * CHUNK, b.z - cz * CHUNK);
    if lx < ROAD + WALK || lz < ROAD + WALK || lx + b.w > CHUNK - WALK || lz + b.d > CHUNK - WALK { fail!("A building stands inside one block, clear of the roads and sidewalks."); }
    let taken = |o: &Building| o.id != b.id && b.x < o.x + o.w && o.x < b.x + b.w && b.z < o.z + o.d && o.z < b.z + b.d;
    if block_of(seed, cx, cz, Some(e)).buildings.iter().any(taken) { fail!("Another building already stands there."); }
    Ok(())
}
fn stand(seed: &str, e: &mut Edits, b: Own) -> Res<()> {
    if e.buildings.len() as i64 >= limit("buildings") { fail!("A city keeps at most {} placed buildings.", limit("buildings")); }
    fits(seed, e, &b)?;
    e.buildings.push(b);
    Ok(())
}
/// Whether the seed makes a building with this id, in the zone its district has now.
fn exists(seed: &str, id: &str, e: Option<&Edits>) -> bool {
    match block_in(id) { Some((cx, cz)) => chunk(seed, cx, cz, zoning_of(e, cx, cz)).buildings.iter().any(|b| b.id == id), None => directory(seed, None).iter().any(|b| b.id == id) }
}
fn room_for(seed: &str, e: &Edits, id: &str) -> Res<Room> {
    let Some(b) = building_by_id(seed, Some(e), id) else { fail!("No such building in this city.") };
    room_of(seed, Some(e), &b).ok_or_else(|| Fail::new("A street kiosk has no inside to furnish."))
}
/// The saved furniture of one room still holds: every piece fits and the room can be used.
fn room_holds(seed: &str, e: &Edits, id: &str) -> Res<()> {
    let room = room_for(seed, e, id)?;
    for (i, p) in room.parts.iter().enumerate().filter(|(_, p)| p.own.is_some()) { ok(check_piece(&room, p, room.parts.iter().enumerate().filter(|(j, _)| *j != i).map(|(_, o)| o)))?; }
    ok(check_furnished(&room_for(seed, &Edits { rooms: Table::default(), ..e.clone() }, id)?, &room))
}
/// Gives back every furnished room that no longer holds, and says how many.
fn drop_unfit(seed: &str, e: &mut Edits) -> usize {
    let ids: Vec<String> = e.rooms.iter().map(|(k, _)| k.to_owned()).collect();
    let before = ids.len();
    for id in ids { if room_holds(seed, e, &id).is_err() { e.rooms = without(&e.rooms, &id); } }
    before - e.rooms.len()
}
fn room_left(edit: &RoomEdit) -> Res<()> { if edit.added.len() as i64 >= limit("furniture") { fail!("A room keeps at most {} pieces of your furniture.", limit("furniture")); } Ok(()) }
/// As in the original, the shape of the name is looked at only where the owner has placed something.
fn own_piece(edit: &RoomEdit, id: &Value) -> Res<usize> {
    if !edit.added.is_empty() { ok(city::valid_furniture_id(Some(id)))?; }
    edit.added.iter().position(|f| *id == f.id).ok_or_else(|| Fail::new("No such piece in this room."))
}
/// A generated piece of a room by its key, if it may be taken out.
fn generated_piece<'r>(room: &'r Room, key: &Value) -> Res<(String, &'r Piece)> {
    let key = ok(city::valid_generated_key(Some(key)))?;
    let Some(p) = room.parts.iter().find(|p| p.own.is_none() && part_key(p) == key) else { fail!("No such piece in this room.") };
    match fixed_piece(room, p) { None => Ok((key, p)), Some("door") => fail!("A door stays where it is."), Some(_) => fail!("An agent's seat is here. It stays.") }
}
