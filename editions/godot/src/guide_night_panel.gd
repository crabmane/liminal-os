extends RefCounted
## The screen of Night Shift, opened from the sample guide checks. Opening it saves nothing.

const Store = preload("res://src/guide_night.gd")
const HEADING := "Night Shift · a sample check at an hour you choose"
const NOTE := "An approved Night Shift runs one check on an unchanged sample at that local time, only while this app is open. If the app is closed or dispatch is paused until 15 minutes past it, that night is marked missed. No model, shell or network is used, and nothing here wakes or starts the app."
const SERIES := "With more nights, the same check is approved at that time for that many nights in a row. Each night stands alone."
const SOON := "In 15 seconds, to try it"
const SOON_SECONDS := 15
const HOURS := 24
const APPROVE := "Approve this Night Shift"
const CANCEL := "Cancel Night Shift %d"
const CANCEL_SERIES := "Cancel the rest of series %d"
const ENDS := {"finished":"ran", "cancelled":"cancelled", "missed":"missed", "blocked":"blocked", "full":"not run"}

var store: RefCounted
## What is picked in the three lists, until the app closes. A start of 0 is the one a few seconds away.
var picked := {"sample":0, "start":0, "nights":1}
var _page: Label
var _back: Callable
var _lists := []

func _init(profile: RefCounted, workbench: RefCounted, checks: RefCounted) -> void:
	store = Store.new(profile,workbench,checks)

## `at` names the control used last, so that the keyboard stays with it where it is still there. The
## keyboard is left where it is when `take` is false.
func open(ui: Control, back: Callable, at: String = "", take: bool = true) -> void:
	_back = back
	_lists = []
	ui._clear_details()
	_page = ui._label(HEADING,18)
	ui.features.add_child(_page)
	var now: Dictionary = store.view()
	if not now.ok: ui.features.add_child(ui._label(str(now.error)))
	else:
		ui.features.add_child(ui._label(NOTE))
		_choices(ui)
		for row: Dictionary in now.waiting: _waiting(ui,row,now.waiting)
		if not now.ended.is_empty():
			ui.features.add_child(ui._label("Ended",18))
			for row: Dictionary in now.ended: ui.features.add_child(ui._label(_told(row)))
	ui._btn("Back to the sample checks",back)
	if not take: return
	var focus: Control = null
	for control: Node in ui.features.get_children():
		if control is Button and not control.is_queued_for_deletion() and (focus == null or name_of(control) == at): focus = control
	focus.grab_focus()

## Once a second. The page is drawn again when something happened, unless one of its lists is open.
func tick(ui: Control) -> void:
	var result: Dictionary = store.tick()
	if result.is_empty(): return
	ui.status.text = str(result.said if result.ok else result.error)
	if not is_instance_valid(_page) or _page.is_queued_for_deletion() or not _page.is_visible_in_tree(): return
	if _lists.any(func(list: OptionButton) -> bool: return list.get_popup().visible): return
	var at: Control = ui.get_viewport().gui_get_focus_owner()
	var ours: bool = at != null and ui.features.is_ancestor_of(at)
	open(ui,_back,name_of(at) if ours else "",ours)

## What the question before clearing the checks adds.
func also() -> String:
	var now: Dictionary = store.view()
	return " and the ended Night Shifts" if now.ok and not now.ended.is_empty() else ""

static func name_of(control: Control) -> String:
	return control.accessibility_name if control is OptionButton else str(control.get("text"))

static func clock_time(due: int) -> String:
	return Time.get_datetime_string_from_unix_time(due,true).left(16)

## The full hours of the next day, in the time of the clock on the wall.
static func hours(now: int) -> Array:
	return range(HOURS).map(func(hour: int) -> int: return (floori(now / 3600.0) + 1 + hour) * 3600)

func _choices(ui: Control) -> void:
	var samples: Array = Store.Checks.SAMPLES.keys()
	_list(ui,"Sample to check",samples.map(func(sample: String) -> String: return Store.Checks.SAMPLES[sample].label),picked.sample,func(index: int) -> void: picked.sample = index)
	var starts: Array = [0] + hours(store.clock.call())
	_list(ui,"Start, local time",starts.map(func(due: int) -> String: return clock_time(due) if due > 0 else SOON),maxi(0,starts.find(picked.start)),func(index: int) -> void: picked.start = starts[index])
	picked.start = starts[maxi(0,starts.find(picked.start))]
	_list(ui,"Nights in a row",range(1,Store.NIGHTS + 1).map(func(nights: int) -> String: return "1 night" if nights == 1 else "%d nights in a row" % nights),picked.nights - 1,func(index: int) -> void: picked.nights = index + 1)
	ui.features.add_child(ui._label(SERIES))
	ui._btn(APPROVE,func() -> void:
		var due: int = picked.start if picked.start > 0 else store.clock.call() + SOON_SECONDS
		var result: Dictionary = store.schedule(samples[picked.sample],due,picked.nights)
		ui.status.text = str(result.get("error","Night Shift %d is approved. Keep the app open." % result.get("id",0)))
		open(ui,_back,APPROVE))

func _list(ui: Control, title: String, items: Array, at: int, chosen: Callable) -> void:
	ui.features.add_child(ui._label(title))
	var list := OptionButton.new()
	list.accessibility_name = title
	list.tooltip_text = title
	for item: String in items: list.add_item(item)
	list.select(at)
	list.item_selected.connect(chosen)
	ui.features.add_child(list)
	_lists.append(list)

func _waiting(ui: Control, row: Dictionary, waiting: Array) -> void:
	ui.features.add_child(ui._label(_told(row)))
	_cancel(ui,CANCEL % row.id,store.cancel.bind(row.id))
	if row.series == null: return
	var last: Dictionary = waiting.filter(func(other: Dictionary) -> bool: return other.series != null and other.series.id == row.series.id)[-1]
	if last.id == row.id: _cancel(ui,CANCEL_SERIES % row.series.id,store.cancel_series.bind(row.series.id))

func _cancel(ui: Control, caption: String, act: Callable) -> void:
	ui._btn(caption,func() -> void:
		var result: Dictionary = act.call()
		ui.status.text = str(result.get("error","Cancelled: %d. No other night changed." % result.get("count",0)))
		open(ui,_back,APPROVE))

func _told(row: Dictionary) -> String:
	var told := "Night Shift %d · %s · %s · " % [row.id,Store.Checks.SAMPLES[row.sample].label,clock_time(row.due)]
	told += "approved, waiting" if row.state == "queued" else ENDS[row.state] + (" as check %d" % row.check if row.check != null else "")
	if row.series != null: told += " · series %d, night %d of %d" % [row.series.id,row.series.night,row.series.of]
	return told + ("" if Store.REASONS[row.state].is_empty() else " · " + Store.REASONS[row.state])
