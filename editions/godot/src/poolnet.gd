extends RefCounted
## Explicit local focus sessions; timestamps are Unix seconds from the device clock.

const MIN_MINUTES := 1
const MAX_MINUTES := 180
const HISTORY_LIMIT := 30
const MAX_TIMESTAMP := 253402300799 # End of year 9999; fits exactly in JSON numbers.
const UNREADABLE := "The saved POOLNET sessions use a format this build cannot read. None of them is shown, and nothing will be saved over them."
const VOLUME_UNREADABLE := "The saved ventilation volume uses a format this build cannot read. It is shown as muted, and nothing will be saved over it."

var _profile: RefCounted
var _clock: Callable

func _init(profile: RefCounted, clock: Callable = Callable()) -> void:
	_profile = profile
	_clock = clock

func current() -> Dictionary:
	var stored := _read()
	if not stored.ok or stored.active.is_empty(): return {}
	var now := _now()
	var active: Dictionary = stored.active
	var elapsed := clampi(now - int(active.started_at), 0, int(active.duration_seconds))
	return {"started_at":active.started_at, "duration_seconds":active.duration_seconds,
		"elapsed_seconds":elapsed, "remaining_seconds":active.duration_seconds - elapsed,
		"due":elapsed == active.duration_seconds, "clock_available":now >= 0}

## True for saved sessions this build cannot read whole. No sessions yet is readable.
func unreadable() -> bool:
	return not _read().ok

func history() -> Array:
	var stored := _read()
	if not stored.ok: return []
	return stored.history

func start(minutes: int) -> Dictionary:
	var stored := _read()
	if not stored.ok: return stored
	if not stored.active.is_empty(): return _failure("Finish or stop the current focus session first.")
	if minutes < MIN_MINUTES or minutes > MAX_MINUTES:
		return _failure("Choose between 1 and 180 minutes.")
	var now := _now()
	if now < 0 or now + minutes * 60 > MAX_TIMESTAMP:
		return _failure("The device clock is unavailable.")
	return _save({"started_at":now, "duration_seconds":minutes * 60}, stored.history)

func stop() -> Dictionary:
	return _finish(false)

func complete() -> Dictionary:
	return _finish(true)

func _finish(completing: bool) -> Dictionary:
	var stored := _read()
	if not stored.ok: return stored
	var active: Dictionary = stored.active
	if active.is_empty(): return _failure("There is no active focus session.")
	var now := _now()
	if now < 0: return _failure("The device clock is unavailable.")
	if now < active.started_at:
		return _failure("The device clock is earlier than the session start. Correct it before closing the session.")
	var deadline: int = active.started_at + active.duration_seconds
	if completing and now < deadline: return _failure("This session is not due yet.")
	if not completing and now >= deadline: return _failure("This session is due. Mark it complete instead.")
	var ended := deadline if completing else now
	var rows: Array = stored.history
	rows.push_front({"started_at":active.started_at, "duration_seconds":active.duration_seconds,
		"ended_at":ended, "elapsed_seconds":ended - active.started_at,
		"outcome":"completed" if completing else "stopped"})
	if rows.size() > HISTORY_LIMIT: rows.resize(HISTORY_LIMIT)
	return _save({}, rows)

func _read() -> Dictionary:
	var raw: Variant = _profile.state.get("poolnet", {})
	if not raw is Dictionary: return _bad_state()
	if raw.is_empty(): return {"ok":true, "active":{}, "history":[]}
	if _bounded_int(raw.get("version"), 1, 1) != 1: return _bad_state()
	# A field this build does not keep would be dropped by the next save.
	for key: Variant in raw:
		if key not in ["version", "active", "history"]: return _bad_state()
	var active: Variant = raw.get("active")
	var rows: Variant = raw.get("history")
	if not active is Dictionary or not rows is Array or rows.size() > HISTORY_LIMIT:
		return _bad_state()
	var checked_active := _base_row(active) if not active.is_empty() else {}
	if not active.is_empty() and (checked_active.is_empty() or active.size() != 2): return _bad_state()
	var checked_rows: Array = []
	for entry: Variant in rows:
		if not entry is Dictionary or entry.size() != 5: return _bad_state()
		var checked := _base_row(entry)
		if checked.is_empty(): return _bad_state()
		var ended := _bounded_int(entry.get("ended_at"), checked.started_at,
			checked.started_at + checked.duration_seconds)
		var elapsed := _bounded_int(entry.get("elapsed_seconds"), 0, checked.duration_seconds)
		var outcome: Variant = entry.get("outcome")
		if ended < 0 or elapsed < 0 or elapsed != ended - checked.started_at: return _bad_state()
		if outcome != ("completed" if elapsed == checked.duration_seconds else "stopped"):
			return _bad_state()
		checked.merge({"ended_at":ended, "elapsed_seconds":elapsed, "outcome":outcome})
		checked_rows.append(checked)
	return {"ok":true, "active":checked_active, "history":checked_rows}

func _base_row(row: Dictionary) -> Dictionary:
	var duration := _bounded_int(row.get("duration_seconds"), MIN_MINUTES * 60, MAX_MINUTES * 60)
	if duration < 0 or duration % 60 != 0: return {}
	var start_time := _bounded_int(row.get("started_at"), 0, MAX_TIMESTAMP - duration)
	if start_time < 0: return {}
	return {"started_at":start_time, "duration_seconds":duration}

func _bounded_int(value: Variant, lo: int, hi: int) -> int:
	if not (value is int or value is float): return -1
	if not is_finite(float(value)) or value < lo or value > hi or floor(float(value)) != value:
		return -1
	return int(value)

func _now() -> int:
	var value: Variant = _clock.call() if _clock.is_valid() else floor(Time.get_unix_time_from_system())
	return _bounded_int(value, 0, MAX_TIMESTAMP)

func _save(active: Dictionary, rows: Array) -> Dictionary:
	if _profile.set_value("poolnet", "", {"version":1, "active":active, "history":rows}) != OK:
		return _failure("Could not save the POOLNET focus session.")
	return {"ok":true}

func _bad_state() -> Dictionary:
	return _failure("The saved POOLNET data is invalid. It was not modified.")

func _failure(message: String) -> Dictionary:
	return {"ok":false, "error":message}

const DRAFT_LIMIT := 8000

func desk() -> Dictionary:
	var raw: Variant = _profile.state.get("poolnet_desk",{})
	if not raw is Dictionary: return _failure("The quiet room data could not be read.")
	for key: Variant in raw:
		if key not in ["draft", "minutes", "show_history"]: return _failure("The quiet room data is invalid. It was not changed.")
	var value: Variant = raw.get("draft","")
	var minutes := _bounded_int(raw.get("minutes",25),MIN_MINUTES,MAX_MINUTES)
	var history_shown: Variant = raw.get("show_history",true)
	if not value is String or value.to_utf8_buffer().size() > DRAFT_LIMIT or minutes < 0 or not history_shown is bool:
		return _failure("The quiet room data is invalid. It was not changed.")
	return {"draft":value,"minutes":minutes,"show_history":history_shown,
		"revision":JSON.stringify([value,minutes,history_shown]).sha256_text()}

func save_desk(draft: String, minutes: int, show_history: bool, revision: String) -> Dictionary:
	var current_desk := desk()
	if current_desk.has("error"): return current_desk
	if current_desk.revision != revision: return _failure("The quiet room changed. Reopen it before saving.")
	if draft.length() > DRAFT_LIMIT or draft.to_utf8_buffer().size() > DRAFT_LIMIT or minutes < MIN_MINUTES or minutes > MAX_MINUTES:
		return _failure("Use 1–180 minutes and a draft of up to 8,000 UTF-8 bytes.")
	if _profile.set_value("poolnet_desk","",{"draft":draft,"minutes":minutes,"show_history":show_history}) != OK:
		return _failure("Could not save the quiet room.")
	return {"ok":true}

const MAX_AMBIENCE_LEVEL := 100

## True for a saved volume this build cannot read whole. No saved volume is readable.
func ambience_unreadable() -> bool:
	var raw: Variant = _profile.state.get("poolnet_audio")
	if not raw is Dictionary or raw.is_empty(): return false
	return raw.keys() != ["level"] or _bounded_int(raw.level, 0, MAX_AMBIENCE_LEVEL) < 0

func ambience_level() -> int:
	var raw: Variant = _profile.state.get("poolnet_audio")
	if not raw is Dictionary or ambience_unreadable(): return 0
	return maxi(0, _bounded_int(raw.get("level", 30), 0, MAX_AMBIENCE_LEVEL))

func save_ambience_level(level: int) -> Dictionary:
	if ambience_unreadable(): return _failure(VOLUME_UNREADABLE)
	if level < 0 or level > MAX_AMBIENCE_LEVEL:
		return _failure("Choose a sound level between 0 and 100.")
	if _profile.set_value("poolnet_audio", "", {"level":level}) != OK:
		return _failure("Could not save the sound level.")
	return {"ok":true}
