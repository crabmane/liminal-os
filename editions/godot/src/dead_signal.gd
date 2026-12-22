extends RefCounted
## Review one selected Archive note or one user-pasted source snapshot, offline.

const LocalReport = preload("res://src/local_report.gd")

const NOTE_LIMIT := 32768
const LONG_LINE_LIMIT := 100
const PATH_LIMIT := 160
const METRICS := ["line_count", "headings", "todos", "fixmes", "long_lines", "assignment_lines"]
## Four fixed text patterns a defender would want to read around. Each is matched one line at a
## time and the report keeps line numbers only. A match is a place to read, not a finding.
const CHECK_SET := "dead-signal-defensive-v1"
const CHECK_LINE_CAP := 64
const CHECKS := ["credential_like", "runs_commands", "plain_http", "tls_off"]
const CHECK_NAMES := {
	"credential_like": "A secret-like name given a quoted value",
	"runs_commands": "Runs a command or evaluates text as code",
	"plain_http": "Address that starts with http:// (not this computer)",
	"tls_off": "Turns off certificate checking",
}

var _profile: RefCounted
var _todo := RegEx.create_from_string("(?i)\\bTODO\\b")
var _fixme := RegEx.create_from_string("(?i)\\bFIXME\\b")
var _heading := RegEx.create_from_string("^#{1,6}[ \\t]+\\S")
var _assignment := RegEx.create_from_string("^(?:export[ \\t]+)?[A-Za-z_][A-Za-z0-9_]*[ \\t]*=.*$")
var _rules := {
	"credential_like": RegEx.create_from_string("(?i)(?:password|passwd|secret|token|api_?key|private_?key)[A-Za-z0-9_]*[\"']?(?:[ \\t]*:[ \\t]*[A-Za-z_][A-Za-z0-9_.]*)?[ \\t]*(?::=|=|:)[ \\t]*[\"'][^\"'\\r\\n]{4,}[\"']"),
	"runs_commands": RegEx.create_from_string("(?<![.\\w])(?:eval|exec|execSync|execFile|system|popen|spawn|spawnSync)[ \\t]*\\(|\\bos\\.(?:system|popen|exec[a-z]*|spawn[a-z]*)[ \\t]*\\(|\\bOS\\.(?:execute|execute_with_pipe|create_process|shell_open)[ \\t]*\\(|\\bsubprocess\\.|\\bchild_process\\b|\\bnew[ \\t]+Function[ \\t]*\\(|shell[ \\t]*=[ \\t]*True"),
	"plain_http": RegEx.create_from_string("(?i)\\bhttp://(?!localhost\\b|127\\.0\\.0\\.1\\b|\\[::1\\]|0\\.0\\.0\\.0\\b|www\\.w3\\.org/)"),
	"tls_off": RegEx.create_from_string("(?i)verify[ \\t]*=[ \\t]*False|rejectUnauthorized[ \\t]*:[ \\t]*false|NODE_TLS_REJECT_UNAUTHORIZED|InsecureSkipVerify|CERT_NONE|_create_unverified_context|TLSOptions\\.client_unsafe|check_hostname[ \\t]*=[ \\t]*False|--insecure\\b"),
}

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
	report.check_set = CHECK_SET
	report.checks = _check(body)
	return _save_report(report)

## Line numbers only, counted the way _count counts lines. No matched text leaves this function.
func _check(body: String) -> Dictionary:
	var found := {}
	for id: String in CHECKS: found[id] = {"count":0, "lines":[]}
	var number := 0
	for raw: String in body.split("\n"):
		var line := raw.trim_suffix("\r")
		number += 1
		for id: String in CHECKS:
			if _rules[id].search(line) == null: continue
			found[id].count += 1
			if found[id].lines.size() < CHECK_LINE_CAP: found[id].lines.append(number)
	return found

## Save only the report the user just reviewed, beside this local profile. Each export gets a
## new directory; no path supplied by the user or the report is used.
func save_report(reviewed: String) -> Dictionary:
	var current := latest()
	if not current.has("source_label") or JSON.stringify(current,"  ") != reviewed:
		return _failure("The report changed. Preview it again.")
	return LocalReport.save(_profile,"dead-signal-report-","source-review.json",reviewed)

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
	if stored.has("check_set") or stored.has("checks"):
		var name: Variant = stored.get("check_set")
		var checks: Variant = stored.get("checks")
		if not report.has("source_label") or not name is String or name != CHECK_SET: return {}
		if not checks is Dictionary or checks.size() != CHECKS.size(): return {}
		var rebuilt := {}
		for id: String in CHECKS:
			var entry: Variant = checks.get(id)
			if not entry is Dictionary or entry.size() != 2: return {}
			var count := _whole(entry.get("count"),0,report.line_count)
			var lines: Variant = entry.get("lines")
			if count < 0 or not lines is Array or lines.size() != mini(count,CHECK_LINE_CAP): return {}
			var numbers := []
			var last := 0
			for value: Variant in lines:
				last = _whole(value,last + 1,report.line_count)
				if last < 0: return {}
				numbers.append(last)
			rebuilt[id] = {"count":count, "lines":numbers}
		report.check_set = CHECK_SET
		report.checks = rebuilt
	return report

## A whole number between low and high, or -1. JSON hands every number back as a float.
func _whole(value: Variant, low: int, high: int) -> int:
	if not (value is int or value is float) or not is_finite(float(value)): return -1
	if floor(float(value)) != value or value < low or value > high: return -1
	return int(value)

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
