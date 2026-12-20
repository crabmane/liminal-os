extends SceneTree
## One stage per engine process, all against the same disposable profile.
## Every stage loads the real desktop scene, moves with the keyboard where the sanctuary
## supports it (F6, Tab, Escape) and presses the screens' own buttons. The panel's timer and
## sound player are read, never set, to see that nothing runs unless it is on screen or asked for.
## Losing and regaining window focus is delivered as the notification the system sends for it.

const Station = preload("res://Main.tscn")
const DOOR := "POOLNET focus sanctuary"
const DIRECTORY := "Multiverse World Directory"
const SANCTUARY := "POOLNET · Focus Sanctuary"
const ROOM := "POOLNET · Quiet Writing Room"
const DRAFT := "Tide notes: DRAFT_MARKER_52 the east pool drains at dusk."
const RESTORED := "Restored unsaved edits from this app session. Save to keep them after closing."
const FINISH := "Record completed session"
const STOP := "End early and record elapsed time"
const START := "Start quiet focus session"
const SAVE := "Save draft and preferences"
const SESSIONS_UNREADABLE := "The saved POOLNET sessions use a format this build cannot read. None of them is shown, and nothing will be saved over them."
const VOLUME_UNREADABLE := "The saved ventilation volume uses a format this build cannot read. It is shown as muted, and nothing will be saved over it."
const ROOM_UNREADABLE := "The quiet room data is invalid. It was not changed."

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 2 or args[0] != "--poolnet-desktop-stage" or core.profile.read_only:
		printerr("Poolnet desktop stage needs one stage name and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		"prepare": ok = _board(station,"mall","eternal-transit")
		"transfer": ok = _board(station,"eternal-transit","poolnet")
		"arrive": ok = await _arrive(station)
		"running": ok = _running(station)
		"due": ok = _due(station)
		"desk": ok = _desk(station)
		"early": ok = _early(station)
		"reopened": ok = _reopened(station)
		"guarded-sessions": ok = _guarded_sessions(station)
		"guarded-room": ok = _guarded_room(station)
		"guarded-volume": ok = _guarded_volume(station)
		"idle-mall", "idle-writing", "idle-away": ok = await _idle_sample(station,args[1])
	# Let a stopped sound be released before the process ends.
	await create_timer(0.3).timeout
	if ok: print("POOLNET_DESKTOP_OK:" + args[1])
	else: printerr("Poolnet desktop stage failed: ", args[1], " | ", station.title.text, " | ", station.status.text)
	quit(0 if ok else 1)

# Keep the ordinary scene open while a separate Linux process samples resource usage.
# None of these scenarios starts sound.
func _idle_sample(station: Node, stage: String) -> bool:
	var panel: RefCounted = station.poolnet_panel
	var retired_clock: WeakRef
	if stage != "idle-mall":
		station._world_panel()
		if not _press(station,DOOR) or station.title.text != SANCTUARY: return false
		if stage == "idle-writing":
			if not _press(station,"Open quiet writing room") or station.title.text != ROOM: return false
		else:
			if not _press(station,START) or not is_instance_valid(panel.clock_timer): return false
			if panel.clock_timer.is_stopped() or panel.store.current().is_empty(): return false
			retired_clock = weakref(panel.clock_timer)
			_key(station,KEY_F6)
			if station.title.text != DIRECTORY: return false
	await create_timer(0.45).timeout
	if is_instance_valid(panel.audio) or is_instance_valid(panel.clock_timer): return false
	if retired_clock != null and retired_clock.get_ref() != null: return false
	print("POOLNET_IDLE_READY:" + stage)
	await create_timer(7.0).timeout
	if stage == "idle-away" and panel.store.current().is_empty(): return false
	return not is_instance_valid(panel.audio) and not is_instance_valid(panel.clock_timer)

# Away from POOLNET the sanctuary is offered too. Board the next train.
func _board(station: Node, here: String, next: String) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	if you.world != here or not you.ride.is_empty(): return false
	station._world_panel()
	if not _button(station,DOOR) or not _press(station,"Board to " + _name(station,next)): return false
	return station.status.text == "Journey saved." and station.multiverse.visitor("you").ride.get("to") == next

# Reopened in POOLNET. Nothing runs on arrival. Save a ventilation volume, play and stop the
# sound, leave with the sound playing, come back and start a one-minute focus session.
func _arrive(station: Node) -> bool:
	var panel: RefCounted = station.poolnet_panel
	if not _sanctuary(station) or panel.clock_timer != null or panel.audio != null or not _button(station,"Play pool ventilation"): return false
	var focused := station.get_viewport().gui_get_focus_owner()
	if not focused is Button or focused.text != "Open quiet writing room": return false
	_key(station,KEY_TAB)
	if not station.get_viewport().gui_get_focus_owner() is HSlider: return false
	var volume := _slider(station)
	if volume == null or int(volume.value) != 30 or _rows(station).size() != 0 or _clock(station) != "": return false
	volume.value = 0
	station.status.text = ""
	if not _press(station,"Play pool ventilation") or station.status.text != "Raise the volume above zero before playing." or panel.audio != null: return false
	volume.value = 45
	if not _press(station,"Save ventilation volume") or station.status.text != "Volume saved; playback is never automatic.": return false
	if not _press(station,"Play pool ventilation") or not _button(station,"Stop pool ventilation") or not is_instance_valid(panel.audio) or not panel.audio.playing: return false
	await create_timer(0.15).timeout
	if not _press(station,"Stop pool ventilation") or not _button(station,"Play pool ventilation") or panel.audio != null: return false
	await create_timer(0.15).timeout
	if not _press(station,"Play pool ventilation") or not is_instance_valid(panel.audio): return false
	await create_timer(0.15).timeout
	_key(station,KEY_F6)
	if station.title.text != DIRECTORY or panel.audio != null or panel.clock_timer != null: return false
	if not _press(station,DOOR) or station.title.text != SANCTUARY or panel.audio != null or int(_slider(station).value) != 45: return false
	var minutes := _spin(station)
	if minutes == null or int(minutes.value) != 25: return false
	minutes.value = 1
	station.status.text = ""
	if not _press(station,START) or station.status.text != "Focus started locally.": return false
	return _counting(station,"^(1:00|0:[0-5][0-9]) remaining$")

# After a restart the session is still counting and the saved volume is back, with no sound.
# The one-second timer stops while the window is not focused and resumes when it is.
# In the writing room Escape moves from the editor to Save, and unsaved edits survive leaving
# with F6, can be kept or discarded on review, and are never saved by any of it.
func _running(station: Node) -> bool:
	var panel: RefCounted = station.poolnet_panel
	if not _sanctuary(station) or not _counting(station,"^(1:00|0:[0-5][0-9]) remaining$"): return false
	station.notification(Node.NOTIFICATION_APPLICATION_FOCUS_OUT)
	if not panel.clock_timer.is_stopped(): return false
	station.notification(Node.NOTIFICATION_APPLICATION_FOCUS_IN)
	if panel.clock_timer.is_stopped(): return false
	if int(_slider(station).value) != 45 or panel.audio != null or not _button(station,"Play pool ventilation"): return false
	if not _room(station,"",25,true) or _shows(station,RESTORED) or not _matches(_clock(station),"^(1:00|0:[0-5][0-9]) remaining$"): return false
	if not station.get_viewport().gui_get_focus_owner() is TextEdit: return false
	_key(station,KEY_ESCAPE)
	var landed := station.get_viewport().gui_get_focus_owner()
	if not landed is Button or landed.text != SAVE: return false
	_text(station).text = DRAFT
	_spin(station).value = 2
	_toggle(station).button_pressed = false
	_key(station,KEY_F6)
	if station.title.text != DIRECTORY or panel.clock_timer != null: return false
	if not _press(station,DOOR) or not _room(station,DRAFT,2,false) or not _shows(station,RESTORED): return false
	if not _press(station,"Review discarding unsaved edits") or station.title.text != "POOLNET · Discard unsaved edits?": return false
	var offered := station.get_viewport().gui_get_focus_owner()
	if not offered is Button or offered.text != "Keep unsaved edits" or not _press(station,"Keep unsaved edits"): return false
	if station.title.text != ROOM or _text(station).text != DRAFT or not _shows(station,RESTORED): return false
	if not _press(station,"Review discarding unsaved edits") or not _press(station,"Discard unsaved edits"): return false
	if station.title.text != ROOM or _text(station).text != "" or int(_spin(station).value) != 25 or not _toggle(station).button_pressed or _shows(station,RESTORED): return false
	return _press(station,"Back to Focus Sanctuary") and station.title.text == SANCTUARY

# Reopened after the minute passed with the app closed: the session is ready to record, no
# timer runs, and only completing it is offered. Record it.
func _due(station: Node) -> bool:
	var panel: RefCounted = station.poolnet_panel
	if not _sanctuary(station) or _clock(station) != "Ready to record" or panel.clock_timer != null: return false
	if _disabled(station,FINISH) != 0 or _disabled(station,STOP) != 1 or _press(station,STOP): return false
	station.status.text = ""
	if not _press(station,FINISH) or station.status.text != "Session recorded locally." or station.title.text != SANCTUARY: return false
	if not _button(station,START) or _button(station,FINISH) or not _shows(station,"Recent sessions"): return false
	var rows := _rows(station)
	return rows.size() == 1 and _matches(rows[0],"^\\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d:\\d\\d UTC · completed · 1:00$")

# After a restart: the writing room refuses a draft over its limit, then saves a draft, a
# default of two minutes, and recent sessions hidden. The sanctuary follows both preferences.
func _desk(station: Node) -> bool:
	if not _sanctuary(station) or not _room(station,"",25,true): return false
	_text(station).text = "x".repeat(8001)
	station.status.text = ""
	if not _press(station,SAVE) or station.status.text != "Use 1–180 minutes and a draft of up to 8,000 UTF-8 bytes.": return false
	_text(station).text = DRAFT
	_spin(station).value = 2
	_toggle(station).button_pressed = false
	if not _press(station,SAVE) or station.status.text != "Draft and preferences saved locally.": return false
	if not _press(station,"Back to Focus Sanctuary") or station.title.text != SANCTUARY: return false
	return int(_spin(station).value) == 2 and not _shows(station,"Recent sessions") and _rows(station).is_empty()

# After a restart: start a session at the saved default and end it early. Turn recent sessions
# back on in the writing room; both sessions are listed, newest first.
func _early(station: Node) -> bool:
	if not _sanctuary(station) or int(_spin(station).value) != 2 or not _press(station,START): return false
	if not _counting(station,"^(2:00|1:[0-5][0-9]) remaining$") or _press(station,FINISH): return false
	station.status.text = ""
	if not _press(station,STOP) or station.status.text != "Session recorded locally." or not _button(station,START): return false
	if _shows(station,"Recent sessions") or not _rows(station).is_empty() or not _room(station,DRAFT,2,false): return false
	_toggle(station).button_pressed = true
	if not _press(station,SAVE) or station.status.text != "Draft and preferences saved locally.": return false
	return _press(station,"Back to Focus Sanctuary") and _history(station)

# After a last restart everything reads back as left, with no timer and no sound.
func _reopened(station: Node) -> bool:
	var panel: RefCounted = station.poolnet_panel
	if not _sanctuary(station) or not _history(station) or int(_slider(station).value) != 45 or int(_spin(station).value) != 2: return false
	if panel.clock_timer != null or panel.audio != null or _clock(station) != "": return false
	if not _room(station,DRAFT,2,true) or not _press(station,"Back to Focus Sanctuary") or not _press(station,"Back to World Directory"): return false
	return station.title.text == DIRECTORY and _button(station,DOOR)

# Saved sessions this build cannot read: report what the sanctuary shows and whether a new
# session can be started over them. The caller compares the saved bytes.
func _guarded_sessions(station: Node) -> bool:
	if not _sanctuary(station): return false
	var shown: bool = not _rows(station).is_empty() or _clock(station) != "" or _button(station,FINISH)
	var notice := _shows(station,SESSIONS_UNREADABLE)
	station.status.text = ""
	var pressed := _press(station,START)
	var refused: bool = pressed and station.status.text == "The saved POOLNET data is invalid. It was not modified."
	print("POOLNET_DESKTOP_SEEN:" + JSON.stringify({"shown":shown,"notice":notice,"refused":refused}))
	return true

# A saved quiet room this build cannot read whole: report whether the room says so, and try to
# save over it if the room offers to.
func _guarded_room(station: Node) -> bool:
	if not _sanctuary(station) or not _press(station,"Open quiet writing room") or station.title.text != ROOM: return false
	var notice := _shows(station,ROOM_UNREADABLE)
	var offered := _button(station,SAVE)
	if offered:
		_text(station).text = "New words."
		_press(station,SAVE)
	print("POOLNET_DESKTOP_SEEN:" + JSON.stringify({"shown":offered,"notice":notice,"refused":not offered}))
	return true

# A saved ventilation volume this build cannot read: report what the slider shows, whether the
# sanctuary says so, and whether a new volume can be saved over it.
func _guarded_volume(station: Node) -> bool:
	if not _sanctuary(station): return false
	var volume := _slider(station)
	if volume == null: return false
	var shown: bool = int(volume.value) != 0
	var notice := _shows(station,VOLUME_UNREADABLE)
	volume.value = 20
	station.status.text = ""
	var pressed := _press(station,"Save ventilation volume")
	var refused: bool = pressed and station.status.text == VOLUME_UNREADABLE
	print("POOLNET_DESKTOP_SEEN:" + JSON.stringify({"shown":shown,"notice":notice,"refused":refused}))
	return true

# Open the World Directory with its keyboard shortcut and enter the sanctuary.
func _sanctuary(station: Node) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	if you.world != "poolnet" or not you.ride.is_empty(): return false
	_key(station,KEY_F6)
	return station.title.text == DIRECTORY and _press(station,DOOR) and station.title.text == SANCTUARY

# Open the writing room from the sanctuary and compare what it holds.
func _room(station: Node, draft: String, minutes: int, history: bool) -> bool:
	if not _press(station,"Open quiet writing room") or station.title.text != ROOM: return false
	var editor := _text(station)
	var preset := _spin(station)
	var toggle := _toggle(station)
	if editor == null or preset == null or toggle == null: return false
	return editor.text == draft and int(preset.value) == minutes and toggle.button_pressed == history

# A session is counting: the clock shows time remaining, a one-second timer runs for it, and
# only ending early is offered.
func _counting(station: Node, pattern: String) -> bool:
	var panel: RefCounted = station.poolnet_panel
	if not _matches(_clock(station),pattern) or _button(station,START): return false
	if _disabled(station,FINISH) != 1 or _disabled(station,STOP) != 0: return false
	return is_instance_valid(panel.clock_timer) and not panel.clock_timer.is_stopped() and is_equal_approx(panel.clock_timer.wait_time,1.0)

# Both recorded sessions are listed, the one ended early first.
func _history(station: Node) -> bool:
	var rows := _rows(station)
	if station.title.text != SANCTUARY or not _shows(station,"Recent sessions") or rows.size() != 2: return false
	return _matches(rows[0]," UTC · stopped · 0:0\\d$") and _matches(rows[1]," UTC · completed · 1:00$")

# The clock line on the screen, or an empty string when there is none.
func _clock(station: Node) -> String:
	for control: Node in station.features.get_children():
		if control is Label and (control.text.ends_with(" remaining") or control.text in ["Ready to record","Check your device clock","No focus session running"]):
			return control.text
	return ""

# The recorded session lines on the screen, in order.
func _rows(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is Label and " UTC · " in control.text: found.append(control.text)
	return found

func _matches(copy: String, pattern: String) -> bool:
	return RegEx.create_from_string(pattern).search(copy) != null

func _key(station: Node, code: Key) -> void:
	var event := InputEventKey.new()
	event.keycode = code
	event.pressed = true
	station.get_viewport().push_input(event)

# 1 when the button is disabled, 0 when it can be pressed, -1 when there is no such button.
func _disabled(station: Node, caption: String) -> int:
	for control: Node in station.features.get_children():
		if control is Button and control.text == caption: return 1 if control.disabled else 0
	return -1

func _slider(station: Node) -> HSlider:
	for control: Node in station.features.get_children():
		if control is HSlider: return control
	return null

func _spin(station: Node) -> SpinBox:
	for control: Node in station.features.get_children():
		if control is SpinBox: return control
	return null

func _toggle(station: Node) -> CheckButton:
	for control: Node in station.features.get_children():
		if control is CheckButton: return control
	return null

func _captions(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not (control is CheckButton): found.append(control.text)
	return found

func _name(station: Node, world: String) -> String:
	return str(station.world_registry.world(world).get("name",""))

func _text(station: Node) -> TextEdit:
	for control: Node in station.features.get_children():
		if control is TextEdit: return control
	return null

func _press(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not (control is CheckButton) and not control.disabled and control.text == caption:
			control.pressed.emit()
			return true
	return false

func _button(station: Node, caption: String) -> bool:
	return caption in _captions(station)

func _shows(station: Node, copy: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Label and control.text == copy: return true
	return false
