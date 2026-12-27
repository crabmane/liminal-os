extends Node
## Application-lifetime runtime. It owns no scenes and has no inbound listener.
## A new scene subscribes to the same core instead of creating a new queue or provider.

signal job_settled(id: int, result: Dictionary)
signal dispatch_changed(paused: bool)
const API_VERSION := 1
const WorkerRun = preload("res://src/worker_run.gd")
const Exact = preload("res://src/exact_text.gd")
const Profile = preload("res://src/profile.gd")
const Lease = preload("res://src/profile_lease.gd")
const Handoff = preload("res://src/approved_handoff.gd")
const Usage = preload("res://src/usage_ledger.gd")
const AgentPolicy = preload("res://src/agent_policy.gd")
const CrewMemory = preload("res://src/crew_memory.gd")
const Workbench = preload("res://src/workbench.gd")
const CrewChat = preload("res://src/crew_chat.gd")
const LocalAIInventory = preload("res://src/local_ai_inventory.gd")
const ReplyWait = preload("res://src/reply_wait.gd")
var profile: RefCounted
var workbench: RefCounted
var crew_chat: Node
var local_ai_inventory: Node
var lease: RefCounted
var usage: RefCounted
var permissions: RefCounted
var memory: RefCounted
var observer := false
## The app was started to run one approved task without a window: no desktop is built.
var worker := false
## A reply to a task that could not be saved with it, by task, until it is saved or the app closes.
var held := {}

func _ready() -> void:
	var arguments := OS.get_cmdline_user_args()
	# worker_once.gd and the tests bring a main loop of their own; the app as shipped has the engine's.
	worker = get_tree().get_script() == null and WorkerRun.asked(OS.get_cmdline_args(),arguments,DisplayServer.get_name() == "headless")
	var isolated := "--smoke" in arguments or "--hr-smoke" in arguments or "--crew-http-smoke" in arguments or "--core-http-smoke" in arguments
	observer = "--runtime-status" in arguments or "--worker-stop" in arguments or "--worker-preflight" in arguments or "--arcade-preflight" in arguments or "--core-summary" in arguments or "--task-trace" in arguments
	var path := "user://smoke-%d.json" % OS.get_process_id() if isolated else "user://colony-v1.json"
	lease = Lease.new(path)
	var writer: bool = not observer and lease.acquire() == OK
	if writer: Exact.keep_private(path)
	profile = Profile.new(path)
	profile.read_only = not writer or not profile.load_error.is_empty()
	workbench = Workbench.new(profile,not profile.read_only and "--arcade-worker" not in arguments)
	usage = Usage.new(profile)
	permissions = AgentPolicy.new(profile)
	memory = CrewMemory.new(profile)
	crew_chat = CrewChat.new()
	crew_chat.profile = profile
	crew_chat.usage_ledger = usage
	crew_chat.permissions = permissions
	crew_chat.job_finished.connect(_settle_job)
	add_child(crew_chat)
	local_ai_inventory=LocalAIInventory.new()
	add_child(local_ai_inventory)
	crew_chat.changed.connect(func():
		if not crew_chat.running.is_empty(): local_ai_inventory.revoke())
	if worker:
		var run := WorkerRun.new()
		add_child(run)
		run.begin.call_deferred(self)
	elif arguments == PackedStringArray(["--runtime-status"]):
		_print_status.call_deferred()
	elif arguments == PackedStringArray(["--worker-preflight"]):
		_print_worker_preflight.call_deferred()
	elif arguments == PackedStringArray(["--arcade-preflight"]):
		_print_worker_preflight.call_deferred(true)
	elif arguments == PackedStringArray(["--core-summary"]):
		_print_core_summary.call_deferred()
	elif arguments.size() == 2 and arguments[0] == "--task-trace" and arguments[1].length() <= 9 and int(arguments[1]) > 0 and str(int(arguments[1])) == arguments[1]:
		_print_task_trace.call_deferred(int(arguments[1]))

func review_staff(id: String) -> Dictionary:
	if workbench.unreadable or permissions.unreadable():
		return {"error":"The saved board or permissions cannot be read. The roster is unchanged."}
	for row: Dictionary in permissions.roster.members():
		if row.id != id or not row.has("lead"): continue
		if crew_chat.running == id: return {"error":"Finish or cancel this reply before firing."}
		if row.active and crew_chat.held.has(id): return {"error":"Save their unsaved reply before firing. It is lost when the app closes."}
		var queued := []
		var approval := false
		for job: Dictionary in workbench.tasks():
			if job.crew != id: continue
			if job.state == "running": return {"error":"Finish or cancel the running task before firing."}
			if job.state == "queued":
				queued.append({"id":int(job.id),"title":job.title})
				if profile.state.worker_handoff.get("id") == job.id: approval = true
		var leads: Dictionary = permissions.roster.bosses()
		var team := leads.keys().filter(func(other: String) -> bool: return leads[other] == id)
		return {"member":row,"queued":queued,"approval":approval,"team":team,"lead":leads.get(id,row.lead)}
	return {"error":"Only sub-agents hired in HR can be fired or rehired."}

func change_staff(review: Dictionary) -> Dictionary:
	if profile.read_only: return {"error":"This instance is read-only."}
	if not review.get("member") is Dictionary or not review.member.get("id") is String:
		return {"error":"Choose a staff file first."}
	var id: String = review.member.id
	var current := review_staff(id)
	if current.has("error"): return current
	if current != review: return {"error":"Assignments or staffing changed. Review the file again."}
	var update: Dictionary = permissions.roster.employment_change(id,current.member.revision)
	if update.is_empty(): return {"error":"Unable to update this staff file."}
	# Never restore a former permission or one-use approval on rehire.
	update.agent_policy = permissions.without(id)
	if not current.queued.is_empty(): update.workbench = workbench.without_queued_work(id)
	if current.approval: update.worker_handoff = {}
	if profile.set_values(update) != OK: return {"error":"Could not save staffing. Nothing changed."}
	if update.has("workbench"): workbench.board = update.workbench
	return {"ok":true}

func change_lead(id: String, revision: String, lead: String) -> Dictionary:
	if profile.read_only: return {"error":"This instance is read-only."}
	return permissions.roster.change_lead(id,revision,lead)

## Who reports to whom, with what the task board says of each of them. Nothing here is estimated:
## the figures count tasks as they are saved, and there are none when the board cannot be read.
func organization() -> Dictionary:
	if not profile.load_error.is_empty(): return {"error":profile.load_error}
	var roster: RefCounted = permissions.roster
	if roster.unreadable(): return {"error":"The stored crew roster could not be read."}
	var leads: Dictionary = roster.bosses()
	var teams := {}
	for lead: String in roster.LEADS: teams[lead] = []
	var independent := []
	for row: Dictionary in roster.staff():
		if not row.has("lead"):
			independent.append(row)
			continue
		if not teams.has(leads[row.id]): teams[leads[row.id]] = []
		teams[leads[row.id]].append(row)
	var work := {}
	if not workbench.unreadable:
		for job: Dictionary in workbench.tasks():
			if not work.has(job.crew): work[job.crew] = {}
			work[job.crew][job.state] = int(work[job.crew].get(job.state,0)) + 1
	return {"teams":teams,"leads":leads,"unread":roster.teams_unreadable(),"independent":independent,"work":work,"board":not workbench.unreadable}

func _print_task_trace(id: int) -> void:
	var report := {"version":1,"operation":"task_trace","edition":"godot",
		"available":false,"state":null,"recent":[]}
	var stored: Dictionary = profile.state.workbench
	if profile.load_error.is_empty() and stored == workbench.board:
		var task: Dictionary = workbench.task(id)
		if not task.is_empty():
			report.available = true
			report.state = task.state
			var names := {"queued":"queued","model dispatch started":"running",
				"completed":"done","done":"done","failed":"failed","cancelled":"cancelled"}
			for event: Dictionary in workbench.board.events:
				if int(event.id) == id and names.has(event.action):
					report.recent.append(names[event.action])
			report.recent = report.recent.slice(maxi(report.recent.size()-16,0))
	print(JSON.stringify(report))
	get_tree().quit()


func _print_status() -> void:
	print(JSON.stringify(snapshot()))
	get_tree().quit()

func _print_core_summary() -> void:
	var report := {"version":1,"operation":"core_summary","edition":"godot",
		"available":false,"dispatch_paused":null,"tasks":null}
	# A bad profile or an invalid Workbench section is not an empty queue.
	var stored: Dictionary = profile.state.workbench
	if profile.load_error.is_empty() and (stored.is_empty() or stored == workbench.board):
		var tasks := {"queued":0,"running":0,"waiting":0,"done":0,"failed":0,"cancelled":0,"other":0}
		for row: Dictionary in workbench.tasks():
			var state: String = row.get("state","other")
			tasks[state if tasks.has(state) else "other"] += 1
		report.available = true
		report.dispatch_paused = workbench.board.paused
		report.tasks = tasks
	print(JSON.stringify(report))
	get_tree().quit()

func _print_worker_preflight(offline_only: bool = false) -> void:
	print(JSON.stringify(worker_preflight(Time.get_unix_time_from_system(),offline_only)))
	get_tree().quit()

func worker_preflight(now: float, offline_only: bool = false) -> Dictionary:
	# Read-only advisory; never grant a lease, consume a ticket, or call a model.
	var report := {"version":1,"operation":"arcade_preflight" if offline_only else "worker_preflight","state":"no_ticket"}
	var saved: Dictionary = profile.state.workbench
	if not profile.load_error.is_empty() or (offline_only and not saved.is_empty() and saved != workbench.board):
		report.state = "profile_unavailable"
	elif workbench.board.paused:
		report.state = "paused"
	else:
		var ticket: Dictionary = profile.state.worker_handoff
		if ticket.is_empty(): return report
		if not Handoff.validate(ticket,now):
			report.state = "invalid_or_expired"
		elif offline_only and ticket.version != 3:
			report.state = "not_arcade_ticket"
		else:
			var checked := _worker_request(ticket)
			if checked.has("error"):
				report.state = "approval_changed"
			elif lease.occupied():
				report.state = "writer_present"
			elif now < Handoff.not_before(ticket):
				report.state = "not_due"
				report.retry_after = ceili(Handoff.not_before(ticket) - now)
			else:
				report.state = "ready_for_worker_check"
	return report

func _exit_tree() -> void:
	if lease != null: lease.release()

func snapshot() -> Dictionary:
	# No prompts, provider credentials, file paths, or note text in the status surface.
	# A profile or task board that cannot be read is not an empty queue, so nothing is said of it.
	if not profile.load_error.is_empty() or workbench.unreadable:
		return {"version":API_VERSION,"paused":null,"agent":crew_chat.running,"profile_mode":"unreadable",
			"writer_lease_present":lease.occupied(),"queued":null,"running":null,"done":null,"worker_pending":null}
	var queued := 0
	var running := 0
	var completed := 0
	for item: Dictionary in workbench.tasks():
		match item.state:
			"queued": queued += 1
			"running": running += 1
			"done": completed += 1
	return {"version":API_VERSION,"paused":workbench.board.paused,"agent":crew_chat.running,
		"profile_mode":"read-only" if profile.read_only else "writer","writer_lease_present":lease.occupied(),
		"queued":queued,"running":running,"done":completed,"worker_pending":not profile.state.worker_handoff.is_empty()}

func default_model(agent: String) -> Dictionary:
	var saved: Variant = profile.state.agent_defaults.get(agent, {})
	if not saved is Dictionary or not saved.get("model") is String or not saved.get("provider") is String:
		return {}
	var check := CrewChat.preview(agent,saved.model,"Validate model ID",true,saved.provider)
	return {} if check.has("error") else {"model":check.model,"provider":check.provider}

func save_default_model(agent: String, provider: String, model: String) -> Dictionary:
	var checked := CrewChat.preview(agent,model,"Validate model ID",true,provider)
	if checked.has("error"): return checked
	var err: Error = profile.set_value("agent_defaults",agent,{"provider":checked.provider,"model":checked.model})
	return {"ok":true} if err == OK else {"error":"Could not save model default: " + error_string(err)}

func send_chat(agent: String, model: String, message: String, consent: bool, fingerprint: String, provider: String,
		reply_wait: int = ReplyWait.DEFAULT) -> Dictionary:
	if profile.read_only: return {"error":"This instance is read-only. Close the writer to run a job."}
	# Whether dispatch was paused is in the record that cannot be read.
	if workbench.unreadable: return {"error":Workbench.UNREADABLE + " Nothing is sent while it is there."}
	if workbench.board.paused: return {"error":"Dispatch is paused."}
	return crew_chat.send(agent,model,message,consent,fingerprint,provider,"",0,reply_wait)

func dispatch_job(id: int, model: String, message: String, consent: bool, provider: String,
		task_fingerprint: String, request_fingerprint: String, reply_wait: int = ReplyWait.DEFAULT) -> Dictionary:
	# Refused before the task is marked running, so an unlisted limit changes nothing.
	if not ReplyWait.allowed(reply_wait): return {"error":ReplyWait.REFUSED}
	if profile.state.worker_handoff.get("id",0) == id:
		return {"error":"A worker approval is already saved for this task. Revoke it before running in the desktop."}
	var request := _approved_request(id,model,message,consent,provider,task_fingerprint,request_fingerprint)
	if request.has("error"): return request
	var started: Dictionary = workbench.start_model(id,task_fingerprint)
	if started.has("error"): return started
	var sent: Dictionary = crew_chat.send(request.agent,model,message,consent,request_fingerprint,provider,request.attachment,id,reply_wait)
	if sent.has("error"): _settle_job(id,sent)
	return sent

func _approved_request(id: int, model: String, message: String, consent: bool, provider: String,
		task_fingerprint: String, request_fingerprint: String) -> Dictionary:
	if profile.read_only: return {"error":"This instance is read-only. Close the writer to run a job."}
	if not crew_chat.running.is_empty(): return {"error":"Another model request is running."}
	return _validate_request(id,model,message,consent,provider,task_fingerprint,request_fingerprint)

func _validate_request(id: int, model: String, message: String, consent: bool, provider: String,
		task_fingerprint: String, request_fingerprint: String) -> Dictionary:
	var task: Dictionary = workbench.preview(id)
	if task.has("error"): return task
	if task.recipe not in Workbench.MODEL_RECIPES or task.get("fingerprint") != task_fingerprint:
		return {"error":"The task or selected input changed. Preview again."}
	var request: Dictionary = crew_chat.preview_chat(task.crew,model,message,consent,provider,task.input,id)
	if request.has("error"): return request
	if request.fingerprint != request_fingerprint:
		return {"error":"The provider or exact request changed. Preview again."}
	if task.recipe == "model":
		var gate: Dictionary = permissions.check(task.crew,provider,not request.attachment.is_empty())
		if gate.has("error"): return gate
	request.agent = task.crew
	return request

func stage_worker(id: int, model: String, message: String, consent: bool, provider: String,
		task_fingerprint: String, request_fingerprint: String, now: float, delay: int = 0,
		reply_wait: int = ReplyWait.DEFAULT) -> Dictionary:
	if not ReplyWait.allowed(reply_wait): return {"error":ReplyWait.REFUSED}
	if not profile.state.worker_handoff.is_empty():
		return {"error":"A worker approval is already saved. Revoke it before staging another."}
	var request := _approved_request(id,model,message,consent,provider,task_fingerprint,request_fingerprint)
	if request.has("error"): return request
	if workbench.task(id).get("recipe") == "local_model":
		var worker_proof := _local_worker_proof(request.agent,request.fingerprint)
		if worker_proof.is_empty(): return {"error":"Headless permission is disabled for this traveler."}
		request.fingerprint = worker_proof
	var ticket := Handoff.build(id,request,task_fingerprint,now,delay,reply_wait)
	if not Handoff.validate(ticket,now): return {"error":"Could not create a valid worker approval."}
	var err: Error = profile.set_value("worker_handoff","",ticket)
	return {"ok":true} if err == OK else {"error":"Could not save worker approval."}

func stage_fixture_worker(id: int, task_fingerprint: String, now: float) -> Dictionary:
	if profile.read_only: return {"error":"This instance is read-only."}
	if not profile.state.worker_handoff.is_empty():
		return {"error":"A worker approval is already saved. Revoke it before staging another."}
	var ticket := Handoff.build_fixture(id,task_fingerprint,now)
	if not Handoff.validate(ticket,now): return {"error":"Could not create a valid worker approval."}
	var checked := _worker_request(ticket)
	if checked.has("error"): return checked
	var err: Error = profile.set_value("worker_handoff","",ticket)
	return {"ok":true} if err == OK else {"error":"Could not save worker approval."}

func _local_worker_proof(agent: String, request_fingerprint: String) -> String:
	var rules: Dictionary = permissions.rules(agent)
	var epoch: String = permissions.worker_epoch(agent)
	if epoch.is_empty() or not rules.get("local_worker",false) or not rules.get("local_model",false):
		return ""
	return ("local-worker-v1\n" + epoch + "\n" + request_fingerprint).sha256_text()

func revoke_worker() -> Dictionary:
	if profile.read_only: return {"error":"This instance is read-only."}
	if profile.state.worker_handoff.is_empty(): return {"ok":true}
	var err: Error = profile.set_value("worker_handoff","",{})
	return {"ok":true} if err == OK else {"error":"Could not remove worker approval."}

func run_worker_once(now: float, offline_only: bool = false) -> Dictionary:
	if profile.read_only: return {"error":"Close the desktop/writer before using the headless worker."}
	if workbench.board.paused: return {"error":"Dispatch is paused."}
	var ticket: Dictionary = profile.state.worker_handoff.duplicate(true)
	if ticket.is_empty(): return {"error":"No approved worker job."}
	if offline_only and ticket.get("version") != 3:
		return {"error":"The Arcade worker cannot consume a model approval."}
	var valid := Handoff.validate(ticket,now)
	if valid and now < Handoff.not_before(ticket):
		return {"error":"Worker approval is not due yet. No request was sent.",
			"retry_after":ceili(Handoff.not_before(ticket)-now)}
	# Consume first, even on expiry, so a failed or interrupted action cannot be replayed.
	var removed := revoke_worker()
	if removed.has("error"): return removed
	if not valid:
		return {"error":"The worker approval expired or was invalid. A fresh approval is needed."}
	var checked := _worker_request(ticket)
	if checked.has("error"): return checked
	var id := int(ticket.id)
	if ticket.version == 3:
		var finished: Dictionary = workbench.run(id,ticket.task_proof)
		return finished if finished.has("error") else {"ok":true,"id":id,"done":true}
	var result := dispatch_job(id,ticket.model,ticket.prompt,true,ticket.provider,ticket.task_proof,checked.fingerprint,
		Handoff.reply_wait(ticket))
	if result.get("ok",false): result.id = id
	return result

func _worker_request(ticket: Dictionary) -> Dictionary:
	var id := int(ticket.id)
	var job: Dictionary = workbench.task(id)
	if ticket.version == 3:
		var preview: Dictionary = workbench.preview(id)
		if preview.has("error"): return preview
		if preview.recipe != "fixture" or preview.crew not in Workbench.CREW or preview.fingerprint != ticket.task_proof:
			return {"error":"Only the exact reviewed built-in crew Arcade sample can run offline in this worker."}
		return {"ok":true}
	var exact: String = ticket.request_proof
	if job.get("recipe") == "local_model":
		var preview: Dictionary = crew_chat.preview_chat(job.crew,ticket.model,ticket.prompt,true,ticket.provider,"",id)
		var worker_proof := _local_worker_proof(job.crew,preview.get("fingerprint",""))
		if preview.has("error") or worker_proof.is_empty() or worker_proof != exact:
			return {"error":"Custom worker permission or the exact approval changed. No request was sent."}
		exact = preview.fingerprint
	elif job.get("recipe") != "model":
		return {"error":"This task cannot run in the headless worker."}
	return _validate_request(id,ticket.model,ticket.prompt,true,ticket.provider,ticket.task_proof,exact)

func pause_dispatch(value: bool) -> Dictionary:
	if value and local_ai_inventory!=null: local_ai_inventory.revoke()
	if profile.read_only: return {"error":"This instance is read-only."}
	# Stop active work even if the filesystem cannot persist the paused flag.
	if value:
		crew_chat.cancel()
		var revoked := revoke_worker()
		if revoked.has("error"):
			workbench.pause(true)
			return revoked
	var result: Dictionary = workbench.pause(value)
	if result.get("ok",false): dispatch_changed.emit(value)
	return result

func save_held(id: int) -> void:
	if not held.has(id): return
	var reply: Dictionary = held[id]
	held.erase(id)
	_settle_job(id,reply)

func _settle_job(id: int, reply: Dictionary) -> void:
	var persisted: Dictionary = workbench.finish_model(id,reply)
	var message := {"ok":true} if not reply.has("error") else {"error":reply.error}
	if persisted.has("error"):
		message = persisted
		held[id] = reply.duplicate(true)
	elif reply.get("cancelled",false):
		message.cancelled = true
	job_settled.emit(id,message)
