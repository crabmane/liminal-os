extends RefCounted
## Writes one reviewed report beside the local profile. Each report gets a new folder; no path
## supplied by the user or the report is used, and an earlier report is never overwritten.

static func save(profile: RefCounted, prefix: String, name: String, reviewed: String) -> Dictionary:
	if profile.read_only or not profile.load_error.is_empty():
		return _failure("Only the writer of a readable profile can save a report.")
	var suffix := Crypto.new().generate_random_bytes(12).hex_encode()
	if suffix.length() != 24: return _failure("Could not allocate a report folder.")
	var parent := ProjectSettings.globalize_path(profile.path.get_base_dir())
	var directory := parent.path_join(prefix + suffix)
	if DirAccess.make_dir_absolute(directory) != OK:
		return _failure("Could not create a new local report folder.")
	var pending := directory.path_join("report.tmp")
	var path := directory.path_join(name)
	var file := FileAccess.open(pending,FileAccess.WRITE)
	var result := FileAccess.get_open_error()
	if file != null:
		file.store_string(reviewed)
		file.flush()
		result = file.get_error()
		file.close()
		if result == OK: result = DirAccess.rename_absolute(pending,path)
	if result != OK:
		DirAccess.remove_absolute(pending)
		DirAccess.remove_absolute(directory)
		return _failure("Could not save the local report.")
	return {"ok":true,"path":path}

static func _failure(message: String) -> Dictionary:
	return {"ok":false, "error":message}
