extends RefCounted
## Read-only, explicit JSON handoff from the existing LIMINAL CORE summary/trace
## contracts. No credentials, network, task execution, persistence or profile access.
const LIMIT := 4096
const STATES := ["queued","running","waiting","done","failed","cancelled","other"]
const REFUSED := "Not a supported LIMINAL CORE report (version 1)."

static func read_file(path: String) -> Dictionary:
	if not path.is_absolute_path() or path.contains("://") or path.get_file().begins_with(".") or path.get_extension().to_lower() != "json":
		return {"error":"Choose a non-hidden local JSON report."}
	var parent := DirAccess.open(path.get_base_dir())
	if parent == null or parent.is_link(path.get_file()) or not parent.file_exists(path.get_file()):
		return {"error":"Choose the report itself, not a link or folder."}
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null: return {"error":"Could not open report."}
	if file.get_length() > LIMIT: return {"error":"Report exceeds 4 KiB."}
	var bytes := file.get_buffer(LIMIT + 1)
	file.close()
	if bytes.size() > LIMIT: return {"error":"Report exceeds 4 KiB."}
	return from_bytes(bytes)

static func from_bytes(bytes: PackedByteArray) -> Dictionary:
	if bytes.size() > LIMIT: return {"error":"Report exceeds 4 KiB."}
	var content := bytes.get_string_from_utf8()
	if content.to_utf8_buffer() != bytes: return {"error":REFUSED}
	var parser := JSON.new()
	if parser.parse(content) != OK: return {"error":REFUSED}
	return validate(parser.data)

static func validate(data: Variant) -> Dictionary:
	if not data is Dictionary or not data.get("version") is float and not data.get("version") is int:
		return {"error":REFUSED}
	if data.version != 1 or data.get("edition") not in ["electron","godot"] or not data.get("available") is bool:
		return {"error":REFUSED}
	var operation: Variant = data.get("operation")
	if operation == "core_summary":
		if not _only(data,["version","operation","edition","available","dispatch_paused","tasks"]): return {"error":REFUSED}
		if not data.available:
			if data.dispatch_paused != null or data.tasks != null: return {"error":REFUSED}
			return data.duplicate(true)
		if not data.dispatch_paused is bool or not data.tasks is Dictionary or not _only(data.tasks,STATES): return {"error":REFUSED}
		for state: String in STATES:
			var count: Variant = data.tasks[state]
			if not (count is float or count is int) or not is_finite(float(count)) or count < 0 or count > 1000000000 or floor(float(count)) != float(count):
				return {"error":REFUSED}
		return data.duplicate(true)
	if operation == "task_trace":
		if not _only(data,["version","operation","edition","available","state","recent"]) or not data.recent is Array or data.recent.size() > 16:
			return {"error":REFUSED}
		if not data.available:
			if data.state != null or not data.recent.is_empty(): return {"error":REFUSED}
		elif not data.state is String or data.state not in STATES: return {"error":REFUSED}
		for state: Variant in data.recent:
			if not state is String or state not in STATES: return {"error":REFUSED}
		return data.duplicate(true)
	return {"error":REFUSED}

static func _only(row: Dictionary, keys: Array) -> bool:
	return row.size() == keys.size() and row.has_all(keys)

static func describe(report: Dictionary, observed: String = "") -> String:
	var source := "Electron" if report.edition == "electron" else "Godot 2D"
	var head := "%s • imported snapshot (not live)" % source if observed.is_empty() else "%s • retrieved at %s (manual refresh)" % [source,observed]
	if not report.available: return head + "\nSource reported unavailable. No counts or states inferred."
	if report.operation == "core_summary":
		var tasks: Dictionary = report.tasks
		return head + ("\nDispatch was paused." if report.dispatch_paused else "\nDispatch was not paused.") + "\nQueued %d · Running %d · Waiting %d\nDone %d · Failed %d · Cancelled %d · Other %d" % [tasks.queued,tasks.running,tasks.waiting,tasks.done,tasks.failed,tasks.cancelled,tasks.other]
	var history := " → ".join(PackedStringArray(report.recent)) if not report.recent.is_empty() else "No recorded transitions."
	return head + "\nTask state at capture: " + report.state + "\nRecent: " + history
