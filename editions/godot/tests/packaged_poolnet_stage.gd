extends SceneTree
## The POOLNET keyboard journey in fixtures/packaged-poolnet.json, on the real desktop scene,
## one engine process for each list. Every key is sent to the window as a press and a release;
## a letter carries its character, as a keyboard's does. After each step this prints where the
## keyboard focus rests and what the watched part of the profile file on disk holds. The focus
## must be what the fixture says; packaged_poolnet_source_smoke.py checks what was saved, since
## a session is saved with the clock's reading. The packaged rehearsal sends the same keys
## through X11, where the focus cannot be read. "probe" uses a profile of its own and lists the
## focus order on each screen the fixture counts Tab presses on, so a changed screen shows its
## new counts.

const Station = preload("res://Main.tscn")
const FIXTURE := "res://tests/fixtures/packaged-poolnet.json"
const PROFILE := "user://colony-v1.json"
const DOOR := "POOLNET focus sanctuary"
const START := "Start quiet focus session"
const NAMED := {"F6": KEY_F6, "Tab": KEY_TAB, "Return": KEY_ENTER, "Right": KEY_RIGHT, "Escape": KEY_ESCAPE, "End": KEY_END, "space": KEY_SPACE}

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	var plan: Variant = JSON.parse_string(FileAccess.get_file_as_string(FIXTURE))
	if core == null or args.size() != 2 or args[0] != "--packaged-poolnet-stage" or core.profile.read_only or not plan is Dictionary:
		printerr("Packaged POOLNET stage needs one list name, the fixture, and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	await process_frame
	var ok := false
	if args[1] == "probe": ok = await _probe(station)
	elif plan.has(args[1]) and plan[args[1]] is Array: ok = await _journey(station,plan[args[1]],plan.watched)
	# Let a stopped sound and a closed screen be released before the process ends.
	await create_timer(0.3).timeout
	if ok: print("PACKAGED_POOLNET_STAGE_OK:" + args[1])
	else: printerr("Packaged POOLNET stage failed: ", args[1], " | ", station.title.text, " | ", station.status.text)
	quit(0 if ok else 1)

func _journey(station: Node, steps: Array, watched: Array) -> bool:
	for step: Dictionary in steps:
		var names := _names(step)
		if names.is_empty(): return false
		for name: String in names:
			if not _key(station,name): return false
		await process_frame
		await process_frame
		var seen := {"name":step.name, "focus":_where(station), "saved":_saved(watched), "title":station.title.text, "status":station.status.text}
		print("PACKAGED_POOLNET_SEEN:" + JSON.stringify(seen))
		if seen.focus != step.focus: return false
	return true

# The step's keys in order: one for each letter of "type", or "key" pressed "times" times.
func _names(step: Dictionary) -> Array:
	var names := []
	if step.has("type"):
		for letter: String in str(step.type): names.append("space" if letter == " " else letter)
	else:
		for press in int(step.get("times",0)): names.append(str(step.get("key","")))
	return names

# The focus order forwards on the directory, on the sanctuary before and during a session, and
# from the writing room's Save button.
func _probe(station: Node) -> bool:
	var seen := {}
	_key(station,"F6")
	seen.directory = [_where(station)] + _walk(station,14)
	if not _enter(station): return false
	seen.sanctuary = [_where(station)] + _walk(station,9)
	if not _enter(station) or not _reach(station,START): return false
	_key(station,"Return")
	await process_frame
	seen.session_running = [_where(station)] + _walk(station,9)
	if not _enter(station): return false
	_key(station,"Return")
	_key(station,"a")
	_key(station,"Escape")
	await process_frame
	seen.writing_room_from_save = [_where(station)] + _walk(station,4)
	print("PACKAGED_POOLNET_PROBE:" + JSON.stringify(seen))
	return true

# Open the directory and go through the POOLNET door.
func _enter(station: Node) -> bool:
	_key(station,"F6")
	if not _reach(station,DOOR): return false
	_key(station,"Return")
	return station.title.text == "POOLNET · Focus Sanctuary"

func _reach(station: Node, caption: String) -> bool:
	for press in 40:
		if _where(station) == caption: return true
		_key(station,"Tab")
	return false

func _walk(station: Node, presses: int) -> Array:
	var found := []
	for press in presses:
		_key(station,"Tab")
		found.append(_where(station))
	return found

func _key(station: Node, name: String) -> bool:
	var code: int = 0
	var character: int = 0
	if NAMED.has(name):
		code = int(NAMED[name])
		if name == "space": character = 32
	elif name.length() == 1 and name >= "a" and name <= "z":
		character = name.unicode_at(0)
		code = int(KEY_A) + character - 97
	if code == 0: return false
	for down: bool in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code as Key
		event.physical_keycode = code as Key
		event.pressed = down
		if down: event.unicode = character
		station.get_viewport().push_input(event)
	return true

func _where(station: Node) -> String:
	var at := station.get_viewport().gui_get_focus_owner()
	if at == null: return "nothing"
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
