extends RefCounted
## Strict schema for a single identity-bound, read-only Electron crew observer.
## Do not accept another agent's counts or fall back to the aggregate observer.
const Snapshot = preload("res://core_snapshot.gd")
const Traveler = preload("res://traveler.gd")
const REFUSED := "Unsupported or mismatched crew report. No task counts inferred."

static func parse(bytes: PackedByteArray, expected: String) -> Dictionary:
	if bytes.size() > Snapshot.LIMIT or not Traveler.allows_id(expected): return {"error":REFUSED}
	var text := bytes.get_string_from_utf8()
	if text.to_utf8_buffer() != bytes: return {"error":REFUSED}
	# Godot accepts some nonstandard JSON. Use a flat, bounded lexical grammar
	# before semantic validation so trailing commas, alternate numeric syntax
	# and duplicate fields cannot be normalized into an observation.
	var ws := "[ \t\r\n]*"
	var count := '"(?:queued|running|waiting|done|failed|cancelled|other)"' + ws + ":" + ws + "(?:0|[1-9][0-9]{0,9})"
	var tasks := "(?:null|\\{" + ws + count + "(?:" + ws + "," + ws + count + "){6}" + ws + "\\})"
	var field := '(?:"version"' + ws + ":" + ws + '1|"operation"' + ws + ":" + ws + '"crew_summary"|"edition"' + ws + ":" + ws + '"electron"|"agent_id"' + ws + ":" + ws + '"' + expected + '"|"available"' + ws + ":" + ws + '(?:true|false)|"tasks"' + ws + ":" + ws + tasks + ")"
	var grammar := RegEx.create_from_string("\\A" + ws + "\\{" + ws + field + "(?:" + ws + "," + ws + field + "){5}" + ws + "\\}" + ws + "\\z")
	if grammar.search(text) == null: return {"error":REFUSED}
	var parser := JSON.new()
	if parser.parse(text) != OK: return {"error":REFUSED}
	var data: Variant = parser.data
	if not data is Dictionary or not Snapshot._only(data,["version","operation","edition","agent_id","available","tasks"]):
		return {"error":REFUSED}
	if not data.agent_id is String or data.agent_id != expected or not data.operation is String or data.operation != "crew_summary" or not data.edition is String or data.edition != "electron" or not data.available is bool:
		return {"error":REFUSED}
	# Reuse the existing typed numeric-count validation; never infer zero from an unavailable report.
	var checked := Snapshot.validate({"version":data.version,"operation":"core_summary","edition":"electron",
		"available":data.available,"dispatch_paused":false if data.available else null,"tasks":data.tasks})
	if checked.has("error"): return {"error":REFUSED}
	return data.duplicate(true)

static func describe(report: Dictionary) -> String:
	if not report.available: return "The selected identity is unavailable in the source. No counts inferred."
	var t: Dictionary = report.tasks
	return "Electron • retrieved %s (manual refresh)\nQueued %d · Running %d · Waiting %d\nDone %d · Failed %d · Cancelled %d · Other %d" % [Time.get_datetime_string_from_system(false,true),t.queued,t.running,t.waiting,t.done,t.failed,t.cancelled,t.other]
