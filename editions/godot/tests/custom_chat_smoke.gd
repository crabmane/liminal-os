extends SceneTree

const Station = preload("res://Main.tscn")
const Roster = preload("res://src/custom_crew.gd")
const Profile = preload("res://src/profile.gd")
const Policy = preload("res://src/agent_policy.gd")
const MODEL := "fixture-only:local"
const PROMPT := "Custom permission fixture"

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	if not "--custom-chat-http-smoke" in OS.get_cmdline_user_args():
		quit(1)
		return
	var station := Station.instantiate()
	root.add_child(station)
	var core: Node = station.core
	var chat: Node = core.crew_chat
	var policy: RefCounted = core.permissions
	var roster := Roster.new(core.profile)
	var first := str(roster.create("River").get("id",""))
	var other := str(roster.create("River").get("id",""))
	var ok := not first.is_empty() and not other.is_empty() and first != other
	ok = ok and chat.preview_chat(first,MODEL,PROMPT,true).has("error")
	ok = ok and policy.set_permission(first,"claude",true).has("error")
	ok = ok and policy.set_permission(first,"openai",true).has("error")
	ok = ok and policy.set_permission(first,"archive_context",true).has("error")
	ok = ok and policy.set_permission(first,"ollama",true).get("ok",false)
	ok = ok and not policy.rules(other).ollama
	ok = ok and policy.set_permission(other,"ollama",true).get("ok",false)
	ok = ok and chat.preview_chat(first,MODEL,PROMPT,true,"claude").has("error")
	ok = ok and chat.preview_chat(first,MODEL,PROMPT,true,"ollama","Never attach this").has("error")
	ok = ok and chat.preview_chat(first,MODEL,PROMPT,false).has("error")
	var request: Dictionary = chat.preview_chat(first,MODEL,PROMPT,true)
	var proof := str(request.get("fingerprint",""))
	ok = ok and not proof.is_empty() and not str(request.get("body","")).contains(first)
	ok = ok and core.send_chat(other,MODEL,PROMPT,true,proof,"ollama").has("error")
	ok = ok and core.send_chat(first,MODEL,"Changed",true,proof,"ollama").has("error")
	ok = ok and chat.send(first,MODEL,PROMPT,true,proof,"ollama","",1).has("error")
	ok = ok and core.workbench.add("Not an authorized worker","model",first).has("error")
	ok = ok and roster.rename(first,"Willow").get("ok",false)
	var reloaded := Policy.new(Profile.new(core.profile.path))
	ok = ok and reloaded.rules(first).ollama and reloaded.audit().size() == 2
	ok = ok and policy.set_permission(first,"ollama",false).get("ok",false)
	ok = ok and core.send_chat(first,MODEL,PROMPT,true,proof,"ollama").has("error")
	ok = ok and not Policy.new(Profile.new(core.profile.path)).rules(first).ollama
	ok = ok and policy.set_permission(first,"ollama",true).get("ok",false)
	ok = ok and core.send_chat(first,MODEL,PROMPT,true,proof,"ollama").get("ok",false)
	for tick: int in range(160):
		if chat.running.is_empty(): break
		await create_timer(.025).timeout
	var saved: Dictionary = Profile.new(core.profile.path).state.crew_chat
	var turns: Array = saved.get(first,[])
	ok = ok and turns.size() == 1 and not saved.has(other)
	if turns.size() == 1:
		ok = ok and turns[0].get("answer") == "Loopback protocol verified."
	ok = ok and core.workbench.add("Model off by default","local_model",first).has("error")
	ok = ok and policy.set_permission(first,"ollama",false).get("ok",false)
	ok = ok and policy.set_permission(first,"local_model",true).get("ok",false)
	ok = ok and core.workbench.add("No attached Archive note","local_model",first,"Synthetic hidden note").has("error")
	ok = ok and core.workbench.add("No bypass for same name","local_model",other).has("error")
	# Complete a separate crew task using a synthetic Archive note. The dependent
	# model request must never contain that note, even though the task order is real.
	var camp: RefCounted = station.somnia_panel.store
	var rooms: Array = camp.layout().rooms
	ok = ok and camp.assign("june",rooms[0].id).ok and camp.assign(first,rooms[1].id).ok
	ok = ok and core.profile.set_value("notes","Synthetic predecessor","Never include this predecessor marker") == OK
	var source: Dictionary = core.workbench.add("Count a synthetic note","note","June","Synthetic predecessor")
	var before_id := int(source.get("id",0))
	ok = ok and not camp.preview_followup(core.workbench,before_id,first,"local_model").ok
	ok = ok and core.workbench.run(before_id,core.workbench.preview(before_id).get("fingerprint","")).ok
	var queue_preview: Dictionary = camp.preview_followup(core.workbench,before_id,first,"local_model")
	ok = ok and queue_preview.ok and not camp.preview_followup(core.workbench,before_id,other,"local_model").ok
	ok = ok and policy.set_permission(first,"offline_fixture",true).ok
	ok = ok and not camp.queue_followup(core.workbench,before_id,first,str(queue_preview.proof),"fixture").ok
	var usage_before: Dictionary = core.profile.state.model_usage.duplicate(true)
	station.somnia_panel.collaboration(station)
	ok = ok and _press(station,"Prepare local model after #%d" % before_id)
	ok = ok and _press(station,station._memory_name(first))
	ok = ok and _press(station,"Approve and queue local model follow-up")
	var id: int = before_id + 1
	var queued: Dictionary = core.workbench.task(id)
	ok = ok and queued.get("recipe") == "local_model" and queued.get("crew") == first and int(queued.get("after",0)) == before_id
	ok = ok and queued.get("state") == "queued" and queued.get("note") == "" and queued.get("result") == {}
	ok = ok and core.profile.state.model_usage == usage_before and core.profile.state.worker_handoff.is_empty()
	ok = ok and not camp.queue_followup(core.workbench,before_id,first,str(queue_preview.proof),"local_model").ok
	var second: Dictionary = core.workbench.add("Different job","local_model",first)
	var other_job: int = int(second.get("id",0))
	var task: Dictionary = core.workbench.preview(id)
	var other_task: Dictionary = core.workbench.preview(other_job)
	var draft: Dictionary = chat.preview_chat(first,MODEL,"Local Workbench fixture",true,"ollama","",id)
	var task_proof := str(task.get("fingerprint",""))
	var exact := str(draft.get("fingerprint",""))
	ok = ok and id > 0 and not exact.is_empty() and task.get("input","not empty") == ""
	ok = ok and core.stage_worker(id,MODEL,"Local Workbench fixture",true,"ollama",task_proof,exact,Time.get_unix_time_from_system()).has("error")
	ok = ok and core.profile.state.worker_handoff.is_empty()
	ok = ok and core.dispatch_job(other_job,MODEL,"Local Workbench fixture",true,"ollama",other_task.get("fingerprint",""),exact).has("error")
	ok = ok and core.dispatch_job(id,MODEL,"Local Workbench fixture",true,"openai",task_proof,exact).has("error")
	ok = ok and policy.set_permission(first,"local_model",false).get("ok",false)
	ok = ok and core.dispatch_job(id,MODEL,"Local Workbench fixture",true,"ollama",task_proof,exact).has("error")
	ok = ok and policy.set_permission(first,"local_model",true).get("ok",false)
	ok = ok and core.pause_dispatch(true).get("ok",false)
	ok = ok and core.dispatch_job(id,MODEL,"Local Workbench fixture",true,"ollama",task_proof,exact).has("error")
	ok = ok and core.pause_dispatch(false).get("ok",false)
	ok = ok and _press(station,"Review inputs and select model")
	for field: Node in station.features.get_children():
		if field is LineEdit: field.text = MODEL
		elif field is TextEdit: field.text = "Local Workbench fixture"
		elif field is CheckBox: field.button_pressed = true
	ok = ok and _press(station,"Preview exact request")
	ok = ok and _press(station,"Approve and send once")
	for tick: int in range(160):
		if chat.running.is_empty(): break
		await create_timer(.025).timeout
	var persisted: Dictionary = Profile.new(core.profile.path).state.workbench
	var rows: Array = persisted.get("tasks",[])
	ok = ok and rows.size() == 3 and rows[0].get("state") == "done" and rows[1].get("state") == "done" and rows[2].get("state") == "queued"
	if rows.size() == 3:
		ok = ok and rows[1].get("result",{}).get("answer") == "Loopback protocol verified."
	var pairs: Array = camp.collaborations(core.workbench)
	ok = ok and pairs.size() == 1 and pairs[0].get("complete") and pairs[0].get("next_crew") == first
	ok = ok and core.dispatch_job(id,MODEL,"Local Workbench fixture",true,"ollama",task_proof,exact).has("error")
	if ok: print("GODOT_CUSTOM_CHAT_OK")
	else: push_error("Custom crew permission or transport smoke failed.")
	quit(0 if ok else 1)

func _press(station: Node, caption: String) -> bool:
	for field: Node in station.features.get_children():
		if field is Button and not field.disabled and field.text == caption:
			field.pressed.emit()
			return true
	return false
