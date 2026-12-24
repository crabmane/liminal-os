extends RefCounted
## One building in a generated wing: a small port of src/core/construction.js. A building is a way
## in to a real page of this app and never a capability of its own. It costs nothing, and only what
## a person puts up is saved: the wings come back from the seed.

const Wings = preload("res://src/wings.gd")
const SECTION := "wing_buildings"
const LIMIT := 64
## The kinds whose page this edition has. The names are the Electron edition's.
const KINDS := {
	"command_office":{"label":"Command Office", "about":"The crew's tasks (Command Mode)."},
	"hr_department":{"label":"HR Department", "about":"Hire sub-agents, review them or let one go."},
	"approval_desk":{"label":"Approval Desk", "about":"Queued tasks, each waiting for your approval."},
	"server_room":{"label":"Server Room", "about":"Measured memory, this app's own numbers and tokens used on this device."},
	"workflow_hall":{"label":"Workflow Hall", "about":"Your saved workflows for the sample checks."},
	"commons":{"label":"Colony Commons", "about":"The colony simulation, labelled as a game."},
}
## The kinds that would open a page only the Electron edition has.
const ELSEWHERE := ["Project Lab","Automation Plant","Engineering Lab","Plugin Store","Relay Tower"]
const NOT_LISTED := "Choose a building from the list."
const HUB := "The passage hub has no building plot."
const HOOD := "The Crew Neighborhood has no building plots."
const NONE := "There is no building in this wing."
const FULL := "This world has 64 buildings. Demolish one before building another."
const UNREADABLE := "The saved buildings use a format this build cannot read. Nothing was changed."

var _profile: RefCounted

func _init(profile: RefCounted) -> void:
	_profile = profile

## The building in wing (cx, cy), "" for none, and how many stand in this world.
func view(cx: int, cy: int) -> Dictionary:
	var saved: Variant = _saved()
	if saved == null: return {"ok":false, "error":UNREADABLE}
	return {"ok":true, "kind":saved.get(_key(cx,cy),""), "total":saved.size()}

func build(cx: int, cy: int, kind: String) -> Dictionary:
	if not KINDS.has(kind): return {"ok":false, "error":NOT_LISTED}
	var refused := _refused(cx,cy)
	if not refused.is_empty(): return {"ok":false, "error":refused}
	var saved: Variant = _saved()
	if saved == null: return {"ok":false, "error":UNREADABLE}
	var there: String = saved.get(_key(cx,cy),"")
	if not there.is_empty(): return {"ok":false, "error":"This wing already has a %s. Demolish it first." % KINDS[there].label}
	if saved.size() >= LIMIT: return {"ok":false, "error":FULL}
	saved[_key(cx,cy)] = kind
	return _save(saved)

func demolish(cx: int, cy: int) -> Dictionary:
	var refused := _refused(cx,cy)
	if not refused.is_empty(): return {"ok":false, "error":refused}
	var saved: Variant = _saved()
	if saved == null: return {"ok":false, "error":UNREADABLE}
	if not saved.erase(_key(cx,cy)): return {"ok":false, "error":NONE}
	return _save(saved)

static func _key(cx: int, cy: int) -> String:
	return "%d,%d" % [cx,cy]

static func _refused(cx: int, cy: int) -> String:
	if cx == 0 and cy == 0: return HUB
	if Wings.in_hood(cx,cy): return HOOD
	return "" if Wings.exists(cx,cy) else Wings.NO_WING

## Every building by its wing, or null when the saved section is not exactly what this build writes.
func _saved() -> Variant:
	if not _profile.state.has(SECTION): return {}
	var raw: Variant = _profile.state[SECTION]
	if not raw is Dictionary or raw.size() != 2 or raw.get("seed") is not String or raw.seed != Wings.SEED or not raw.get("wings") is Dictionary or raw.wings.size() > LIMIT: return null
	for place: Variant in raw.wings:
		var kind: Variant = raw.wings[place]
		if Wings._place(place).x > Wings.MAX_WING or not kind is String or not KINDS.has(kind): return null
	return raw.wings.duplicate()

func _save(wings: Dictionary) -> Dictionary:
	if _profile.set_value(SECTION,"",{"seed":Wings.SEED, "wings":wings}) != OK: return {"ok":false, "error":"Could not save the building."}
	return {"ok":true}
