extends SceneTree
const Crew = preload("res://src/crew_chat.gd")

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	if not "--worker-stage-fixture" in OS.get_cmdline_user_args():
		quit(2)
		return
	var core := root.get_node("LiminalCore")
	var now := Time.get_unix_time_from_system()
	var ok: bool = core.profile.set_value("notes","Worker fixture","Synthetic note only.") == OK
	ok = ok and core.workbench.add("Approved handoff","model","Moss","Worker fixture").get("ok",false)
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
	elif "--revoked-fixture" in OS.get_cmdline_user_args():
		ok = ok and core.permissions.set_permission("Moss","ollama",false).get("ok",false)
		var blocked: Dictionary = core.run_worker_once(now+1)
		ok = ok and "disabled for this agent" in blocked.get("error","") and not core.snapshot().worker_pending
		ok = ok and core.workbench.task(1).get("state") == "queued"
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
