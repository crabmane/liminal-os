extends RefCounted
## Review one selected Archive note, or one or several snapshots the person chose, offline.
## A report holds counts, line numbers, labels and hashes, never the reviewed text.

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

const LOCATED := ["headings", "todos", "fixmes", "long_lines", "assignment_lines"]
const LINES_KEPT := 40
const SET_LIMIT := 8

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
		"scope":"One Archive note. Count Markdown heading lines, TODO/FIXME markers, lines over 100 characters, and assignment-like lines. Save the counts, their line numbers and UTC time only."}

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

## Several snapshots, each looked at and gathered by the person, approved together.
func preview_set(files: Array) -> Dictionary:
	if files.is_empty() or files.size() > SET_LIMIT: return _failure("Gather one to %d files." % SET_LIMIT)
	var seen := {}
	var parts := ["dead-signal-set-v1"]
	for file: Dictionary in files:
		var reviewed := preview_source(file.label,file.body)
		if not reviewed.ok: return reviewed
		if seen.has(reviewed.label): return _failure("Two files have the label %s. Give each its own." % reviewed.label)
		seen[reviewed.label] = true
		parts.append([reviewed.label,reviewed.sha256])
	return {"ok":true, "fingerprint":JSON.stringify(parts).sha256_text()}

func run_set(files: Array, fingerprint: String) -> Dictionary:
	var reviewed := preview_set(files)
	if not reviewed.ok: return reviewed
	if fingerprint.is_empty() or fingerprint != reviewed.fingerprint:
		return _failure("The gathered files changed. Review the set again.")
	var report := {"utc":Time.get_datetime_string_from_system(true) + "Z", "files":[]}
	for key: String in METRICS: report[key] = 0
	for file: Dictionary in files:
		var counted := _count(file.body)
		counted.erase("utc")
		counted.source_label = file.label
		counted.source_sha256 = str(file.body).sha256_text()
		counted.check_set = CHECK_SET
		counted.checks = _check(file.body)
		for key: String in METRICS: report[key] += counted[key]
		report.files.append(counted)
	return _save_report(report)

func _count(body: String) -> Dictionary:
	var report := {"line_count":0, "headings":0, "todos":0, "fixmes":0, "long_lines":0,
		"assignment_lines":0, "utc":Time.get_datetime_string_from_system(true) + "Z"}
	var lines := {}
	for key: String in LOCATED: lines[key] = []
	if not body.is_empty():
		for raw: String in body.split("\n"):
			var line := raw.trim_suffix("\r")
			var trimmed := line.strip_edges()
			report.line_count += 1
			var found := {"todos":_todo.search_all(line).size(), "fixmes":_fixme.search_all(line).size(),
				"headings":int(_heading.search(trimmed) != null), "long_lines":int(line.length() > LONG_LINE_LIMIT),
				"assignment_lines":int(_assignment.search(trimmed) != null)}
			for key: String in LOCATED:
				report[key] += found[key]
				if found[key] > 0 and lines[key].size() < LINES_KEPT: lines[key].append(report.line_count)
	report.lines = lines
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
	if not stored.has("files"):
		var counted := _restore_counts(stored,["utc","check_set","checks"])
		if counted.is_empty(): return {}
		report.merge(counted)
		return report
	var files: Variant = stored.files
	if not files is Array or files.is_empty() or files.size() > SET_LIMIT: return {}
	if stored.size() != METRICS.size() + 2: return {}
	var totals := {}
	for key: String in METRICS: totals[key] = 0
	var seen := {}
	var checked := -1
	report.files = []
	for item: Variant in files:
		if not item is Dictionary: return {}
		var counted := _restore_counts(item,["check_set","checks"])
		if not counted.has("source_label") or not counted.has("lines") or seen.has(counted.source_label): return {}
		# A set this build writes has the four pattern checks on every file. A set written
		# before sets were checked has them on none. No build writes anything between.
		if checked == -1: checked = int(counted.has("checks"))
		elif checked != int(counted.has("checks")): return {}
		seen[counted.source_label] = true
		for key: String in METRICS: totals[key] += counted[key]
		report.files.append(counted)
	for key: String in METRICS:
		if stored.get(key) is not int and stored.get(key) is not float or stored[key] != totals[key]: return {}
		report[key] = totals[key]
	return report

## A saved report that latest() refuses. The next review replaces it, as it replaces any report.
func unreadable() -> bool:
	return _profile.state.get("dead_signal", {}) != {} and latest().is_empty()

# One text's counts, with its label and hash if it had them, and the lines if this report is
# new enough to say where. Empty when any part of it is not as this build writes it, or is
# something this build does not know.
func _restore_counts(stored: Dictionary, besides: Array = []) -> Dictionary:
	for key: Variant in stored:
		if key not in METRICS and key not in ["lines","source_label","source_sha256"] and key not in besides: return {}
	var report := {}
	for key: String in METRICS:
		var value: Variant = stored.get(key)
		if not (value is int or value is float): return {}
		if not is_finite(float(value)) or value < 0 or value > NOTE_LIMIT + 1 or floor(float(value)) != value:
			return {}
		report[key] = int(value)
	for key: String in ["headings", "long_lines", "assignment_lines"]:
		if report[key] > report.line_count: return {}
	if stored.has("lines"):
		var lines: Variant = stored.lines
		if not lines is Dictionary or lines.size() != LOCATED.size(): return {}
		report.lines = {}
		for key: String in LOCATED:
			var places: Variant = _restore_lines(lines.get(key),report[key],report.line_count)
			if places == null: return {}
			# One line can hold several TODOs, so those may be fewer. The others are one to a line.
			if places.size() != mini(report[key],LINES_KEPT) and (key not in ["todos","fixmes"] or places.is_empty()): return {}
			report.lines[key] = places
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

# Line numbers in order, each once, and no more of them than were counted. Null if not so.
func _restore_lines(raw: Variant, counted: int, line_count: int) -> Variant:
	if not raw is Array or raw.size() > mini(counted,LINES_KEPT): return null
	var places: Array[int] = []
	for value: Variant in raw:
		if not (value is int or value is float) or not is_finite(float(value)) or floor(float(value)) != value: return null
		if value < 1 or value > line_count or (not places.is_empty() and value <= places.back()): return null
		places.append(int(value))
	return places

## The texts a report covers, one or several; none for a note, which has no label or hash.
func covered(report: Dictionary) -> Array:
	if report.has("files"): return report.files
	return [report] if report.has("source_label") else []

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
