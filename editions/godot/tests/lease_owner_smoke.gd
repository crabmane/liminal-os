extends SceneTree

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var core := root.get_node("LiminalCore")
	if "--profile-lease-fixture" not in OS.get_cmdline_user_args():
		quit(2)
		return
	var snapshot: Dictionary = core.snapshot()
	if "--writer" in OS.get_cmdline_user_args():
		if snapshot.profile_mode != "writer" or core.profile.set_value("notes","PRIVATE_NOTE_MARKER","PRIVATE_BODY_MARKER") != OK:
			quit(1)
			return
		if not core.workbench.add("PRIVATE_QUEUE_MARKER", "fixture", "Kit").get("ok",false):
			quit(1)
			return
		print("LEASE_OWNER_READY")
		await create_timer(3.0).timeout
	elif "--contender" in OS.get_cmdline_user_args():
		if snapshot.profile_mode != "read-only" or not snapshot.writer_lease_present or (
			core.profile.set_value("notes","PRIVATE_NOTE_MARKER","UNAUTHORIZED_WRITE") != ERR_UNAUTHORIZED) or (
			not core.send_chat("June","fixture:local","Not allowed",true,"","ollama").has("error")):
			quit(1)
			return
		print("LEASE_CONTENDER_BLOCKED")
	quit()
