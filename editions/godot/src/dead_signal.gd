extends RefCounted
## Offline review of exactly one explicitly selected Archive note. Never returns source text.

const NOTE_LIMIT := 32768
const LONG_LINE_LIMIT := 100
const METRICS := ["line_count", "headings", "todos", "fixmes", "long_lines", "assignment_lines"]

var _profile: RefCounted
var _todo := RegEx.create_from_string("(?i)\\bTODO\\b")
var _fixme := RegEx.create_from_string("(?i)\\bFIXME\\b")
var _heading := RegEx.create_from_string("^#{1,6}[ \\t]+\\S")
var _assignment := RegEx.create_from_string("^(?:export[ \\t]+)?[A-Za-z_][A-Za-z0-9_]*[ \\t]*=.*$")

func _init(profile: RefCounted) -> void:
	_profile = profile

func preview(note_title: String) -> Dictionary:
	var source := _selected(note_title)
	if not source.ok: return source
	return {"ok":true, "note":note_title, "fingerprint":_fingerprint(note_title, source.body),
		"scope":"One Archive note. Count Markdown heading lines, TODO/FIXME markers, lines over 100 characters, and assignment-like lines. Save the counts and UTC time only."}

func run(note_title: String, fingerprint: String) -> Dictionary:
	var source := _selected(note_title)
	if not source.ok: return source
	if fingerprint.is_empty() or fingerprint != _fingerprint(note_title, source.body):
		return _failure("The selected note or its contents changed. Review a fresh preview.")
	var report := {"line_count":0, "headings":0, "todos":0, "fixmes":0, "long_lines":0,
		"assignment_lines":0, "utc":Time.get_datetime_string_from_system(true) + "Z"}
	if not source.body.is_empty():
		for raw: String in source.body.split("\n"):
			var line := raw.trim_suffix("\r")
			var trimmed := line.strip_edges()
			report.line_count += 1
			report.todos += _todo.search_all(line).size()
			report.fixmes += _fixme.search_all(line).size()
			if _heading.search(trimmed) != null: report.headings += 1
			if line.length() > LONG_LINE_LIMIT: report.long_lines += 1
			if _assignment.search(trimmed) != null: report.assignment_lines += 1
	if _profile.set_value("dead_signal", "", report) != OK:
		return _failure("Could not save the DEAD SIGNAL report.")
	return {"ok":true, "report":report.duplicate()}

func latest() -> Dictionary:
	var stored: Variant = _profile.state.get("dead_signal", {})
	if not stored is Dictionary: return {}
	var utc: Variant = stored.get("utc")
	if not utc is String or utc.length() != 20 or not utc.ends_with("Z"): return {}
	var report := {"utc":utc}
	for key: String in METRICS:
		var value: Variant = stored.get(key)
		if not (value is int or value is float): return {}
		if not is_finite(float(value)) or value < 0 or value > NOTE_LIMIT + 1 or floor(float(value)) != value:
			return {}
		report[key] = int(value)
	for key: String in ["headings", "long_lines", "assignment_lines"]:
		if report[key] > report.line_count: return {}
	return report

func _selected(note_title: String) -> Dictionary:
	var notes: Variant = _profile.state.get("notes", {})
	if note_title.is_empty() or not notes is Dictionary or not notes.get(note_title) is String:
		return _failure("Choose one existing Archive note.")
	var body: String = notes[note_title]
	if body.length() > NOTE_LIMIT or body.to_utf8_buffer().size() > NOTE_LIMIT:
		return _failure("Choose an Archive note up to 32 KiB.")
	return {"ok":true, "body":body}

func _fingerprint(note_title: String, body: String) -> String:
	return JSON.stringify(["dead-signal-text-review-v1", note_title, body]).sha256_text()

func _failure(message: String) -> Dictionary:
	return {"ok":false, "error":message}
