extends RefCounted
## Canonical manually pasted, counts-only history. No runtime, timers, URL,
## clipboard, network, project identity, individual record or profile access.
const BYTE_LIMIT := 256
const MAX_COUNT := 100
const MAX_TIMER_MS := 86400000
const PATTERN := "\\A\\{\"format\":\"liminal-time-tracker-history/1\",\"edition\":\"electron\",\"scope\":\"selected-world-history\",\"counts\":\\{\"total\":(0|[1-9][0-9]{0,2}),\"stopped\":(0|[1-9][0-9]{0,2}),\"interrupted\":(0|[1-9][0-9]{0,2})\\},\"recordedWallMs\":(0|[1-9][0-9]{0,9})\\}\\z"

static func review(source: String) -> Dictionary:
	if source.is_empty() or source.length() > BYTE_LIMIT or source.to_utf8_buffer().size() > BYTE_LIMIT: return _failure()
	var rule := RegEx.create_from_string(PATTERN)
	var match_row := rule.search(source)
	if match_row == null: return _failure()
	var total := match_row.get_string(1).to_int()
	var stopped := match_row.get_string(2).to_int()
	var interrupted := match_row.get_string(3).to_int()
	var elapsed := match_row.get_string(4).to_int()
	if total > MAX_COUNT or total != stopped + interrupted or elapsed > stopped * MAX_TIMER_MS: return _failure()
	return {"ok":true,"digest":source.sha256_text(),"bytes":source.to_utf8_buffer().size(),"total":total,"stopped":stopped,"interrupted":interrupted,"recordedWallMs":elapsed}

## Integer math, derived only from the existing validated report. Hours do not wrap.
@warning_ignore("integer_division")
static func _readable(ms: int) -> String:
	return "%d:%02d:%02d.%03d" % [ms / 3600000,(ms / 60000)%60,(ms / 1000)%60,ms%1000]

@warning_ignore("integer_division")
static func duration_summary(r: Dictionary) -> String:
	if r.stopped == 0:
		return "No stopped durations recorded; aggregate unavailable.\nAverage per stopped record: unavailable."
	var elapsed: int = r.recordedWallMs
	var average: int = elapsed / int(r.stopped)
	return "Aggregate recorded wall-clock duration: %d ms (%s)\nAverage per stopped record (rounded down to whole ms): %d ms (%s)" % [elapsed,_readable(elapsed),average,_readable(average)]

static func format_review(r: Dictionary) -> String:
	return "Manually supplied, unverified historical Time Tracker counts — NOT live or authenticated.\nScope as supplied: selected Electron world history.\nSHA-256 of entered text: %s\nUTF-8 bytes: %d\nCompleted history records: %d\nStopped with recorded duration: %d\nInterrupted (duration unknown): %d\n%s\nInterrupted records are excluded from the average. Active timers excluded. Aggregate device wall-clock time is not attendance, billable labor, agent activity or productivity." % [
		r.digest,r.bytes,r.total,r.stopped,r.interrupted,duration_summary(r)]

static func _failure() -> Dictionary:
	return {"ok":false,"error":"Invalid canonical Time Tracker history counts."}
