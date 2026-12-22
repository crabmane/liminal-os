extends RefCounted
## Made-up daily life for the SOMNIA outpost: a routine for each room and three supplies.
## It is a story with numbers. It asks the planner only for rooms, reads and writes only its
## own section of the profile, uses no task board, permission or model, and names nobody.
## Nothing passes on its own: a day passes only when asked, and looking saves nothing.

const SECTION := "somnia_life"
const START := 3
const GATHERED := 3
const MADE := 2
const FULL := 12
const DAY_LIMIT := 9999
const SUPPLIES := {"tea":"Moon tea", "oil":"Lamp oil", "thread":"Fog thread"}
## What each room does in a day, and the supply it uses or makes.
const ROUTINES := {
	"housing":{"line":"The beds are aired and the kettle is filled.", "uses":"tea"},
	"commons":{"line":"Cups are set out under the slow clouds.", "uses":"tea"},
	"archive":{"line":"Last night's dreams are read by lamplight and shelved.", "uses":"oil"},
	"greenhouse":{"line":"The moon tea is watered and picked.", "makes":"tea"},
	"lab":{"line":"A lamp is lit beside every sleeping instrument.", "uses":"oil"},
	"studio":{"line":"Another hand's width of the long tapestry is woven.", "uses":"thread"},
	"workshop":{"line":"Lamp oil is pressed and strained.", "makes":"oil"},
	"lookout":{"line":"Fog is combed from the railings and wound into thread.", "makes":"thread"},
}
const UNREADABLE := "The saved outpost life uses a format this build cannot read. Nothing was changed."
const NO_OUTPOST := "Could not read the saved SOMNIA outpost."
const NOT_HERE := "The saved routine belongs to another outpost. Start this outpost's own first."

var _profile: RefCounted
var _outpost: RefCounted

func _init(profile: RefCounted, outpost: RefCounted) -> void:
	_profile = profile
	_outpost = outpost

## The routine as saved, or a first day not saved yet. `elsewhere` names the seed of another
## outpost the saved routine belongs to. Saves nothing.
func view() -> Dictionary:
	if not _profile.load_error.is_empty(): return _failure(_profile.load_error)
	var layout: Dictionary = _outpost.layout()
	if layout.is_empty(): return _failure(NO_OUTPOST)
	var data := _snapshot(layout.seed)
	if data.is_empty(): return _failure(UNREADABLE)
	if data.seed != layout.seed:
		return {"ok":true, "elsewhere":data.seed, "day":data.day}
	var rooms: Array[Dictionary] = []
	if data.day > 0:
		var by_type := {}
		for room: Dictionary in layout.rooms: by_type[room.type] = room
		for type: String in _order(layout,data.day):
			var room: Dictionary = by_type[type]
			var short: bool = type in data.quiet
			rooms.append({"title":room.title, "quiet":short,
				"line":"Quiet today: no %s." % str(SUPPLIES[ROUTINES[type].uses]).to_lower() if short else ROUTINES[type].line})
	return {"ok":true, "elsewhere":"", "day":data.day, "gathered":data.gathered, "stock":data.stock, "rooms":rooms}

## Let one day pass at this outpost after gathering one supply. Rooms act in an order set by
## the seed and the day; a room whose supply has run out has a quiet day and loses nothing.
func pass_day(gather: String) -> Dictionary:
	if not SUPPLIES.has(gather): return _failure("Choose a supply to gather.")
	var layout: Dictionary = _outpost.layout()
	if layout.is_empty(): return _failure(NO_OUTPOST)
	var data := _snapshot(layout.seed)
	if data.is_empty(): return _failure(UNREADABLE)
	if data.seed != layout.seed: return _failure(NOT_HERE)
	if data.day >= DAY_LIMIT: return _failure("This outpost's story is full.")
	data.day += 1
	data.gathered = gather
	data.quiet = []
	data.stock[gather] = mini(data.stock[gather] + GATHERED,FULL)
	for type: String in _order(layout,data.day):
		var routine: Dictionary = ROUTINES[type]
		if routine.has("makes"): data.stock[routine.makes] = mini(data.stock[routine.makes] + MADE,FULL)
		elif data.stock[routine.uses] > 0: data.stock[routine.uses] -= 1
		else: data.quiet.append(type)
	return _store(data)

## Replace a routine saved for another outpost with the first day of this one.
func start_here() -> Dictionary:
	var layout: Dictionary = _outpost.layout()
	if layout.is_empty(): return _failure(NO_OUTPOST)
	var data := _snapshot(layout.seed)
	if data.is_empty(): return _failure(UNREADABLE)
	return {"ok":true} if data.seed == layout.seed else _store(_fresh(layout.seed))

func _fresh(seed: String) -> Dictionary:
	var stock := {}
	for supply: String in SUPPLIES: stock[supply] = START
	return {"version":1, "seed":seed, "day":0, "gathered":"", "stock":stock, "quiet":[]}

func _order(layout: Dictionary, day: int) -> Array[String]:
	var ranked: Array[String] = []
	for room: Dictionary in layout.rooms:
		ranked.append("%s:%s" % [JSON.stringify(["somnia-life-v1",layout.seed,day,room.type]).sha256_text(),room.type])
	ranked.sort()
	var types: Array[String] = []
	for entry: String in ranked: types.append(entry.get_slice(":",1))
	return types

# A record this build did not write the way it reads it is refused whole and left as saved.
func _snapshot(here: String) -> Dictionary:
	var raw: Variant = _profile.state.get(SECTION,{})
	if not raw is Dictionary: return {}
	if raw.is_empty(): return _fresh(here)
	if raw.size() != 6 or not _whole(raw.get("version"),1,1) or not _whole(raw.get("day"),0,DAY_LIMIT) or not raw.get("seed") is String: return {}
	var stored: Variant = raw.get("stock")
	var quiet: Variant = raw.get("quiet")
	var gathered: Variant = raw.get("gathered")
	if not stored is Dictionary or stored.size() != SUPPLIES.size() or not quiet is Array or not gathered is String: return {}
	if gathered != "" and not SUPPLIES.has(gathered) or (gathered == "") != (int(raw.day) == 0): return {}
	var planned: Dictionary = _outpost.layout_of(raw.seed)
	if planned.is_empty(): return {}
	var using: Array[String] = []
	for room: Dictionary in planned.rooms:
		if ROUTINES[room.type].has("uses"): using.append(room.type)
	var data := {"version":1, "seed":raw.seed, "day":int(raw.day), "gathered":gathered, "stock":{}, "quiet":[]}
	for supply: String in SUPPLIES:
		if not _whole(stored.get(supply),0,FULL): return {}
		data.stock[supply] = int(stored[supply])
	for type: Variant in quiet:
		if not type is String or type not in using or type in data.quiet or data.day == 0: return {}
		data.quiet.append(type)
	return data

func _whole(value: Variant, least: int, most: int) -> bool:
	return (value is int or value is float) and is_finite(float(value)) and value >= least and value <= most and float(int(value)) == float(value)

func _store(data: Dictionary) -> Dictionary:
	if _profile.set_value(SECTION,"",data) != OK: return _failure("Could not save the outpost's day.")
	return {"ok":true}

func _failure(message: String) -> Dictionary:
	return {"ok":false, "error":message}
