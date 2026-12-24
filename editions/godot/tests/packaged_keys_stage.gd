extends SceneTree
## The keyboard journey in fixtures/packaged-keys.json, on the real desktop scene, one engine
## process for each list. Every key is sent to the window as a press and a release. After each
## step this prints where the keyboard focus rests and what the profile file on disk holds, and
## both must be what the fixture says. The packaged rehearsal sends the same keys through X11,
## where the focus cannot be read. "probe" changes nothing: it lists the focus order around the
## two places where the fixture counts Tab presses, so a changed screen shows its new counts.

const Station = preload("res://Main.tscn")
const FIXTURE := "res://tests/fixtures/packaged-keys.json"
const PROFILE := "user://colony-v1.json"
const KEYS := {"F6": [KEY_F6,false], "Tab": [KEY_TAB,false], "shift+Tab": [KEY_TAB,true], "Return": [KEY_ENTER,false], "Right": [KEY_RIGHT,false], "Left": [KEY_LEFT,false], "Up": [KEY_UP,false], "Down": [KEY_DOWN,false]}

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	var plan: Variant = JSON.parse_string(FileAccess.get_file_as_string(FIXTURE))
	if core == null or args.size() != 2 or args[0] != "--packaged-keys-stage" or core.profile.read_only or not plan is Dictionary:
		printerr("Packaged keys stage needs one list name, the fixture, and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	await process_frame
	var ok := false
	if args[1] == "probe": ok = await _probe(station)
	elif plan.has(args[1]) and plan[args[1]] is Array: ok = await _journey(station,plan[args[1]],plan.watched)
	if ok: print("PACKAGED_KEYS_STAGE_OK:" + args[1])
	else: printerr("Packaged keys stage failed: ", args[1], " | ", station.title.text, " | ", station.status.text)
	quit(0 if ok else 1)

func _journey(station: Node, steps: Array, watched: Array) -> bool:
	for step: Dictionary in steps:
		if not KEYS.has(step.key): return false
		for press in int(step.times): _key(station,step.key)
		await process_frame
		await process_frame
		var seen := {"name":step.name, "focus":_where(station), "saved":_saved(watched), "title":station.title.text, "status":station.status.text}
		print("PACKAGED_KEYS_SEEN:" + JSON.stringify(seen))
		if step.has("window") and station.get_window().title != step.window: return false
		if seen.focus != step.focus or JSON.stringify(seen.saved) != JSON.stringify(step.saved): return false
	return true

# The focus order backwards from the directory's picker, and forwards from the floor once the
# Atrium's comfort settings are open.
func _probe(station: Node) -> bool:
	var back := []
	var on := []
	_key(station,"F6")
	for press in 12:
		_key(station,"shift+Tab")
		back.append(_where(station))
	_key(station,"F6")
	var reached := false
	for press in 80:
		if _where(station) == "Local floor":
			reached = true
			break
		_key(station,"shift+Tab")
	if not reached: return false
	_key(station,"Return")
	_key(station,"Return")
	await process_frame
	for press in 16:
		_key(station,"Tab")
		on.append(_where(station))
	print("PACKAGED_KEYS_PROBE:" + JSON.stringify({"back_from_picker":back, "on_from_floor":on}))
	return not FileAccess.file_exists(PROFILE)

func _key(station: Node, name: String) -> void:
	for down: bool in [true,false]:
		var event := InputEventKey.new()
		event.keycode = KEYS[name][0]
		event.shift_pressed = KEYS[name][1]
		event.pressed = down
		station.get_viewport().push_input(event)

func _where(station: Node) -> String:
	var at := station.get_viewport().gui_get_focus_owner()
	if at == null: return "nothing"
	if at == station.floor_view: return "floor"
	if at == station.directory: return "district picker"
	if at is OptionButton: return "picker"
	if at is Button: return at.text
	return at.get_class()

# The watched part of the profile file as it is on disk; null where there is no file.
func _saved(watched: Array) -> Variant:
	if not FileAccess.file_exists(PROFILE): return null
	var all: Variant = JSON.parse_string(FileAccess.get_file_as_string(PROFILE))
	if not all is Dictionary: return "unreadable"
	var part := {}
	for field: String in watched: part[field] = all.get(field)
	return part
