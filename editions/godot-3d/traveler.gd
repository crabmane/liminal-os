extends RefCounted
## Reads a crew file (`liminal-identity/1`) written by the Electron edition or by the 2D Godot
## edition, and keeps one traveler from it as signed in here: the ID and the name, nothing else.
## This is a separate project, so the rules for a file, an ID and a name are the 2D edition's
## (`crew_card.gd`, `custom_crew.gd`) written again; `smoke-traveler.py` holds the two to the
## same answers.

const CARD := "user://traveler-v1.json"
const KEPT_FORMAT := "liminal-3d-traveler/1"
const KEPT_LIMIT := 1024
const FILE_FORMAT := "liminal-identity/1"
const FILE_LIMIT := 8192
const MAX_ROWS := 16
const NAME_LIMIT := 64
const PROFESSION_LIMIT := 40
const REFUSED := "Not a crew file from the Electron or the 2D edition."

## Everyone a chosen file names, or why it is refused. Reading saves nothing.
static func read_file(path: String) -> Dictionary:
	if path.get_extension().to_lower() != "json":
		return {"error":"Choose a crew file (.json)."}
	if not path.is_absolute_path() or path.contains("://") or path.get_file().begins_with("."):
		return {"error":"Choose one non-hidden file."}
	var folder := DirAccess.open(path.get_base_dir())
	if folder != null and folder.is_link(path.get_file()):
		return {"error":"This is a link to another file. Choose the file itself."}
	var file := FileAccess.open(path,FileAccess.READ)
	if file == null: return {"error":"This file could not be opened."}
	if file.get_length() > FILE_LIMIT: return {"error":"This file is larger than the 8 KiB limit."}
	var bytes := file.get_buffer(FILE_LIMIT + 1)
	var text := bytes.get_string_from_utf8()
	if text.to_utf8_buffer() != bytes or text.strip_edges().is_empty():
		return {"error":"Choose a nonempty UTF-8 text file."}
	var parser := JSON.new()
	if parser.parse(text) != OK: return {"error":REFUSED}
	var card: Variant = parser.data
	if not card is Dictionary or not _only(card,["format","edition","exportedAt","identities"]) or not _is(card.format,FILE_FORMAT) or not _stamp(card.exportedAt) or not card.identities is Array:
		return {"error":REFUSED}
	# Electron also names a profession. The 2D edition has none to name.
	var fields := ["id","name","profession"] if _is(card.edition,"electron") else ["id","name"]
	if not _is(card.edition,"electron") and not _is(card.edition,"godot"): return {"error":REFUSED}
	if card.identities.is_empty(): return {"error":"This crew file names nobody."}
	if card.identities.size() > MAX_ROWS:
		return {"error":"This crew file names more than %d identities." % MAX_ROWS}
	var entries: Array[Dictionary] = []
	var seen := {}
	for row: Variant in card.identities:
		if not row is Dictionary or not _only(row,fields): return {"error":"This crew file contains an invalid entry."}
		for field: String in fields:
			if not row[field] is String: return {"error":"This crew file contains an invalid entry."}
		if not allows_id(row.id) or seen.has(row.id):
			return {"error":"This crew file contains an identity whose ID cannot be used here."}
		if not allows_name(row.name):
			return {"error":"This crew file contains a name this edition cannot hold: one line, up to 64 UTF-8 bytes."}
		var profession: String = row.get("profession","")
		if fields.has("profession") and (profession.length() > PROFESSION_LIMIT or not allows_name(profession)):
			return {"error":"This crew file contains a profession this edition cannot show."}
		seen[row.id] = true
		entries.append({"id":row.id,"name":row.name,"profession":profession})
	return {"entries":entries}

## Who is signed in: nothing, an ID and a name, or an error when the kept card cannot be read.
static func kept() -> Dictionary:
	if not FileAccess.file_exists(CARD): return {}
	var file := FileAccess.open(CARD,FileAccess.READ)
	if file == null or file.get_length() > KEPT_LIMIT: return {"error":true}
	var parser := JSON.new()
	if parser.parse(file.get_buffer(KEPT_LIMIT).get_string_from_utf8()) != OK: return {"error":true}
	var card: Variant = parser.data
	if not card is Dictionary or not _only(card,["format","id","name"]) or not _is(card.format,KEPT_FORMAT) or not allows_id(card.id) or not allows_name(card.name):
		return {"error":true}
	return {"id":card.id,"name":card.name}

static func keep(id: String, name: String) -> bool:
	if not allows_id(id) or not allows_name(name): return false
	var pending := CARD + ".tmp"
	var file := FileAccess.open(pending,FileAccess.WRITE)
	if file == null: return false
	file.store_string(JSON.stringify({"format":KEPT_FORMAT,"id":id,"name":name},"  ",false))
	file.flush()
	var ok := file.get_error() == OK
	file.close()
	if ok: ok = DirAccess.rename_absolute(pending,CARD) == OK
	if not ok: DirAccess.remove_absolute(pending)
	return ok

static func forget() -> bool:
	return DirAccess.remove_absolute(CARD) == OK

## A lowercase UUID, the way both files write it.
static func allows_id(id: Variant) -> bool:
	if not id is String or id.length() != 36: return false
	for index in 36:
		if not ("-" if index in [8,13,18,23] else "0123456789abcdef").contains(id[index]): return false
	return true

static func allows_name(name: Variant) -> bool:
	if not name is String or name.is_empty() or name.to_utf8_buffer().size() > NAME_LIMIT or name.strip_edges() != name: return false
	for index in name.length():
		var code: int = name.unicode_at(index)
		if code < 32 or (code >= 127 and code <= 159) or code in [8232,8233] or (code >= 8234 and code <= 8238) or (code >= 8294 and code <= 8297):
			return false
	return true

static func _only(row: Dictionary, keys: Array) -> bool:
	return row.size() == keys.size() and row.has_all(keys)

static func _is(value: Variant, text: String) -> bool:
	return value is String and value == text

static func _stamp(value: Variant) -> bool:
	return value is String and value.length() == 24 and RegEx.create_from_string("^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{3}Z$").search(value) != null
