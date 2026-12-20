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
