extends Node
## Application-lifetime runtime. It owns no scenes and has no inbound listener.
## A new scene subscribes to the same core instead of creating a new queue or provider.

signal job_settled(id: int, result: Dictionary)
signal dispatch_changed(paused: bool)
const API_VERSION := 1
const Profile = preload("res://src/profile.gd")
const Lease = preload("res://src/profile_lease.gd")
const Workbench = preload("res://src/workbench.gd")
const CrewChat = preload("res://src/crew_chat.gd")
var profile: RefCounted
var workbench: RefCounted
var crew_chat: Node
var lease: RefCounted
var observer := false

func _ready() -> void:
	var arguments := OS.get_cmdline_user_args()
	var isolated := "--smoke" in arguments or "--crew-http-smoke" in arguments or "--core-http-smoke" in arguments
	observer = "--runtime-status" in arguments
	var path := "user://smoke-%d.json" % OS.get_process_id() if isolated else "user://colony-v1.json"
	lease = Lease.new(path)
	var writer: bool = not observer and lease.acquire() == OK
	profile = Profile.new(path)
	profile.read_only = not writer
	workbench = Workbench.new(profile,writer)
	crew_chat = CrewChat.new()
	crew_chat.profile = profile
	crew_chat.job_finished.connect(_settle_job)
	add_child(crew_chat)
	if observer:
		_print_status.call_deferred()

func _print_status() -> void:
	print(JSON.stringify(snapshot()))
	get_tree().quit()

func _exit_tree() -> void:
	if lease != null: lease.release()

func snapshot() -> Dictionary:
	# No prompts, provider credentials, file paths, or note text in the status surface.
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
		"queued":queued,"running":running,"done":completed}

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

func send_chat(agent: String, model: String, message: String, consent: bool, fingerprint: String, provider: String) -> Dictionary:
	if profile.read_only: return {"error":"This instance is read-only. Close the writer to run a job."}
	if workbench.board.paused: return {"error":"Dispatch is paused."}
	return crew_chat.send(agent,model,message,consent,fingerprint,provider)

func dispatch_job(id: int, model: String, message: String, consent: bool, provider: String,
		task_fingerprint: String, request_fingerprint: String) -> Dictionary:
	if profile.read_only: return {"error":"This instance is read-only. Close the writer to run a job."}
	if not crew_chat.running.is_empty(): return {"error":"Another model request is running."}
	var task: Dictionary = workbench.preview(id)
	if task.has("error"): return task
	if task.recipe != "model" or task.get("fingerprint") != task_fingerprint:
		return {"error":"The task or selected input changed. Preview again."}
	var request := CrewChat.preview(task.crew,model,message,consent,provider,task.input)
	if request.has("error"): return request
	if request.fingerprint != request_fingerprint:
		return {"error":"The provider or exact request changed. Preview again."}
	var started: Dictionary = workbench.start_model(id,task_fingerprint)
	if started.has("error"): return started
	var sent: Dictionary = crew_chat.send(task.crew,model,message,consent,request_fingerprint,provider,task.input,id)
	if sent.has("error"): _settle_job(id,sent)
	return sent

func pause_dispatch(value: bool) -> Dictionary:
	if profile.read_only: return {"error":"This instance is read-only."}
	# Stop active work even if the filesystem cannot persist the paused flag.
	if value: crew_chat.cancel()
	var result: Dictionary = workbench.pause(value)
	if result.get("ok",false): dispatch_changed.emit(value)
	return result

func _settle_job(id: int, reply: Dictionary) -> void:
	var persisted: Dictionary = workbench.finish_model(id,reply)
	var message := {"ok":true} if not reply.has("error") else {"error":reply.error}
	if persisted.has("error"): message = persisted
	job_settled.emit(id,message)
