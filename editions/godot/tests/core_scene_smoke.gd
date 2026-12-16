extends SceneTree

const Station = preload("res://Main.tscn")
const Chat = preload("res://src/crew_chat.gd")
const Profile = preload("res://src/profile.gd")

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var core := root.get_node_or_null("LiminalCore")
	if core == null or not "--core-http-smoke" in OS.get_cmdline_user_args():
		push_error("Core smoke requires the isolated fixture argument.")
		quit(1)
		return
	var before := Station.instantiate()
	root.add_child(before)
	var ok: bool = before.profile == core.profile and before.crew_chat == core.crew_chat
	ok = ok and core.save_default_model("Moss","ollama","fixture-only:local").get("ok",false)
	ok = ok and core.save_default_model("Kit","unknown","some-model").has("error")
	ok = ok and core.profile.set_value("notes","Isolated fixture","Synthetic note only.") == OK
	ok = ok and core.workbench.add("Review after scene change","model","Moss","Isolated fixture").get("ok",false)
	var task: Dictionary = core.workbench.preview(1)
	var preview := Chat.preview("Moss","fixture-only:local","Claim scope test",true,"ollama",task.get("input",""))
	ok = ok and core.dispatch_job(1,"fixture-only:local","Something changed",true,"ollama",task.get("fingerprint",""),preview.get("fingerprint","")).has("error")
	ok = ok and core.workbench.task(1).get("state") == "queued"
	var result: Dictionary = core.dispatch_job(1,"fixture-only:local","Claim scope test",true,"ollama",task.get("fingerprint",""),preview.get("fingerprint",""))
	ok = ok and result.get("ok",false) and core.snapshot().get("running") == 1
	before.queue_free()
	await process_frame
	ok = ok and not is_instance_valid(before) and core.snapshot().get("running") == 1
	for tick: int in range(160):
		if core.snapshot().get("running") == 0: break
		await create_timer(.025).timeout
	# Re-create the station after the response persisted without any station present.
	var after := Station.instantiate()
	root.add_child(after)
	var restored := Profile.new(core.profile.path)
	var jobs: Array = restored.state.workbench.get("tasks",[])
	ok = ok and after.workbench == core.workbench and after.crew_chat == core.crew_chat
	ok = ok and jobs.size() == 1 and jobs[0].get("state") == "done"
	if jobs.size() == 1:
		ok = ok and jobs[0].get("result",{}).get("answer") == "Loopback protocol verified."
	ok = ok and restored.state.agent_defaults.get("Moss",{}).get("provider") == "ollama"
	ok = ok and core.pause_dispatch(true).get("ok",false)
	ok = ok and core.send_chat("Moss","fixture-only:local","Paused",true,"","ollama").has("error")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(core.profile.path))
	if ok: print("GODOT_CORE_SCENE_OK")
	else: push_error("Headless core scene replacement failed: " + str(core.snapshot()))
	quit(0 if ok else 1)
