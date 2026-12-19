extends SceneTree
## One stage per engine process, all against the same disposable profile.
## Every stage loads the real desktop scene and presses its own buttons. Only the Archive
## note is seeded directly; the model task is queued, previewed and approved through the UI.

const Station = preload("res://Main.tscn")
const Workbench = preload("res://src/workbench.gd")
const TITLE := "Interrupted review sample"
const NOTE := "Interrupt fixture"
const MODEL := "fixture-only:local"
const REVIEW := "Review inputs and select model"
const PREVIEW := "Preview exact request"
const SEND := "Approve and send once"
const STAGE := "Save one approval for headless worker"
const CANCEL := "Cancel model request"
const INTERRUPTED := "Interrupted by app close. No automatic retry."
const ANSWER := "Loopback protocol verified."
const KEEP := "Save answer as a new Archive note"

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	# Only the "locked" stage expects another writer's lease; every other stage must own the profile.
	if core == null or args.size() != 2 or args[0] != "--model-interrupt-stage" or core.profile.read_only != (args[1] == "locked"):
		printerr("Model interrupt stage needs one stage name and the matching profile ownership.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		"queue": ok = _queue(station,core)
		"send": ok = _send(station)
		"stage": ok = _stage(station)
		"complete":
			ok = _send(station)
			if ok: ok = await _settled(station)
		"done": ok = _done(station)
		"locked": ok = _locked(station)
		"failed": ok = _failed(station)
	if ok:
		print("MODEL_INTERRUPT_OK:" + args[1])
		if args[1] == "send":
			# The rehearsal kills this process here, while its approved request is in flight.
			await create_timer(60.0).timeout
			ok = false
	else:
		printerr("Model interrupt stage failed: ", args[1], " | ", station.status.text)
	quit(0 if ok else 1)

func _queue(station: Node, core: Node) -> bool:
	if not station.workbench.tasks().is_empty(): return false
	if core.profile.set_value("notes",NOTE,"Synthetic note only.") != OK: return false
	station._task_board()
	if not _press(station,"Queue a new task"): return false
	var options: Array = []
	for control: Node in station.features.get_children():
		if control is LineEdit: control.text = TITLE
		elif control is OptionButton: options.append(control)
	# The form lists recipe, Archive note, crew and prerequisite, in that order.
	if options.size() != 4 or options[0].item_count < 3: return false
	if options[0].get_item_text(2) != Workbench.RECIPES.model: return false
	options[0].select(2)
	options[0].item_selected.emit(2)
	var picked := -1
	for index: int in range(options[1].item_count):
		if options[1].get_item_text(index) == NOTE: picked = index
	if picked < 1 or options[2].item_count < 1: return false
	options[1].select(picked)
	options[2].select(0)
	options[3].select(0)
	if not _press(station,"Queue task"): return false
	var job: Dictionary = station.workbench.task(1)
	return (station.workbench.tasks().size() == 1 and job.get("title") == TITLE and job.get("recipe") == "model"
		and job.get("note") == NOTE and job.get("crew") in Workbench.CREW and job.get("state") == "queued"
		and job.get("result") == {} and station.profile.state.worker_handoff.is_empty())

# Open the queued task, enter the fixture model, confirm the provider notice and preview the exact request.
func _preview(station: Node) -> bool:
	if not _open(station,"queued") or not _press(station,REVIEW): return false
	var filled := 0
	for control: Node in station.features.get_children():
		if control is LineEdit:
			control.text = MODEL
			filled += 1
		elif control is CheckBox:
			control.button_pressed = true
			filled += 1
	if filled != 2 or not _press(station,PREVIEW): return false
	return _button(station,SEND) and _button(station,STAGE)

func _send(station: Node) -> bool:
	if not _preview(station) or not _press(station,SEND): return false
	return (station.workbench.task(1).get("state") == "running" and not station.crew_chat.running.is_empty()
		and _button(station,CANCEL) and station.profile.state.worker_handoff.is_empty())

func _stage(station: Node) -> bool:
	if not _preview(station) or not _press(station,STAGE): return false
	var ticket: Dictionary = station.profile.state.worker_handoff
	var job: Dictionary = station.workbench.task(1)
	# A saved approval sends nothing.
	return (job.get("state") == "queued" and job.get("result") == {} and int(ticket.get("id",0)) == 1
		and ticket.get("model") == MODEL and station.crew_chat.running.is_empty())

# The desktop that sent the request stays open until the reply is saved, then shows it.
func _settled(station: Node) -> bool:
	for tick: int in range(400):
		if station.workbench.task(1).get("state") != "running": break
		await create_timer(.025).timeout
	return _done(station,false)

# A finished review shows the saved answer and offers nothing to send again.
func _done(station: Node, reopen: bool = true) -> bool:
	if reopen and not _open(station,"done"): return false
	if not _shows(station,ANSWER) or not _button(station,KEEP): return false
	for caption: String in [REVIEW,PREVIEW,SEND,STAGE,CANCEL,"Cancel queued task","Approve exact input and run"]:
		if _button(station,caption): return false
	var job: Dictionary = station.workbench.task(1)
	return (job.get("state") == "done" and job.get("result",{}).get("answer") == ANSWER
		and station.crew_chat.running.is_empty() and station.profile.state.worker_handoff.is_empty())

# A desktop opened beside another writer's lease shows the task as running but cannot settle it.
func _locked(station: Node) -> bool:
	if not _open(station,"running") or not _press(station,CANCEL): return false
	var job: Dictionary = station.workbench.task(1)
	return job.get("state") == "running" and job.get("result") == {} and station.crew_chat.running.is_empty()

# After recovery the task reads as failed with the fixed reason and offers nothing to send or retry.
func _failed(station: Node) -> bool:
	if not _open(station,"failed") or not _shows(station,INTERRUPTED): return false
	for caption: String in [REVIEW,PREVIEW,SEND,STAGE,CANCEL,"Cancel queued task","Approve exact input and run"]:
		if _button(station,caption): return false
	var job: Dictionary = station.workbench.task(1)
	return (job.get("result") == {"error":INTERRUPTED} and station.crew_chat.running.is_empty()
		and station.profile.state.worker_handoff.is_empty())

func _open(station: Node, state: String) -> bool:
	station._task_board()
	return _press(station,"#%d  %s · %s" % [1,TITLE,state])

func _press(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and control.text == caption:
			control.pressed.emit()
			return true
	return false

func _button(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and control.text == caption: return true
	return false

func _shows(station: Node, copy: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Label and control.text == copy: return true
	return false
