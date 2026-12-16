extends RefCounted
## One expiring request, stored with the local profile and consumed before any HTTP.
## This is local profile data, not a cross-user authentication token.

const TTL_SECONDS := 600.0
const MAX_PROMPT := 2400
const HEX := "^[a-f0-9]{64}$"

static func build(id: int, request: Dictionary, task_proof: String, now: float) -> Dictionary:
	return {"version":1,"id":id,"provider":request.provider,"model":request.model,"prompt":request.prompt,
		"task_proof":task_proof,"request_proof":request.fingerprint,"at":now,"expires":now+TTL_SECONDS}

static func validate(row: Dictionary, now: float) -> bool:
	if row.size() != 9 or row.get("version") != 1: return false
	for k: String in ["id","at","expires"]:
		if row.get(k) is not float and row.get(k) is not int: return false
		if not is_finite(float(row[k])): return false
	if row.id < 1 or row.id > 64 or int(row.id) != row.id or not is_finite(now): return false
	if row.at < 0 or now < row.at or now >= row.expires or absf(row.expires-row.at-TTL_SECONDS) > .01:
		return false
	for k: String in ["provider","model","prompt","task_proof","request_proof"]:
		if not row.get(k) is String or row[k].is_empty(): return false
	var valid := RegEx.new()
	valid.compile(HEX)
	return row.provider in ["ollama","claude","openai"] and row.model.length() <= 80 and row.prompt.length() <= MAX_PROMPT and (
		valid.search(row.task_proof) != null and valid.search(row.request_proof) != null)
