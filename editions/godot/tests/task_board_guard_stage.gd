extends SceneTree
## One stage per engine process, all against the same disposable profile.
## Every stage loads the real desktop scene and presses Command Mode's own buttons.

const Station = preload("res://Main.tscn")
const Workbench = preload("res://src/workbench.gd")
const FIRST := "Finished before the format changed"
const SECOND := "Still waiting"
const THIRD := "Queued by this build"
const RUN := "Approve exact input and run"
const NOTICE := "The saved task board uses a format this build cannot read. It is shown empty and nothing will be saved over it."
const REFUSED := "The saved task board uses a format this build cannot read. Nothing was changed."

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 2 or args[0] != "--task-board-guard-stage" or core.profile.read_only:
		printerr("Task board guard stage needs one stage name and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		"fill": ok = _fill(station)
		"guarded-queue": ok = _guarded_queue(station)
		"guarded-pause": ok = _guarded_pause(station)
		"readable": ok = _readable(station)
	if ok: print("TASK_BOARD_GUARD_OK:" + args[1])
	else: printerr("Task board guard stage failed: ", args[1], " | ", station.status.text)
	quit(0 if ok else 1)

# A fresh profile: run one sample and leave a second one queued.
func _fill(station: Node) -> bool:
	if not station.workbench.tasks().is_empty(): return false
	station._task_board()
	if _shows(station,NOTICE) or not _queue(station,FIRST) or station.status.text == REFUSED: return false
	station._task_board()
	if not _press(station,"#1  %s · queued" % FIRST) or not _press(station,RUN): return false
	if not _queue(station,SECOND): return false
	return (station.workbench.task(1).get("state") == "done" and station.workbench.task(2).get("state") == "queued"
		and station.workbench.tasks().size() == 2)

# Opened on a task board in another format: Command Mode says so and a new task is refused.
func _guarded_queue(station: Node) -> bool:
	station._task_board()
	var told := _shows(station,NOTICE) and not _listed(station)
	# Fill in and press the form whatever the screen says, so the orchestrator sees what queueing does to the file.
	var pressed := _queue(station,THIRD)
	return told and pressed and station.status.text == REFUSED and station.workbench.tasks().is_empty()

# Opened on a task board in another format: pausing dispatch is refused as well.
func _guarded_pause(station: Node) -> bool:
	station._task_board()
	var told := _shows(station,NOTICE) and not _listed(station)
	var pressed := _press(station,"Pause dispatch and cancel reply")
	return told and pressed and station.status.text == REFUSED and not station.workbench.board.paused

# The same board in the supported format is read as saved and a new task is saved.
func _readable(station: Node) -> bool:
	station._task_board()
	if _shows(station,NOTICE) or not _button(station,"#1  %s · done" % FIRST) or not _button(station,"#2  %s · queued" % SECOND): return false
	if not _queue(station,THIRD) or station.status.text == REFUSED: return false
	var job: Dictionary = station.workbench.task(3)
	return job.get("title") == THIRD and job.get("state") == "queued" and station.workbench.tasks().size() == 3

# Open the form from Command Mode, queue one offline sample for June and report whether the button was pressed.
func _queue(station: Node, title: String) -> bool:
	station._task_board()
	if not _press(station,"Queue a new task"): return false
	var options: Array = []
	for control: Node in station.features.get_children():
		if control is LineEdit: control.text = title
		elif control is OptionButton: options.append(control)
	# The form lists recipe, Archive note, crew and prerequisite, in that order.
	if options.size() != 4 or options[2].item_count < 3: return false
	options[0].select(0)
	options[2].select(0)
	options[3].select(0)
	if options[0].get_item_text(0) != Workbench.RECIPES.fixture or options[2].get_item_text(0) != "June": return false
	return _press(station,"Queue task")

# True when Command Mode lists any task row.
func _listed(station: Node) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and control.text.begins_with("#"): return true
	return false

func _press(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not control.disabled and control.text == caption:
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
