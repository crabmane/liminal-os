extends RefCounted
## Counts what is in one exported capture of Claude Code or Codex: how many records of each known kind,
## how many ended well, and the times of the first and the last. A port of Electron's src/core/session-import.js.
## It reads one chosen file, keeps nothing, and gives back numbers, kinds and times only: never a prompt,
## an answer, a name, a path or an id from the file. Neither program is started.

const Exact = preload("res://src/exact_text.gd")
const FORMATS := {
	"claude": {"format":"claude-stream-jsonl", "label":"Claude Code", "types":["system","assistant","user","result","stream_event"]},
	"codex": {"format":"codex-exec-jsonl", "label":"Codex",
		"types":["thread.started","turn.started","turn.completed","turn.failed","item.started","item.updated","item.completed","error"]},
}
const MAX_BYTES := 1048576
const MAX_LINE := 131072
const MAX_RECORDS := 5000
const DAYS := [31,28,31,30,31,30,31,31,30,31,30,31]

static func read(path: String, tool: String) -> Dictionary:
	if not path.is_absolute_path() or path.contains("://") or path.get_extension().to_lower() != "jsonl": return _no("Choose one local .jsonl file.")
	if Exact.is_link(path): return _no("This is a link to another file. Choose the file itself.")
	var file := FileAccess.open(path,FileAccess.READ)
	if file == null: return _no("This file could not be opened.")
	if file.get_length() > MAX_BYTES: return _no("The transcript exceeds the 1 MiB limit.")
	var bytes := file.get_buffer(MAX_BYTES + 1)
	if bytes.size() > MAX_BYTES: return _no("The transcript exceeds the 1 MiB limit.")
	return count(bytes,tool)

## The counts, or why there are none. What is wrong is told with its line number and none of its text.
static func count(bytes: PackedByteArray, tool: String) -> Dictionary:
	if not FORMATS.has(tool): return _no("Choose Claude Code or Codex.")
	var format: Dictionary = FORMATS[tool]
	var events := {}
	var found := {"format":format.format, "events":events, "unknownEvents":0, "totalEvents":0, "timestampCount":0}
	if tool == "claude": found.merge({"successfulResults":0, "errorResults":0})
	var first := ""
	var last := ""
	var marked := false
	var at := 0
	var number := 0
	while at < bytes.size():
		var end := bytes.find(10,at)
		if end < 0: end = bytes.size()
		number += 1
		if number > MAX_RECORDS or end - at > MAX_LINE: return _no("The transcript exceeds the line or record limit.")
		var raw := bytes.slice(at,end)
		at = end + 1
		# The mark that some editors put before UTF-8 text is not part of it.
		if raw.size() >= 3 and raw[0] == 0xEF and raw[1] == 0xBB and raw[2] == 0xBF: raw = raw.slice(3)
		if raw.is_empty(): continue
		if 0 in raw: return _no("Invalid JSONL record on line %d." % number)
		var line := raw.get_string_from_utf8()
		if line.to_utf8_buffer() != raw: return _no("The transcript is not UTF-8 on line %d." % number)
		line = line.strip_edges()
		if line.is_empty(): continue
		var parser := JSON.new()
		if parser.parse(line) != OK: return _no("Invalid JSONL record on line %d." % number)
		var entry: Variant = parser.data
		if not entry is Dictionary or not entry.get("type") is String: return _no("Expected a typed JSONL event on line %d." % number)
		found.totalEvents += 1
		if entry.type not in format.types:
			found.unknownEvents += 1
			continue
		if tool == "claude" and entry.get("session_id") is String and not entry.session_id.is_empty():
			var subtype: Variant = entry.get("subtype")
			if entry.type == "system" and subtype is String and subtype == "init": marked = true
			elif entry.type == "result" and entry.get("is_error") is bool:
				marked = true
				if entry.is_error: found.errorResults += 1
				elif subtype is String and subtype == "success": found.successfulResults += 1
		events[entry.type] = int(events.get(entry.type,0)) + 1
		var time := _time(entry.get("timestamp"))
		if time.is_empty(): continue
		found.timestampCount += 1
		# Written alike, times sort as text.
		if first.is_empty() or time < first: first = time
		if time > last: last = time
	if events.is_empty() or (tool == "claude" and not marked):
		return _no("No supported %s events found. Choose a %s JSONL stdout capture." % [format.label,format.label])
	found.merge({"firstTimestamp":null if first.is_empty() else first, "lastTimestamp":null if last.is_empty() else last})
	return found

## A UTC time written out to the millisecond, or nothing when it is none.
static func _time(value: Variant) -> String:
	if not value is String: return ""
	var parts := RegEx.create_from_string("\\A(([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2}))(?:\\.([0-9]{1,3}))?Z\\z").search(value)
	if parts == null: return ""
	var year := parts.get_string(2).to_int()
	var month := parts.get_string(3).to_int()
	var day := parts.get_string(4).to_int()
	if month < 1 or month > 12 or parts.get_string(5).to_int() > 23 or parts.get_string(6).to_int() > 59 or parts.get_string(7).to_int() > 59: return ""
	var leap := month == 2 and year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)
	if day < 1 or day > int(DAYS[month - 1]) + int(leap): return ""
	return parts.get_string(1) + "." + parts.get_string(8).rpad(3,"0") + "Z"

static func _no(message: String) -> Dictionary: return {"error":message}
