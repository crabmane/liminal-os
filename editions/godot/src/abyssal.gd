extends RefCounted
## Local citation snapshot receipts. Revision status is not source or claim verification.

const Exact = preload("res://src/exact_text.gd")
const LocalReport = preload("res://src/local_report.gd")
const NOTE_LIMIT := 32768
const TITLE_LIMIT := 240
const CLAIM_LIMIT := 2000
const MAX_CITATIONS := 64
const MATCH_LIMIT := 10
const CLAIM_TYPES := ["unknown", "inferred", "confirmed_in_source"]
const MAX_ID := 2147483646
const UNREADABLE := "The saved ABYSSAL citations use a format this build cannot read. None of them is listed, and nothing will be saved over them."

var _profile: RefCounted

func _init(profile: RefCounted) -> void:
	_profile = profile

## True for saved citations this build cannot read whole. No citations yet is readable.
func unreadable() -> bool:
	return _snapshot().is_empty()

func preview_import(title: String, body: String) -> Dictionary:
	var name := title.strip_edges()
	if not _valid_text(name, TITLE_LIMIT) or name.contains("\n") or name.contains("\r"):
		return _failure("Enter a single-line source title within 240 bytes.")
	if not _valid_text(body, NOTE_LIMIT) or body.strip_edges().is_empty():
		return _failure("Paste nonempty plain text within 32 KiB.")
	var notes: Variant = _profile.state.get("notes")
	if not notes is Dictionary or notes.has(name):
		return _failure("Choose a new Archive title. Existing notes are not overwritten.")
	return {"ok":true, "note":name, "body":body,
		"fingerprint":JSON.stringify(["abyssal-import-v1", name, body]).sha256_text()}

func save_import(title: String, body: String, fingerprint: String) -> Dictionary:
	var scope := preview_import(title, body)
	if not scope.ok: return scope
	if scope.fingerprint != fingerprint:
		return _failure("The source changed. Review the text again.")
	var updated: Dictionary = _profile.state.notes.duplicate()
	updated[scope.note] = scope.body
	if _profile.set_value("notes", "", updated) != OK:
		return _failure("Could not save the source.")
	return {"ok":true}

func find_evidence(note_title: String, fragment: String) -> Dictionary:
	var needle := fragment.strip_edges()
	if not _valid_text(needle, 240) or needle.contains("\n") or needle.contains("\r"):
		return _failure("Enter one line of text within 240 bytes to find.")
	var body: Variant = _body(note_title)
	if not body is String: return _failure("Choose an existing Archive note within 32 KiB.")
	var rows := _lines_with(body, needle, MATCH_LIMIT + 1)
	return {"ok":true, "matches":rows.slice(0, MATCH_LIMIT), "more":rows.size() > MATCH_LIMIT}

# The same search over the parts of a file that is held and not saved. Nothing is written. Every part
# that holds the text is counted; only the first matching lines of the file are listed.
func find_in_parts(parts: Array, fragment: String) -> Dictionary:
	var needle := fragment.strip_edges()
	if not _valid_text(needle, 240) or needle.contains("\n") or needle.contains("\r"):
		return _failure("Enter one line of text within 240 bytes to find.")
	var rows: Array[Dictionary] = []
	var counts := {}
	for index: int in parts.size():
		var found := _lines_with(parts[index].text, needle)
		if found.is_empty(): continue
		counts[index] = found.size()
		for row: Dictionary in found.slice(0, MATCH_LIMIT - rows.size()):
			rows.append({"part":index, "line":row.line, "file_line":parts[index].first_line + row.line - 1, "excerpt":str(row.excerpt).trim_suffix("\r")})
	return {"ok":true, "needle":needle, "matches":rows, "counts":counts}

func _lines_with(body: String, needle: String, limit := 0) -> Array[Dictionary]:
	var rows: Array[Dictionary] = []
	if body.findn(needle) < 0: return rows
	var line_number := 0
	for line: String in body.split("\n"):
		line_number += 1
		var offset := line.findn(needle)
		if offset < 0: continue
		var start := maxi(0, offset - 60)
		rows.append({"line":line_number, "excerpt":line.substr(start, offset - start + needle.length() + 60)})
		if rows.size() == limit: break
	return rows

func preview(note_title: String, claim: String, assessment: String = "unknown", line: int = 0) -> Dictionary:
	var body: Variant = _body(note_title)
	if not body is String:
		return _failure("Choose an existing Archive note within 32 KiB.")
	var cleaned := claim.strip_edges()
	if cleaned.is_empty() or cleaned.to_utf8_buffer().size() > CLAIM_LIMIT:
		return _failure("Enter a claim between 1 and 2,000 bytes.")
	if assessment not in CLAIM_TYPES or line < 0 or line > NOTE_LIMIT + 1:
		return _failure("Choose an assessment and a valid source line.")
	var excerpt := ""
	if line > 0:
		var lines: PackedStringArray = body.split("\n")
		if line > lines.size() or lines[line - 1].strip_edges().is_empty():
			return _failure("Choose an existing nonempty source line.")
		excerpt = lines[line - 1]
	if assessment == "inferred" and line == 0:
		return _failure("An inference needs a supporting line number.")
	if assessment == "confirmed_in_source" and (line == 0 or not excerpt.contains(cleaned)):
		return _failure("Confirmed in source requires the claim to be an exact quote on that line.")
	return {"ok":true, "note":note_title, "claim":cleaned, "assessment":assessment, "line":line,
		"excerpt":excerpt, "fingerprint":JSON.stringify(["abyssal-citation-approval-v2",
			_digest(note_title, body), cleaned, assessment, line]).sha256_text()}

func save_citation(note_title: String, claim: String, fingerprint: String,
		assessment: String = "unknown", line: int = 0) -> Dictionary:
	var approval := preview(note_title, claim, assessment, line)
	if not approval.ok: return approval
	if fingerprint != approval.fingerprint:
		return _failure("The source or claim changed. Review a fresh preview.")
	var state := _snapshot()
	if state.is_empty(): return _failure("Citation storage could not be read.")
	if state.rows.size() >= MAX_CITATIONS or state.next_id > MAX_ID:
		return _failure("Citation storage limit reached.")
	var id: int = state.next_id
	state.next_id += 1
	state.rows.append({"id":id, "note":note_title, "claim":approval.claim,
		"assessment":assessment, "line":line, "digest":_digest(note_title, _body(note_title)), "utc":Time.get_datetime_string_from_system(true) + "Z"})
	if _profile.set_value("abyssal", "", state) != OK:
		return _failure("Could not save the citation.")
	return {"ok":true, "id":id}

func citations() -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	var state := _snapshot()
	if state.is_empty(): return result
	for row: Dictionary in state.rows:
		var note_exists := _note(row.note) is String
		var body: Variant = _body(row.note)
		var status := "missing"
		if note_exists:
			status = "current" if body is String and _digest(row.note, body) == row.digest else "changed"
		var recorded := str(row.get("assessment", "unknown"))
		result.append({"id":int(row.id), "note":row.note, "claim":row.claim, "utc":row.utc,
			"status":status, "reviewed_assessment":recorded,
			"assessment":recorded if status == "current" else "unknown",
			"source_line":int(row.get("line", 0)), "source_revision_sha256":row.digest})
	return result

## Save only the report the user just reviewed, beside this local profile. Each
## export gets a new directory; no path supplied by the user or report is used.
func save_report(reviewed: String) -> Dictionary:
	if _profile.read_only or not _profile.load_error.is_empty():
		return _failure("Only the writer of a readable profile can save a report.")
	var current := report()
	if unreadable() or Exact.json(current,"  ") != reviewed:
		return _failure("Citations changed. Review a fresh report.")
	return LocalReport.save(_profile,"abyssal-report-","citation-report.json",reviewed)

func report() -> Dictionary:
	var grouped := {"confirmed_in_source":[], "inferred":[], "unknown":[]}
	for row: Dictionary in citations():
		grouped[row.assessment].append(row)
	return {"version":2, "verification":"Confirmed in source means the exact words appeared on the reviewed line, not that the claim is true. Inferred means a user interpretation. Changed and missing sources are reported as unknown.", "claims":grouped}

func remove_citation(id: int) -> Dictionary:
	var state := _snapshot()
	if state.is_empty(): return _failure("Citation storage could not be read.")
	for i in range(state.rows.size()):
		if int(state.rows[i].id) == id:
			state.rows.remove_at(i)
			if _profile.set_value("abyssal", "", state) != OK:
				return _failure("Could not remove the citation.")
			return {"ok":true}
	return _failure("Citation not found.")

func _snapshot() -> Dictionary:
	var stored: Variant = _profile.state.get("abyssal")
	if not stored is Dictionary: return {}
	if stored.is_empty(): return {"rows":[], "next_id":1}
	for key: Variant in stored:
		if key not in ["next_id", "rows"]: return {}
	var next_id: Variant = stored.get("next_id")
	var rows: Variant = stored.get("rows")
	if not _valid_id(next_id, MAX_ID + 1) or not rows is Array or rows.size() > MAX_CITATIONS: return {}
	var last := 0
	for row: Variant in rows:
		if not row is Dictionary or not _valid_id(row.get("id"), int(next_id) - 1): return {}
		var id := int(row.id)
		if id <= last: return {}
		last = id
		if not _valid_text(row.get("note"), TITLE_LIMIT) or not _valid_text(row.get("claim"), CLAIM_LIMIT): return {}
		var assessment: Variant = row.get("assessment", "unknown")
		var line: Variant = row.get("line", 0)
		if assessment not in CLAIM_TYPES: return {}
		if not (line is int or line is float) or line < 0 or line > NOTE_LIMIT + 1 or floor(float(line)) != line: return {}
		if assessment != "unknown" and line == 0: return {}
		var digest: Variant = row.get("digest")
		var utc: Variant = row.get("utc")
		if not digest is String or digest.length() != 64 or not digest.is_valid_hex_number(): return {}
		if not utc is String or utc.length() != 20 or not utc.ends_with("Z"): return {}
	return {"next_id":int(next_id), "rows":rows.duplicate(true)}

func _note(title: String) -> Variant:
	if not _valid_text(title, TITLE_LIMIT): return null
	var notes: Variant = _profile.state.get("notes", {})
	return notes.get(title) if notes is Dictionary else null

func _body(title: String) -> Variant:
	var note: Variant = _note(title)
	if not note is String or note.length() > NOTE_LIMIT or note.to_utf8_buffer().size() > NOTE_LIMIT:
		return null
	return note

func _digest(title: String, body: String) -> String:
	return JSON.stringify(["abyssal-archive-revision-v1", title, body]).sha256_text()

func _valid_text(value: Variant, limit: int) -> bool:
	return value is String and not value.is_empty() and value.length() <= limit and value.to_utf8_buffer().size() <= limit

func _valid_id(value: Variant, limit: int) -> bool:
	return (value is int or value is float) and value >= 1 and value <= limit and floor(float(value)) == value

func _failure(message: String) -> Dictionary:
	return {"ok":false, "error":message}
