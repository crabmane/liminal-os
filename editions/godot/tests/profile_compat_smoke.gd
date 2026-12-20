extends SceneTree

const Workbench = preload("res://src/workbench.gd")
const Profile = preload("res://src/profile.gd")
const RecoveryCheck = preload("res://src/recovery_check.gd")
var failed := false

func check(result: bool, label: String) -> void:
	if result: return
	printerr(label)
	failed = true

func write_fixture(path: String, value: String) -> void:
	var file := FileAccess.open(path,FileAccess.WRITE)
	file.store_string(value)
	file.close()

func _initialize() -> void:
	var path := "user://compat-%d.json" % OS.get_process_id()
	write_fixture(path,'{"version":1,"notes":{"Original":"Private fixture."},"future_addon":{"keep":"yes"}}')
	var old := Profile.new(path)
	check(old.load_error.is_empty() and old.state.crossroads.is_empty() and old.state.world_packages.is_empty(),"Older profile initializes missing sections.")
	check(old.state.reading_size == 100,"Older profiles default to standard reading size.")
	check(old.state.reduce_motion == false,"Older profiles keep full motion until explicitly changed.")
	check(old.set_value("notes","Original","Updated fixture.") == OK,"Compatible profile writes.")
	var reopened := Profile.new(path)
	check(reopened.state.notes.Original == "Updated fixture." and reopened.state.future_addon.keep == "yes","Known and unknown compatible fields survive reopen.")
	check(reopened.set_value("worker_handoff","",{"id":999,"fingerprint":"fixture-only"}) == OK,"Worker marker fixture staged.")
	var board := Workbench.new(reopened)
	check(board.add("Queued fixture","fixture","June").get("ok",false),"Backup includes a queued task.")
	check(reopened.set_value("reduce_motion","",true) == OK,"Motion preference saved.")
	check(reopened.set_value("reading_size","",125) == OK,"Reading size saved.")
	var before := FileAccess.get_file_as_string(path)
	var one := reopened.save_recovery_copy()
	var two := reopened.save_recovery_copy()
	check(one.has("path") and two.has("path") and one.get("path") != two.get("path"),"Recovery copies never replace earlier ones.")
	for result: Dictionary in [one,two]:
		if not result.has("path"): continue
		var restored := Profile.new(result.path)
		var restored_board := Workbench.new(restored)
		check(restored.load_error.is_empty() and restored.state.notes.get("Original") == "Updated fixture." and restored.state.future_addon.get("keep") == "yes","Recovery copy preserves supported and unknown local data.")
		check(restored.state.reading_size == 125,"Recovery copy preserves reading size.")
		check(restored.state.reduce_motion == true,"Recovery copy preserves the explicit motion preference.")
		check(restored.state.worker_handoff.is_empty() and restored_board.board.paused and restored_board.task(1).get("state") == "queued","Recovery copy preserves queue but removes saved consent and pauses dispatch.")
		var selected := str(result.path)
		var private_bytes := FileAccess.get_file_as_bytes(selected)
		var receipt := RecoveryCheck.inspect_selected(selected)
		check(receipt == {"version":1,"ok":true,"notes":1,"tasks":1,"queued":1,"interrupted_on_reopen":0},"Checks only isolated paused recovery records.")
		check(not JSON.stringify(receipt).contains("Updated fixture") and FileAccess.get_file_as_bytes(selected) == private_bytes,"Receipt contains no private data and never writes.")
		var damaged: Dictionary = JSON.parse_string(private_bytes.get_string_from_utf8())
		damaged.workbench.tasks[0].state = "made-up"
		write_fixture(selected,JSON.stringify(damaged))
		var damaged_bytes := FileAccess.get_file_as_bytes(selected)
		check(RecoveryCheck.inspect_selected(selected).has("error") and FileAccess.get_file_as_bytes(selected) == damaged_bytes,"Broken Workbench rejected without repair.")
		DirAccess.remove_absolute(result.path)
		DirAccess.remove_absolute(result.path.get_base_dir())
	check(FileAccess.get_file_as_string(path) == before and not reopened.state.worker_handoff.is_empty() and not board.board.paused,"Snapshot never changes the live profile or consent.")
	check(RecoveryCheck.inspect_selected(ProjectSettings.globalize_path(path)).has("error"),"Live profile with a saved approval is not a safe recovery copy.")
	reopened.read_only = true
	check(reopened.save_recovery_copy().has("error"),"A second, read-only instance cannot save a copy.")
	for invalid: String in ['{"version":2,"notes":{"Original":"Preserve."}}','{"version":1,"notes":"invalid section"}','{"version":1,"reduce_motion":"invalid setting"}','{"version":1,"reading_size":124.5}','{truncated','a'.repeat(Profile.MAX_BYTES+1)]:
		write_fixture(path,invalid)
		var rejected := Profile.new(path)
		check(not rejected.load_error.is_empty(),"Invalid profile surfaces a load error.")
		check(rejected.set_value("notes","Replacement","Must not write.") == ERR_UNAUTHORIZED,"Invalid profile rejects writes.")
		check(rejected.save_recovery_copy().has("error"),"Corrupt profiles cannot generate an empty-looking recovery copy.")
		check(FileAccess.get_file_as_string(path) == invalid,"Invalid original bytes unchanged.")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	if not failed: print("PROFILE_COMPAT_SMOKE_OK")
	quit(int(failed))
