extends RefCounted
## The Infinite City's block generator, mirrored from src/core/city (rng.mjs, generate.mjs).
## Integer arithmetic only, so a seed gives the same blocks here as in the Electron edition.
## smoke_city.gd checks every function against test/fixtures/city/contract.json.
## The tables (districts, zones, lot patterns, building types) are read from city_data.json,
## which scripts/city-contract.js writes from the same source.

const Furniture := preload("res://city_furniture.gd")
const MASK := 0xFFFFFFFF
const TREES := ["tree_small", "tree_medium", "tree_large"]
const PLANTERS := [[29, 29], [43, 29], [29, 43], [43, 43]]
var data := {}
var kit := {} # the modular kit (src/core/city/kit.mjs) by part id
var chunk_size := 64
var road := 8
var floor_height := 4
var _by_grid := {}

func load_data(path: String = "res://city_data.json") -> bool:
	var text := FileAccess.get_file_as_string(path)
	if text.is_empty(): return false
	var parsed: Variant = JSON.parse_string(text)
	if typeof(parsed) != TYPE_DICTIONARY or parsed.get("format") != "liminal-city/1": return false
	data = parsed
	chunk_size = int(data.chunk)
	road = int(data.road)
	floor_height = int(data.floor)
	kit.clear()
	for p: Dictionary in data.kit: kit[p.id] = p
	_by_grid.clear()
	for d: Dictionary in data.districts:
		_by_grid["%d,%d" % [int(d.grid[0]), int(d.grid[1])]] = d
	return true

static func mul32(a: int, b: int) -> int:
	var al := a & 0xFFFF
	var ah := (a >> 16) & 0xFFFF
	var bl := b & 0xFFFF
	var bh := (b >> 16) & 0xFFFF
	return (al * bl + (((ah * bl + al * bh) & 0xFFFF) << 16)) & MASK

static func hash_text(text: String) -> int:
	var h := 0x811c9dc5
	for i in text.length():
		h = mul32((h ^ text.unicode_at(i)) & MASK, 0x01000193)
	return h

static func mix(h: int, values: Array) -> int:
	var x := h & MASK
	for v: int in values:
		x = (x ^ (v & MASK)) & MASK
		x = mul32(x ^ (x >> 16), 0x85ebca6b)
		x = mul32(x ^ (x >> 13), 0xc2b2ae35)
		x = x ^ (x >> 16)
	return x

## xorshift32. state is a one-element array so the caller keeps it between draws.
static func rng(seed_value: int) -> Array:
	var s := seed_value & MASK
	return [s if s != 0 else 0x9e3779b9]

static func next(state: Array) -> int:
	var s: int = state[0]
	s = (s ^ (s << 13)) & MASK
	s = s ^ (s >> 17)
	s = (s ^ (s << 5)) & MASK
	state[0] = s
	return s

static func floor_div(a: int, b: int) -> int:
	return (a - posmod(a, b)) / b

func district_at(cx: int, cz: int) -> Dictionary:
	var n := int(data.districtChunks)
	var ox := int(data.origin[0])
	var oz := int(data.origin[1])
	var dx := floor_div(cx - ox, n)
	var dz := floor_div(cz - oz, n)
	var core: Variant = _by_grid.get("%d,%d" % [dx, dz])
	return {"id": core.id if core != null else "outer_%d_%d" % [dx, dz], "core": core, "grid": [dx, dz],
		"i": cx - ox - dx * n, "j": cz - oz - dz * n}

func zone_of(seed_text: String, cx: int, cz: int) -> String:
	var where := district_at(cx, cz)
	if where.core != null: return where.core.zone
	var ids: Array = data.zoneIds
	return ids[mix(hash_text(seed_text), [where.grid[0], where.grid[1], 77]) % ids.size()]

func _facing(lx: int, lz: int, lw: int, ld: int) -> int:
	var lo := road + 2
	var hi := chunk_size - 2
	var gaps := [hi - (lz + ld), lx - lo, lz - lo, hi - (lx + lw)]
	var best := 0
	for i in range(1, 4):
		if gaps[i] < gaps[best]: best = i
	return best

static func door_of(x: int, z: int, w: int, d: int, rot: int) -> Array:
	if rot == 0: return [x + (w >> 1), z + d + 1]
	if rot == 1: return [x - 1, z + (d >> 1)]
	if rot == 2: return [x + (w >> 1), z - 1]
	return [x + w + 1, z + (d >> 1)]

func _building(id: String, type: String, district_id: String, title: String, style: String, floors: int, tint: int,
		lot: Array, margin: int, origin: String, ox: int, oz: int) -> Dictionary:
	var lx := int(lot[0])
	var lz := int(lot[1])
	var lw := int(lot[2])
	var ld := int(lot[3])
	var x := ox + lx + margin
	var z := oz + lz + margin
	var w := lw - 2 * margin
	var d := ld - 2 * margin
	var rot := _facing(lx, lz, lw, ld)
	return {"id": id, "type": type, "districtId": district_id, "name": title, "style": style, "floors": floors, "tint": tint,
		"x": x, "z": z, "w": w, "d": d, "h": floors * floor_height, "rot": rot, "door": door_of(x, z, w, d, rot), "origin": origin}

## zoning is the owner's zone for this block's district, where a layout names one: it replaces the
## zone the seed picked for a district past the first twelve, and nothing else.
func chunk(seed_text: String, cx: int, cz: int, zoning: String = "") -> Dictionary:
	var where := district_at(cx, cz)
	var core: Variant = where.core
	var ox := cx * chunk_size
	var oz := cz * chunk_size
	var r := rng(mix(hash_text(seed_text), [cx, cz]))
	var zone_id := zoning if core == null and zoning != "" and data.zones.has(zoning) else zone_of(seed_text, cx, cz)
	var zone: Dictionary = data.zones[zone_id]
	var pick := next(r)
	var pattern: String = core.plan[where.j][where.i] if core != null else zone.patterns[pick % zone.patterns.size()]
	var lots: Array = data.patterns[pattern]
	var buildings := []
	var props := []
	for k in lots.size():
		var roll := next(r)
		var a := next(r)
		var b := next(r)
		var c := next(r)
		var e := next(r)
		var mark: Variant = null
		if core != null:
			for m: Dictionary in core.landmarks:
				if int(m.at[0]) == where.i and int(m.at[1]) == where.j and int(m.at[2]) == k:
					mark = m
					break
		if mark != null:
			var t: Dictionary = data.types[mark.type]
			var made := _building("%s.%s" % [core.id, mark.slug], mark.type, where.id,
				mark.name if mark.name != null else t.label, mark.style if mark.style != null else t.style,
				int(mark.floors) if mark.floors != null else int(t.floors), 0, lots[k], 2, "landmark", ox, oz)
			if mark.opens != null: made["app"] = mark.opens
			buildings.append(made)
			continue
		if pattern == "plaza": continue
		if roll % 8 == 0:
			props.append({"part": "tree_medium", "x": ox + int(lots[k][0]) + (int(lots[k][2]) >> 1), "z": oz + int(lots[k][1]) + (int(lots[k][3]) >> 1), "rot": 0})
			continue
		var lo := int(zone.floors[0])
		var hi := int(zone.floors[1])
		var styles: Array = zone.styles
		buildings.append(_building("g_%d_%d_%d" % [cx, cz, k], "vacant", where.id, "Block %d,%d · %d" % [cx, cz, k + 1],
			styles[b % styles.size()], lo + a % (hi - lo + 1), c % 4, lots[k], 1 + e % 3, "generated", ox, oz))
	for p: int in [16, 32, 48]:
		props.append({"part": "streetlight", "x": ox + road + 1, "z": oz + p, "rot": 0})
		props.append({"part": "streetlight", "x": ox + p, "z": oz + road + 1, "rot": 0})
	if pattern == "park" or pattern == "plaza":
		var count := 8 + next(r) % 5 if pattern == "park" else 4
		for n in count:
			var tx := next(r) % 44
			var tz := next(r) % 44
			var ts := next(r) % 3
			# A plaza keeps its two walks through the middle clear; the draws are made either way.
			if pattern == "plaza" and (absi(14 + tx - 36) < 4 or absi(14 + tz - 36) < 4): continue
			props.append({"part": TREES[ts], "x": ox + 14 + tx, "z": oz + 14 + tz, "rot": 0})
		props.append({"part": "fountain" if pattern == "plaza" else "bench", "x": ox + 36, "z": oz + 36, "rot": 0})
		if pattern == "plaza":
			for q: Array in PLANTERS: props.append({"part": "planter", "x": ox + int(q[0]), "z": oz + int(q[1]), "rot": 0})
	# Street furniture, the same for a block whatever stands on it.
	props.append({"part": "crosswalk", "x": ox + (road >> 1), "z": oz + road + 3, "rot": 0})
	props.append({"part": "crosswalk", "x": ox + road + 3, "z": oz + (road >> 1), "rot": 1})
	var street := mix(hash_text(seed_text + ":street"), [cx, cz])
	if street % 4 == 0: props.append({"part": "bus_stop", "x": ox + road + 1, "z": oz + 40, "rot": 1})
	if (street >> 2) % 3 == 0:
		props.append({"part": "bench", "x": ox + 24, "z": oz + road + 1, "rot": 2})
		props.append({"part": "trash_bin", "x": ox + 27, "z": oz + road + 1, "rot": 0})
	return {"cx": cx, "cz": cz, "districtId": where.id, "core": core != null, "zone": zone_id, "pattern": pattern,
		"buildings": buildings, "props": props}

## What a building opens: its own assignment if it has one, else its type's default, else null.
func opens_of(building: Dictionary) -> Variant:
	if building.has("app"): return building.app
	var t: Variant = data.types.get(building.type)
	return t.opens if t != null else null

## A point of a part turned by quarter turns about y: 0 faces south, 1 west, 2 north, 3 east (kit.mjs).
static func turn(ox: float, oz: float, quarter: int) -> Vector2:
	match quarter & 3:
		1: return Vector2(-oz, ox)
		2: return Vector2(-ox, -oz)
		3: return Vector2(oz, -ox)
	return Vector2(ox, oz)

## Whether a circle of radius r at (x, z) touches the part standing at (px, pz). Mirrors hits() in kit.mjs.
func part_hits(id: String, px: float, pz: float, quarter: int, x: float, z: float, r: float = 0.0) -> bool:
	var p: Variant = kit.get(id)
	if p == null: return false
	var round_r := float(p.round)
	if round_r > 0.0: return (x - px) * (x - px) + (z - pz) * (z - pz) < (round_r + r) * (round_r + r)
	var swap := (quarter & 1) == 1
	for c: Array in p.collision:
		var at := turn(float(c[0]), float(c[2]), quarter)
		var w := float(c[5]) if swap else float(c[3])
		var d := float(c[3]) if swap else float(c[5])
		if x + r > px + at.x - w / 2.0 and x - r < px + at.x + w / 2.0 and z + r > pz + at.y - d / 2.0 and z - r < pz + at.y + d / 2.0: return true
	return false

# ---- a layout another edition exported -----------------------------------------------------------------
# The Electron edition saves its owner's changes as one small JSON file (liminal-city/1). This edition
# reads that file and never a profile or a database. The file is somebody else's bytes: every field
# this edition uses is checked, and a file with anything unknown or out of range is refused whole.
const LAYOUT_BYTES := 512 * 1024
const KEEP := ["streetlight", "crosswalk", "bus_stop", "trash_bin"]
const PLACEABLE := ["street", "nature", "vehicle"]
const EDIT_KEYS := ["buildings", "overrides", "removed", "posts", "homes", "wear", "districts", "blocks", "props", "models", "rooms", "theme"]
const ENTRANCE := [36, 17]
var _seed_rx := RegEx.create_from_string("^[A-Za-z0-9][A-Za-z0-9 _-]{0,31}$")
var _id_rx := RegEx.create_from_string("^(g_-?\\d{1,5}_-?\\d{1,5}_\\d{1,2}|u_[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}|[a-z]{3,16}\\.[a-z0-9-]{2,40})$")
var _outer_rx := RegEx.create_from_string("^outer_-?\\d{1,4}_-?\\d{1,4}$")
var _block_rx := RegEx.create_from_string("^-?\\d{1,5},-?\\d{1,5}$")
var _prop_rx := RegEx.create_from_string("^k_[a-f0-9]{8}$")
var _furniture_rx := RegEx.create_from_string("^f_[a-f0-9]{8}$")
var _room_key_rx := RegEx.create_from_string("^[a-f0-9]{8}$")
var _agent_rx := RegEx.create_from_string("^[A-Za-z0-9_-]{1,64}$")
var _generated_rx := RegEx.create_from_string("^[a-z][a-z0-9_]{1,23}@\\d{1,2}(\\.\\d{1,2})?,\\d{1,2}(\\.\\d{1,2})?$")
var _color_rx := RegEx.create_from_string("^#[0-9a-fA-F]{6}$")
var _unsafe_rx := RegEx.create_from_string("[\\x00-\\x1f\\x7f\\x{202a}-\\x{202e}\\x{2066}-\\x{2069}]")

static func empty_edits() -> Dictionary:
	return {"buildings": [], "overrides": {}, "removed": [], "posts": {}, "homes": {}, "wear": {}, "districts": {}, "blocks": {}, "props": [], "models": [], "rooms": {}, "theme": "standard"}

## A place in a room: on the half-metre grid, inside the largest room there is.
func _half(v: Variant) -> bool:
	if typeof(v) != TYPE_FLOAT and typeof(v) != TYPE_INT: return false
	var n := float(v)
	return n >= 0.5 and n <= 23.5 and n * 2.0 == floor(n * 2.0)

func _whole(v: Variant, lo: int, hi: int) -> bool:
	if typeof(v) != TYPE_FLOAT and typeof(v) != TYPE_INT: return false
	var n := float(v)
	return n == floor(n) and n >= lo and n <= hi

func _name_ok(v: Variant) -> bool:
	if typeof(v) != TYPE_STRING: return false
	var text := String(v)
	return text.strip_edges() == text and text.length() >= 1 and text.length() <= 60 and _unsafe_rx.search(text) == null

func _only(v: Variant, keys: Array) -> bool:
	if typeof(v) != TYPE_DICTIONARY: return false
	for k: Variant in (v as Dictionary).keys():
		if not keys.has(k): return false
	return true

func _look_ok(v: Dictionary, need: bool) -> String:
	if v.has("name") and not _name_ok(v.name): return "a name"
	if need and not v.has("name"): return "a name"
	if v.has("style") and not (typeof(v.style) == TYPE_STRING and data.looks.has(v.style)): return "a style"
	if v.has("floors") and not _whole(v.floors, 1, 60): return "a number of floors"
	if v.has("tint") and not _whole(v.tint, 0, 3): return "a tint"
	if v.has("room") and not (typeof(v.room) == TYPE_STRING and data.rooms.has(v.room)): return "a room"
	if v.has("app") and v.app != null and typeof(v.app) != TYPE_DICTIONARY: return "an app"
	return ""

## Reads a layout file's text. Returns {"error": "..."} or {"seed", "name", "edits", "skipped"}, where
## skipped counts what this edition keeps but does not draw (imported models and agent data).
func read_layout(text: String) -> Dictionary:
	if text.to_utf8_buffer().size() > LAYOUT_BYTES: return {"error": "A city layout file is at most 512 KB."}
	# An instance parses quietly: a file that is not JSON is an ordinary refusal, not an engine error.
	var json := JSON.new()
	if json.parse(text) != OK or typeof(json.data) != TYPE_DICTIONARY: return {"error": "That file is not a city layout."}
	var v: Dictionary = json.data
	if not _only(v, ["format", "seed", "name", "edits"]): return {"error": "The layout has a field this edition does not know."}
	if v.get("format") != "liminal-city/1": return {"error": "This is not a liminal-city/1 layout."}
	if typeof(v.get("seed")) != TYPE_STRING or _seed_rx.search(v.seed) == null: return {"error": "The layout's seed is not a seed."}
	if v.has("name") and not _name_ok(v.name): return {"error": "The layout's name cannot be shown."}
	if not _only(v.get("edits"), EDIT_KEYS): return {"error": "The layout's changes have a field this edition does not know."}
	var e: Dictionary = empty_edits()
	for k: String in (v.edits as Dictionary).keys(): e[k] = v.edits[k]
	var coord := 4096 * chunk_size
	if typeof(e.buildings) != TYPE_ARRAY or e.buildings.size() > 512: return {"error": "Too many placed buildings."}
	for b: Variant in e.buildings:
		if not _only(b, ["id", "name", "type", "style", "floors", "x", "z", "w", "d", "rot", "tint", "app", "room", "roomKey"]): return {"error": "A placed building has a field this edition does not know."}
		if b.has("roomKey") and (typeof(b.roomKey) != TYPE_STRING or _room_key_rx.search(b.roomKey) == null): return {"error": "A placed building has a room key that is not one."}
		if typeof(b.get("id")) != TYPE_STRING or not String(b.id).begins_with("u_") or _id_rx.search(b.id) == null: return {"error": "A placed building has no proper id."}
		var why := _look_ok(b, true)
		if why != "" or not b.has("style") or not b.has("floors"): return {"error": "A placed building has a bad value: %s." % (why if why != "" else "a style or floors")}
		if typeof(b.get("type")) != TYPE_STRING or not (data.types.has(b.type) or String(b.type).begins_with("plugin:")): return {"error": "A placed building has an unknown type."}
		if not (_whole(b.get("x"), -coord, coord) and _whole(b.get("z"), -coord, coord) and _whole(b.get("w"), 4, 52) and _whole(b.get("d"), 4, 52) and _whole(b.get("rot", 0), 0, 3)): return {"error": "A placed building stands where no building can."}
	if typeof(e.overrides) != TYPE_DICTIONARY or e.overrides.size() > 2048: return {"error": "Too many changed buildings."}
	for id: Variant in e.overrides.keys():
		if typeof(id) != TYPE_STRING or _id_rx.search(id) == null or not _only(e.overrides[id], ["name", "style", "floors", "tint", "app", "room"]) or _look_ok(e.overrides[id], false) != "": return {"error": "A changed building is not valid."}
	if typeof(e.removed) != TYPE_ARRAY or e.removed.size() > 2048: return {"error": "Too many removed buildings."}
	for id: Variant in e.removed:
		if typeof(id) != TYPE_STRING or _id_rx.search(id) == null: return {"error": "A removed building has no proper id."}
	if typeof(e.districts) != TYPE_DICTIONARY or e.districts.size() > 256: return {"error": "Too many named districts."}
	for id: Variant in e.districts.keys():
		var d: Variant = e.districts[id]
		if typeof(id) != TYPE_STRING or _outer_rx.search(id) == null or not _only(d, ["name", "color", "zone"]) or not _name_ok(d.get("name")): return {"error": "A named district is not valid."}
		if d.has("color") and not (typeof(d.color) == TYPE_STRING and _color_rx.search(d.color) != null): return {"error": "A district colour is not a colour."}
		if d.has("zone") and not (typeof(d.zone) == TYPE_STRING and data.zones.has(d.zone)): return {"error": "A district has zoning this edition does not know."}
	if typeof(e.blocks) != TYPE_DICTIONARY or e.blocks.size() > 1024: return {"error": "Too many changed blocks."}
	for key: Variant in e.blocks.keys():
		var c: Variant = e.blocks[key]
		if typeof(key) != TYPE_STRING or _block_rx.search(key) == null or not _only(c, ["pattern", "street"]): return {"error": "A changed block is not valid."}
		if c.has("pattern") and not ["park", "plaza"].has(c.pattern): return {"error": "A block has a plan this edition does not know."}
		if c.has("street") and c.street != "walk": return {"error": "A block's street has a kind this edition does not know."}
	if typeof(e.props) != TYPE_ARRAY or e.props.size() > 512: return {"error": "Too many street parts."}
	for p: Variant in e.props:
		if not _only(p, ["id", "part", "x", "z", "rot"]) or typeof(p.get("id")) != TYPE_STRING or _prop_rx.search(p.id) == null: return {"error": "A street part is not valid."}
		if typeof(p.get("part")) != TYPE_STRING or not kit.has(p.part) or not PLACEABLE.has(kit[p.part].category): return {"error": "A street part is not one that stands in a street."}
		if not (_whole(p.get("x"), -coord, coord) and _whole(p.get("z"), -coord, coord) and _whole(p.get("rot", 0), 0, 3)): return {"error": "A street part stands where none can."}
	if typeof(e.theme) != TYPE_STRING or not data.themes.has(e.theme): return {"error": "The layout has a theme this edition does not know."}
	if typeof(e.models) != TYPE_ARRAY or e.models.size() > 128 or typeof(e.posts) != TYPE_DICTIONARY or e.posts.size() > 512: return {"error": "The layout lists too many models or workplaces."}
	# Where each agent works and lives, and what it wears. This edition draws no agents: it checks
	# these like the rest of the file, keeps them and says how many it does not show.
	if typeof(e.homes) != TYPE_DICTIONARY or e.homes.size() > 512 or typeof(e.wear) != TYPE_DICTIONARY or e.wear.size() > 512: return {"error": "The layout lists too many homes or outfits."}
	for table: Dictionary in [e.posts, e.homes]:
		for agent: Variant in table.keys():
			if typeof(agent) != TYPE_STRING or _agent_rx.search(agent) == null or typeof(table[agent]) != TYPE_STRING or _id_rx.search(table[agent]) == null: return {"error": "An agent's workplace or home is not valid."}
	for agent: Variant in e.wear.keys():
		var worn: Variant = e.wear[agent]
		if typeof(agent) != TYPE_STRING or _agent_rx.search(agent) == null or not _only(worn, ["top", "bottom", "hat"]) or (worn as Dictionary).is_empty(): return {"error": "An agent's clothing is not valid."}
		if worn.has("top") and not _whole(worn.top, 0, int(data.wear.tops) - 1): return {"error": "An agent's clothing has a top that is not one."}
		if worn.has("bottom") and not _whole(worn.bottom, 0, int(data.wear.bottoms) - 1): return {"error": "An agent's clothing has trousers that are not one."}
		if worn.has("hat") and not (typeof(worn.hat) == TYPE_STRING and data.wear.hats.has(worn.hat)): return {"error": "An agent's clothing has a hat that is not one."}
	# Check the data here. The room's usable floor depends on the building
	# and is checked against its generated geometry at the door.
	if typeof(e.rooms) != TYPE_DICTIONARY or e.rooms.size() > 256: return {"error": "Too many furnished rooms."}
	for id: Variant in e.rooms.keys():
		var room: Variant = e.rooms[id]
		if typeof(id) != TYPE_STRING or _id_rx.search(id) == null or not _only(room, ["added", "removed"]): return {"error": "A furnished room is not valid."}
		var added: Variant = room.get("added", [])
		var taken: Variant = room.get("removed", [])
		if typeof(added) != TYPE_ARRAY or added.size() > 40 or typeof(taken) != TYPE_ARRAY or taken.size() > 60 or added.size() + taken.size() == 0: return {"error": "A furnished room is not valid."}
		var seen := {}
		for f: Variant in added:
			if not _only(f, ["id", "part", "x", "z", "rot"]) or typeof(f.get("id")) != TYPE_STRING or _furniture_rx.search(f.id) == null or seen.has(f.id): return {"error": "A piece of furniture is not valid."}
			seen[f.id] = true
			if typeof(f.get("part")) != TYPE_STRING or not data.roomParts.has(f.part): return {"error": "A piece of furniture is not one that stands in a room."}
			if not (_half(f.get("x")) and _half(f.get("z")) and _whole(f.get("rot", 0), 0, 3)): return {"error": "A piece of furniture stands where none can."}
		for key: Variant in taken:
			if typeof(key) != TYPE_STRING or _generated_rx.search(key) == null: return {"error": "A piece taken out of a room is not named properly."}
	return {"seed": String(v.seed), "name": String(v.get("name", "City layout")), "edits": e, "skipped": {"models": e.models.size(), "posts": e.posts.size(), "homes": e.homes.size(), "wear": e.wear.size()}}

func zoning_of(edits: Dictionary, cx: int, cz: int) -> String:
	var where := district_at(cx, cz)
	if where.core != null or edits.is_empty(): return ""
	var d: Variant = edits.districts.get(where.id)
	return String(d.zone) if d != null and d.has("zone") else ""

func _overlap(a: Dictionary, b: Dictionary) -> bool:
	return int(a.x) < int(b.x) + int(b.w) and int(b.x) < int(a.x) + int(a.w) and int(a.z) < int(b.z) + int(b.d) and int(b.z) < int(a.z) + int(a.d)

func _landscape(block: Dictionary, pattern: String, placed: Array) -> Dictionary:
	var ox := int(block.cx) * chunk_size
	var oz := int(block.cz) * chunk_size
	var r := rng(mix(0x9e3779b9, [int(block.cx), int(block.cz), 1 if pattern == "park" else 2]))
	var named := []
	for b: Dictionary in block.buildings:
		if b.origin != "generated": named.append(b)
	var props := []
	for p: Dictionary in block.props:
		if KEEP.has(p.part) or (p.part == "bench" and int(p.z) == oz + road + 1): props.append(p)
	var stays: Array = named + placed
	var clear := func(x: int, z: int) -> bool:
		for b: Dictionary in stays:
			if x > int(b.x) - 5 and x < int(b.x) + int(b.w) + 5 and z > int(b.z) - 5 and z < int(b.z) + int(b.d) + 5: return false
		return true
	var count := 8 + next(r) % 5 if pattern == "park" else 4
	for n in count:
		var tx := next(r) % 44
		var tz := next(r) % 44
		var ts := next(r) % 3
		var x := ox + 14 + tx
		var z := oz + 14 + tz
		if pattern == "plaza" and (absi(14 + tx - 36) < 4 or absi(14 + tz - 36) < 4): continue
		if clear.call(x, z): props.append({"part": TREES[ts], "x": x, "z": z, "rot": 0})
	if clear.call(ox + 36, oz + 36): props.append({"part": "fountain" if pattern == "plaza" else "bench", "x": ox + 36, "z": oz + 36, "rot": 0})
	if pattern == "plaza":
		for q: Array in PLANTERS:
			if clear.call(ox + int(q[0]), oz + int(q[1])): props.append({"part": "planter", "x": ox + int(q[0]), "z": oz + int(q[1]), "rot": 0})
	var out := block.duplicate()
	out["pattern"] = pattern
	out["buildings"] = named
	out["props"] = props
	out["landscaped"] = true
	return out

## The owner's edits laid over a generated block: generate.mjs applyEdits, line for line.
func apply_edits(block: Dictionary, edits: Dictionary) -> Dictionary:
	if edits.is_empty(): return block
	var x0 := int(block.cx) * chunk_size
	var z0 := int(block.cz) * chunk_size
	var mine := []
	for b: Dictionary in edits.buildings:
		if int(b.x) >= x0 and int(b.x) < x0 + chunk_size and int(b.z) >= z0 and int(b.z) < z0 + chunk_size: mine.append(b)
	var change: Variant = edits.blocks.get("%d,%d" % [int(block.cx), int(block.cz)])
	if change != null and change.has("pattern"): block = _landscape(block, String(change.pattern), mine)
	if change != null and change.get("street") == "walk":
		var kept_props := []
		for p: Dictionary in block.props:
			if p.part != "crosswalk": kept_props.append(p)
		block = block.duplicate()
		block["street"] = "walk"
		block["props"] = kept_props
	var out := []
	for b: Dictionary in block.buildings:
		if edits.removed.has(b.id): continue
		var covered := false
		if b.origin == "generated":
			for m: Dictionary in mine:
				if _overlap(b, m): covered = true
		if covered: continue
		var o: Variant = edits.overrides.get(b.id)
		if o == null:
			out.append(b)
			continue
		var changed := b.duplicate()
		for k: String in (o as Dictionary).keys(): changed[k] = o[k]
		changed["id"] = b.id
		changed["edited"] = true
		changed["h"] = int(changed.floors) * floor_height
		out.append(changed)
	for b: Dictionary in mine:
		var placed := b.duplicate()
		if not placed.has("rot"): placed["rot"] = 0
		placed["districtId"] = block.districtId
		placed["origin"] = "user"
		placed["h"] = int(b.floors) * floor_height
		placed["door"] = door_of(int(b.x), int(b.z), int(b.w), int(b.d), int(placed.rot))
		out.append(placed)
	var kept := []
	for p: Dictionary in block.props:
		var under := false
		for b: Dictionary in mine:
			if float(p.x) > int(b.x) - 1 and float(p.x) < int(b.x) + int(b.w) + 1 and float(p.z) > int(b.z) - 1 and float(p.z) < int(b.z) + int(b.d) + 1: under = true
		if not under: kept.append(p)
	for p: Dictionary in edits.props:
		if int(p.x) >= x0 and int(p.x) < x0 + chunk_size and int(p.z) >= z0 and int(p.z) < z0 + chunk_size:
			var own := p.duplicate()
			if not own.has("rot"): own["rot"] = 0
			own["owner"] = true
			kept.append(own)
	var made := block.duplicate()
	made["buildings"] = out
	made["props"] = kept
	return made

## The middle block of a district is where its subway station is; on a plaza or a park the stairs
## stand on the street. generate.mjs withStation.
func _with_station(block: Dictionary) -> Dictionary:
	var where := district_at(int(block.cx), int(block.cz))
	if where.i != 1 or where.j != 1 or (block.pattern != "plaza" and block.pattern != "park"): return block
	var x := int(block.cx) * chunk_size + int(ENTRANCE[0])
	var z := int(block.cz) * chunk_size + int(ENTRANCE[1])
	for b: Dictionary in block.buildings:
		if x + 3.5 > int(b.x) and x - 3.5 < int(b.x) + int(b.w) and z + 5 > int(b.z) and z - 5 < int(b.z) + int(b.d): return block
	var props := []
	for p: Dictionary in block.props:
		if p.has("owner") or absf(float(p.x) - x) >= 4.5 or absf(float(p.z) - z) >= 6: props.append(p)
	props.append({"part": "subway_entrance", "x": x, "z": z, "rot": 0, "transit": true})
	var out := block.duplicate()
	out["props"] = props
	out["entrance"] = {"x": x, "z": z}
	return out

## One block as the city has it now: generated, zoned as a layout zones its district, with the
## layout's edits laid over it. generate.mjs blockOf.
func block_of(seed_text: String, cx: int, cz: int, edits: Dictionary = {}) -> Dictionary:
	return _with_station(apply_edits(chunk(seed_text, cx, cz, zoning_of(edits, cx, cz)), edits))


# ---- the air: atmosphere.mjs -------------------------------------------------------------------
# The season and the weather are worked out from the device's calendar and the city's seed with the
# tables the Electron edition uses (data.air). Nothing is fetched, and it is not a forecast.

## The season of a month (0 is January), on the northern half of the world or the southern.
static func season_of(month0: int, south: bool = false) -> String:
	var month := (month0 + (6 if south else 0)) % 12
	return "spring" if month >= 2 and month <= 4 else "summer" if month >= 5 and month <= 7 else "autumn" if month >= 8 and month <= 10 else "winter"

## Weather made up for this city: the same for a day's three-hour slot wherever the seed is the same.
func generated_weather(seed_text: String, year: int, month0: int, day: int, hour: int, season: String) -> Dictionary:
	var h := mix(hash_text(seed_text + ":weather"), [year * 372 + month0 * 31 + day, floori(hour / 3.0)])
	var odds: Array = data.air.odds.get(season, data.air.odds.summer)
	var roll := h % 100
	var kind := "clear"
	for i in odds.size():
		if roll < int(odds[i]):
			kind = String(data.air.kinds[i])
			break
		roll -= int(odds[i])
	return {"kind": kind, "strength": 0.3 + float((h >> 8) % 60) / 100.0, "wind": int((h >> 16) % 41) - 20}

## The sky over the city at a date and hour: what falls, how thick the air is, and the words for it.
func sky_of(seed_text: String, year: int, month0: int, day: int, hour: int, season: String) -> Dictionary:
	var made := generated_weather(seed_text, year, month0, day, hour, season)
	var kind := String(made.kind)
	var strength := float(made.strength)
	var fall := "rain" if kind == "rain" else "snow" if kind == "snow" else "dry"
	var mist := 0.5 + strength * 0.5 if kind == "fog" else 0.15 + strength * 0.2 if fall != "dry" else 0.08 if kind == "overcast" else 0.0
	var clouds := 0.0 if kind == "clear" else 0.7 if kind == "overcast" else 0.6 if kind == "fog" else 0.85
	var word := String(data.air.words[kind])
	var said := "Light " + word.to_lower() if fall != "dry" and strength < 0.5 else word
	return {"kind": kind, "fall": fall, "strength": strength, "mist": mist, "clouds": clouds, "wind": int(made.wind), "season": season,
		"source": "generated", "words": "%s · %s · generated weather, not a forecast" % [said, season]}

# ---- the subway: transit.mjs ---------------------------------------------------------------------
# A station lies under the middle block of every district, on two lines: its column and its row.
# This edition has no platforms; a station is its stairs on the street, or a building over it.

## The name a district past the first twelve has until its owner gives it one. districts.mjs outerName.
func outer_name(seed_text: String, dx: int, dz: int) -> String:
	var h := mix(hash_text(seed_text + ":district"), [dx, dz])
	var a: Array = data.outerNames.a
	var b: Array = data.outerNames.b
	return "%s %s" % [String(a[h % a.size()]), String(b[(h >> 8) % b.size()])]

func station_name(seed_text: String, edits: Dictionary, dx: int, dz: int) -> String:
	for d: Dictionary in data.districts:
		if int(d.grid[0]) == dx and int(d.grid[1]) == dz: return String(d.name).trim_prefix("The ").trim_suffix(" District")
	var named: Variant = edits.get("districts", {}).get("outer_%d_%d" % [dx, dz])
	if typeof(named) == TYPE_DICTIONARY and named.has("name"): return String(named.name)
	return outer_name(seed_text, dx, dz)

static func line_name(kind: String, n: int) -> String:
	if kind == "column": return "Line " + String.chr(65 + n) if n >= 0 and n < 26 else "Line N%d" % n
	return "Line %d" % (n + 1) if n >= 0 else "Line R%d" % n

func station(seed_text: String, edits: Dictionary, dx: int, dz: int) -> Dictionary:
	var span := int(data.districtChunks)
	var cx := int(data.origin[0]) + dx * span + 1
	var cz := int(data.origin[1]) + dz * span + 1
	var block := block_of(seed_text, cx, cz, edits)
	return {"id": "st_%d_%d" % [dx, dz], "grid": [dx, dz], "name": station_name(seed_text, edits, dx, dz), "block": [cx, cz],
		"x": cx * chunk_size + chunk_size / 2.0, "z": cz * chunk_size + chunk_size / 2.0, "entrance": block.get("entrance"), "lines": [line_name("column", dx), line_name("row", dz)]}

## The stations a rider is offered: the twelve, and every district the owner named or zoned.
func stations_for(seed_text: String, edits: Dictionary) -> Array:
	var seen := {}
	var out := []
	var grids := []
	for d: Dictionary in data.districts: grids.append([int(d.grid[0]), int(d.grid[1])])
	grids.append([0, 0])
	var outer := RegEx.create_from_string("^outer_(-?\\d+)_(-?\\d+)$")
	for id: Variant in edits.get("districts", {}).keys():
		var m := outer.search(String(id))
		if m != null: grids.append([int(m.get_string(1)), int(m.get_string(2))])
	for g: Array in grids:
		var key := "%d,%d" % [g[0], g[1]]
		if seen.has(key): continue
		seen[key] = true
		out.append(station(seed_text, edits, g[0], g[1]))
	return out

## The ride between two stations: along the row first, then along the column, changing once at most.
static func trip(from: Array, to: Array) -> Dictionary:
	var legs := []
	var dx := int(to[0]) - int(from[0])
	var dz := int(to[1]) - int(from[1])
	if dx != 0: legs.append({"line": line_name("row", int(from[1])), "toward": "east" if dx > 0 else "west", "stops": absi(dx)})
	if dz != 0: legs.append({"line": line_name("column", int(to[0])), "toward": "south" if dz > 0 else "north", "stops": absi(dz)})
	var stops := absi(dx) + absi(dz)
	return {"stops": stops, "legs": legs, "minutes": round((1.5 * legs.size() + 0.75 * stops) * 10.0) / 10.0 if stops > 0 else 0.0}

static func trip_words(t: Dictionary) -> String:
	if t.legs.is_empty(): return "You are already there"
	var said := []
	for l: Dictionary in t.legs: said.append("%s %s, %d %s" % [l.line, l.toward, int(l.stops), "stop" if int(l.stops) == 1 else "stops"])
	return ", then ".join(said)

# ---- the inside of a building: interior.mjs ------------------------------------------------------
# One room made of kit parts, generated from the building alone: the same building has the same
# room here as in the Electron edition (the shared fixture holds every room as a number to compare).

static func _q(v: float) -> float:
	return round(v * 100.0) / 100.0

static func _even(v: float, most: int) -> int:
	return mini(most, maxi(10, (int(floor(v)) - 2) & ~1))

static func _sides(mid: float, w: float, first: float, step: float, half: float, edge: float = 1.4) -> Array:
	var out := []
	var o := first
	while mid + o + half <= w - edge:
		out.append(_q(mid - o))
		out.append(_q(mid + o))
		o = _q(o + step)
	return out

static func _rows(d: float, first: float, step: float, last: float = 3.5) -> Array:
	var out := []
	var z := first
	while z <= d - last:
		out.append(z)
		z = _q(z + step)
	return out

func opens_label(opens: Dictionary) -> String:
	if opens.has("panel"): return str(data.panels.get(opens.panel, opens.panel))
	return str(data.actions.get(opens.action, opens.action))

## Which room a building has, or "" for one with no inside (a street kiosk).
func room_kind(b: Dictionary) -> String:
	if String(b.style) == "kiosk": return ""
	if b.has("room") and data.rooms.has(b.room): return String(b.room)
	if opens_of(b) == null: return "empty"
	return String(data.roomByType.get(b.type, data.roomByStyle.get(b.style, "lobby")))

## The room of a building, or an empty dictionary for one with no inside.
func interior(b: Dictionary) -> Dictionary:
	var kind := room_kind(b)
	if kind == "": return {}
	var look: Dictionary = data.rooms[kind]
	var opens: Variant = opens_of(b)
	var w := float(_even(float(b.w), 24))
	var d := float(_even(float(b.d), 20))
	var mid := w / 2.0
	var parts := []
	var seats := []
	var add := func(id: String, x: float, z: float, rot: int = 0, y: float = 0.0) -> void: parts.append({"part": id, "x": x, "z": z, "rot": rot, "y": y})
	var seat := func(x: float, z: float, rot: int) -> void: seats.append({"x": x, "z": z, "rot": rot})
	var state := rng(("0x" + String(b.roomKey)).hex_to_int() if b.has("roomKey") else hash_text("room:" + String(b.id)))
	match kind:
		"lobby":
			add.call("reception_desk" if w >= 14 else "counter", mid, 2.2)
			add.call("terminal", mid, 2.2, 0, 1.15 if w >= 14 else 1.05)
			add.call("wall_monitor", mid, 0.1, 0, 1.6)
			add.call("sofa", 1.6, d - 5, 3)
			add.call("sofa", w - 1.6, d - 5, 1)
			add.call("plant_pot", 1.0, 1.0)
			add.call("floor_lamp", 1.0, d - 7)
			if w >= 16: add.call("elevator_cab", w - 2, 1.7)
			else: add.call("plant_pot", w - 1, 1.0)
			if next(state) % 2 == 1: add.call("vending_machine", w - 1.2, d - 0.7, 2)
		"office":
			add.call("console_desk", mid, 2.2)
			for z: float in _rows(d, 6, 3, 4):
				for x: float in _sides(mid, w, 3, 2.6, 0.8):
					add.call("desk", x, z)
					add.call("terminal", x, _q(z - 0.05), 0, 0.76)
					add.call("office_chair", x, _q(z + 0.75), 2)
					seat.call(x, _q(z + 0.75), 2)
			add.call("whiteboard", 0.5, 3.5, 3)
			for i in 3: add.call("filing_cabinet", w - 0.5, 2.0 + i, 1)
			add.call("plant_pot", 1.0, d - 1)
			if next(state) % 2 == 1: add.call("plant_pot", w - 1, d - 1)
		"server_hall":
			add.call("console_desk", mid, 2.2)
			for z: float in _rows(d, 6, 3):
				for x: float in _sides(mid, w, 2.4, 0.9, 0.4, 0.6): add.call("server_rack", x, z)
		"library":
			add.call("console_desk", mid, 2.2)
			var shelf_rows := _rows(d, 6, 2.5)
			for k in shelf_rows.size():
				var z := float(shelf_rows[k])
				if k == 0 and w >= 14:
					for x: float in [_q(mid - 4), _q(mid + 4)]:
						add.call("reading_table", x, z)
						seat.call(x, _q(z + 1.1), 2)
					continue
				for x: float in _sides(mid, w, 2.7, 2.05, 1, 0.5): add.call("bookshelf", x, z)
			add.call("plant_pot", 1.0, 1.0)
			if next(state) % 2 == 1: add.call("floor_lamp", w - 1, 1.0)
		"shop":
			add.call("counter", mid, 2.2)
			add.call("terminal", mid, 2.2, 0, 1.05)
			for z: float in _rows(d, 4.5, 2.2, 3):
				add.call("bookshelf", 0.4, z, 3)
				add.call("bookshelf", w - 0.4, z, 1)
			if w >= 14:
				for z: float in _rows(d, 7, 3, 4):
					for x: float in [_q(mid - 4), _q(mid + 4)]: add.call("counter", x, z)
			add.call("vending_machine", 1.6, d - 0.7, 2)
			if next(state) % 2 == 1: add.call("vending_machine", w - 1.6, d - 0.7, 2)
		"lab":
			add.call("console_desk", mid, 2.2)
			var off := minf(4.0, _q(mid - 1.8))
			for z: float in _rows(d, 6, 3, 4):
				for x: float in [_q(mid - off), _q(mid + off)]:
					add.call("lab_bench", x, z)
					seat.call(x, _q(z + 0.95), 2)
			add.call("whiteboard", 0.5, 3.0, 3)
			add.call("plant_pot", w - 1, 1.0)
		"station":
			add.call("console_desk", mid, 2.2)
			add.call("wall_monitor", mid, 0.1, 0, 1.7)
			for z: float in _rows(d, 6, 2.5, 4):
				for x: float in [_q(mid - 3.2), _q(mid + 3.2)]:
					add.call("bench", x, z, 2)
					seat.call(x, z, 2)
			add.call("vending_machine", w - 1.6, d - 0.7, 2)
			add.call("trash_bin", 1.0, d - 1)
		"home":
			add.call("desk", mid, 2.0)
			add.call("terminal", mid, 1.95, 0, 0.76)
			add.call("office_chair", mid, 2.75, 2)
			seat.call(mid, 2.75, 2)
			add.call("bed", 1.2, 2.3)
			add.call("sofa", w - 1.6, d - 5, 1)
			add.call("bookshelf", w - 0.4, 3.0, 1)
			add.call("plant_pot", 1.0, d - 1)
			if next(state) % 2 == 1: add.call("floor_lamp", w - 1, d - 2.6)
		"vault":
			add.call("console_desk", mid, 2.2)
			for z: float in _rows(d, 6, 2):
				for x: float in _sides(mid, w, 2.4, 1, 0.45, 0.6): add.call("filing_cabinet", x, z)
		"arcade":
			add.call("counter", mid, 2.2)
			add.call("terminal", mid, 2.2, 0, 1.05)
			for z: float in _rows(d, 4, 1.2, 3):
				add.call("arcade_cabinet", 0.7, z, 3)
				add.call("arcade_cabinet", w - 0.7, z, 1)
			if w >= 14: add.call("sofa", _q(mid - 4), d - 4.5)
			if next(state) % 2 == 1: add.call("vending_machine", w - 2.2, d - 0.7, 2)
		"studio":
			add.call("console_desk", mid, 2.2)
			add.call("wall_monitor", mid, 0.1, 0, 1.7)
			for z: float in _rows(d, 6, 3, 4).slice(0, 2):
				for x: float in _sides(mid, w, 3, 2.6, 0.8):
					add.call("desk", x, z)
					add.call("terminal", x, _q(z - 0.05), 0, 0.76)
					add.call("office_chair", x, _q(z + 0.75), 2)
					seat.call(x, _q(z + 0.75), 2)
			add.call("whiteboard", 0.5, 3.5, 3)
			add.call("sofa", w - 1.6, d - 5, 1)
		"hall":
			add.call("console_desk", mid, 2.2)
			add.call("wall_monitor", mid, 0.1, 0, 1.7)
			for z: float in _rows(d, 6, 2):
				for x: float in _sides(mid, w, 3, 2.6, 1.2, 0.6):
					add.call("bench", x, z, 2)
					seat.call(x, z, 2)
	add.call("door_frame", mid, _q(d - 0.2))
	var points := [{"id": "exit", "kind": "exit", "x": mid, "z": _q(d - 0.8), "label": "Back to the street"}]
	if opens != null: points.append({"id": "app", "kind": "app", "x": mid, "z": 4.2, "label": "Open " + opens_label(opens)})
	if kind == "arcade": points.append({"id": "game", "kind": "game", "x": 2.2, "z": 6.4, "label": "Play Lamp Round (a game: it changes nothing)"})
	var accent := "#999ea8"
	for dist: Dictionary in data.districts:
		if dist.id == b.get("districtId"): accent = String(dist.color)
	var style: Dictionary = data.looks.get(b.style, data.looks.brutalist)
	return {"id": b.id, "kind": kind, "name": look.name, "w": w, "d": d, "h": float(data.floor), "floor": look.floor, "wall": look.wall, "ceiling": look.ceiling,
		"slots": {"$accent": accent, "$wall": style.wall[int(b.get("tint", 0)) % 4]}, "parts": parts, "points": points, "seats": seats, "spawn": {"x": mid, "z": _q(d - 2.2), "yaw": 0}}

## Generate first. A bad arrangement leaves the entire original room intact.
func room_for(b: Dictionary, edits: Dictionary) -> Dictionary:
	var room := interior(b)
	var edit: Variant = edits.get("rooms", {}).get(b.id)
	if room.is_empty() or edit == null: return {"room": room}
	return Furniture.apply(self, room, edit)

## Whether a circle of radius r at (x, z) touches a wall or a standing part of the room.
func room_solid(room: Dictionary, x: float, z: float, r: float = 0.45) -> bool:
	if x - r < 0.0 or x + r > float(room.w) or z - r < 0.0 or z + r > float(room.d): return true
	for p: Dictionary in room.parts:
		if float(p.y) == 0.0 and part_hits(String(p.part), float(p.x), float(p.z), int(p.rot), x, z, r): return true
	return false

## The nearest interaction point within reach of (x, z), or an empty dictionary.
func room_point(room: Dictionary, x: float, z: float) -> Dictionary:
	var best := {}
	var best_distance := float(data.roomReach)
	for p: Dictionary in room.points:
		var dist := Vector2(float(p.x) - x, float(p.z) - z).length()
		if dist <= best_distance:
			best = p
			best_distance = dist
	return best

## A room as one number: every part, point and seat in order, by its place in whole centimetres. interior.mjs roomDigest.
static func room_digest(room: Dictionary) -> int:
	var h := 7
	for p: Dictionary in room.parts:
		h = (h * 31 + roundi(float(p.x) * 100.0) + 3 * roundi(float(p.z) * 100.0) + 7 * int(p.rot) + 11 * roundi(float(p.y) * 100.0) + 13 * (hash_text(String(p.part)) % 100003)) % 2147483647
	for p: Dictionary in room.points:
		h = (h * 31 + roundi(float(p.x) * 100.0) + 3 * roundi(float(p.z) * 100.0) + 17 * (hash_text(String(p.id)) % 100003)) % 2147483647
	for s: Dictionary in room.seats:
		h = (h * 31 + roundi(float(s.x) * 100.0) + 3 * roundi(float(s.z) * 100.0) + 7 * int(s.rot)) % 2147483647
	return h
