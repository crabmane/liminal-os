extends "res://tests/somnia_desktop_stage.gd"
## One stage per engine process, all against the same disposable profile. Every stage opens
## the made-up outpost life from the World Directory and presses its own buttons. It prints
## each line on screen, and the project screens beside it, for the driver to compare.

const LIFE := "Made-up outpost life"
const LIFE_TITLE := "SOMNIA · Outpost Life (made up)"
const REPLACE := "Replace it with this outpost's first day"
const PASSED := "A made-up day passed. No real work changed."

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() < 2 or args[0] != "--somnia-life-stage" or core.profile.read_only:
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
		"move": ok = station.somnia_panel.store.regenerate(args[2],true).get("ok",false) and _life(station)
		"replace": ok = _life(station) and _press(station,REPLACE) and station.status.text == "A new made-up routine is saved for this outpost."
		"refused": ok = _life(station) and not station.features.get_children().any(func(control: Node) -> bool: return control is Button and control.text != "Back to Field Station")
	if ok:
		var lines: Array = station.features.get_children().filter(func(control: Node) -> bool: return control is Label).map(func(control: Node) -> String: return control.text)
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

# Pass a day. The keyboard stays on the button that was used.
func _day(station: Node, supply: String) -> bool:
	var caption := "Gather %s and let a day pass" % supply
	if not _life(station) or not _press(station,caption) or station.status.text != PASSED: return false
	await process_frame
	var focus := root.gui_get_focus_owner()
	return focus is Button and focus.text == caption
