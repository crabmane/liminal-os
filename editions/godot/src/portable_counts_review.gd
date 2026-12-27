extends RefCounted
## Identical source in both Godot exports. No I/O or runtime authority.

const BYTE_LIMIT := 8192
const COUNT_LIMIT := 1000000
const SCHEMA := {
	"format":"liminal-organization-operations/1", "edition":"electron", "scope":"selected-original-world",
	"projects":{"total":0,"withUnfinishedTasks":0,"withPendingToolApprovals":0},
	"tasks":{"total":0,"queued":0,"running":0,"approval":0,"waiting":0,"done":0,"failed":0,"cancelled":0},
	"toolApprovals":{"total":0,"pending":0,"approved":0,"denied":0,"used":0,"void":0},
	"workflowApprovals":{"waitingSteps":0}
}

const WORKFORCE_SCHEMA := {
	"format":"liminal-workforce-counts/1", "edition":"electron", "scope":"selected-world-filtered",
	"filters":{"projectFiltered":0,"departmentFiltered":0,"unassignedOnly":0,"employeeFiltered":0},
	"roster":0,
	"categories":{"unavailable":0,"active":0,"blocked":0,"queued":0,"idle":0,"no-scoped-work":0,"unknown":0},
	"tasks":{"total":0,"queued":0,"running":0,"approval":0,"waiting":0,"done":0,"failed":0,"cancelled":0}
}
const WORKFORCE_BYTE_LIMIT := 1024
static func format_review(result: Dictionary) -> String:
	var report: Dictionary = result.report
	if report.format == WORKFORCE_SCHEMA.format:
		var f: Dictionary = report.filters
		var message := "Manually supplied, unverified historical workforce counts — NOT live or authenticated.\nScope as supplied: %s; %s; %s.\nSHA-256 of entered text: %s\nUTF-8 bytes: %d\nRoster entries: %d\nSchedule and actual available hours: unknown.\n" % [
			"one project" if f.projectFiltered else "all projects",
			"one current department" if f.departmentFiltered else ("unassigned department" if f.unassignedOnly else "all departments"),
			"one assigned employee" if f.employeeFiltered else "selected roster",result.digest,result.bytes,report.roster]
		message += "\nRECORDED WORKLOAD CATEGORIES\n"
		for key: String in WORKFORCE_SCHEMA.categories:
			message += "%s: %d\n" % [key,report.categories[key]]
		message += "\nRecorded running does not prove live activity; no scoped work does not imply global idleness.\n\nRECORDED TASK STATES\n"
		for key: String in WORKFORCE_SCHEMA.tasks:
			message += "%s: %d\n" % [key,report.tasks[key]]
		return message
	var message := "Manually supplied, unverified historical snapshot — NOT live or authenticated.\nScope: selected original Electron world (as supplied).\nSHA-256 of entered text: %s\nUTF-8 bytes: %d\n" % [result.digest, result.bytes]
	message += "\nPROJECTS\nTotal: %d\nWith unfinished tasks: %d\nWith pending tool approvals: %d\n" % [report.projects.total, report.projects.withUnfinishedTasks, report.projects.withPendingToolApprovals]
	message += "\nTASKS\n"
	for key: String in SCHEMA.tasks:
		message += "%s: %d\n" % [key, report.tasks[key]]
	message += "\nTOOL APPROVALS\n"
	for key: String in SCHEMA.toolApprovals:
		message += "%s: %d\n" % [key, report.toolApprovals[key]]
	message += "\nWORKFLOW APPROVALS\nWaiting steps: %d\n" % report.workflowApprovals.waitingSteps
	return message

static func review(source: String) -> Dictionary:
	var bytes := source.to_utf8_buffer().size()
	if bytes == 0 or bytes > BYTE_LIMIT: return _failure()
	# Only ASCII JSON tokens used by this closed data contract are valid.
	# Avoid Godot's permissive parser (duplicate keys, trailing commas, floats).
	var lex := RegEx.create_from_string("[ \\t\\r\\n]+|\\\"[A-Za-z0-9/\\-]+\\\"|[0-9]+|[{}:,]")
	var tokens: Array[String] = []
	var offset := 0
	for hit: RegExMatch in lex.search_all(source):
		if hit.get_start() != offset: return _failure()
		offset = hit.get_end()
		var token := hit.get_string()
		if token.strip_edges().is_empty(): continue
		tokens.append(token)
		if tokens.size() > 160: return _failure()
	if offset != source.length(): return _failure()
	var parsed := _parse_object(SCHEMA, tokens, 0)
	if not parsed.ok or parsed.next != tokens.size():
		if bytes > WORKFORCE_BYTE_LIMIT: return _failure()
		parsed = _parse_object(WORKFORCE_SCHEMA,tokens,0)
		if not parsed.ok or parsed.next != tokens.size(): return _failure()
		var workforce: Dictionary = parsed.value
		var f: Dictionary = workforce.filters
		var group: Dictionary = workforce.categories
		var t: Dictionary = workforce.tasks
		for count: int in f.values():
			if count > 1: return _failure()
		var sum := 0
		for count: int in group.values(): sum += count
		if workforce.roster > 500 or sum != workforce.roster: return _failure()
		if f.departmentFiltered and f.unassignedOnly: return _failure()
		if f.employeeFiltered and workforce.roster > 1: return _failure()
		if (f.projectFiltered and (group.idle != 0 or group.unknown != 0)) or (not f.projectFiltered and group["no-scoped-work"] != 0): return _failure()
		if group.active > t.running or group.blocked > t.approval+t.waiting or group.queued > t.queued: return _failure()
		if t.running > 0 and group.active+group.unavailable == 0: return _failure()
		if t.approval+t.waiting > 0 and group.blocked+group.active+group.unavailable == 0: return _failure()
		if t.queued > 0 and group.queued+group.blocked+group.active+group.unavailable == 0: return _failure()
		if t.total != t.queued+t.running+t.approval+t.waiting+t.done+t.failed+t.cancelled: return _failure()
		if workforce.roster == 0 and t.total != 0: return _failure()
		return {"ok":true,"digest":source.sha256_text(),"bytes":bytes,"report":workforce}
	var report: Dictionary = parsed.value
	var tasks: Dictionary = report.tasks
	var approvals: Dictionary = report.toolApprovals
	var projects: Dictionary = report.projects
	var unfinished: int = tasks.queued + tasks.running + tasks.approval + tasks.waiting
	if tasks.total != unfinished + tasks.done + tasks.failed + tasks.cancelled: return _failure()
	if approvals.total != approvals.pending + approvals.approved + approvals.denied + approvals.used + approvals.void: return _failure()
	if projects.withUnfinishedTasks > mini(projects.total, unfinished): return _failure()
	if projects.withPendingToolApprovals > mini(projects.total, approvals.pending): return _failure()
	if (projects.withUnfinishedTasks == 0) != (unfinished == 0): return _failure()
	if (projects.withPendingToolApprovals == 0) != (approvals.pending == 0): return _failure()
	if projects.total == 0 and (tasks.total != 0 or approvals.total != 0 or report.workflowApprovals.waitingSteps != 0): return _failure()
	if tasks.total == 0 and approvals.total != 0: return _failure()
	return {"ok":true,"digest":source.sha256_text(),"bytes":bytes,"report":report}

static func _token(tokens: Array[String], index: int) -> String:
	return tokens[index] if index < tokens.size() else ""

static func _parse_object(schema: Dictionary, tokens: Array[String], index: int) -> Dictionary:
	if _token(tokens, index) != "{": return _failure()
	index += 1
	var result := {}
	for _i in range(schema.size()):
		var raw := _token(tokens, index)
		if not raw.begins_with('"') or not raw.ends_with('"'): return _failure()
		var key := raw.substr(1, raw.length() - 2)
		if not schema.has(key) or result.has(key) or _token(tokens, index + 1) != ":": return _failure()
		index += 2
		var value: Variant = schema[key]
		if value is Dictionary:
			var nested := _parse_object(value, tokens, index)
			if not nested.ok: return _failure()
			result[key] = nested.value
			index = nested.next
		elif value is String:
			if _token(tokens, index) != '"' + value + '"': return _failure()
			result[key] = value
			index += 1
		else:
			var number := _token(tokens, index)
			if number.is_empty() or number.length() > 7 or (number.length() > 1 and number.begins_with("0")) or not number.is_valid_int(): return _failure()
			var count := number.to_int()
			if count < 0 or count > COUNT_LIMIT: return _failure()
			result[key] = count
			index += 1
		if _i < schema.size() - 1:
			if _token(tokens, index) != ",": return _failure()
			index += 1
	if _token(tokens, index) != "}": return _failure()
	return {"ok":true,"next":index + 1,"value":result}

static func _failure() -> Dictionary:
	return {"ok":false,"error":"Invalid counts-only report."}
