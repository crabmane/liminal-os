extends RefCounted
## The story around the crew: a scene at home for two of them, a decoration, a bench in the Botanical
## District, and what somebody without open work is told to be doing at this hour. It is fixed fiction,
## the Electron edition's (src/core/crew-life.js and src/ui/crew-routines.mjs), which carries names and
## nothing from a task, a note or a file. No scene or friendship starts, delays, changes or approves
## work, and none gives a permission. Only what the person chose is saved.

const CustomCrew = preload("res://src/custom_crew.gd")
const CREW := {"june":"June", "kit":"Kit", "moss":"Moss"}
const SECTION := "crew_life"
const PARTS := {"scene":["offered","watched","skipped"], "decoration":["offered","placed","stored"], "bench":["offered","held","skipped"]}
const LIMIT := 60
const UNREADABLE := "The saved crew life cannot be read by this build, so it is left alone."
const NOBODY := "Name the two crew members."
const INVALID := "Invalid crew story choice."
const NOTHING := "Nothing has been offered to that pair."
const FULL := "Up to 60 friendships are kept. Forget one first."
const SHARED := [
	["Supper in the shared kitchen",["{a} and {b} cook a late supper in the shared kitchen at shift change.","They go back over the review until it is funny, then wash up in the wrong order."],["Two mugs on the kitchen shelf","One each. Nobody else uses them."]],
	["The pool courtyard at shift change",["{a} and {b} sit by the western pool courtyard while the lights change over.","They trade the day’s small disasters and agree which ones were worth it."],["A paper lantern from the courtyard","Hung in the hall between the two apartments."]],
	["A shelf between two doors",["{a} and {b} put up a shelf in the corridor between their apartments.","It is for things worth lending. It fills up in a day."],["A lending shelf","In the corridor, a little crooked."]]]
const HOME := "Asleep at home"
## Morning, afternoon, evening and night of the three; everybody else has the last row.
const HOURS := {
	"june":["Hunting old shop directories along the Infinite Mall","Filing the day’s directories in the Archive","At home, comparing two directories of the same floor",HOME],
	"kit":["Sketching platforms at the Hypernet Transit Hub","Building a tiny train station at the workbench","At home, painting a tiny signal box",HOME],
	"moss":["Asleep at home after the night round","At home, reading garden notes","Watering the conservatory beds","Tending the night-blooming flowers"],
	"":["At home, having breakfast","Out for a walk around the Nexus","At home for the evening",HOME]}

var _profile: RefCounted
var _workbench: RefCounted

func _init(profile: RefCounted, workbench: RefCounted) -> void:
	_profile = profile
	_workbench = workbench

## What somebody does off duty at this hour of the device clock.
static func doing(name: String, hour: int) -> String:
	var slot := 0 if hour >= 6 and hour < 12 else (1 if hour >= 12 and hour < 18 else (2 if hour >= 18 and hour < 22 else 3))
	var known := name.strip_edges().to_lower()
	return HOURS[known if not known.is_empty() and HOURS.has(known) else ""][slot]

## The fiction for a pair, the same whichever way it is named: June and Kit build the miniature, a pair
## with Moss shares the night flowers, and any other pair always gets the same one of the shared scenes.
static func scene(a: Dictionary, b: Dictionary) -> Dictionary:
	var x := a if a.id < b.id else b
	var y := b if a.id < b.id else a
	var bench := ["A bench by the rain garden","It faces the station lookout. %s and %s can come back to it." % [x.name,y.name]]
	var june: Variant = _named([x,y],"june")
	var kit: Variant = _named([x,y],"kit")
	var moss: Variant = _named([x,y],"moss")
	if june != null and kit != null:
		return {"title":"A miniature of the mall", "lines":["%s lays the old shop directories out on the kitchen table and %s cuts card to match." % [june.name,kit.name],
			"By the end of the evening the two have built a miniature of the mall, concourse by concourse.","It has one more platform than the printed directory."],
			"decoration":["Miniature mall","A card model on the shelf at home. It has one more platform than the printed directory."], "bench":bench}
	if moss != null:
		return {"title":"Night flowers on the sill", "lines":["%s brings a cutting from the conservatory and %s finds it a pot." % [moss.name,(y if moss == x else x).name],"They wait up to see whether it opens. It does, a little after midnight."],
			"decoration":["A pot of night-blooming flowers","On the windowsill. It opens after dark."], "bench":bench}
	var shared: Array = SHARED[_hash("%s|%s" % [x.id,y.id]) % SHARED.size()]
	return {"title":shared[0], "lines":shared[1].map(func(line: String) -> String: return line.format({"a":x.name, "b":y.name})), "decoration":shared[2].duplicate(), "bench":bench}

static func _named(two: Array, name: String) -> Variant:
	for one: Dictionary in two:
		if one.name.strip_edges().to_lower() == name: return one
	return null

static func _hash(text: String) -> int:
	var value := 0x811c9dc5
	for at in text.length(): value = ((value ^ text.unicode_at(at)) * 0x01000193) & 0xffffffff
	return value

## One choice of the person's, from the friendships before it to those after it, or why not.
static func act(bonds: Array, input: Dictionary) -> Dictionary:
	var a: Variant = input.get("a")
	var b: Variant = input.get("b")
	if not a is String or not b is String or a.is_empty() or b.is_empty() or a == b: return _no(NOBODY)
	var first: String = a if a < b else b
	var second: String = b if a < b else a
	var next := bonds.duplicate(true)
	var at := next.find_custom(func(row: Dictionary) -> bool: return row.a == first and row.b == second)
	match input.get("do"):
		"offer":
			if at < 0 and next.size() >= LIMIT: return _no(FULL)
			if at < 0: next.append({"a":first, "b":second, "scene":"offered", "decoration":"offered", "bench":"offered"})
		"choose":
			var part: Variant = input.get("part")
			var to: Variant = input.get("to")
			if not part is String or not PARTS.has(part) or not to is String or to not in PARTS[part] or to == "offered": return _no(INVALID)
			if at < 0: return _no(NOTHING)
			next[at][part] = to
		"forget":
			if at < 0: return _no(NOTHING)
			next.remove_at(at)
		_: return _no(INVALID)
	return {"ok":true, "bonds":next}

## The crew, each with what they do now, and every friendship of two of them, oldest first.
func view(hour: int = -1) -> Dictionary:
	var bonds: Variant = _rows()
	if bonds == null: return _no(UNREADABLE)
	if hour < 0: hour = Time.get_time_dict_from_system().hour
	var busy := {}
	for job: Dictionary in _workbench.tasks():
		if job.state in ["queued","running"] and job.crew not in busy: busy[job.crew] = job
	var crew := {}
	for id: String in CREW: crew[id] = {"id":id, "name":CREW[id], "job":busy.get(CREW[id])}
	for member: Dictionary in CustomCrew.new(_profile).staff(): crew[member.id] = {"id":member.id, "name":member.name, "job":busy.get(member.id)}
	for id: String in crew: crew[id].doing = doing(crew[id].name,hour)
	var known: Array = bonds.filter(func(row: Dictionary) -> bool: return crew.has(row.a) and crew.has(row.b))
	return {"ok":true, "crew":crew.values(), "unknown":bonds.size() - known.size(),
		"bonds":known.map(func(row: Dictionary) -> Dictionary: return row.merged({"names":"%s and %s" % [crew[row.a].name,crew[row.b].name], "story":scene(crew[row.a],crew[row.b])}))}

func choose(input: Dictionary) -> Dictionary:
	var bonds: Variant = _rows()
	if bonds == null: return _no(UNREADABLE)
	# A scene is offered only to two who are on the crew now.
	var known: Callable = func(id: Variant) -> bool: return id is String and (CREW.has(id) or CustomCrew.new(_profile).staff().any(func(member: Dictionary) -> bool: return member.id == id))
	if input.get("do") == "offer" and not (known.call(input.get("a")) and known.call(input.get("b"))): return _no(NOBODY)
	var result := act(bonds,input)
	if not result.ok or result.bonds == bonds: return result
	return result if _profile.set_value(SECTION,"",{"bonds":result.bonds}) == OK else _no("Could not save the choice.")

## A checked copy of what is saved, or null when it cannot be read.
func _rows() -> Variant:
	var raw: Variant = _profile.state.get(SECTION,{"bonds":[]})
	if not raw is Dictionary or raw.size() != 1 or not raw.get("bonds") is Array or raw.bonds.size() > LIMIT: return null
	var rows := []
	for row: Variant in raw.bonds:
		if not row is Dictionary or row.size() != 5 or not row.get("a") is String or not row.get("b") is String or row.a.is_empty() or row.a >= row.b: return null
		for part: String in PARTS:
			if not row.get(part) is String or row[part] not in PARTS[part]: return null
		if rows.any(func(other: Dictionary) -> bool: return other.a == row.a and other.b == row.b): return null
		rows.append({"a":row.a, "b":row.b, "scene":row.scene, "decoration":row.decoration, "bench":row.bench})
	return rows

static func _no(message: String) -> Dictionary:
	return {"ok":false, "error":message}
