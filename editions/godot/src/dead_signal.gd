extends RefCounted
## Review one selected Archive note or one user-pasted source snapshot, offline.

const NOTE_LIMIT := 32768
const LONG_LINE_LIMIT := 100
const PATH_LIMIT := 160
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
	return _save_report(_count(source.body))

# A label is only report metadata. It never opens a file or resolves a path.
func _valid_source_label(label: String) -> bool:
	if label.is_empty() or label.length() > PATH_LIMIT: return false
	for part: String in label.split("/"):
		if part.is_empty() or part.begins_with(".") or part.ends_with("."): return false
		for at: int in part.length():
			if not "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-".contains(part[at]): return false
	return true

func preview_source(label: String, body: String) -> Dictionary:
	if not _valid_source_label(label):
		return _failure("Enter a relative source label such as src/app.gd. No hidden folders, spaces or absolute paths.")
	if body.is_empty() or body.length() > NOTE_LIMIT or body.to_utf8_buffer().size() > NOTE_LIMIT:
		return _failure("Paste one nonempty text snapshot up to 32 KiB.")
	var digest := body.sha256_text()
	return {"ok":true, "label":label, "sha256":digest,
		"fingerprint":JSON.stringify(["dead-signal-source-v1",label,digest]).sha256_text()}

func run_source(label: String, body: String, fingerprint: String) -> Dictionary:
	var reviewed := preview_source(label,body)
	if not reviewed.ok: return reviewed
	if fingerprint.is_empty() or fingerprint != reviewed.fingerprint:
		return _failure("The reviewed source label or snapshot changed. Preview it again.")
	var report := _count(body)
	report.source_label = reviewed.label
	report.source_sha256 = reviewed.sha256
	return _save_report(report)

func _count(body: String) -> Dictionary:
	var report := {"line_count":0, "headings":0, "todos":0, "fixmes":0, "long_lines":0,
		"assignment_lines":0, "utc":Time.get_datetime_string_from_system(true) + "Z"}
	if not body.is_empty():
		for raw: String in body.split("\n"):
			var line := raw.trim_suffix("\r")
			var trimmed := line.strip_edges()
			report.line_count += 1
			report.todos += _todo.search_all(line).size()
			report.fixmes += _fixme.search_all(line).size()
			if _heading.search(trimmed) != null: report.headings += 1
			if line.length() > LONG_LINE_LIMIT: report.long_lines += 1
			if _assignment.search(trimmed) != null: report.assignment_lines += 1
	return report

func _save_report(report: Dictionary) -> Dictionary:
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
	if stored.has("source_label") or stored.has("source_sha256"):
		var label: Variant = stored.get("source_label")
		var digest: Variant = stored.get("source_sha256")
		if not label is String or not _valid_source_label(label) or not digest is String or digest.length() != 64:
			return {}
		for at: int in digest.length():
			if not "0123456789abcdef".contains(digest[at]): return {}
		report.source_label = label
		report.source_sha256 = digest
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
