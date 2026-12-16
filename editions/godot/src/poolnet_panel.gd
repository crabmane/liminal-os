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
	ui.title.text = "POOLNET · Focus Sanctuary"
	ui.info.text = "Private focus. The timer follows your device clock, including time spent away. Save an outcome only when you choose."
	var session: Dictionary = store.current()
	if session.is_empty():
		var minutes := SpinBox.new()
		minutes.min_value = 1
		minutes.max_value = 180
		minutes.value = 25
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
	if not rows.is_empty():
		ui.features.add_child(ui._label("Recent sessions",18))
		for row: Dictionary in rows:
			ui.features.add_child(ui._label("%s UTC · %s · %s" % [Time.get_datetime_string_from_unix_time(int(row.ended_at)).replace("T"," "),row.outcome,_duration(int(row.elapsed_seconds))]))
	ui._btn("Back to World Directory",ui._world_panel)

func tick() -> void:
	if not is_instance_valid(clock_label) or clock_label.is_queued_for_deletion(): return
	var session: Dictionary = store.current()
	var clock_ok: bool = session.get("clock_available",false)
	if session.is_empty(): return
	clock_label.text = "Check your device clock" if not clock_ok else ("Ready to record" if session.due else _duration(int(session.remaining_seconds)) + " remaining")
	finish_button.disabled = not clock_ok or not session.due
	stop_button.disabled = not clock_ok or session.due

func _end(ui: Control, complete: bool) -> void:
	var result: Dictionary = store.complete() if complete else store.stop()
	ui.status.text = result.get("error","Session recorded locally.")
	if result.get("ok",false): open(ui)

func _duration(seconds: int) -> String:
	return "%d:%02d" % [floori(float(seconds)/60.0),seconds % 60]
