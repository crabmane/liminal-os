extends "res://tests/somnia_desktop_stage.gd"
## One stage per engine process, all against the same disposable profile. Every stage opens
## the made-up outpost life from the World Directory and presses its own buttons. It prints
## everything on the page in order, and what the project screens say beside it, for the driver
## to compare. A button is shown in brackets, and marked when it cannot be used.

const LIFE := "Made-up outpost life"
const LIFE_TITLE := "SOMNIA · Outpost Life (made up)"
const REPLACE := "Replace it with this outpost's first day"
const PASSED := "A made-up day passed. No real work changed."

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() < 2 or args[0] != "--somnia-life-stage" or (core.profile.read_only and args[1] != "broken"):
		printerr("SOMNIA life stage needs a stage name and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		"project": ok = _project(station)
		"look": ok = _life(station)
		"day": ok = await _day(station,args[2])
		"work": ok = _press_task(station,"#2  Second sample · queued") and _press(station,RUN) and station.workbench.task(2).get("state") == "done" and _life(station)
		"move": ok = station.somnia_panel.store.regenerate(args[2],true).get("ok",false) and _life(station) and _stays(station)
		"replace": ok = await _replace(station)
		"input": ok = await _input(station)
		"refused": ok = _life(station) and _stays(station) and not station.somnia_panel.life.start_here().ok
		"broken": ok = _life(station)
		"full": ok = _life(station) and _stays(station)
		"read_only":
			core.profile.read_only = true
			ok = _life(station)
	if ok:
		var lines: Array = station.features.get_children().map(_shown)
		var layout: Dictionary = station.somnia_panel.store.layout()
		# What the project screens say, read from the same process after the made-up day.
		var project := {"report":station.afterhours.operations_report(station.core.usage), "tasks":station.workbench.tasks(),
			"pairs":station.somnia_panel.store.collaborations(station.workbench)}
		print("SOMNIA_LIFE_SEEN:" + JSON.stringify({"lines":lines,"info":station.info.text,"layout":layout,"project":project}))
		print("SOMNIA_LIFE_OK:" + args[1])
	else: printerr("SOMNIA life stage failed: ", args, " | ", station.title.text, " | ", station.status.text)
	quit(0 if ok else 1)

# Real project work beside the story: June's finished sample linked to Research, a second one
# queued for Kit after it, and rooms planned for both.
func _project(station: Node) -> bool:
	var board: RefCounted = station.workbench
	if not board.add("First sample","fixture","June").get("ok",false) or not _press_task(station,"#1  First sample · queued") or not _press(station,RUN): return false
	if not board.add("Second sample","fixture","Kit","",1).get("ok",false) or not station.afterhours.link_task("research",1).get("ok",false): return false
	var store: RefCounted = station.somnia_panel.store
	if not store.regenerate(SEED).get("ok",false): return false
	var rooms: Array = store.layout().rooms
	return store.assign("june",rooms[0].id).get("ok",false) and store.assign("kit",rooms[1].id).get("ok",false) and _life(station)

func _press_task(station: Node, caption: String) -> bool:
	station._task_board()
	return _press(station,caption)

func _life(station: Node) -> bool:
	station._world_panel()
	return _press(station,JOURNAL) and _press(station,LIFE) and station.title.text == LIFE_TITLE

func _shown(control: Node) -> String:
	if control is Label: return control.text
	if control is Button and not (control is OptionButton): return "[%s]%s" % [control.text," (off)" if control.disabled else ""]
	return control.get_class()

# In this state no day may pass, whatever the page offers.
func _stays(station: Node) -> bool:
	return not station.somnia_panel.life.pass_day("tea").ok

func _focused(caption: String) -> bool:
	var focus := root.gui_get_focus_owner()
	return focus is Button and focus.text == caption

func _replace(station: Node) -> bool:
	if not _life(station) or not _press(station,REPLACE) or station.status.text != "A new made-up routine is saved for this outpost.": return false
	await process_frame
	return _focused("Gather moon tea and let a day pass")

# With real key and pointer events: Tab to the page's door and to a day button, Enter on each,
# then a click on another day button. The page is watched for a second after each, so a day or
# a task that came later on its own would be saved and seen by the driver.
func _input(station: Node) -> bool:
	var life: RefCounted = station.somnia_panel.life
	station._world_panel()
	if not _press(station,JOURNAL) or not await _tab_and_enter(station,LIFE) or station.title.text != LIFE_TITLE: return false
	var day: int = life.view().day
	await create_timer(1.0).timeout
	if life.view().day != day or not await _tab_and_enter(station,"Gather lamp oil and let a day pass") or life.view().day != day + 1: return false
	await create_timer(1.0).timeout
	# The new day, what it left and the button just used are all in view.
	var page: Rect2 = station.features.get_parent().get_global_rect()
	for control: Control in station.features.get_children().slice(0,7):
		if not page.encloses(control.get_global_rect()):
			printerr("Out of view after a day: ",_shown(control))
			return false
	if not _focused("Gather lamp oil and let a day pass"): return false
	var target: Control = station.features.get_child(4)
	var at := target.get_global_rect().get_center()
	var motion := InputEventMouseMotion.new()
	motion.position = at
	motion.global_position = at
	root.push_input(motion,true)
	for down: bool in [true,false]:
		var click := InputEventMouseButton.new()
		click.button_index = MOUSE_BUTTON_LEFT
		click.pressed = down
		click.position = at
		click.global_position = at
		root.push_input(click,true)
	await create_timer(1.0).timeout
	return life.view().day == day + 2 and life.view().gathered == "tea"

func _tab_and_enter(station: Node, caption: String) -> bool:
	for turn: int in range(80):
		if _focused(caption): break
		_key(KEY_TAB)
		await process_frame
	if not _focused(caption): return false
	_key(KEY_ENTER)
	await process_frame
	await process_frame
	return true

func _key(code: Key) -> void:
	for down: bool in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.pressed = down
		root.push_input(event)

# Pass a day. The keyboard stays on the button that was used.
func _day(station: Node, supply: String) -> bool:
	var caption := "Gather %s and let a day pass" % supply
	if not _life(station) or not _press(station,caption) or station.status.text != PASSED: return false
	await process_frame
	return _focused(caption)
