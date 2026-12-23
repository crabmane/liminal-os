extends RefCounted
## Costs the person using this app types in, from a bill or a receipt. The app sees token counts, not
## prices, so nothing here is measured, looked up, estimated or checked. Amounts are kept as exact
## decimals and added up in whole ten-thousandths, one currency at a time.

const Exact = preload("res://src/exact_text.gd")
const Providers = preload("res://src/providers.gd")
const UsageLedger = preload("res://src/usage_ledger.gd")
const LIMIT := 200
const NOTE_LIMIT := 80
const UNREADABLE := "The saved expenses use a format this build cannot read. Nothing was changed."
const COVERAGE := "Typed in by the person using this app. Not measured, not checked against a bill, and not matched with the token counts. Currencies are never added together. Notes are left out."
const FIELDS := ["id","date","amount","currency","source","department","note"]
const PLACES := 10000

var _profile: RefCounted
var _departments: Array

func _init(profile: RefCounted, departments: Array) -> void:
	_profile = profile
	_departments = departments

## Something saved that this build would lose or change in its next save. Nothing saved is new.
func unreadable() -> bool:
	var saved: Variant = _profile.state.get("expenses",{})
	return not saved is Dictionary or (not saved.is_empty() and _read().is_empty())

## Newest first by the date that was typed, then by the order they were typed in.
func rows() -> Array[Dictionary]:
	var found: Array[Dictionary] = []
	found.assign(_read().get("rows",[]))
	found.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a.id > b.id if a.date == b.date else a.date > b.date)
	return found

func add(date: String, amount: String, currency: String, source: String, department: String, note: String) -> Dictionary:
	if not _profile.load_error.is_empty(): return _failure(_profile.load_error)
	if _profile.read_only: return _failure("This instance is read-only.")
	if unreadable(): return _failure(UNREADABLE)
	var row := {"id":1,"date":date.strip_edges(),"amount":amount.strip_edges(),"currency":currency.strip_edges().to_upper(),
		"source":source,"department":department,"note":note.strip_edges()}
	if not _day(row.date): return _failure("Write the date as year-month-day, such as 2026-12-31.")
	if row.date > Time.get_date_string_from_system(): return _failure("That date has not come yet. Type a cost once you have it.")
	var parts := _parts(row.amount)
	if parts <= 0: return _failure("Write the amount in digits with a point, such as 12.50. It must be more than zero, with at most seven digits before the point and four after it.")
	row.amount = _written(parts)
	if not _code(row.currency): return _failure("Write the currency as its three letters, such as USD.")
	if not _source(source): return _failure("Choose what the cost was for.")
	if not _department(department): return _failure("Choose a listed department, or none.")
	if not _note(row.note): return _failure("A note is one line of at most %d characters, all of which can be seen." % NOTE_LIMIT)
	var data := _read()
	if data.is_empty(): data = {"next":1,"rows":[]}
	if data.rows.size() >= LIMIT: return _failure("The list is full: %d expenses. Remove some first. A saved report keeps only their sums." % LIMIT)
	if not _whole(data.next + 1): return _failure("The list has no more numbers to give. Nothing was changed.")
	row.id = data.next
	data.next += 1
	data.rows.append(row)
	return _store(data)

## Remove exactly the row that was shown.
func remove(shown: Dictionary) -> Dictionary:
	if _profile.read_only: return _failure("This instance is read-only.")
	if unreadable(): return _failure(UNREADABLE)
	var data := _read()
	var at: int = data.get("rows",[]).find(shown)
	if at < 0: return _failure("That expense is no longer in the list.")
	data.rows.remove_at(at)
	return _store(data)

## Sums for a report, or nothing when no expense was typed. No note is in it.
func totals() -> Dictionary:
	var listed := rows()
	if listed.is_empty(): return {}
	var sums := {"totals":{},"by_month":{},"by_source":{},"by_department":{}}
	for row: Dictionary in listed:
		var parts := _parts(row.amount)
		_sum(sums.totals,row.currency,parts)
		for place: Array in [["by_month",row.date.left(7)],["by_source",row.source],["by_department",row.department if row.department else "none"]]:
			if not sums[place[0]].has(place[1]): sums[place[0]][place[1]] = {}
			_sum(sums[place[0]][place[1]],row.currency,parts)
	_write(sums)
	var report := {"entries":listed.size(),"first_date":listed.back().date,"last_date":listed[0].date}
	report.merge(sums)
	report.coverage = COVERAGE
	return report

static func _sum(into: Dictionary, currency: String, parts: int) -> void:
	into[currency] = into.get(currency,0) + parts

static func _write(sums: Dictionary) -> void:
	for key: String in sums:
		if sums[key] is Dictionary: _write(sums[key])
		else: sums[key] = _written(sums[key])

## A typed amount in ten-thousandths, or -1. A comma is refused: it means a point in one country and a
## thousand in another.
static func _parts(amount: String) -> int:
	if RegEx.create_from_string("\\A[0-9]{1,7}(?:\\.[0-9]{1,4})?\\z").search(amount) == null: return -1
	return int(amount.get_slice(".",0)) * PLACES + (int(amount.get_slice(".",1).rpad(4,"0")) if amount.contains(".") else 0)

static func _written(parts: int) -> String:
	var whole := str(parts / PLACES)
	var rest := parts % PLACES
	if rest == 0: return whole
	var places := str(rest).pad_zeros(4)
	while places.length() > 2 and places.ends_with("0"): places = places.left(-1)
	return whole + "." + places

static func _day(date: String) -> bool:
	return UsageLedger._calendar_day(date) and date >= "2000-01-01"

static func _code(currency: String) -> bool:
	return RegEx.create_from_string("\\A[A-Z]{3}\\z").search(currency) != null

static func _source(source: String) -> bool:
	return source == "other" or Providers.INFO.has(source)

func _department(department: String) -> bool:
	return department.is_empty() or department in _departments

static func _note(note: String) -> bool:
	return note.length() <= NOTE_LIMIT and not note.contains("\n") and not note.contains("\t") and Exact.unseen(note) == 0

## The saved expenses with their numbers as whole numbers, or nothing if any part is not as add() makes it.
func _read() -> Dictionary:
	var saved: Variant = _profile.state.get("expenses",{})
	if not saved is Dictionary or saved.size() != 2 or not saved.get("rows") is Array or not _whole(saved.get("next")) or saved.rows.size() > LIMIT: return {}
	var data := {"next":int(saved.next),"rows":[]}
	var ids := {}
	for row: Variant in saved.rows:
		if not row is Dictionary or row.size() != FIELDS.size() or not row.has_all(FIELDS): return {}
		if not _whole(row.id) or row.id >= saved.next or ids.has(int(row.id)): return {}
		if not FIELDS.slice(1).all(func(key: String) -> bool: return row[key] is String): return {}
		if not _day(row.date) or not _code(row.currency) or not _source(row.source) or not _department(row.department) or not _note(row.note): return {}
		if _parts(row.amount) <= 0 or _written(_parts(row.amount)) != row.amount: return {}
		var read: Dictionary = row.duplicate()
		read.id = int(row.id)
		ids[read.id] = true
		data.rows.append(read)
	return data

static func _whole(value: Variant) -> bool:
	return (value is int or value is float) and is_finite(float(value)) and value >= 1 and value <= 9007199254740991 and floor(float(value)) == value

func _store(data: Dictionary) -> Dictionary:
	if _profile.set_value("expenses","",data) != OK: return _failure("Could not save the expenses. Nothing was changed.")
	return {"ok":true}

func _failure(message: String) -> Dictionary:
	return {"ok":false,"error":message}
