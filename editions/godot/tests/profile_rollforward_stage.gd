extends SceneTree
## Test helper. The Python driver runs this only in disposable user directories.
const Profile = preload("res://src/profile.gd")
const Workbench = preload("res://src/workbench.gd")
const PATH := "user://profile-rollforward-fixture.json"

func _initialize() -> void:
	var stage := str(OS.get_cmdline_user_args()[0]) if OS.get_cmdline_user_args().size() == 1 else ""
	var exists := FileAccess.file_exists(PATH)
	var profile := Profile.new(PATH)
	var board := Workbench.new(profile, false)
	var ok := profile.load_error.is_empty()
	if stage == "seed":
		ok = ok and not exists and profile.set_value("notes", "Archive fixture", "Three local words") == OK
		ok = ok and board.add("Original note count", "note", "June", "Archive fixture").get("ok",false)
		ok = ok and board.run(1, board.preview(1).get("fingerprint","")).get("ok",false)
		ok = ok and board.add("Existing queued job", "fixture", "Kit", "", 1).get("ok",false)
	elif stage in ["upgrade", "inspect", "rollback"]:
		ok = ok and exists and profile.state.notes.get("Archive fixture") == "Three local words"
		ok = ok and board.task(1).get("state") == "done" and int(board.task(1).get("result",{}).get("words",0)) == 3
		ok = ok and board.task(2).get("state") == "queued" and int(board.task(2).get("after",0)) == 1
		ok = ok and str(board.task(2).get("crew","")) == "Kit"
		if stage == "upgrade":
			ok = ok and not profile.state.notes.has("Current preview")
			ok = ok and profile.set_value("notes","Current preview","Written in the current build") == OK
			ok = ok and board.pause(true).get("ok",false)
		elif stage == "inspect":
			ok = ok and profile.state.notes.get("Current preview") == "Written in the current build" and board.board.paused
		else:
			ok = ok and not profile.state.notes.has("Current preview") and not board.board.paused
	else:
		ok = false
	if ok: print("PROFILE_ROLLFORWARD_OK:" + stage)
	else: printerr("PROFILE_ROLLFORWARD_FAILED:" + stage)
	quit(0 if ok else 1)
