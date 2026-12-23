extends RefCounted
## Bounds and renders a data grid, never a path, scene, script, or capability request.

const Exact = preload("res://src/exact_text.gd")
const Registry = preload("res://src/world_packages.gd")
const LIMIT := 960
## A schema 3 map has words of its own, so it may be longer.
const LONG := 2400
## The pieces a schema 2 map may place, one letter each. All of them are part of this build.
const KIT := {"T":"a table","B":"a bench","L":"a lamp","P":"a plant","K":"a bookcase","C":"some crates","W":"still water","R":"a rug"}
## What is walked on. Everything else in a map stands in the way.
const FLOOR := ".SER1234"
## Schema 3: doors to other rooms, and notices to read. The map marks the place and says the rest beside it.
const DOORS := "1234"
const NOTICES := "abcdef"
const NOTICE_LIMIT := 160
const DIRECTIONS := [Vector2i.UP,Vector2i.DOWN,Vector2i.LEFT,Vector2i.RIGHT]
var _profile: RefCounted
var _catalog: RefCounted

func _init(profile: RefCounted) -> void:
	_profile = profile
	_catalog = Registry.new(profile)

static func parse_layout(raw: String, manifest: Dictionary) -> Dictionary:
	if manifest.is_empty() or raw.length() > LONG or raw.to_utf8_buffer().size() > LONG: return {}
	var value: Variant = JSON.parse_string(raw)
	if not value is Dictionary: return {}
	# Schema 1 is written without a schema and knows no furniture; schema 2 knows no doors or notices.
	# An older build refuses what it does not know.
	var schema := 1
	if value.has("schema"):
		if not (value.schema is int or value.schema is float) or (value.schema != 2 and value.schema != 3): return {}
		schema = int(value.schema)
	if schema < 3 and raw.to_utf8_buffer().size() > LIMIT: return {}
	if schema == 3 and not (value.get("doors") is Dictionary and value.get("notices") is Dictionary): return {}
	if value.size() != [3,4,6][schema - 1] or not value.get("id") is String or value.id != manifest.id: return {}
	if not Exact.is_number(value.get("version"),manifest.version): return {}
	if not value.get("rows") is Array or value.rows.size() < 3 or value.rows.size() > 10:
		return {}
	var wide := 0
	var start := Vector2i(-1,-1)
	var exit := Vector2i(-1,-1)
	var marks := {}
	for y: int in value.rows.size():
		var row: Variant = value.rows[y]
		if not row is String or row.length() < 3 or row.length() > 12: return {}
		if wide == 0: wide = row.length()
		if row.length() != wide: return {}
		for x: int in wide:
			match row[x]:
				"S":
					if start.x >= 0: return {}
					start = Vector2i(x,y)
				"E":
					if exit.x >= 0: return {}
					exit = Vector2i(x,y)
				"#",".": pass
				_:
					if schema == 3 and (DOORS + NOTICES).contains(row[x]) and not marks.has(row[x]): marks[row[x]] = Vector2i(x,y)
					elif schema == 1 or not KIT.has(row[x]): return {}
	if start.x < 0 or exit.x < 0: return {}
	var reachable := {start:true}
	var pending: Array[Vector2i] = [start]
	while not pending.is_empty():
		var here: Vector2i = pending.pop_front()
		for delta: Vector2i in DIRECTIONS:
			var next := step(value.rows,here,delta)
			if not reachable.has(next):
				reachable[next] = true
				pending.append(next)
	if not reachable.has(exit): return {}
	var doors := {}
	var notices := {}
	if schema == 3:
		doors = value.doors.duplicate()
		notices = value.notices.duplicate()
		# Each mark in the map has its entry and each entry its mark, and all of them can be used.
		if doors.size() + notices.size() != marks.size(): return {}
		for mark: Variant in doors:
			if not mark is String or not DOORS.contains(mark) or not reachable.has(marks.get(mark)): return {}
			if not Registry.new(null)._id(doors[mark]) or doors[mark] == manifest.id: return {}
		for mark: Variant in notices:
			if not mark is String or not NOTICES.contains(mark) or not marks.has(mark) or not _readable(notices[mark]): return {}
			if not DIRECTIONS.any(func(delta: Vector2i) -> bool: return reachable.has(marks[mark] + delta)): return {}
	return {"rows":value.rows.duplicate(),"start":start,"exit":exit,"wide":wide,"manifest":manifest,"schema":schema,
		"doors":doors,"notices":notices,"marks":marks}

## One line of plain words that cannot well be taken for the application's own: no double quotation
## marks, or two marks that look like one, which would seem to end the notice; one space at a time;
## nothing that cannot be seen or that turns the writing direction; and no letters piled up. The
## joiners that some scripts and pictures need are let through where they join something, and the
## selector that colours a picture right behind it.
static func _readable(words: Variant) -> bool:
	if not Registry.new(null)._display(words,NOTICE_LIMIT): return false
	var refused := "|".join(PackedStringArray([
		"[\\p{Cc}\\p{Zl}\\p{Zp}\\p{Co}\\p{Cn}\\x{034F}\\x{115F}\\x{1160}\\x{17B4}\\x{17B5}\\x{180B}-\\x{180F}\\x{2800}\\x{3164}\\x{FE00}-\\x{FE0E}\\x{FFA0}\\x{FFFC}\\x{E0100}-\\x{E01EF}]",
		"(?![\\x{200C}\\x{200D}])\\p{Cf}","(?<![\\p{So}\\p{Sm}\\p{Po}\\p{Nd}])\\x{FE0F}",
		"(?<![\\p{L}\\p{M}\\p{So}\\p{Sk}])[\\x{200C}\\x{200D}]","\\p{Latin}[\\x{200C}\\x{200D}]","[\\x{200C}\\x{200D}](?![\\p{L}\\p{M}\\p{So}])",
		"[\"\\x{201C}-\\x{201F}\\x{02BA}\\x{02DD}\\x{02EE}\\x{02F5}\\x{02F6}\\x{05F4}\\x{2033}\\x{2034}\\x{2036}\\x{2037}\\x{2057}\\x{275D}\\x{275E}\\x{2760}\\x{3003}\\x{301D}-\\x{301F}\\x{FF02}\\x{1F676}-\\x{1F678}]",
		"['`\\x{00B4}\\x{02B9}\\x{02BB}-\\x{02BD}\\x{02C8}\\x{02CA}\\x{02CB}\\x{05F3}\\x{2018}-\\x{201B}\\x{2032}\\x{2035}\\x{275B}\\x{275C}\\x{FF07}\\x{FF40}]{2}",
		"(?![ \\x{00A0}\\x{202F}\\x{3000}])\\p{Zs}","\\p{Zs}{2}","(?:^|\\p{Zs})\\p{M}",
		"[\\x{0300}-\\x{036F}\\x{1AB0}-\\x{1AFF}\\x{1DC0}-\\x{1DFF}\\x{20D0}-\\x{20FF}\\x{FE20}-\\x{FE2F}]{4}","\\p{M}{9}"]))
	return RegEx.create_from_string(refused).search(words) == null and RegEx.create_from_string("[\\p{L}\\p{N}]").search(words) != null

## The door at a place, as its mark, or nothing.
static func door(room: Dictionary, q: Vector2i) -> String:
	var mark := letter(room.rows,q)
	return mark if room.get("doors",{}).has(mark) else ""

## The words of the notices that can be read from a place: those on the four tiles beside it.
static func read(room: Dictionary, q: Vector2i) -> PackedStringArray:
	var words := PackedStringArray()
	for delta: Vector2i in DIRECTIONS:
		var mark := letter(room.rows,q + delta)
		if room.get("notices",{}).has(mark): words.append(room.notices[mark])
	return words

## The doors and notices of a map in words, one line each, for whoever has to approve it. known gives
## the title of a room that is there, by its ID. Titles are not unique, so the ID is always told.
static func words(room: Dictionary, known: Callable) -> PackedStringArray:
	var lines := PackedStringArray()
	for mark: String in DOORS:
		if not room.doors.has(mark): continue
		var id: String = room.doors[mark]
		var title: String = known.call(id)
		lines.append("Door %s leads to %s" % [mark,where(id,title) + "." if title.is_empty() else "%s (%s)." % [title,id]])
	for mark: String in NOTICES:
		if room.notices.has(mark): lines.append("Notice %s says: “%s”" % [mark,room.notices[mark]])
	return lines

## What else can be wrong in a refused layout that has doors or notices.
static func hint(layout: Variant) -> String:
	return " Doors need another package's ID and a mark that can be reached; notices need one line of plain words, with single spaces and no double quotation marks." if layout is Dictionary and (layout.has("doors") or layout.has("notices")) else ""

## Where someone stands who comes through a door from the room with this ID: at the first door that
## leads back there, or at the start.
static func arrival(room: Dictionary, from: String) -> Vector2i:
	for mark: String in DOORS:
		if room.doors.has(mark) and room.doors[mark] == from: return room.marks[mark]
	return room.start

static func where(id: String, title: String) -> String:
	return "%s, which has no room here" % id if title.is_empty() else title

static func step(rows: Array, from: Vector2i, delta: Vector2i) -> Vector2i:
	if delta not in DIRECTIONS: return from
	var next := from + delta
	return next if passable(rows,next) else from

## What the map has at a place; everything outside it is wall.
static func letter(rows: Array, q: Vector2i) -> String:
	return rows[q.y][q.x] if q.y >= 0 and q.y < rows.size() and q.x >= 0 and q.x < rows[q.y].length() else "#"

static func passable(rows: Array, q: Vector2i) -> bool:
	return FLOOR.contains(letter(rows,q))

## The shortest way from one place to another, without the first; empty when there is none.
static func path(rows: Array, from: Vector2i, goal: Vector2i) -> Array[Vector2i]:
	var steps: Array[Vector2i] = []
	var before := {from:from}
	var queue: Array[Vector2i] = [from]
	while not queue.is_empty() and not before.has(goal):
		var here: Vector2i = queue.pop_front()
		for delta: Vector2i in DIRECTIONS:
			var next := step(rows,here,delta)
			if not before.has(next):
				before[next] = here
				queue.append(next)
	if before.has(goal):
		while goal != from:
			steps.push_front(goal)
			goal = before[goal]
	return steps

## What a map places, counted.
static func furniture(rows: Array) -> String:
	var names := {"T":["table","tables"],"B":["bench","benches"],"L":["lamp","lamps"],"P":["plant","plants"],"K":["bookcase","bookcases"],
		"C":["stack of crates","stacks of crates"],"W":["tile of still water","tiles of still water"],"R":["tile of rug","tiles of rug"]}
	var parts := PackedStringArray()
	for piece: String in names:
		var count := "".join(PackedStringArray(rows)).count(piece)
		if count > 0: parts.append("%d %s" % [count,names[piece][0 if count == 1 else 1]])
	return "Furniture: %s." % ", ".join(parts) if not parts.is_empty() else "No furniture."

func preview(id: String, raw: String) -> Dictionary:
	var layout := parse_layout(raw,_catalog.installed_manifest(id))
	if layout.is_empty(): return {"error":"Invalid or unreachable layout for this installed package version." + hint(JSON.parse_string(raw))}
	layout.proof = JSON.stringify(["community-layout-v1",layout.manifest,raw]).sha256_text()
	return layout

func save(id: String, raw: String, proof: String) -> Dictionary:
	var ready := preview(id,raw)
	if ready.has("error"): return ready
	if proof != ready.proof: return {"error":"The exact layout or installed package changed. Preview again."}
	if _profile.set_value("world_layouts",id,raw) != OK: return {"error":"Could not save the local layout."}
	return {"ok":true}

## True when anything is saved as this package's room, whether this build can read it or not.
func saved(id: String) -> bool:
	return _profile.state.world_layouts.has(id)

func load_room(id: String) -> Dictionary:
	var raw: Variant = _profile.state.world_layouts.get(id)
	if not raw is String: return {}
	return parse_layout(raw,_catalog.installed_manifest(id))
