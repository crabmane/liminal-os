extends RefCounted
## The factions of the colony simulation, a port of the Electron edition's (src/core/colony.js).
## They are a game: which faction a crew member is in changes moods and events in the simulation,
## and nothing else. A colony has none until the person forms them, and one without them runs as it
## did before. The rules are held to fixtures/factions-parity.json, as Electron's are.

const Exact = preload("res://src/exact_text.gd")
const Multiverse = preload("res://src/multiverse.gd")
const SECTION := "colony_factions"
const MOST := 6
const NAME_LIMIT := 40
const MOTTO_LIMIT := 80
const FEAST := 10.0
## Name, motto and first member, by the role each has in the crew.
const FIRST := {"lantern":["Lantern Guild","We keep the lights on.","kit"], "tidewater":["Tidewater Circle","Slow water carves stone.","moss"], "choir":["Static Choir","Every signal is a song.","june"]}
const FIRST_RELATIONS := {"choir|lantern":-10.0, "choir|tidewater":0.0, "lantern|tidewater":10.0}

static func fresh() -> Dictionary:
	var made := {"version":1, "list":[], "members":{}, "relations":FIRST_RELATIONS.duplicate()}
	for id: String in FIRST:
		made.list.append({"id":id, "name":FIRST[id][0], "motto":FIRST[id][1]})
		made.members[FIRST[id][2]] = id
	return made

static func pair(a: String, b: String) -> String:
	return a + "|" + b if a < b else b + "|" + a

## How two factions stand, from -100 to 100. A crew member of the same faction is no stranger: 0.
static func standing(factions: Dictionary, a: String, b: String) -> float:
	return 0.0 if a == b else float(factions.relations.get(pair(a,b),0.0))

static func bump(factions: Dictionary, a: String, b: String, by: float) -> void:
	if a != b: factions.relations[pair(a,b)] = clampf(standing(factions,a,b) + by,-100.0,100.0)

static func name_of(factions: Dictionary, id: String) -> String:
	for row: Dictionary in factions.list:
		if row.id == id: return row.name
	return id

## Those who do the same thing in one tick grow closer, each with the next.
static func met(factions: Dictionary, together: Array) -> void:
	for index in range(1,together.size()): bump(factions,factions.members[together[index - 1]],factions.members[together[index]],1.0)

## What the company of the others does to one member's mood.
static func company(factions: Dictionary, id: String) -> float:
	var mine: String = factions.members[id]
	var strangers := 0
	var sum := 0.0
	var lift := 0.0
	for other: String in factions.members:
		if other == id: continue
		if factions.members[other] == mine: lift = 1.0
		else:
			strangers += 1
			sum += standing(factions,mine,factions.members[other])
	return lift + (clampf(sum / strangers / 50.0,-1.0,1.0) if strangers > 0 else 0.0)

## A quarrel between two factions on bad terms, or a meal shared by two on good ones, among those
## with someone in them. Returns what to tell, or nothing when there is neither.
static func event(factions: Dictionary, crew: Dictionary, roll: float, pick: float) -> String:
	var sour := []
	var warm := []
	var pairs: Array = factions.relations.keys()
	pairs.sort()
	for key: String in pairs:
		var sides := key.split("|")
		if sides[0] not in factions.members.values() or sides[1] not in factions.members.values(): continue
		if factions.relations[key] < 0.0: sour.append(sides)
		elif factions.relations[key] >= 30.0: warm.append(sides)
	var quarrel := roll < 0.9 and not sour.is_empty()
	var among := sour if quarrel else warm
	if among.is_empty(): return ""
	var two: PackedStringArray = among[mini(among.size() - 1,int(pick * among.size()))]
	bump(factions,two[0],two[1],-5.0 if quarrel else 5.0)
	for id: String in factions.members:
		if factions.members[id] in two: crew[id].mood += -4.0 if quarrel else 3.0
	return "%s and %s %s." % [name_of(factions,two[0]),name_of(factions,two[1]),"quarreled in the commons" if quarrel else "shared a meal"]

## Why these words cannot name a new faction, or nothing.
static func refusal(factions: Dictionary, name: String, motto: String) -> String:
	if not _words(name,NAME_LIMIT): return "Enter a faction name of 1 to %d visible characters." % NAME_LIMIT
	if not motto.is_empty() and not _words(motto,MOTTO_LIMIT): return "Enter a motto of up to %d visible characters, or none." % MOTTO_LIMIT
	if factions.list.size() >= MOST: return "A colony holds up to %d factions." % MOST
	for row: Dictionary in factions.list:
		if row.name.to_lower() == name.to_lower(): return "That faction already exists."
	return ""

static func add(factions: Dictionary, name: String, motto: String) -> void:
	var id := "f-" + Crypto.new().generate_random_bytes(4).hex_encode()
	for row: Dictionary in factions.list: factions.relations[pair(id,row.id)] = 0.0
	factions.list.append({"id":id, "name":name, "motto":motto})

static func _words(value: Variant, limit: int) -> bool:
	return value is String and not value.is_empty() and value.length() <= limit and value.strip_edges() == value and Exact.unseen(value) == 0 and not "\n" in value

## A newcomer starts in the faction with the fewest, the oldest of those.
static func welcome(factions: Dictionary, id: String) -> void:
	var least: String = factions.list[0].id
	for row: Dictionary in factions.list:
		if factions.members.values().count(row.id) < factions.members.values().count(least): least = row.id
	factions.members[id] = least

## A checked copy of what is saved for this crew: {} when no factions were formed, null when it cannot
## be read.
static func read(raw: Variant, crew: Array = Multiverse.CREW.keys()) -> Variant:
	if not raw is Dictionary: return null
	if raw.is_empty(): return {}
	if raw.size() != 4 or not Exact.is_number(raw.get("version"),1) or not raw.get("list") is Array or not raw.get("members") is Dictionary or not raw.get("relations") is Dictionary: return null
	if raw.list.is_empty() or raw.list.size() > MOST or raw.members.size() != crew.size(): return null
	var made := {"version":1, "list":[], "members":{}, "relations":{}}
	var ids := []
	var names := []
	for row: Variant in raw.list:
		if not row is Dictionary or row.size() != 3 or not row.get("id") is String or not _words(row.get("name"),NAME_LIMIT) or not (row.get("motto") is String and (row.motto == "" or _words(row.motto,MOTTO_LIMIT))): return null
		if not (FIRST.has(row.id) or (row.id.length() == 10 and row.id.begins_with("f-") and row.id.substr(2).is_valid_hex_number())) or row.id in ids or row.name.to_lower() in names: return null
		ids.append(row.id)
		names.append(row.name.to_lower())
		made.list.append({"id":row.id, "name":row.name, "motto":row.motto})
	for id: String in crew:
		if raw.members.get(id) not in ids: return null
		made.members[id] = raw.members[id]
	var wanted := 0
	for index in ids.size():
		for other in range(index + 1,ids.size()):
			var key := pair(ids[index],ids[other])
			var value: Variant = raw.relations.get(key)
			if not (value is float or value is int) or not is_finite(float(value)) or absf(float(value)) > 100.0: return null
			made.relations[key] = float(value)
			wanted += 1
	return made if raw.relations.size() == wanted else null
