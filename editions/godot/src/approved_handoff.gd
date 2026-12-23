extends RefCounted
## One expiring request, stored with the local profile and consumed before any HTTP.
## This is local profile data, not a cross-user authentication token.

const ReplyWait = preload("res://src/reply_wait.gd")
const TTL_SECONDS := 600.0
const MAX_PROMPT := 2400
const DELAYS := [0, 60, 120, 300]
const HEX := "^[a-f0-9]{64}$"

static func build(id: int, request: Dictionary, task_proof: String, now: float, delay: int = 0,
		reply_wait: int = ReplyWait.DEFAULT) -> Dictionary:
	var row := {"version":2,"id":id,"provider":request.provider,"model":request.model,"prompt":request.prompt,
		"task_proof":task_proof,"request_proof":request.fingerprint,"at":now,"not_before":now+delay,"expires":now+TTL_SECONDS}
	# A longer reply limit is its own record version, so a build that knows only version 2 refuses it whole.
	if reply_wait != ReplyWait.DEFAULT:
		row.version = 4
		row.wait = reply_wait
	return row

static func build_fixture(id: int, task_proof: String, now: float) -> Dictionary:
	return {"version":3,"id":id,"task_proof":task_proof,"at":now,"expires":now+TTL_SECONDS}

## Seconds the worker's one request may wait for its reply.
static func reply_wait(row: Dictionary) -> int:
	return int(row.get("wait",ReplyWait.DEFAULT))

static func not_before(row: Dictionary) -> float:
	return float(row.get("not_before",row.get("at",0.0)))

static func validate(row: Dictionary, now: float) -> bool:
	var version: Variant = row.get("version")
	if not ((version == 1 and row.size() == 9) or (version == 2 and row.size() == 10) or (version == 3 and row.size() == 5)
			or (version == 4 and row.size() == 11)): return false
	for k: String in ["id","at","expires"] + (["not_before"] if version == 2 or version == 4 else []):
		if row.get(k) is not float and row.get(k) is not int: return false
		if not is_finite(float(row[k])): return false
	if row.id < 1 or row.id > 64 or int(row.id) != row.id or not is_finite(now): return false
	if row.at < 0 or now < row.at or now >= row.expires or absf(row.expires-row.at-TTL_SECONDS) > .01:
		return false
	var delay := not_before(row) - float(row.at)
	if floorf(delay) != delay or int(delay) not in DELAYS or not_before(row) >= row.expires:
		return false
	# Version 4 is version 2 plus one listed reply limit longer than the default.
	if version == 4 and (not ReplyWait.allowed(row.get("wait")) or int(row.wait) == ReplyWait.DEFAULT): return false
	if version == 3:
		var proof := RegEx.new()
		proof.compile(HEX)
		return row.get("task_proof") is String and proof.search(row.task_proof) != null
	for k: String in ["provider","model","prompt","task_proof","request_proof"]:
		if not row.get(k) is String or row[k].is_empty(): return false
	var valid := RegEx.new()
	valid.compile(HEX)
	return row.provider in ["ollama","claude","openai"] and row.model.length() <= 80 and row.prompt.length() <= MAX_PROMPT and (
		valid.search(row.task_proof) != null and valid.search(row.request_proof) != null)
