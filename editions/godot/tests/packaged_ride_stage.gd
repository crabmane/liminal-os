extends SceneTree
## The train journey in fixtures/packaged-ride.json, on the real desktop scene, one engine
## process for each list. Every key is sent to the window as a press and a release. A step
## with "wait" sends nothing and waits for the profile file to change, which the app does by
## itself when a ride is due. After each step this prints where the keyboard focus rests and
## the profile file as it is on disk, as text, so no clock reading is rounded on the way. The
## focus must be what the fixture says; packaged_ride_source_smoke.py checks what was saved,
## since a ride is saved with the clock's reading. The packaged rehearsal sends the same keys
## through X11, where the focus cannot be read. "probe" uses a profile of its own and lists
## the focus order on each screen the fixture counts Tab presses on, so a changed screen
## shows its new counts.

const Station = preload("res://Main.tscn")
const FIXTURE := "res://tests/fixtures/packaged-ride.json"
const PROFILE := "user://colony-v1.json"
const BOARD := "Board to ETERNAL TRANSIT"
const REVIEW := "Review cancellation"
const NAMED := {"F6": KEY_F6, "Tab": KEY_TAB, "Return": KEY_ENTER}

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	var plan: Variant = JSON.parse_string(FileAccess.get_file_as_string(FIXTURE))
	if core == null or args.size() != 2 or args[0] != "--packaged-ride-stage" or core.profile.read_only or not plan is Dictionary:
		printerr("Packaged ride stage needs one list name, the fixture, and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	await process_frame
	var ok := false
	if args[1] == "probe": ok = await _probe(station)
	elif plan.has(args[1]) and plan[args[1]] is Array: ok = await _journey(station,plan[args[1]])
	await create_timer(0.3).timeout
	if ok: print("PACKAGED_RIDE_STAGE_OK:" + args[1])
	else: printerr("Packaged ride stage failed: ", args[1], " | ", station.title.text, " | ", station.status.text)
	quit(0 if ok else 1)

func _journey(station: Node, steps: Array) -> bool:
	for step: Dictionary in steps:
		if step.has("wait"):
			# The app saves an arrival by itself once the ride is due; give it twice the ride.
			var before: Variant = _raw()
			var tries := 0
			while _raw() == before and tries < 96:
				await create_timer(0.25).timeout
				tries += 1
		else:
			for press in int(step.get("times",0)):
				if not _key(station,str(step.get("key",""))): return false
		await process_frame
		await process_frame
		var seen := {"name":step.name, "focus":_where(station), "raw":_raw(), "title":station.title.text, "status":station.status.text}
		print("PACKAGED_RIDE_SEEN:" + JSON.stringify(seen))
		if seen.focus != step.focus: return false
	return true

# The focus order forwards on the directory at the mall, on it once aboard, and on the
# cancellation review, from wherever the focus rests when each opens.
func _probe(station: Node) -> bool:
	var seen := {}
	_key(station,"F6")
	seen.directory_at_the_mall = [_where(station)] + _walk(station,3)
	_key(station,"F6")
	if not _reach(station,BOARD): return false
	_key(station,"Return")
	await process_frame
	seen.directory_aboard = [_where(station)] + _walk(station,3)
	_key(station,"F6")
	if not _reach(station,REVIEW): return false
	_key(station,"Return")
	await process_frame
	seen.cancellation_review = [_where(station)] + _walk(station,30)
	print("PACKAGED_RIDE_PROBE:" + JSON.stringify(seen))
	return true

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
	if not NAMED.has(name): return false
	for down: bool in [true,false]:
		var event := InputEventKey.new()
		event.keycode = int(NAMED[name]) as Key
		event.physical_keycode = int(NAMED[name]) as Key
		event.pressed = down
		station.get_viewport().push_input(event)
	return true

func _where(station: Node) -> String:
	var at := station.get_viewport().gui_get_focus_owner()
	if at == null: return "nothing"
	if at is OptionButton: return "picker"
	if at is Button: return at.text
	return at.get_class()

# The profile file as it is on disk; null where there is no file.
func _raw() -> Variant:
	if not FileAccess.file_exists(PROFILE): return null
	return FileAccess.get_file_as_string(PROFILE)
