extends RefCounted
## Local citation snapshot receipts. Revision status is not source or claim verification.

const NOTE_LIMIT := 32768
const TITLE_LIMIT := 240
const CLAIM_LIMIT := 2000
const MAX_CITATIONS := 64
const MAX_ID := 2147483646

var _profile: RefCounted

func _init(profile: RefCounted) -> void:
	_profile = profile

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
	var rows: Array[Dictionary] = []
	var line_number := 0
	for line: String in body.split("\n"):
		line_number += 1
		var offset := line.findn(needle)
		if offset < 0: continue
		var start := maxi(0, offset - 60)
		rows.append({"line":line_number, "excerpt":line.substr(start, offset - start + needle.length() + 60)})
		if rows.size() == 10: break
	return {"ok":true, "matches":rows}

func preview(note_title: String, claim: String) -> Dictionary:
	var body: Variant = _body(note_title)
	if not body is String:
		return _failure("Choose an existing Archive note within 32 KiB.")
	var cleaned := claim.strip_edges()
	if cleaned.is_empty() or cleaned.to_utf8_buffer().size() > CLAIM_LIMIT:
		return _failure("Enter a claim between 1 and 2,000 bytes.")
	return {"ok":true, "note":note_title, "claim":cleaned,
		"fingerprint":JSON.stringify(["abyssal-citation-approval-v1", _digest(note_title, body), cleaned]).sha256_text(),
		"scope":"Save your claim, the selected Archive note title, a local revision fingerprint, and UTC time. The note stays unchanged. This does not verify your claim."}

func save_citation(note_title: String, claim: String, fingerprint: String) -> Dictionary:
	var approval := preview(note_title, claim)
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
		"digest":_digest(note_title, _body(note_title)), "utc":Time.get_datetime_string_from_system(true) + "Z"})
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
		result.append({"id":int(row.id), "note":row.note, "claim":row.claim, "utc":row.utc, "status":status})
	return result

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
