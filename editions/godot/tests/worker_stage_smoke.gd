extends SceneTree
const Roster = preload("res://src/custom_crew.gd")
const Crew = preload("res://src/crew_chat.gd")

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	if not "--worker-stage-fixture" in OS.get_cmdline_user_args():
		quit(2)
		return
	var core := root.get_node("LiminalCore")
	var now := Time.get_unix_time_from_system()
	var args := OS.get_cmdline_user_args()
	if "--revoke-only" in args:
		var revoked: Dictionary = core.revoke_worker()
		if revoked.get("ok",false): print("GODOT_HANDOFF_REVOKED")
		quit(0 if revoked.get("ok",false) else 1)
		return
	if "--offline-fixture" in args:
		var ok: bool = core.workbench.add("Approved offline sample","fixture","Moss").get("ok",false)
		var preview: Dictionary = core.workbench.preview(1)
		ok = ok and core.stage_fixture_worker(1,"",now).has("error")
		ok = ok and core.stage_fixture_worker(1,preview.get("fingerprint",""),now).get("ok",false)
		ok = ok and core.workbench.task(1).get("state") == "queued"
		if ok: print("GODOT_HANDOFF_STAGED")
		quit(0 if ok else 1)
		return
	if "--custom-worker-fixture" in args or "--custom-worker-revoked-fixture" in args:
		_custom(core,now,"--custom-worker-revoked-fixture" in args)
		return
	var ok: bool = core.profile.set_value("notes","Worker fixture","Synthetic note only.") == OK
	var memory_ref := {}
	if "--forgotten-fixture" in OS.get_cmdline_user_args():
		var preview: Dictionary = core.memory.preview("Moss","Worker fixture","Decision")
		ok = ok and core.memory.remember("Moss","Worker fixture","Decision",preview.get("proof","")).get("ok",false)
		memory_ref = {"kind":"Decision","proof":preview.get("proof","")}
	ok = ok and core.workbench.add("Approved handoff","model","Moss","Worker fixture",0,memory_ref).get("ok",false)
	var note: Dictionary = core.workbench.preview(1)
	var request := Crew.preview("Moss","fixture-only:local","Claim scope test",true,"ollama",note.get("input",""))
	var delay := 60 if "--scheduled-fixture" in OS.get_cmdline_user_args() or "--stop-fixture" in OS.get_cmdline_user_args() else 0
	var staged: Dictionary = core.stage_worker(1,"fixture-only:local","Claim scope test",true,"ollama",note.get("fingerprint",""),request.get("fingerprint",""),now,delay)
	ok = ok and staged.get("ok",false) and core.snapshot().worker_pending and core.snapshot().running == 0
	if "--scheduled-fixture" in OS.get_cmdline_user_args():
		for delta: float in [0.0, 59.0]:
			var early: Dictionary = core.run_worker_once(now+delta)
			ok = ok and early.has("retry_after") and core.snapshot().worker_pending
			ok = ok and core.workbench.task(1).get("state") == "queued"
		ok = ok and core.revoke_worker().get("ok",false) and not core.snapshot().worker_pending
	elif "--expired-fixture" in OS.get_cmdline_user_args():
		var expired: Dictionary = core.run_worker_once(now+601)
		ok = ok and expired.has("error") and not core.snapshot().worker_pending
		ok = ok and core.workbench.task(1).get("state") == "queued"
	elif "--forgotten-fixture" in OS.get_cmdline_user_args():
		ok = ok and core.memory.forget("Moss","Worker fixture","Decision",memory_ref.proof).get("ok",false)
		var blocked: Dictionary = core.run_worker_once(now+1)
		ok = ok and "removed or replaced" in blocked.get("error","") and not core.snapshot().worker_pending
		ok = ok and core.workbench.task(1).get("state") == "queued"
	elif "--revoked-fixture" in args or "--archive-revoked-fixture" in args:
		var key := "archive_context" if "--archive-revoked-fixture" in args else "ollama"
		var original: Dictionary = core.profile.state.worker_handoff.duplicate(true)
		ok = ok and core.permissions.set_permission("June",key,false).get("ok",false)
		ok = ok and core.permissions.set_permission("Moss","claude",false).get("ok",false)
		ok = ok and core.profile.state.worker_handoff == original
		core.profile.read_only = true
		ok = ok and core.permissions.set_permission("Moss",key,false).has("error")
		ok = ok and core.profile.state.worker_handoff == original and core.permissions.rules("Moss")[key]
		core.profile.read_only = false
		ok = ok and core.permissions.set_permission("Moss",key,false).get("ok",false)
		ok = ok and not core.snapshot().worker_pending and not core.permissions.rules("Moss")[key]
		ok = ok and core.permissions.set_permission("Moss",key,true).get("ok",false)
		var blocked: Dictionary = core.run_worker_once(now+1)
		ok = ok and blocked.has("error") and not core.snapshot().worker_pending
		ok = ok and core.workbench.task(1).get("state") == "queued"
	elif "--legacy-disabled-fixture" in args:
		# Recreate a profile written by a version that saved the deny switch
		# without removing the matching staged model approval.
		var old: Dictionary = core.profile.state.agent_policy.duplicate(true)
		old["rules"] = {"Moss":{"ollama":false}}
		ok = ok and core.profile.set_value("agent_policy","",old) == OK
		ok = ok and core.snapshot().worker_pending and not core.permissions.rules("Moss").ollama
		ok = ok and core.permissions.set_permission("Moss","ollama",true).get("ok",false)
		ok = ok and not core.snapshot().worker_pending
	elif "--changed-fixture" in OS.get_cmdline_user_args():
		ok = ok and core.profile.set_value("notes","Worker fixture","Changed after approval.") == OK
		var changed: Dictionary = core.run_worker_once(now+1)
		ok = ok and changed.has("error") and not core.snapshot().worker_pending
		ok = ok and core.workbench.task(1).get("state") == "queued"
	else:
		var duplicate: Dictionary = core.dispatch_job(1,"fixture-only:local","Claim scope test",true,"ollama",
			note.get("fingerprint",""),request.get("fingerprint",""))
		ok = ok and duplicate.has("error")
	if ok: print("GODOT_HANDOFF_STAGED")
	quit(0 if ok else 1)


func _custom(core: Node, now: float, revoked: bool) -> void:
	var roster := Roster.new(core.profile)
	var id := str(roster.create("Synthetic worker").get("id",""))
	var ok: bool = not id.is_empty() and core.permissions.set_permission(id,"local_model",true).get("ok",false)
	ok = ok and core.workbench.add("Sandboxed local reply","local_model",id).get("ok",false)
	var job: Dictionary = core.workbench.preview(1)
	var exact: Dictionary = core.crew_chat.preview_chat(id,"fixture-only:local","Local worker fixture",true,"ollama","",1)
	var task_proof := str(job.get("fingerprint",""))
	var request_proof := str(exact.get("fingerprint",""))
	ok = ok and not request_proof.is_empty()
	ok = ok and core.stage_worker(1,"fixture-only:local","Local worker fixture",true,"ollama",task_proof,request_proof,now).has("error")
	ok = ok and core.permissions.set_permission(id,"local_worker",true).get("ok",false)
	ok = ok and core.stage_worker(1,"fixture-only:local","Local worker fixture",true,"ollama",task_proof,request_proof,now).get("ok",false)
	ok = ok and core.snapshot().worker_pending and core.snapshot().running == 0
	ok = ok and roster.rename(id,"Worker after rename").get("ok",false)
	if revoked:
		ok = ok and core.permissions.set_permission(id,"local_worker",false).get("ok",false)
		ok = ok and core.permissions.set_permission(id,"local_worker",true).get("ok",false)
	# An unrelated policy edit must not change a valid ticket generation.
	ok = ok and core.permissions.set_permission(id,"offline_fixture",true).get("ok",false)
	if ok: print("GODOT_HANDOFF_STAGED")
	quit(0 if ok else 1)
