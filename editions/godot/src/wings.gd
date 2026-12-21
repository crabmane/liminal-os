extends RefCounted
## Passage Gate wings: a small port of the Electron edition's generated wings.
## Each wing is a 7 by 7 deck drawn from a seed with the arithmetic of the Electron
## edition (src/ui/expedition.mjs), so the same seed and place give the same deck in both.
## Looking and walking save nothing. Only a wing's nook is saved, and only when asked.
## Not ported: the walkable map, bulk furnishing and its undo, buildings, the hand-built
## Crew Neighborhood, and any seed other than the default.

const SECTION := "wing_nooks"
const SEED := "after-hours"
const WORLD := "local"
const SIZE := 7
const MAX_WING := 4096
const LIMIT := 256
const SEED_LIMIT := 80
const STEPS := {"north":Vector2i(0,-1), "east":Vector2i(1,0), "south":Vector2i(0,1), "west":Vector2i(-1,0)}
const ITEMS := {"empty":"Empty", "sofa":"Settee", "plant":"Fern", "terminal":"CRT terminal", "lamp":"Reading lamp"}
const DISTRICTS := [
	{"id":"corridor", "name":"Commercial Corridor", "a":"#ad849a", "b":"#876583", "wall":"#593e67", "lamp":"#ffbcd4"},
	{"id":"tower", "name":"Office Tower", "a":"#8394b4", "b":"#636786", "wall":"#3c426f", "lamp":"#acd5f9"},
	{"id":"subway", "name":"Subway Station", "a":"#8a8f8a", "b":"#6e746f", "wall":"#3e4a48", "lamp":"#ffe08a"},
	{"id":"servers", "name":"Server Annex", "a":"#5f7a8f", "b":"#4d6578", "wall":"#24364a", "lamp":"#7cf3ff"},
	{"id":"pool", "name":"Swimming Pool", "a":"#7bb2b8", "b":"#5f98a3", "wall":"#2f5866", "lamp":"#c8fbff"},
	{"id":"glasshouse", "name":"Glasshouse Wing", "a":"#799c87", "b":"#587b70", "wall":"#344f58", "lamp":"#c1f6c2"},
	{"id":"store", "name":"Abandoned Department Store", "a":"#9a8a7a", "b":"#7e6f63", "wall":"#4a3c3a", "lamp":"#f2c6a0"},
	{"id":"apartments", "name":"Apartments", "a":"#b58e83", "b":"#916c78", "wall":"#553651", "lamp":"#ffd49d"},
	{"id":"plaza", "name":"Plaza", "a":"#a3a07e", "b":"#878463", "wall":"#4f4c3a", "lamp":"#fff1b8"},
	{"id":"brutalist", "name":"Brutalist Research Facility", "a":"#8e8e94", "b":"#74747b", "wall":"#3a3a42", "lamp":"#d6e0ff"},
]
## Only turns up five or more wings out from the hub.
const HIDDEN := {"id":"hidden", "name":"Hidden Zone", "a":"#4e4a6e", "b":"#3e3a5c", "wall":"#1d1b33", "lamp":"#ff9df2"}
const UNREADABLE := "The saved wing nooks use a format this build cannot read. Nothing was changed."
const FULL := "This world has 256 furnished wings. Clear an existing nook before adding another."
const NO_WING := "Choose a generated wing inside the supported passage."
const HOOD := "The Crew Neighborhood keeps no nook. Choose a generated wing inside the supported passage."
const HUB := "The passage hub keeps no nook."
const NOT_LISTED := "Choose a listed passage furnishing."

var _profile: RefCounted

func _init(profile: RefCounted) -> void:
	_profile = profile

## Wings never reach north-west of the atrium: the dome stands there.
static func exists(cx: int, cy: int) -> bool:
	return absi(cx) <= MAX_WING and absi(cy) <= MAX_WING and (cx >= 0 or cy >= 1)

## The four wing slots that hold the hand-built Crew Neighborhood in the Electron edition.
static func in_hood(cx: int, cy: int) -> bool:
	return (cx == -2 or cx == -1) and (cy == 1 or cy == 2)

## A wing whose nook can be furnished: a generated wing that is not the passage hub.
static func furnishable(cx: int, cy: int) -> bool:
	return exists(cx,cy) and not in_hood(cx,cy) and not (cx == 0 and cy == 0)

## The wing at (cx, cy): rows of "1" (open) and "0" (wall) from north to south, how many
## tiles are open, and its district. Empty for a place or seed this build does not draw.
static func chunk(cx: int, cy: int, seed_text: String = SEED) -> Dictionary:
	if absi(cx) > MAX_WING or absi(cy) > MAX_WING or not _plain(seed_text): return {}
	var base := _hash('["%s","%s",%d,%d]' % [WORLD,seed_text,cx,cy])
	var want: Array[bool] = []
	want.resize(SIZE * SIZE)
	for y in range(SIZE):
		for x in range(SIZE):
			var inner := x > 0 and x < SIZE - 1 and y > 0 and y < SIZE - 1
			want[x + y * SIZE] = x == 3 or y == 3 or (inner and _sample(base + _imul(x + y * SIZE,0x9E3779B1)) % 10 > 2)
	# Only what the central crossing reaches is open, so every open tile reaches all four gates.
	var open: Array[bool] = []
	open.resize(SIZE * SIZE)
	open.fill(false)
	open[3 + 3 * SIZE] = true
	var queue: Array[Vector2i] = [Vector2i(3,3)]
	var head := 0
	while head < queue.size():
		var at: Vector2i = queue[head]
		head += 1
		for way: String in STEPS:
			var next: Vector2i = at + STEPS[way]
			if next.x < 0 or next.y < 0 or next.x >= SIZE or next.y >= SIZE: continue
			var slot := next.x + next.y * SIZE
			if open[slot] or not want[slot]: continue
			open[slot] = true
			queue.append(next)
	var rows := PackedStringArray()
	var count := 0
	for y in range(SIZE):
		var row := ""
		for x in range(SIZE):
			if open[x + y * SIZE]:
				row += "1"
				count += 1
			else:
				row += "0"
		rows.append(row)
	var pick := _sample(base ^ 0x5BD1E995)
	var theme: Dictionary = DISTRICTS[pick % DISTRICTS.size()]
	if maxi(absi(cx),absi(cy)) >= 5 and pick % 31 == 0: theme = HIDDEN
	return {"rows":rows, "open":count, "district":theme.id, "name":theme.name, "theme":theme}

## The wing at (cx, cy) with its saved nook and the ways on from it. Saves nothing.
func view(cx: int, cy: int) -> Dictionary:
	var saved := _saved()
	if saved.has("bad"): return _failure(UNREADABLE)
	if not exists(cx,cy): return _failure(NO_WING)
	var nooks: Dictionary = saved.seeds.get(SEED,{})
	var walks: Array[String] = []
	for way: String in STEPS:
		var next: Vector2i = Vector2i(cx,cy) + STEPS[way]
		if exists(next.x,next.y): walks.append(way)
	var here := {"ok":true, "cx":cx, "cy":cy, "hub":cx == 0 and cy == 0, "hood":in_hood(cx,cy), "walks":walks,
		"item":"empty", "furnished":nooks.size(), "total":saved.total}
	if here.hood: return here
	here.merge(chunk(cx,cy))
	if not here.hub: here.item = nooks.get(_key(cx,cy),"empty")
	return here

## Put a furnishing in the nook of wing (cx, cy), or "empty" to clear it.
func furnish(cx: int, cy: int, item: String) -> Dictionary:
	if not ITEMS.has(item): return _failure(NOT_LISTED)
	if cx == 0 and cy == 0: return _failure(HUB)
	if not exists(cx,cy): return _failure(NO_WING)
	if in_hood(cx,cy): return _failure(HOOD)
	var saved := _saved()
	if saved.has("bad"): return _failure(UNREADABLE)
	var seeds: Dictionary = saved.seeds
	var nooks: Dictionary = seeds.get(SEED,{})
	var place := _key(cx,cy)
	var before: String = nooks.get(place,"empty")
	if before == item: return {"ok":true, "changed":false, "item":item}
	if item == "empty":
		nooks.erase(place)
	else:
		if before == "empty" and int(saved.total) >= LIMIT: return _failure(FULL)
		nooks[place] = item
	if nooks.is_empty():
		seeds.erase(SEED)
	else:
		seeds[SEED] = nooks
	if _profile.set_value(SECTION,"",{"version":1, "seeds":seeds}) != OK:
		return _failure("Could not save the wing nook.")
	return {"ok":true, "changed":true, "item":item}

static func _key(cx: int, cy: int) -> String:
	return "%d,%d" % [cx,cy]

## 32-bit multiply, as Math.imul gives it, without leaving 64 bits.
static func _imul(a: int, b: int) -> int:
	a &= 0xFFFFFFFF
	b &= 0xFFFFFFFF
	return ((a & 0xFFFF) * b + ((((a >> 16) * b) & 0xFFFF) << 16)) & 0xFFFFFFFF

static func _hash(text: String) -> int:
	var n := 0x811C9DC5
	for index in range(text.length()):
		n = _imul(n ^ text.unicode_at(index),0x01000193)
	return n

static func _sample(n: int) -> int:
	n &= 0xFFFFFFFF
	n = _imul(n ^ (n >> 16),0x7FEB352D)
	n = _imul(n ^ (n >> 15),0x846CA68B)
	return n ^ (n >> 16)

## A seed this build can draw exactly as the Electron edition does: plain printable text
## that JSON writes as it stands.
static func _plain(seed_text: String) -> bool:
	if seed_text.is_empty() or seed_text.length() > SEED_LIMIT: return false
	for index in range(seed_text.length()):
		var code := seed_text.unicode_at(index)
		if code < 0x20 or code > 0x7E or code == 0x22 or code == 0x5C: return false
	return true

## The wing a saved key names, or a place outside the map when the key is not one this
## build writes.
static func _place(text: Variant) -> Vector2i:
	var outside := Vector2i(MAX_WING + 1,0)
	if not text is String: return outside
	var written: String = text
	var parts := written.split(",")
	if parts.size() != 2 or not parts[0].is_valid_int() or not parts[1].is_valid_int(): return outside
	var cx := int(parts[0])
	var cy := int(parts[1])
	if _key(cx,cy) != written or not furnishable(cx,cy): return outside
	return Vector2i(cx,cy)

## Every saved nook by seed with their total, or {"bad": true} when the saved section is
## not exactly what this build writes.
func _saved() -> Dictionary:
	var raw: Variant = _profile.state.get(SECTION,{})
	if not raw is Dictionary: return {"bad":true}
	if raw.is_empty(): return {"seeds":{}, "total":0}
	var version: Variant = raw.get("version")
	if raw.size() != 2 or not (version is int or version is float) or version != 1 or not raw.get("seeds") is Dictionary: return {"bad":true}
	var seeds := {}
	var total := 0
	for seed_text: Variant in raw.seeds:
		var kept: Variant = raw.seeds[seed_text]
		if not seed_text is String or not _plain(seed_text) or not kept is Dictionary or kept.is_empty(): return {"bad":true}
		var nooks := {}
		for place: Variant in kept:
			var item: Variant = kept[place]
			if _place(place).x > MAX_WING or not item is String or item == "empty" or not ITEMS.has(item): return {"bad":true}
			nooks[place] = item
		total += nooks.size()
		seeds[seed_text] = nooks
	if total > LIMIT: return {"bad":true}
	return {"seeds":seeds, "total":total}

func _failure(message: String) -> Dictionary:
	return {"ok":false, "error":message}
