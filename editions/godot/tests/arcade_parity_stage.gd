extends SceneTree
## One stage per engine process, all against the same disposable profile.
## Every stage but "consume" loads the real desktop scene and presses its own Workbench buttons.

const Station = preload("res://Main.tscn")
const Workbench = preload("res://src/workbench.gd")
const TITLE := "Entry point parity sample"
const FOLLOWUP := "Follow-up Arcade sample"
const RUN := "Approve exact input and run"
const HANDOFF := "Approve sample for one offline worker run"
const REVOKE := "Revoke worker approval"
const RESULT := "Original passed: false\nDraft passed: true"

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	# Only the "locked" stage expects another writer's lease; every other stage must own the profile.
	if core == null or args.size() != 2 or args[0] != "--arcade-parity-stage" or core.profile.read_only != (args[1] == "locked"):
		printerr("Arcade parity stage needs one stage name and the matching profile ownership.")
		quit(2)
		return
	var ok := false
	var station: Node = null
	if args[1] != "consume":
		station = Station.instantiate()
		root.add_child(station)
	match args[1]:
		"queue": ok = _queue(station)
		"queue-followup": ok = _queue(station,true)
		"followup-blocked": ok = _followup_blocked(station)
		"run-followup": ok = _approve(station,RUN,2,FOLLOWUP)
		"reopen-followup": ok = _reopen(station,2,FOLLOWUP)
		"run": ok = _approve(station,RUN)
		"handoff", "hold": ok = _approve(station,HANDOFF)
		"reopen": ok = _reopen(station)
		"fresh": ok = _fresh(station)
		"locked": ok = _locked(station)
		"consume": ok = _consume(core)
	if ok:
		print("ARCADE_PARITY_OK:" + args[1])
		if args[1] in ["hold","consume"]:
			# The restart rehearsal kills this process here, while it still owns the profile.
			await create_timer(60.0).timeout
			ok = false
	else:
		printerr("Arcade parity stage failed: ", args[1], " | ", station.status.text if station != null else "")
	quit(0 if ok else 1)

func _queue(station: Node, followup: bool = false) -> bool:
	var before := 1 if followup else 0
	var title := FOLLOWUP if followup else TITLE
	if station.workbench.tasks().size() != before: return false
	station._task_board()
	if not _press(station,"Queue a new task"): return false
	var options: Array = []
	for control: Node in station.features.get_children():
		if control is LineEdit: control.text = title
		elif control is OptionButton: options.append(control)
	# The form lists recipe, Archive note, crew and prerequisite, in that order.
	if options.size() != 4 or options[0].item_count < 1 or options[2].item_count < 3 or options[3].item_count != before + 1: return false
	options[0].select(0)
	options[2].select(before)
	options[3].select(before)
	var crew := "Kit" if followup else "June"
	if options[0].get_item_text(0) != Workbench.RECIPES.fixture or options[2].get_item_text(before) != crew: return false
	if not _press(station,"Queue task"): return false
	var job: Dictionary = station.workbench.task(before + 1)
	return (station.workbench.tasks().size() == before + 1 and job.get("title") == title and job.get("recipe") == "fixture"
		and job.get("crew") == crew and job.get("state") == "queued" and int(job.get("after",-1)) == before
		and job.get("result") == {} and station.profile.state.worker_handoff.is_empty())

func _followup_blocked(station: Node) -> bool:
	return (_open(station,"queued",2,FOLLOWUP) and _shows(station,"Waiting for task #1 to complete.")
		and not _button(station,RUN) and not _button(station,HANDOFF))

func _approve(station: Node, caption: String, id: int = 1, title: String = TITLE) -> bool:
	if not _open(station,"queued",id,title) or not _press(station,caption): return false
	var job: Dictionary = station.workbench.task(id)
	var ticket: Dictionary = station.profile.state.worker_handoff
	if caption == RUN:
		return job.get("state") == "done" and ticket.is_empty() and _shows(station,RESULT) and not _button(station,RUN)
	# A saved handoff runs nothing and takes the desktop's own run button away.
	return (job.get("state") == "queued" and job.get("result") == {} and ticket.get("version") == 3
		and int(ticket.get("id",0)) == id and _button(station,REVOKE) and not _button(station,RUN)
		and not _button(station,HANDOFF))

func _reopen(station: Node, id: int = 1, title: String = TITLE) -> bool:
	if not _open(station,"done",id,title) or not _shows(station,RESULT): return false
	for caption: String in [RUN,HANDOFF,REVOKE,"Cancel queued task"]:
		if _button(station,caption): return false
	return station.profile.state.worker_handoff.is_empty()

func _open(station: Node, state: String, id: int = 1, title: String = TITLE) -> bool:
	station._task_board()
	return _press(station,"#%d  %s · %s" % [id,title,state])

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

# A queued task with no saved approval offers both approvals again and nothing to revoke.
func _fresh(station: Node) -> bool:
	return (_open(station,"queued") and _button(station,RUN) and _button(station,HANDOFF)
		and not _button(station,REVOKE) and station.profile.state.worker_handoff.is_empty()
		and station.workbench.task(1).get("result") == {})

# A desktop opened beside another writer's lease can show the task but cannot change it.
func _locked(station: Node) -> bool:
	if not _open(station,"queued"): return false
	var ticket: Dictionary = station.profile.state.worker_handoff.duplicate(true)
	if not _press(station,RUN if ticket.is_empty() else REVOKE): return false
	var job: Dictionary = station.workbench.task(1)
	return (job.get("state") == "queued" and job.get("result") == {}
		and station.profile.state.worker_handoff == ticket)

# Stands in for a worker that stops right after its first step. The real worker removes the
# saved approval with this same call before it runs anything.
func _consume(core: Node) -> bool:
	if core.profile.state.worker_handoff.get("version") != 3: return false
	return (core.revoke_worker().get("ok",false) and core.profile.state.worker_handoff.is_empty()
		and core.workbench.task(1).get("state") == "queued")
