extends RefCounted

const Store = preload("res://src/poolnet.gd")
var store: RefCounted
var clock_label: Label
var finish_button: Button
var stop_button: Button

func _init(profile: RefCounted) -> void:
	store = Store.new(profile)

func open(ui: Control) -> void:
	ui._clear_details()
	clock_label = null
	finish_button = null
	stop_button = null
	ui.title.text = "POOLNET · Focus Sanctuary"
	ui.info.text = "Private focus. The timer follows your device clock, including time spent away. Save an outcome only when you choose."
	var settings: Dictionary = store.desk()
	ui._btn("Open quiet writing room",writing_room.bind(ui))
	var session: Dictionary = store.current()
	if session.is_empty():
		var minutes := SpinBox.new()
		minutes.min_value = 1
		minutes.max_value = 180
		minutes.value = settings.get("minutes",25)
		minutes.suffix = " min"
		ui.features.add_child(ui._label("Focus duration"))
		ui.features.add_child(minutes)
		ui._btn("Start quiet focus session",func() -> void:
			var result: Dictionary = store.start(int(minutes.value))
			ui.status.text = result.get("error","Focus started locally.")
			if result.get("ok",false): open(ui))
	else:
		clock_label = ui._label("",24)
		ui.features.add_child(clock_label)
		finish_button = Button.new()
		finish_button.text = "Record completed session"
		finish_button.pressed.connect(func() -> void: _end(ui,true))
		ui.features.add_child(finish_button)
		stop_button = Button.new()
		stop_button.text = "End early and record elapsed time"
		stop_button.pressed.connect(func() -> void: _end(ui,false))
		ui.features.add_child(stop_button)
		tick()
	var rows: Array = store.history()
	if settings.get("show_history",true) and not rows.is_empty():
		ui.features.add_child(ui._label("Recent sessions",18))
		for row: Dictionary in rows:
			ui.features.add_child(ui._label("%s UTC · %s · %s" % [Time.get_datetime_string_from_unix_time(int(row.ended_at)).replace("T"," "),row.outcome,_duration(int(row.elapsed_seconds))]))
	ui._btn("Back to World Directory",ui._world_panel)

func tick() -> void:
	if not is_instance_valid(clock_label) or clock_label.is_queued_for_deletion(): return
	var session: Dictionary = store.current()
	var clock_ok: bool = session.get("clock_available",false)
	var display := "No focus session running" if session.is_empty() else (
		"Check your device clock" if not clock_ok else ("Ready to record" if session.due else _duration(int(session.remaining_seconds)) + " remaining"))
	if clock_label.text != display: clock_label.text = display
	if is_instance_valid(finish_button): finish_button.disabled = not clock_ok or not session.get("due",false)
	if is_instance_valid(stop_button): stop_button.disabled = not clock_ok or session.get("due",false)

func writing_room(ui: Control) -> void:
	ui._clear_details()
	finish_button = null
	stop_button = null
	ui.title.text = "POOLNET · Quiet Writing Room"
	ui.info.text = "A local draft and a silent timer. This room sends nothing and runs no background job."
	var settings: Dictionary = store.desk()
	if settings.has("error"):
		ui.features.add_child(ui._label(settings.error))
		ui._btn("Back to Focus Sanctuary",open.bind(ui))
		return
	clock_label = ui._label("",18)
	ui.features.add_child(clock_label)
	tick()
	var editor := TextEdit.new()
	editor.custom_minimum_size = Vector2(0,220)
	editor.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	editor.placeholder_text = "Write here. Save to keep up to 8,000 bytes on this device."
	editor.text = settings.draft
	ui.features.add_child(editor)
	var duration := SpinBox.new()
	duration.min_value = 1
	duration.max_value = 180
	duration.value = settings.minutes
	duration.suffix = " min"
	ui.features.add_child(ui._label("Default for the next focus session"))
	ui.features.add_child(duration)
	var history_toggle := CheckButton.new()
	history_toggle.text = "Show recent sessions in the sanctuary"
	history_toggle.button_pressed = settings.show_history
	ui.features.add_child(history_toggle)
	var baseline := settings.duplicate()
	var changed := func() -> bool:
		return editor.text != baseline.draft or int(duration.value) != baseline.minutes or history_toggle.button_pressed != baseline.show_history
	var save := func() -> bool:
		var result: Dictionary = store.save_desk(editor.text,int(duration.value),history_toggle.button_pressed,baseline.revision)
		ui.status.text = result.get("error","Draft and preferences saved locally.")
		if not result.get("ok",false): return false
		baseline.assign(store.desk())
		return true
	ui._btn("Save draft and preferences",func() -> void: save.call())
	ui._btn("Back to Focus Sanctuary",func() -> void:
		if not changed.call() or save.call(): open(ui))

func _end(ui: Control, complete: bool) -> void:
	var result: Dictionary = store.complete() if complete else store.stop()
	ui.status.text = result.get("error","Session recorded locally.")
	if result.get("ok",false): open(ui)

func _duration(seconds: int) -> String:
	return "%d:%02d" % [floori(float(seconds)/60.0),seconds % 60]
