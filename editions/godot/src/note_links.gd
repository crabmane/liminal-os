extends RefCounted
## A bounded, read-only one-hop graph of exact owner-authored [[title]] references
## in the existing Godot Archive. No files, provider, inference or new state.
const MAX_NOTES := 64
const MAX_BYTES := 262144
const MAX_EDGES := 128
const MAX_MATCHES := 4096

static func _title_ok(title: Variant, hidden: RegEx) -> bool:
	return title is String and title.length() >= 1 and title.length() <= 60 and title.strip_edges() == title and not title.contains("[") and not title.contains("]") and hidden.search(title) == null

static func read(notes: Variant, selected: String) -> Dictionary:
	var invalid := {"error":"Note links unavailable: invalid or unsupported saved note title or text."}
	var limited := {"error":"Note links unavailable: the saved-note corpus exceeds a graph limit (64 notes, 256 KiB, 128 distinct references or 4,096 occurrences). No partial graph is shown."}
	if not notes is Dictionary: return invalid
	if notes.size() > MAX_NOTES: return limited
	var hidden := RegEx.new()
	var body_controls := RegEx.new()
	var pattern := RegEx.new()
	if hidden.compile("[\\p{Cc}\\p{Cf}\\p{Cs}\\p{Zl}\\p{Zp}]") != OK or body_controls.compile("[\\x00-\\x08\\x0b\\x0c\\x0e-\\x1f\\x7f-\\x9f]") != OK or pattern.compile("(?<!\\[)\\[\\[([^\\[\\]\\r\\n]{1,60})\\]\\](?!\\])") != OK: return invalid
	if not _title_ok(selected,hidden) or not notes.has(selected): return invalid
	var total := 0
	for key: Variant in notes:
		if not _title_ok(key,hidden): return invalid
		var text: Variant = notes[key]
		if not text is String or text.length() > 20000 or body_controls.search(text) != null: return invalid
		total += key.to_utf8_buffer().size() + text.to_utf8_buffer().size()
		if total > MAX_BYTES: return limited
	var incoming := PackedStringArray()
	var outgoing := PackedStringArray()
	var unresolved := 0
	var self_link := false
	var distinct := 0
	var occurrences := 0
	for key: String in notes:
		var body: String = notes[key]
		var offset := 0
		var seen := {}
		while offset < body.length():
			var found := pattern.search(body,offset)
			if found == null: break
			offset = found.get_end()
			occurrences += 1
			if occurrences > MAX_MATCHES: return limited
			var target := found.get_string(1)
			# Malformed reference titles are literal text, not graph edges.
			if not _title_ok(target,hidden) or seen.has(target): continue
			seen[target] = true
			distinct += 1
			if distinct > MAX_EDGES: return limited
			if key == selected:
				if target == selected: self_link = true
				elif notes.has(target): outgoing.append(target)
				else: unresolved += 1
			elif target == selected: incoming.append(key)
	incoming.sort()
	outgoing.sort()
	return {"ok":true,"selected":selected,"outgoing":outgoing,"incoming":incoming,"unresolved":unresolved,"self_link":self_link}
