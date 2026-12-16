extends SceneTree

const Profile = preload("res://src/profile.gd")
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
	check(old.set_value("notes","Original","Updated fixture.") == OK,"Compatible profile writes.")
	var reopened := Profile.new(path)
	check(reopened.state.notes.Original == "Updated fixture." and reopened.state.future_addon.keep == "yes","Known and unknown compatible fields survive reopen.")
	for invalid: String in ['{"version":2,"notes":{"Original":"Preserve."}}','{"version":1,"notes":"invalid section"}','{truncated','a'.repeat(Profile.MAX_BYTES+1)]:
		write_fixture(path,invalid)
		var rejected := Profile.new(path)
		check(not rejected.load_error.is_empty(),"Invalid profile surfaces a load error.")
		check(rejected.set_value("notes","Replacement","Must not write.") == ERR_UNAUTHORIZED,"Invalid profile rejects writes.")
		check(FileAccess.get_file_as_string(path) == invalid,"Invalid original bytes unchanged.")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	if not failed: print("PROFILE_COMPAT_SMOKE_OK")
	quit(int(failed))
