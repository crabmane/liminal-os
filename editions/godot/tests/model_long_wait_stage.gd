extends "res://tests/model_interrupt_stage.gd"
## Stages for the reply time limit a person picks on the approval screen.
## Every stage loads the real desktop scene and presses its own buttons, one engine process
## each. A fixture model name tells the loopback endpoint how late to answer.

const ReplyWait = preload("res://src/reply_wait.gd")
const Handoff = preload("res://src/approved_handoff.gd")
const MINUTES := {120: 2, 300: 5, 600: 10, 1800: 30}
const CHOICE := "Wait up to %d minutes for the reply"
const LATE := "Late reply kept."
const FAILED := "The model request failed, was redirected, or timed out."
const STOPPED := "Cancelled by user."
const REFUSED := "The reply time limit must be 2, 5, 10 or 30 minutes. No request was sent."
const INVALID := "The worker approval expired or was invalid. A fresh approval is needed."
const SAVED := "Worker approval saved for 10 minutes. No request has been sent."
const EXPIRES := "The approval expires 10 minutes after it was saved."
const WORKER_WAIT := " The worker will wait up to %d minutes for the reply."

var model := ""

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 4 or args[0] != "--model-long-wait-stage" or core.profile.read_only or int(args[3]) not in MINUTES:
		printerr("Model long wait stage needs a stage, a fixture model and a reply limit of 120, 300, 600 or 1800, and must own the profile.")
		quit(2)
		return
	model = args[2]
	var seconds := int(args[3])
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		# What the limit may be, everywhere it is read. Nothing is sent.
		"checks": ok = _queue(station,core) and _checks(station,core)
		# Queue the review, pick the limit, and save one approval for the worker.
		"arm": ok = _queue(station,core) and _arm(station,seconds)
		# Queue the review, pick the limit, send it and stay open until the late reply is saved.
		"send":
			ok = _queue(station,core) and _send_with(station,seconds)
			if ok: ok = await _kept_here(station,seconds)
		# The same, and press cancel once the old limit has passed.
		"cancel":
			ok = _queue(station,core) and _send_with(station,seconds)
			if ok: ok = await _cancel_late(station)
		"kept": ok = _kept(station,true)
		"lost": ok = _lost(station)
		"stopped": ok = _stopped(station,true)
	if ok:
		print("MODEL_LONG_WAIT_OK:" + args[1])
	else:
		printerr("Model long wait stage failed: ", args[1], " | ", station.status.text)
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

# The approval screen offers exactly four limits, the default first and already chosen.
func _limit(station: Node, seconds: int) -> bool:
	var found := 0
	for control: Node in station.features.get_children():
		if not (control is OptionButton) or control.get_item_text(0) != CHOICE % 2: continue
		if control.item_count != 4 or control.selected != 0: return false
		for index: int in range(4):
			if control.get_item_text(index) != CHOICE % [2,5,10,30][index]: return false
		control.select([120,300,600,1800].find(seconds))
		found += 1
	return found == 1

func _arm(station: Node, seconds: int) -> bool:
	if not _preview(station) or not _limit(station,seconds) or not _press(station,STAGE): return false
	var longer := seconds != 120
	var extra: String = WORKER_WAIT % MINUTES[seconds] if longer else ""
	if station.status.text != SAVED + extra: return false
	var ticket: Dictionary = station.profile.state.worker_handoff
	var job: Dictionary = station.workbench.task(1)
	# The default limit saves the record every build already reads. A longer one is its own version.
	if longer and (ticket.get("version") != 4 or ticket.size() != 11 or ticket.get("wait") != seconds): return false
	if not longer and (ticket.get("version") != 2 or ticket.size() != 10 or ticket.has("wait")): return false
	# A saved approval sends nothing.
	if (job.get("state") != "queued" or job.get("result") != {} or int(ticket.get("id",0)) != 1 or ticket.get("model") != model
			or not station.crew_chat.running.is_empty() or station.crew_chat.waiting != 0): return false
	# The task says what was saved, limit included, before the app is closed for the worker.
	if not _open(station,"queued"): return false
	for control: Node in station.features.get_children():
		if control is Label and control.text.begins_with("Worker approval saved. Earliest local start: "):
			return control.text.ends_with(". Close this app before running the worker. " + EXPIRES + extra)
	return false

func _send_with(station: Node, seconds: int) -> bool:
	if not _preview(station) or not _limit(station,seconds) or not _press(station,SEND): return false
	var chat: Node = station.crew_chat
	var requests: Array = chat.find_children("*","HTTPRequest",true,false)
	var longer := seconds != 120
	var waiting := str(chat.last.get(chat.running,""))
	# The limit chosen is the limit the one request carries, and the screen says so.
	return (station.status.text == "Approved model reply started." + (" It may take up to %d minutes." % MINUTES[seconds] if longer else "")
		and station.workbench.task(1).get("state") == "running" and not chat.running.is_empty() and chat.waiting == seconds
		and waiting.begins_with("Waiting for ") and waiting.ends_with(", for at most %d minutes." % MINUTES[seconds]) == longer
		and requests.size() == 1 and requests[0].timeout == float(seconds)
		and _button(station,CANCEL) and station.profile.state.worker_handoff.is_empty())

# The desktop that sent the request stays open past the old two minute limit until the reply is saved.
func _kept_here(station: Node, seconds: int) -> bool:
	var began := Time.get_ticks_msec()
	while station.workbench.task(1).get("state") == "running" and Time.get_ticks_msec() - began < (seconds + 20) * 1000:
		await create_timer(.25).timeout
	var waited := (Time.get_ticks_msec() - began) / 1000.0
	return waited > 125.0 and waited < float(seconds) and _kept(station,false)

func _kept(station: Node, reopen: bool) -> bool:
	if reopen and not _open(station,"done"): return false
	var job: Dictionary = station.workbench.task(1)
	return (job.get("state") == "done" and job.get("result",{}).get("answer") == LATE and _shows(station,LATE) and _button(station,KEEP)
		and station.crew_chat.running.is_empty() and station.crew_chat.waiting == 0 and station.profile.state.worker_handoff.is_empty())

# Ten seconds past the old limit the request is still waiting, and the cancel button still ends it.
func _cancel_late(station: Node) -> bool:
	var began := Time.get_ticks_msec()
	while Time.get_ticks_msec() - began < 130000:
		if station.workbench.task(1).get("state") != "running": return false
		await create_timer(.5).timeout
	if station.crew_chat.running.is_empty() or not _press(station,CANCEL): return false
	await create_timer(.2).timeout
	return station.status.text == STOPPED and _shows(station,STOPPED) and _stopped(station,false)

func _stopped(station: Node, reopen: bool) -> bool:
	if reopen and not _open(station,"cancelled"): return false
	var job: Dictionary = station.workbench.task(1)
	var result: Dictionary = job.get("result",{})
	for caption: String in [REVIEW,PREVIEW,SEND,STAGE,CANCEL,KEEP,"Approve exact input and run"]:
		if _button(station,caption): return false
	return (job.get("state") == "cancelled" and result == {"error":STOPPED,"cancelled":true}
		and station.crew_chat.running.is_empty() and station.crew_chat.waiting == 0 and station.profile.state.worker_handoff.is_empty())

# A reply that came after its limit reads as failed with the fixed reason, and offers nothing to send, keep or retry.
func _lost(station: Node) -> bool:
	if not _open(station,"failed") or not _shows(station,FAILED): return false
	for caption: String in [REVIEW,PREVIEW,SEND,STAGE,CANCEL,KEEP,"Cancel queued task","Approve exact input and run"]:
		if _button(station,caption): return false
	var job: Dictionary = station.workbench.task(1)
	var result: Dictionary = job.get("result",{})
	return (job.get("state") == "failed" and result.get("error") == FAILED and not result.has("answer")
		and station.crew_chat.running.is_empty() and station.profile.state.worker_handoff.is_empty())

func _checks(station: Node, core: Node) -> bool:
	for good: Variant in [120,300,600,1800,300.0]:
		if not ReplyWait.allowed(good): return false
	for bad: Variant in [0,-300,119,121,200,300.5,601,900,1799,1801,9999,"300",null,true,NAN,INF,[300]]:
		if ReplyWait.allowed(bad): return false
	# One real approval with a five minute limit, saved from the screen.
	if not _arm(station,300): return false
	var now := Time.get_unix_time_from_system()
	var ticket: Dictionary = core.profile.state.worker_handoff.duplicate(true)
	var ten: Dictionary = ticket.duplicate(true)
	ten.wait = 600
	var thirty: Dictionary = ticket.duplicate(true)
	thirty.wait = 1800
	if not Handoff.validate(ticket,now) or not Handoff.validate(ten,now) or not Handoff.validate(thirty,now): return false
	# A saved record is refused whole unless it names a listed limit longer than the default in its own version.
	for wrong: Variant in [120,200,300.5,1801,9999,0,-300,"300",null,true,NAN]:
		var forged: Dictionary = ticket.duplicate(true)
		forged.wait = wrong
		if Handoff.validate(forged,now): return false
	var bare: Dictionary = ticket.duplicate(true)
	bare.erase("wait")
	var old: Dictionary = ticket.duplicate(true)
	old.version = 2
	if Handoff.validate(bare,now) or Handoff.validate(old,now): return false
	var job: Dictionary = station.workbench.task(1)
	# An unlisted limit saves no approval over the one that is there.
	var staged: Dictionary = core.stage_worker(1,ticket.model,ticket.prompt,true,ticket.provider,ticket.task_proof,ticket.request_proof,now,0,9999)
	if staged != {"error":REFUSED} or core.profile.state.worker_handoff != ticket: return false
	# Taking the permission away removes a saved approval with a longer limit too.
	if not core.permissions.set_permission(str(job.crew),str(ticket.provider),false).get("ok",false): return false
	if not core.profile.state.worker_handoff.is_empty(): return false
	if not core.permissions.set_permission(str(job.crew),str(ticket.provider),true).get("ok",false): return false
	# An unlisted limit starts nothing: the task is not marked running and no request leaves.
	var sent: Dictionary = core.dispatch_job(1,ticket.model,ticket.prompt,true,ticket.provider,ticket.task_proof,ticket.request_proof,9999)
	if sent != {"error":REFUSED} or station.workbench.task(1) != job or not core.crew_chat.running.is_empty(): return false
	var direct: Dictionary = core.crew_chat.send(str(job.crew),ticket.model,ticket.prompt,true,ticket.request_proof,ticket.provider,"",0,9999)
	if direct != {"error":REFUSED} or not core.crew_chat.running.is_empty() or core.crew_chat.waiting != 0: return false
	# A saved record changed by hand to an unlisted limit is used up and refused by the worker's own path.
	var tampered: Dictionary = Handoff.build(1,{"provider":ticket.provider,"model":ticket.model,"prompt":ticket.prompt,
		"fingerprint":ticket.request_proof},ticket.task_proof,now,0,300)
	tampered.wait = 9999
	if core.profile.set_value("worker_handoff","",tampered) != OK: return false
	var ran: Dictionary = core.run_worker_once(now)
	return (ran == {"error":INVALID} and core.profile.state.worker_handoff.is_empty() and station.workbench.task(1) == job
		and job.get("state") == "queued" and core.crew_chat.running.is_empty() and not core.profile.state.model_usage.get("days"))
