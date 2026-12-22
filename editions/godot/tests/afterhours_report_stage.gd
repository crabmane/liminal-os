extends "res://tests/afterhours_desktop_stage.gd"
## One stage per engine process, all against the same disposable profile. Every stage loads the
## real desktop scene and presses its own buttons. Only the Archive note is seeded directly.
## The report is read off the screen and printed; the driver compares it with what its own
## provider fixture sent.

const NOTE := "Harbor notes"
const MODEL := "fixture-only:local"
const REPORT := "AFTERHOURS · Measured Operations Report"
const OPEN_REPORT := "Measured operations report"
const SAVE_REPORT := "Save this report locally as JSON"

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() < 2 or args[0] != "--afterhours-report-stage" or (core.profile.read_only and args[1] != "broken"):
		printerr("AFTERHOURS report stage needs a stage name and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		"empty": ok = _report(station)
		"job": ok = await _job(station,core,args[2],args[3],args[4])
		"chat": ok = await _chat(station,args[2])
		"link": ok = _link_all(station)
		"send": ok = _hand_over(station)
		"receive": ok = _acknowledge(station)
		"report": ok = _report(station) and _save(station)
		"changed": ok = _changed(station)
		"read_only": ok = _read_only(station,core)
		"stale": ok = _stale(station)
		"refused", "broken": ok = _refused(station)
	if ok: print("AFTERHOURS_REPORT_OK:" + args[1])
	else: printerr("AFTERHOURS report stage failed: ", args, " | ", station.title.text, " | ", station.status.text)
	quit(0 if ok else 1)

# Queue one model task on the Workbench form, approve the exact request and wait for the reply.
func _job(station: Node, core: Node, title: String, crew: String, outcome: String) -> bool:
	if not core.profile.state.notes.has(NOTE) and core.profile.set_value("notes",NOTE,"NOTE_MARKER_71 synthetic note.") != OK: return false
	var id: int = station.workbench.tasks().size() + 1
	station._task_board()
	if not _press(station,"Queue a new task"): return false
	var options: Array = []
	for control: Node in station.features.get_children():
		if control is LineEdit: control.text = title
		elif control is OptionButton: options.append(control)
	# The form lists recipe, Archive note, crew and prerequisite, in that order.
	options[0].select(2)
	options[0].item_selected.emit(2)
	if not _choose(options[1],NOTE) or not _choose(options[2],crew) or not _press(station,"Queue task"): return false
	station._task_board()
	if not _press(station,"#%d  %s · queued" % [id,title]) or not _press(station,"Review inputs and select model"): return false
	if not _approve(station): return false
	await _answered(station)
	return station.workbench.task(id).get("state") == outcome and station.workbench.task(id).get("crew") == crew

func _chat(station: Node, prompt: String) -> bool:
	station._show_chat("June","")
	for control: Node in station.features.get_children():
		if control is TextEdit: control.text = prompt
	if not _approve(station): return false
	await _answered(station)
	return station.crew_chat.history("June").size() == 1

func _approve(station: Node) -> bool:
	for control: Node in station.features.get_children():
		if control is LineEdit: control.text = MODEL
		elif control is CheckBox: control.button_pressed = true
	return _press(station,"Preview exact request") and _press(station,"Approve and send once") and not station.crew_chat.running.is_empty()

func _answered(station: Node) -> void:
	for tick: int in range(400):
		if station.crew_chat.running.is_empty(): break
		await create_timer(.025).timeout

func _choose(list: OptionButton, caption: String) -> bool:
	for index: int in range(list.item_count):
		if list.get_item_text(index) == caption:
			list.select(index)
			return true
	return false

# June's first task to Research, Kit's two to Engineering, Moss's two to Operations.
# June's second task stays in no department.
func _link_all(station: Node) -> bool:
	for step: Array in [["Research · 0 tracked · June","#1 "],["Engineering · 0 tracked · Kit","#2 "],["Engineering · 1 tracked · Kit","#3 "],
			["Operations · 0 tracked · Moss","#4 "],["Operations · 1 tracked · Moss","#5 "]]:
		if not _mall_floor(station) or not _press(station,step[0]): return false
		var chosen := false
		for control: Node in station.features.get_children():
			if control is OptionButton:
				for index: int in range(control.item_count):
					if control.get_item_text(index).begins_with(step[1]):
						control.select(index)
						chosen = true
		if not chosen or not _press(station,"Link existing task"): return false
	return station.afterhours.tasks("research").size() == 1 and station.afterhours.tasks("engineering").size() == 2

func _hand_over(station: Node) -> bool:
	return (_mall_floor(station) and _press(station,"Research · 1 tracked · June") and _press(station,PREPARE)
		and _press(station,"Engineering") and _press(station,CONFIRM)
		and station.status.text == "Local handoff added to the receiving department.")

func _acknowledge(station: Node) -> bool:
	return (_mall_floor(station) and _press(station,"Engineering · 2 tracked · Kit") and _press(station,ACK)
		and station.status.text == "Receipt saved locally. No task was started or reassigned.")

# Open the report from the floor, print every line of it and the text a saved file would hold.
func _report(station: Node) -> bool:
	if not _mall_floor(station) or not _press(station,OPEN_REPORT) or station.title.text != REPORT: return false
	var lines := []
	var payload := ""
	for control: Node in station.features.get_children():
		if control is Label: lines.append(control.text)
		elif control is TextEdit: payload = control.text
	print("AFTERHOURS_REPORT_SEEN:" + JSON.stringify({"lines":lines,"payload":payload}))
	return not payload.is_empty() and _button(station,SAVE_REPORT)

func _save(station: Node) -> bool:
	if not _press(station,SAVE_REPORT) or station.status.text != "Operations report saved locally.": return false
	print("AFTERHOURS_REPORT_SAVED:" + station.info.text.trim_prefix("Saved to: "))
	return true

# The records change while the report is open: the reviewed text is no longer what would be saved.
func _stale(station: Node) -> bool:
	if not _report(station) or not station.afterhours.unlink_task("research",1).get("ok",false): return false
	if not _press(station,SAVE_REPORT) or station.status.text != "The records changed. Review a fresh report.": return false
	return station.afterhours.link_task("research",1).get("ok",false)

# A pending handoff whose task was unlinked can no longer be acknowledged; the report says so.
func _changed(station: Node) -> bool:
	return (station.afterhours.unlink_task("research",1).get("ok",false) and _report(station)
		and station.afterhours.link_task("research",1).get("ok",false))

# As in a second window, which holds what it read when it started and cannot save.
func _read_only(station: Node, core: Node) -> bool:
	core.profile.read_only = true
	return (_report(station) and "read it when it started" in station.info.text and not "saved now" in station.info.text
		and not _press(station,SAVE_REPORT))

# A record this build cannot read whole: the report says which and offers nothing to save.
func _refused(station: Node) -> bool:
	if not _mall_floor(station) or not _press(station,OPEN_REPORT) or station.title.text != REPORT: return false
	var labels: Array = station.features.get_children().filter(func(control: Node) -> bool: return control is Label)
	print("AFTERHOURS_REPORT_REFUSED:" + (labels[0].text if labels.size() == 1 else ""))
	return labels.size() == 1 and not _button(station,SAVE_REPORT)
