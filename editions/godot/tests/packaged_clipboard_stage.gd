extends SceneTree
## One keyboard route from fixtures/packaged-clipboard.json, on the real desktop scene, with the
## fixture's saved profile already in place. Every key is sent to the window as a press and a
## release. After each step this prints where the keyboard focus rests and which screen is
## showing, and both must be what the fixture says. Where the focus rests on a text box, its
## text is printed too: the reviewed export a Copy button would hand to the clipboard, or a
## draft with a typed tab in it. The step marked "copies" is not pressed: a headless desktop has
## no clipboard. The packaged rehearsals press it and read the clipboard.

const Station = preload("res://Main.tscn")
const FIXTURE := "res://tests/fixtures/packaged-clipboard.json"
const KEYS := {"F6": [KEY_F6,false], "Tab": [KEY_TAB,false], "shift+Tab": [KEY_TAB,true], "Return": [KEY_ENTER,false], "Escape": [KEY_ESCAPE,false]}

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	var plan: Variant = JSON.parse_string(FileAccess.get_file_as_string(FIXTURE))
	if core == null or args.size() != 2 or args[0] != "--packaged-clipboard-stage" or core.profile.read_only or not plan is Dictionary or not plan.routes.get(args[1]) is Array:
		printerr("Packaged clipboard stage needs one route name, the fixture, and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	await process_frame
	var ok := true
	for step: Dictionary in plan.routes[args[1]]:
		if step.has("copies"): break
		if not KEYS.has(step.key):
			ok = false
			break
		for press in int(step.times): _key(station,step.key)
		await process_frame
		await process_frame
		var at := station.get_viewport().gui_get_focus_owner()
		var seen := {"name":step.name, "focus":_where(station,at), "title":station.title.text}
		if at is TextEdit: seen.text = at.text
		print("PACKAGED_CLIPBOARD_SEEN:" + JSON.stringify(seen))
		if seen.focus != step.focus or seen.title != step.title:
			ok = false
			break
	if ok: print("PACKAGED_CLIPBOARD_STAGE_OK:" + args[1])
	else: printerr("Packaged clipboard stage failed: ", args[1], " | ", station.title.text, " | ", station.status.text)
	quit(0 if ok else 1)

func _key(station: Node, name: String) -> void:
	for down: bool in [true,false]:
		var event := InputEventKey.new()
		event.keycode = KEYS[name][0]
		event.shift_pressed = KEYS[name][1]
		event.pressed = down
		station.get_viewport().push_input(event)

func _where(station: Node, at: Control) -> String:
	if at == null: return "nothing"
	if at == station.floor_view: return "floor"
	if at == station.directory: return "district picker"
	if at is OptionButton: return "picker"
	if at is Button: return at.text
	return at.get_class()
