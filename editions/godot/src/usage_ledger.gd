extends RefCounted

const DEFAULTS := {"ollama":50,"claude":10,"openai":10}
const MAX_LIMIT := 100
var profile: RefCounted

func _init(p: RefCounted) -> void: profile = p

static func utc_day() -> String: return Time.get_date_string_from_system(true)

static func _count(value: Variant, upper: int = 1000000000) -> int:
	if value is not float and value is not int: return 0
	if not is_finite(float(value)) or value < 0 or value > upper or float(int(value)) != float(value): return 0
	return int(value)

func limit(provider: String) -> int:
	if not DEFAULTS.has(provider): return 0
	var caps: Variant = profile.state.model_usage.get("caps")
	if caps is Dictionary and caps.has(provider):
		return _count(caps[provider],MAX_LIMIT)
	return DEFAULTS[provider]

func set_limit(provider: String, capacity: int) -> Dictionary:
	if not DEFAULTS.has(provider) or capacity < 0 or capacity > MAX_LIMIT:
		return {"error":"Choose a supported provider and a limit from 0 to 100."}
	var output := _copy()
	output.caps[provider] = capacity
	return _save(output)

func snapshot(day: String) -> Dictionary:
	var raw := _copy()
	var result := {"utc_day":day,"providers":{}}
	for provider: String in DEFAULTS:
		var cells: Dictionary = raw.days.get(day,{})
		var record := _record(cells.get(provider,{}))
		record.limit = limit(provider)
		result.providers[provider] = record
	return result

func reserve(provider: String, day: String) -> Dictionary:
	if not DEFAULTS.has(provider) or day.length() != 10: return {"error":"Invalid usage reservation."}
	var output := _copy()
	var cells: Dictionary = output.days.get(day,{})
	var record := _record(cells.get(provider,{}))
	if record.attempts >= limit(provider):
		return {"error":"This provider’s daily request limit has been reached (UTC)."}
	record.attempts += 1
	cells[provider] = record
	output.days[day] = cells
	var days: Array = output.days.keys()
	days.sort()
	while days.size() > 7:
		output.days.erase(days.pop_front())
	if not output.days.has(day):
		return {"error":"The system date is behind the retained usage ledger. Correct the device clock first."}
	return _save(output)

func report(provider: String, day: String, counts: Dictionary) -> Dictionary:
	if counts.is_empty(): return {"ok":true}
	if not DEFAULTS.has(provider) or not counts.has("input") or not counts.has("output"):
		return {"error":"Invalid usage response."}
	var next := _copy()
	var cells: Dictionary = next.days.get(day,{})
	var record := _record(cells.get(provider,{}))
	if record.reported >= record.attempts:
		return {"error":"No outstanding usage reservation."}
	record.reported += 1
	record.input += _count(counts.input)
	record.output += _count(counts.output)
	cells[provider] = record
	next.days[day] = cells
	return _save(next)

func _record(value: Variant) -> Dictionary:
	var row: Dictionary = value if value is Dictionary else {}
	var attempts := _count(row.get("attempts"),MAX_LIMIT)
	return {"attempts":attempts,"reported":mini(_count(row.get("reported")),attempts),
		"input":_count(row.get("input")),"output":_count(row.get("output"))}

func _copy() -> Dictionary:
	var old: Dictionary = profile.state.model_usage
	return {"caps":old.caps.duplicate(true) if old.get("caps") is Dictionary else {},
		"days":old.days.duplicate(true) if old.get("days") is Dictionary else {}}

func _save(value: Dictionary) -> Dictionary:
	var result: Error = profile.set_value("model_usage","",value)
	return {"ok":true} if result == OK else {"error":"Could not save usage. No new request will start."}
