extends RefCounted
## Reads a crew file written by the Electron edition (`agent export`): who is on staff there.
## Identity only. A card says nothing about what a traveler may use, has done or remembers,
## and reading one saves nothing.
## Also writes the same kind of file for one traveler on this roster, for the Electron edition
## to take in (`agent import`): the ID and the name, nothing else.

const ScopedText = preload("res://src/scoped_text.gd")
const CustomCrew = preload("res://src/custom_crew.gd")
const FORMAT := "liminal-identity/1"
const EDITION := "electron"
const MAX_ROWS := CustomCrew.LIMIT
const PROFESSION_LIMIT := 40
const REFUSED := "Not a supported Electron crew file."
const WRITTEN_BY := "godot"
const STALE := "The traveler changed. Review a fresh export."

static func read_selected(path: String) -> Dictionary:
	if path.get_extension().to_lower() != "json":
		return {"error": "Choose an Electron crew file (.json)."}
	var file := ScopedText.read_selected(path)
	if file.has("error"): return file
	var parser := JSON.new()
	if parser.parse(file.text) != OK:
		return {"error": REFUSED}
	var card: Variant = parser.data
	if not card is Dictionary or not _only(card, ["format", "edition", "exportedAt", "identities"]) or not card.format is String or card.format != FORMAT or not card.edition is String or card.edition != EDITION or not _stamp(card.exportedAt) or not card.identities is Array:
		return {"error": REFUSED}
	if card.identities.is_empty():
		return {"error": "This crew file names nobody."}
	if card.identities.size() > MAX_ROWS:
		return {"error": "This crew file names more than %d identities. Export fewer from Electron with --agent." % MAX_ROWS}
	var entries: Array[Dictionary] = []
	var seen := {}
	for row: Variant in card.identities:
		if not row is Dictionary or not _only(row, ["id", "name", "profession"]) or not row.id is String or not row.name is String or not row.profession is String:
			return {"error": "This crew file contains an invalid entry."}
		var id := local_id(row.id)
		if id.is_empty() or seen.has(id):
			return {"error": "This crew file contains an identity whose ID cannot be used here."}
		if not CustomCrew.allows_name(row.name):
			return {"error": "This crew file contains a name this edition cannot hold: one line, up to 64 UTF-8 bytes."}
		if not _profession(row.profession):
			return {"error": "This crew file contains a profession this edition cannot show."}
		seen[id] = true
		entries.append({"id": id, "electron_id": row.id, "name": row.name, "profession": row.profession})
	return {"entries": entries}

## The same 32 hexadecimal digits, written the way this edition writes a crew ID. Empty when
## the text is not a lowercase UUID.
static func local_id(electron_id: String) -> String:
	var parts := electron_id.split("-")
	if parts.size() != 5 or electron_id.length() != 36: return ""
	for index in 5:
		if parts[index].length() != [8, 4, 4, 4, 12][index]: return ""
	var id := "crew-" + "".join(parts)
	return id if CustomCrew.allows_id(id) else ""

## The same 32 hexadecimal digits, written the way the Electron edition writes an agent ID.
## Empty when the text is not one of this edition's crew IDs.
static func electron_id(local: String) -> String:
	if not CustomCrew.allows_id(local): return ""
	var hex := local.substr(5)
	return "-".join([hex.substr(0, 8), hex.substr(8, 4), hex.substr(12, 4), hex.substr(16, 4), hex.substr(20, 12)])

## The exact text of a crew file for one traveler on this roster. Nothing is written.
static func preview_export(roster: RefCounted, id: String) -> Dictionary:
	var name := _on_staff(roster, id)
	if name.is_empty():
		return {"error": "Only a traveler on this roster can be exported."}
	var now := Time.get_unix_time_from_system()
	var stamp := "%s.%03dZ" % [Time.get_datetime_string_from_unix_time(int(now)), int((now - floorf(now)) * 1000.0)]
	if not _stamp(stamp):
		return {"error": "The system clock could not be read."}
	return {"json": _card(id, name, stamp), "name": name, "electron_id": electron_id(id)}

## Writes the reviewed text to a new folder beside the profile. The place is never chosen by the
## caller, nothing is overwritten, and the text is refused unless it is exactly what a review of
## this traveler, as they are now, would show.
static func save_export(profile: RefCounted, roster: RefCounted, id: String, reviewed: String) -> Dictionary:
	if profile.read_only or not profile.load_error.is_empty():
		return {"error": "Only the writer of a readable profile can export a traveler."}
	var name := _on_staff(roster, id)
	var parser := JSON.new()
	if name.is_empty() or parser.parse(reviewed) != OK or not parser.data is Dictionary or not _stamp(parser.data.get("exportedAt")) or _card(id, name, parser.data.exportedAt) != reviewed:
		return {"error": STALE}
	var suffix := Crypto.new().generate_random_bytes(12).hex_encode()
	if suffix.length() != 24:
		return {"error": "Could not allocate an export folder."}
	var directory := ProjectSettings.globalize_path(profile.path.get_base_dir()).path_join("crew-identity-" + suffix)
	if DirAccess.make_dir_absolute(directory) != OK:
		return {"error": "Could not create a new local export folder."}
	var pending := directory.path_join("identity.tmp")
	var path := directory.path_join("crew-identity.json")
	var file := FileAccess.open(pending, FileAccess.WRITE)
	var result := FileAccess.get_open_error()
	if file != null:
		file.store_string(reviewed)
		file.flush()
		result = file.get_error()
		file.close()
		if result == OK: result = DirAccess.rename_absolute(pending, path)
	if result != OK:
		DirAccess.remove_absolute(pending)
		DirAccess.remove_absolute(directory)
		return {"error": "Could not save the local crew file."}
	return {"ok": true, "path": path}

# The name of a traveler who is on this roster now, or nothing.
static func _on_staff(roster: RefCounted, id: String) -> String:
	if electron_id(id).is_empty() or not roster.on_staff(id): return ""
	for row: Dictionary in roster.staff():
		if row.id == id and row.name is String and CustomCrew.allows_name(row.name): return row.name
	return ""

static func _card(id: String, name: String, stamp: String) -> String:
	return JSON.stringify({"format": FORMAT, "edition": WRITTEN_BY, "exportedAt": stamp, "identities": [{"id": electron_id(id), "name": name}]}, "  ", false)

static func _only(row: Dictionary, keys: Array) -> bool:
	return row.size() == keys.size() and row.has_all(keys)

static func _stamp(value: Variant) -> bool:
	if not value is String or value.length() != 24: return false
	var shape := RegEx.new()
	shape.compile("^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{3}Z$")
	return shape.search(value) != null

# A profession is shown on the review screen and never saved, so it is held to the name's rule
# and to the length Electron allows.
static func _profession(value: String) -> bool:
	return value.length() <= PROFESSION_LIMIT and CustomCrew.allows_name(value)
