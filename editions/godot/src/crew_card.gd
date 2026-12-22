extends RefCounted
## Reads a crew file written by the Electron edition (`agent export`): who is on staff there.
## Identity only. A card says nothing about what a traveler may use, has done or remembers,
## and reading one saves nothing.

const ScopedText = preload("res://src/scoped_text.gd")
const CustomCrew = preload("res://src/custom_crew.gd")
const FORMAT := "liminal-identity/1"
const EDITION := "electron"
const MAX_ROWS := CustomCrew.LIMIT
const PROFESSION_LIMIT := 40
const REFUSED := "Not a supported Electron crew file."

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
