extends RefCounted

const Store = preload("res://src/poolnet.gd")
var store: RefCounted
var clock_label: Label
var clock_timer: Timer
var finish_button: Button
var stop_button: Button
var audio: AudioStreamPlayer
var sound_button: Button
var _capture_unsaved := Callable()
var _unsaved: Dictionary = {}

func _init(profile: RefCounted) -> void:
	store = Store.new(profile)

func open(ui: Control) -> void:
	ui._clear_details()
	_draw_only_changes(true)
	clock_label = null
	finish_button = null
	stop_button = null
	ui.title.text = "POOLNET · Focus Sanctuary"
	ui.info.text = "Private focus. The timer follows your device clock, including time spent away. Save an outcome only when you choose."
	if store.unreadable(): ui.features.add_child(ui._label(Store.UNREADABLE))
	var settings: Dictionary = store.desk()
	var writing_button: Button = ui._btn("Open quiet writing room",writing_room.bind(ui))
	writing_button.grab_focus()
	_ambience_controls(ui)
	var session: Dictionary = store.current()
	if session.is_empty():
		var minutes := SpinBox.new()
		minutes.min_value = 1
		minutes.max_value = 180
		minutes.value = settings.get("minutes",25)
		minutes.suffix = " min"
		ui.features.add_child(ui._label("Focus duration"))
		minutes.accessibility_name = "Focus duration in minutes"
		minutes.get_line_edit().accessibility_name = "Focus duration in minutes"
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
		_sync_clock()
	var rows: Array = store.history()
	if settings.get("show_history",true) and not rows.is_empty():
		ui.features.add_child(ui._label("Recent sessions",18))
		for row: Dictionary in rows:
			ui.features.add_child(ui._label("%s UTC · %s · %s" % [Time.get_datetime_string_from_unix_time(int(row.ended_at)).replace("T"," "),row.outcome,_duration(int(row.elapsed_seconds))]))
	ui._btn("Back to World Directory",ui._world_panel)

func _sync_clock() -> void:
	if not is_instance_valid(clock_label) or not clock_label.is_inside_tree(): return
	tick()
	var current: Dictionary = store.current()
	if current.is_empty() or current.get("due",false): return
	if not is_instance_valid(clock_timer):
		clock_timer = Timer.new()
		clock_timer.wait_time = 1.0
		clock_timer.timeout.connect(tick)
		clock_label.add_child(clock_timer)
	if clock_timer.is_stopped(): clock_timer.start()

func hide_view() -> void:
	if _capture_unsaved.is_valid():
		_unsaved = _capture_unsaved.call()
		_capture_unsaved = Callable()
	stop_ambience()
	_draw_only_changes(false)
	if is_instance_valid(clock_timer): clock_timer.stop()
	clock_timer = null
	clock_label = null

## The engine draws the whole window every frame, changed or not. While a POOLNET screen is
## open it draws only when something on screen changed, so a room at rest is also a rest for
## the machine. Every other screen draws as before.
func _draw_only_changes(quiet: bool) -> void:
	OS.low_processor_usage_mode = quiet

func focus_changed(focused: bool) -> void:
	if focused:
		_sync_clock()
	else:
		stop_ambience()
		if is_instance_valid(clock_timer): clock_timer.stop()

func tick() -> void:
	if not is_instance_valid(clock_label) or not clock_label.is_inside_tree(): return
	var session: Dictionary = store.current()
	var clock_ok: bool = session.get("clock_available",false)
	var display := "No focus session running" if session.is_empty() else (
		"Check your device clock" if not clock_ok else ("Ready to record" if session.due else _duration(int(session.remaining_seconds)) + " remaining"))
	if clock_label.text != display: clock_label.text = display
	if is_instance_valid(finish_button): finish_button.disabled = not clock_ok or not session.get("due",false)
	if is_instance_valid(stop_button): stop_button.disabled = not clock_ok or session.get("due",false)
	if (session.is_empty() or session.get("due",false)) and is_instance_valid(clock_timer):
		clock_timer.stop()

func writing_room(ui: Control) -> void:
	ui._clear_details()
	_draw_only_changes(true)
	finish_button = null
	stop_button = null
	ui.title.text = "POOLNET · Quiet Writing Room"
	ui.info.text = "A local draft and a silent timer. Escape moves to Save. Unsaved edits survive navigation only while the app stays open. Nothing is sent."
	var settings: Dictionary = store.desk()
	if settings.has("error"):
		ui.features.add_child(ui._label(settings.error))
		ui._btn("Back to Focus Sanctuary",open.bind(ui))
		return
	var resumed: bool = not _unsaved.is_empty()
	var view: Dictionary = _unsaved if resumed else settings
	if resumed: ui.features.add_child(ui._label("Restored unsaved edits from this app session. Save to keep them after closing."))
	clock_label = ui._label("",18)
	ui.features.add_child(clock_label)
	_sync_clock()
	var editor := TextEdit.new()
	# A draft keeps typed tabs. Escape, named on the screen, is the way out of it.
	editor.set_meta("types_tabs",true)
	editor.custom_minimum_size = Vector2(0,220)
	editor.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	editor.placeholder_text = "Write here. Save to keep up to 8,000 bytes on this device."
	editor.text = view.draft
	editor.accessibility_name = "Local writing draft"
	ui.features.add_child(editor)
	editor.grab_focus()
	var duration := SpinBox.new()
	duration.min_value = 1
	duration.max_value = 180
	duration.value = view.minutes
	duration.suffix = " min"
	duration.accessibility_name = "Default focus duration in minutes"
	duration.get_line_edit().accessibility_name = "Default focus duration in minutes"
	ui.features.add_child(ui._label("Default for the next focus session"))
	ui.features.add_child(duration)
	var history_toggle := CheckButton.new()
	history_toggle.text = "Show recent sessions in the sanctuary"
	history_toggle.button_pressed = view.show_history
	ui.features.add_child(history_toggle)
	var baseline: Dictionary = (_unsaved.baseline if resumed else settings).duplicate()
	var changed := func() -> bool:
		return editor.text != baseline.draft or int(duration.value) != baseline.minutes or history_toggle.button_pressed != baseline.show_history
	_capture_unsaved = func() -> Dictionary:
		if not changed.call(): return {}
		return {"draft":editor.text,"minutes":int(duration.value),
			"show_history":history_toggle.button_pressed,"baseline":baseline.duplicate()}
	var save := func() -> bool:
		var result: Dictionary = store.save_desk(editor.text,int(duration.value),history_toggle.button_pressed,baseline.revision)
		ui.status.text = result.get("error","Draft and preferences saved locally.")
		if not result.get("ok",false): return false
		baseline.assign(store.desk())
		_unsaved = {}
		return true
	var save_button: Button = ui._btn("Save draft and preferences",func() -> void: save.call())
	editor.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventKey and event.pressed and event.keycode == KEY_ESCAPE:
			editor.accept_event()
			save_button.grab_focus())
	ui._btn("Back to Focus Sanctuary",func() -> void:
		if not changed.call() or save.call(): open(ui))
	ui._btn("Review discarding unsaved edits",func() -> void:
		if not changed.call(): return
		_confirm_discard(ui))

func _confirm_discard(ui: Control) -> void:
	ui._clear_details()
	_draw_only_changes(true)
	ui.title.text = "POOLNET · Discard unsaved edits?"
	ui.info.text = "Only edits from this app session will be removed. The last saved draft and focus preferences will stay."
	ui._btn("Keep unsaved edits",writing_room.bind(ui)).grab_focus()
	ui._btn("Discard unsaved edits",func() -> void:
		_unsaved = {}
		writing_room(ui))

func _ambience_controls(ui: Control) -> void:
	var level := HSlider.new()
	level.min_value = 0
	level.max_value = Store.MAX_AMBIENCE_LEVEL
	level.step = 1
	level.accessibility_name = "Pool ventilation volume"
	level.value = store.ambience_level()
	if store.ambience_unreadable(): ui.features.add_child(ui._label(Store.VOLUME_UNREADABLE))
	ui.features.add_child(ui._label("Pool ventilation volume (starts muted)"))
	ui.features.add_child(level)
	sound_button = ui._btn("Play pool ventilation", func() -> void:
		if is_instance_valid(audio):
			stop_ambience()
		elif level.value > 0:
			audio = AudioStreamPlayer.new()
			# This node exits with the button whenever the sanctuary view closes.
			sound_button.add_child(audio)
			audio.stream = _ventilation()
			audio.volume_db = _ambience_db(level.value)
			audio.play()
			sound_button.text = "Stop pool ventilation"
		else:
			ui.status.text = "Raise the volume above zero before playing.")
	level.value_changed.connect(func(value: float) -> void:
		if value == 0:
			stop_ambience()
		elif is_instance_valid(audio):
			audio.volume_db = _ambience_db(value))
	ui._btn("Save ventilation volume", func() -> void:
		var result: Dictionary = store.save_ambience_level(int(level.value))
		ui.status.text = result.get("error", "Volume saved; playback is never automatic."))

func stop_ambience() -> void:
	if is_instance_valid(audio):
		audio.stop()
		audio.queue_free()
	audio = null
	if is_instance_valid(sound_button):
		sound_button.text = "Play pool ventilation"

func _ambience_db(level: float) -> float:
	return -18.0 + linear_to_db(clampf(level / 100.0, 0.001, 1.0))

func _ventilation() -> AudioStreamWAV:
	# One small periodic mono PCM buffer. No frame-by-frame synthesis.
	const SAMPLE_RATE := 16000
	const COUNT := SAMPLE_RATE * 4
	var bytes := PackedByteArray()
	bytes.resize(COUNT * 2)
	for i in COUNT:
		var phase := TAU * float(i) / COUNT
		var sweep := 0.62 + 0.15 * sin(phase) + 0.06 * sin(3.0 * phase)
		var sound := sweep * (0.30 * sin(228.0 * phase) + 0.095 * sin(456.0 * phase)
			+ 0.07 * sin(233.0 * phase) + 0.025 * sin(911.0 * phase))
		bytes.encode_s16(i * 2, roundi(sound * 32767.0))
	var stream := AudioStreamWAV.new()
	stream.format = AudioStreamWAV.FORMAT_16_BITS
	stream.mix_rate = SAMPLE_RATE
	stream.data = bytes
	stream.loop_mode = AudioStreamWAV.LOOP_FORWARD
	stream.loop_end = COUNT
	return stream

func _end(ui: Control, complete: bool) -> void:
	var result: Dictionary = store.complete() if complete else store.stop()
	ui.status.text = result.get("error","Session recorded locally.")
	if result.get("ok",false): open(ui)

func _duration(seconds: int) -> String:
	return "%d:%02d" % [floori(float(seconds)/60.0),seconds % 60]
