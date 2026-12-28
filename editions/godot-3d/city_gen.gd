extends RefCounted
## The Infinite City's block generator, mirrored from src/core/city (rng.mjs, generate.mjs).
## Integer arithmetic only, so a seed gives the same blocks here as in the Electron edition.
## smoke_city.gd checks every function against test/fixtures/city/contract.json.
## The tables (districts, zones, lot patterns, building types) are read from city_data.json,
## which scripts/city-contract.js writes from the same source.

const MASK := 0xFFFFFFFF
var data := {}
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

func chunk(seed_text: String, cx: int, cz: int) -> Dictionary:
	var where := district_at(cx, cz)
	var core: Variant = where.core
	var ox := cx * chunk_size
	var oz := cz * chunk_size
	var r := rng(mix(hash_text(seed_text), [cx, cz]))
	var zone_id := zone_of(seed_text, cx, cz)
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
			props.append({"kind": "tree", "x": ox + int(lots[k][0]) + (int(lots[k][2]) >> 1), "z": oz + int(lots[k][1]) + (int(lots[k][3]) >> 1), "s": 2})
			continue
		var lo := int(zone.floors[0])
		var hi := int(zone.floors[1])
		var styles: Array = zone.styles
		buildings.append(_building("g_%d_%d_%d" % [cx, cz, k], "vacant", where.id, "Block %d,%d · %d" % [cx, cz, k + 1],
			styles[b % styles.size()], lo + a % (hi - lo + 1), c % 4, lots[k], 1 + e % 3, "generated", ox, oz))
	for p: int in [16, 32, 48]:
		props.append({"kind": "lamp", "x": ox + road + 1, "z": oz + p, "s": 1})
		props.append({"kind": "lamp", "x": ox + p, "z": oz + road + 1, "s": 1})
	if pattern == "park" or pattern == "plaza":
		var count := 8 + next(r) % 5 if pattern == "park" else 4
		for n in count:
			var tx := next(r) % 44
			var tz := next(r) % 44
			var ts := next(r) % 3
			props.append({"kind": "tree", "x": ox + 14 + tx, "z": oz + 14 + tz, "s": 1 + ts})
		props.append({"kind": "fountain" if pattern == "plaza" else "bench", "x": ox + 36, "z": oz + 36, "s": 1})
	return {"cx": cx, "cz": cz, "districtId": where.id, "core": core != null, "zone": zone_id, "pattern": pattern,
		"buildings": buildings, "props": props}

## What a building opens: its own assignment if it has one, else its type's default, else null.
func opens_of(building: Dictionary) -> Variant:
	if building.has("app"): return building.app
	var t: Variant = data.types.get(building.type)
	return t.opens if t != null else null
