extends "res://tests/model_interrupt_stage.gd"
## The interrupt rehearsal's desktop stages, with the fixture model named by the rehearsal and
## stages for a reply the app has to refuse. Every stage loads the real desktop scene and
## presses its own buttons; nothing here calls the transport or the task board directly.

var model := ""

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 4 or args[0] != "--model-reply-guard-stage" or core.profile.read_only:
		printerr("Model reply guard stage needs a stage, a fixture model and the expected text, and must own the profile.")
		quit(2)
		return
	model = args[2]
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		# Queue the review, preview the exact request and save one approval for the worker.
		"arm": ok = _queue(station,core) and _arm(station)
		# Queue the review, send it with the approve button and stay open until the reply is settled.
		"send":
			ok = _queue(station,core) and _send(station)
			if ok: ok = await _refused_here(station,args[3])
		"refused": ok = _refused(station,args[3],true)
		"cut": ok = _cut(station,int(args[3]))
	if ok:
		print("MODEL_REPLY_GUARD_OK:" + args[1])
	else:
		printerr("Model reply guard stage failed: ", args[1], " | ", station.status.text)
	quit(0 if ok else 1)

# The same form as the interrupt rehearsal, filled with this run's fixture model.
func _preview(station: Node) -> bool:
	if not _open(station,"queued") or not _press(station,REVIEW): return false
	var filled := 0
	for control: Node in station.features.get_children():
		if control is LineEdit:
			control.text = model
			filled += 1
		elif control is CheckBox:
			control.button_pressed = true
			filled += 1
	if filled != 2 or not _press(station,PREVIEW): return false
	return _button(station,SEND) and _button(station,STAGE)

func _arm(station: Node) -> bool:
	if not _preview(station) or not _press(station,STAGE): return false
	var ticket: Dictionary = station.profile.state.worker_handoff
	var job: Dictionary = station.workbench.task(1)
	# A saved approval sends nothing.
	return (job.get("state") == "queued" and job.get("result") == {} and int(ticket.get("id",0)) == 1
		and ticket.get("model") == model and station.crew_chat.running.is_empty())

# The desktop that sent the request is still showing the task when the reply is refused.
func _refused_here(station: Node, reason: String) -> bool:
	for tick: int in range(400):
		if station.workbench.task(1).get("state") != "running": break
		await create_timer(.025).timeout
	return station.status.text == reason and _refused(station,reason,false)

# A refused reply reads as failed with the fixed reason, and offers nothing to send, keep or retry.
func _refused(station: Node, reason: String, reopen: bool) -> bool:
	if reopen and not _open(station,"failed"): return false
	if not _shows(station,reason): return false
	for caption: String in [REVIEW,PREVIEW,SEND,STAGE,CANCEL,KEEP,"Cancel queued task","Approve exact input and run"]:
		if _button(station,caption): return false
	var job: Dictionary = station.workbench.task(1)
	var result: Dictionary = job.get("result",{})
	return (job.get("state") == "failed" and result.get("error") == reason and not result.has("answer")
		and station.crew_chat.running.is_empty() and station.profile.state.worker_handoff.is_empty())

# A reply longer than the app keeps is saved and shown as its first characters only.
func _cut(station: Node, length: int) -> bool:
	if not _open(station,"done") or not _button(station,KEEP): return false
	var job: Dictionary = station.workbench.task(1)
	var answer: String = job.get("result",{}).get("answer","")
	return (job.get("state") == "done" and answer.length() == length and _shows(station,answer)
		and station.crew_chat.running.is_empty() and station.profile.state.worker_handoff.is_empty())
