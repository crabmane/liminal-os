extends RefCounted
## Night Shift for the sample guide checks, as in Electron's src/core/shift.js: one approval runs one
## check at a local time, or the same check on two to seven nights in a row, only while the app is
## open. A night that is missed, blocked or cancelled never touches the others. Kept here is what was
## approved and how it ended; the check itself is kept by guide_check.gd.
##
## Times are the seconds of the clock on the wall, as if it stood in UTC: "23:00" stays 23:00 when
## the clocks change, and a time the clocks skip is missed.

const Exact = preload("res://src/exact_text.gd")
const Checks = preload("res://src/guide_check.gd")
const SECTION := "guide_nights"
const UNREADABLE := "The saved Night Shifts could not be read. They are left as they are, and none will run."
const DAY := 86400
const WINDOW := 900
const NIGHTS := 7
const WAITING := 12
const KEPT := 12
const REASONS := {"queued":"", "finished":"", "cancelled":"Cancelled before dispatch.", "missed":"The dispatch window closed.",
	"blocked":"The approved sample is unavailable or changed.", "full":"Twelve checks were already kept."}

var checks: RefCounted
## What the clock on the wall shows, in seconds. A test gives its own.
var clock: Callable = wall
var _profile: RefCounted
var _workbench: RefCounted

func _init(profile: RefCounted, workbench: RefCounted, store: RefCounted) -> void:
	_profile = profile
	_workbench = workbench
	checks = store

static func wall() -> int:
	return int(Time.get_unix_time_from_datetime_dict(Time.get_datetime_dict_from_system()))

## What an approval stands for. Another build with other samples does not run it.
static func digest(sample: String) -> String:
	return (Checks.readme(sample) + JSON.stringify(Checks.SAMPLES[sample].docs)).sha256_text()

## Waiting ones first, the soonest on top; then the ended ones, the newest on top.
func view() -> Dictionary:
	var now: Variant = _rows()
	if now == null: return _failure(UNREADABLE)
	var waiting: Array = now.shifts.filter(_queued)
	waiting.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a.due < b.due or (a.due == b.due and a.id < b.id))
	var ended: Array = now.shifts.filter(func(row: Dictionary) -> bool: return not _queued(row))
	ended.reverse()
	return {"ok":true, "waiting":waiting, "ended":ended}

## Asking again for exactly what is already there changes nothing.
func schedule(sample: String, due: int, nights: int = 1) -> Dictionary:
	var now: Variant = _rows()
	if now == null: return _failure(UNREADABLE)
	if not Checks.SAMPLES.has(sample): return _failure("Choose one of the samples.")
	if _workbench.board.paused: return _failure("Dispatch is paused. Resume it on the task board first.")
	var time: int = clock.call()
	if due < time + 5 or due > time + NIGHTS * DAY: return _failure("Choose a start 5 seconds to 7 days from now.")
	if nights < 1 or nights > NIGHTS: return _failure("Choose 1 to 7 nights.")
	if due + (nights - 1) * DAY > time + NIGHTS * DAY: return _failure("A nightly series must end within 7 days. Choose fewer nights or an earlier start.")
	var taken := []
	for night in nights:
		for row: Dictionary in now.shifts:
			if row.sample == sample and row.due == due + night * DAY and row.state in ["queued","finished"]:
				taken.append(row)
				break
	if nights == 1 and not taken.is_empty(): return {"ok":true, "id":taken[0].id}
	if not taken.is_empty():
		var first: Variant = taken[0].series
		if taken.size() == nights and first != null and first.of == nights and taken.all(func(row: Dictionary) -> bool: return row.series != null and row.series.id == first.id): return {"ok":true, "id":first.id}
		return _failure("A Night Shift is already queued for one of those nights. Cancel it or choose another time.")
	if now.shifts.filter(_queued).size() + nights > WAITING: return _failure("Night Shift is limited to %d queued jobs." % WAITING)
	var id: int = now.last + 1
	for night in nights:
		now.shifts.append({"id":id + night, "sample":sample, "digest":digest(sample), "due":due + night * DAY, "state":"queued", "check":null,
			"series":{"id":id, "night":night + 1, "of":nights} if nights > 1 else null})
	now.last += nights
	return {"ok":true, "id":id} if _save(now) else _failure("Could not save the Night Shift.")

## Cancels one that still waits. "count" says how many there were to cancel.
func cancel(id: int) -> Dictionary:
	return _cancel(func(row: Dictionary) -> bool: return row.id == id)

## Cancels every night of a series that has not run yet.
func cancel_series(id: int) -> Dictionary:
	return _cancel(func(row: Dictionary) -> bool: return row.series != null and row.series.id == id)

func _cancel(meant: Callable) -> Dictionary:
	var now: Variant = _rows()
	if now == null: return _failure(UNREADABLE)
	var found: Array = now.shifts.filter(func(row: Dictionary) -> bool: return _queued(row) and meant.call(row))
	for row: Dictionary in found: row.state = "cancelled"
	if found.is_empty() or _save(now): return {"ok":true, "count":found.size()}
	return _failure("Could not save the Night Shifts.")

## Once a second: marks what was missed and runs at most one check that is due. Empty when nothing
## happened; otherwise "said" tells it.
func tick() -> Dictionary:
	if _profile.read_only or not _profile.state.has(SECTION): return {}
	var now: Variant = _rows()
	if now == null: return {}
	var time: int = clock.call()
	var said := PackedStringArray()
	for row: Dictionary in now.shifts:
		if _queued(row) and row.due + WINDOW <= time:
			row.state = "missed"
			said.append("Night Shift %d was missed." % row.id)
	var due: Array = now.shifts.filter(func(row: Dictionary) -> bool: return _queued(row) and row.due <= time)
	due.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a.due < b.due or (a.due == b.due and a.id < b.id))
	var made: Variant = null
	if not due.is_empty() and not _workbench.board.paused:
		var row: Dictionary = due[0]
		if row.digest != digest(row.sample):
			row.state = "blocked"
			said.append("Night Shift %d was blocked." % row.id)
		else:
			made = checks.another(row.sample)
			if made is Dictionary:
				row.state = "finished"
				row.check = made.checks[-1].id
				said.append("Night Shift %d ran as check %d. Nothing was changed." % [row.id,row.check])
			elif made == Checks.FULL:
				row.state = "full"
				said.append("Night Shift %d did not run: %s" % [row.id,REASONS.full])
	if said.is_empty(): return {}
	return {"ok":true, "said":" ".join(said)} if _save(now,made if made is Dictionary else null) else _failure("Could not save what Night Shift did.")

## Clears the saved checks, and with them the ended Night Shifts that name them.
func clear_checks() -> Dictionary:
	var now: Variant = _rows()
	if now == null or not _profile.state.has(SECTION): return checks.clear()
	if not checks.view().ok: return checks.view()
	now.shifts = now.shifts.filter(_queued)
	return {"ok":true} if _save(now,{"checks":[]}) else _failure("Could not save the checks.")

func _save(now: Dictionary, made: Variant = null) -> bool:
	var ended: Array = now.shifts.filter(func(row: Dictionary) -> bool: return not _queued(row))
	var dropped: Array = ended.slice(0,maxi(0,ended.size() - KEPT))
	now.shifts = now.shifts.filter(func(row: Dictionary) -> bool: return row not in dropped)
	var sections := {SECTION:now}
	if made != null: sections[Checks.SECTION] = made
	return _profile.set_values(sections) == OK

static func _queued(row: Dictionary) -> bool:
	return row.state == "queued"

## A whole number from `low` to `high`, whichever way it was saved; -1 for anything else.
static func _whole(value: Variant, low: int, high: int) -> int:
	if not (value is int or value is float) or not (value >= low and value <= high) or value != floorf(value): return -1
	return int(value)

## A checked copy of what is saved, oldest first, or null when it cannot be read.
func _rows() -> Variant:
	var raw: Variant = _profile.state.get(SECTION,{"last":0, "shifts":[]})
	if not raw is Dictionary or raw.size() != 2 or not raw.get("shifts") is Array or raw.shifts.size() > WAITING + KEPT: return null
	var last := _whole(raw.get("last"),0,1000000000)
	var rows := []
	for saved: Variant in raw.shifts:
		if not saved is Dictionary or saved.size() != 7 or not saved.has("check") or not saved.has("series"): return null
		var id := _whole(saved.get("id"),1 if rows.is_empty() else rows[-1].id + 1,last)
		var due := _whole(saved.get("due"),0,253402300799)
		if id < 0 or due < 0 or not saved.get("sample") is String or not Checks.SAMPLES.has(saved.sample) or not saved.get("state") is String or not REASONS.has(saved.state): return null
		if not saved.get("digest") is String or saved.digest.length() != 64 or not saved.digest.is_valid_hex_number(): return null
		var row := {"id":id, "sample":saved.sample, "digest":saved.digest, "due":due, "state":saved.state, "check":null, "series":null}
		if saved.check != null or saved.state == "finished":
			row.check = _whole(saved.check,1,Checks.LIMIT)
			if row.check < 0 or saved.state != "finished": return null
		if saved.series != null:
			if not saved.series is Dictionary or saved.series.size() != 3: return null
			var of := _whole(saved.series.get("of"),2,NIGHTS)
			var night := _whole(saved.series.get("night"),1,maxi(of,1))
			if of < 0 or night < 0 or _whole(saved.series.get("id"),1,last) != id - night + 1: return null
			row.series = {"id":id - night + 1, "night":night, "of":of}
		rows.append(row)
	if last < 0 or rows.filter(_queued).size() > WAITING: return null
	return {"last":last, "shifts":rows}

func _failure(message: String) -> Dictionary:
	return {"ok":false, "error":message}
