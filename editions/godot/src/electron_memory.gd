extends RefCounted

const ScopedText = preload("res://src/scoped_text.gd")
const MAX_ROWS := 64
const FORMAT := "liminal-memory/1"
const SCOPES := ["colony", "agent", "department", "project"]

static func read_selected(path: String) -> Dictionary:
	if path.get_extension().to_lower() != "json":
		return {"error": "Choose an Electron memory export (.json)."}
	var file := ScopedText.read_selected(path)
	if file.has("error"): return file
	var parser := JSON.new()
	if parser.parse(file.text) != OK:
		return {"error": "Not a supported Electron memory export."}
	var parsed: Variant = parser.data
	if not parsed is Dictionary or parsed.get("format") != FORMAT or not parsed.get("memories") is Array:
		return {"error": "Not a supported Electron memory export."}
	if parsed.memories.size() > MAX_ROWS:
		return {"error": "This preview only accepts exports with up to 64 memories."}
	var entries: Array[Dictionary] = []
	for row: Variant in parsed.memories:
		if not row is Dictionary or row.get("scope") not in SCOPES:
			return {"error": "This Electron memory export contains an invalid entry."}
		if row.scope != "colony":
			continue
		var title: Variant = row.get("title")
		var body: Variant = row.get("body")
		if not title is String or not body is String or title.length() > 60 or title != title.strip_edges() or title.is_empty() or body.strip_edges().is_empty() or body.length() > 20000:
			return {"error": "A colony memory does not fit a local Archive note."}
		for ch: String in title:
			if ch.unicode_at(0) < 32 or ch.unicode_at(0) == 127:
				return {"error": "A colony memory title contains a control character."}
		if row.get("ownerName") != null:
			return {"error": "A colony memory has an unexpected owner."}
		entries.append({"title": title, "body": body})
	if entries.is_empty():
		return {"error": "No colony memories were found in this export."}
	return {"entries": entries}

# Export only the reviewed title and body. The ID belongs to this preview, not
# to a Godot profile, and lets Electron skip replaying the same exported file.
static func preview_export(title: String, body: String) -> Dictionary:
	if title.strip_edges().is_empty() or title.length() > 60 or body.strip_edges().is_empty() or body.to_utf16_buffer().size() > 16000:
		return {"error": "Choose a titled, nonempty note with at most 8,000 UTF-16 units."}
	var unsupported := RegEx.new()
	unsupported.compile("[\\x00-\\x08\\x0b\\x0c\\x0e-\\x1f\\x7f]")
	if unsupported.search(body) != null:
		return {"error": "This note includes unsupported control characters."}
	var token := Crypto.new().generate_random_bytes(16).hex_encode()
	if token.length() != 32:
		return {"error": "Could not allocate a memory identity."}
	var id := "%s-%s-4%s-8%s-%s" % [token.left(8),token.substr(8,4),token.substr(13,3),token.substr(17,3),token.right(12)]
	return {"json":JSON.stringify({"format":FORMAT,"memories":[{"id":id,"scope":"colony","title":title,"body":body}]},"  ")}

static func save_export(profile: RefCounted, title: String, body: String, reviewed: String) -> Dictionary:
	if profile.read_only or not profile.load_error.is_empty():
		return {"error": "Only the writer of a readable profile can export notes."}
	if not profile.state.notes.has(title) or profile.state.notes[title] != body:
		return {"error": "The note changed. Review a fresh export."}
	var suffix := Crypto.new().generate_random_bytes(12).hex_encode()
	if suffix.length() != 24:
		return {"error": "Could not allocate an export folder."}
	var directory := ProjectSettings.globalize_path(profile.path.get_base_dir()).path_join("electron-memory-" + suffix)
	if DirAccess.make_dir_absolute(directory) != OK:
		return {"error": "Could not create a new local export folder."}
	var pending := directory.path_join("memory.tmp")
	var path := directory.path_join("colony-memory.json")
	var file := FileAccess.open(pending,FileAccess.WRITE)
	var result := FileAccess.get_open_error()
	if file != null:
		file.store_string(reviewed)
		file.flush()
		result = file.get_error()
		file.close()
		if result == OK: result = DirAccess.rename_absolute(pending,path)
	if result != OK:
		DirAccess.remove_absolute(pending)
		DirAccess.remove_absolute(directory)
		return {"error": "Could not save the local memory export."}
	return {"ok":true,"path":path}
