extends RefCounted

const DEFAULTS := {"ollama":50,"claude":10,"openai":10,"lmstudio":10,"magnitude":10}
const MAX_LIMIT := 100
const UNREADABLE := "The saved usage record uses a format this build cannot read. Nothing was changed and no new request will start."
var profile: RefCounted

func _init(p: RefCounted) -> void: profile = p

static func utc_day() -> String: return Time.get_date_string_from_system(true)

static func _count(value: Variant, upper: int = 1000000000) -> int:
	if value is not float and value is not int: return 0
	if not is_finite(float(value)) or value < 0 or value > upper or float(int(value)) != float(value): return 0
	return int(value)

## A saved record this build did not write the way it reads it: limits or attempts are missing or
## in another shape. Every record this app saves holds both, so an empty one is still a new profile.
func unreadable() -> bool:
	var saved: Dictionary = profile.state.model_usage
	return not saved.is_empty() and (not saved.get("caps") is Dictionary or not saved.get("days") is Dictionary)

## True only when the totals below leave nothing out: every saved date, provider and count is one
## this build reads as it stands. The totals skip or zero the rest, so a report checks this first.
func whole() -> bool:
	if unreadable(): return false
	var days: Dictionary = _copy().days
	if days.size() > 7: return false
	for day: Variant in days:
		if not day is String or not _calendar_day(day) or not days[day] is Dictionary: return false
		for provider: Variant in days[day]:
			var row: Variant = days[day][provider]
			if not DEFAULTS.has(provider) or not row is Dictionary: return false
			var read := _record(row)
			if row.size() != read.size(): return false
			for key: String in read:
				if not (row.get(key) is int or row.get(key) is float) or row[key] != read[key]: return false
	return true

func limit(provider: String) -> int:
	if not DEFAULTS.has(provider) or unreadable(): return 0
	var caps: Variant = profile.state.model_usage.get("caps")
	if caps is Dictionary and caps.has(provider):
		return _count(caps[provider],MAX_LIMIT)
	return DEFAULTS[provider]

func set_limit(provider: String, capacity: int) -> Dictionary:
	if not DEFAULTS.has(provider) or capacity < 0 or capacity > MAX_LIMIT:
		return {"error":"Choose a supported provider and a limit from 0 to 100."}
	if unreadable(): return {"error":UNREADABLE}
	var output := _copy()
	output.caps[provider] = capacity
	return _save(output)

func snapshot(day: String) -> Dictionary:
	var raw := _copy()
	var result := {"utc_day":day,"providers":{}}
	for provider: String in DEFAULTS:
		var candidate: Variant = raw.days.get(day,{})
		var cells: Dictionary = candidate if candidate is Dictionary else {}
		var record := _record(cells.get(provider,{}))
		record.limit = limit(provider)
		result.providers[provider] = record
	return result

## Historical provider totals from the retention ledger, not invoices or
## department usage. Missing token reports remain visible as missing.
func retained_report() -> Dictionary:
	var ledger: Dictionary = _copy().days
	var dates: Array[String] = []
	for key: Variant in ledger:
		if key is String and _calendar_day(key) and ledger[key] is Dictionary:
			dates.append(key)
	dates.sort()
	dates = dates.slice(maxi(0, dates.size() - 7))
	var totals := {}
	var rows: Array[Dictionary] = []
	for provider: String in DEFAULTS:
		totals[provider] = _record({})
	for day: String in dates:
		var row := {"utc_day":day, "providers":{}}
		for provider: String in DEFAULTS:
			var recorded := _record(ledger[day].get(provider, {}))
			row.providers[provider] = recorded
			for key: String in ["attempts", "reported", "input", "output"]:
				totals[provider][key] += recorded[key]
		rows.append(row)
	return {"days":rows, "providers":totals, "cost_available":false, "scope":"whole local profile; no department attribution"}

static func _calendar_day(day: String) -> bool:
	if day.length() != 10 or day[4] != "-" or day[7] != "-": return false
	for i in [0, 1, 2, 3, 5, 6, 8, 9]:
		if not "0123456789".contains(day[i]): return false
	var year := int(day.substr(0,4))
	var month := int(day.substr(5,2))
	var date := int(day.substr(8,2))
	if year < 1 or month < 1 or month > 12 or date < 1: return false
	var days := [31,28,31,30,31,30,31,31,30,31,30,31]
	var leap := year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)
	return date <= int(days[month - 1]) + (1 if month == 2 and leap else 0)

func reserve(provider: String, day: String) -> Dictionary:
	if not DEFAULTS.has(provider) or day.length() != 10: return {"error":"Invalid usage reservation."}
	if unreadable(): return {"error":UNREADABLE}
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
	if unreadable(): return {"error":UNREADABLE}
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
