extends RefCounted

const MAX_BYTES := 1048576
const READING_SIZES := [100, 125, 150]

var path: String
var load_error := ""
var read_only := false
var state := {"version": 1, "notes": {}, "bays": {}, "lighting": "Local", "reduce_motion": false, "low_effects": false, "strong_focus": false, "reading_size": 100, "receipt": {}, "workbench": {}, "crew_chat": {}, "multiverse": {}, "agent_defaults": {}, "worker_handoff": {}, "model_usage": {}, "agent_policy": {}, "crew_memory": {}, "afterhours": {}, "dead_signal": {}, "poolnet": {}, "poolnet_desk": {}, "poolnet_audio": {}, "world_packages": {}, "world_layouts": {}, "rail_desks": {}, "abyssal": {}, "crossroads": {},"somnia": {}, "custom_crew": {}, "colony_sim": {}, "wing_nooks": {}, "somnia_life": {}}

func _init(location: String = "user://colony-v1.json") -> void:
	path = location
	if not FileAccess.file_exists(path): return
	var file := FileAccess.open(path,FileAccess.READ)
	if file == null:
		load_error = "Local profile could not be opened. The app will not write it."
		return
	if file.get_length() > MAX_BYTES:
		load_error = "Local profile is too large. The app will not write it."
		return
	var parser := JSON.new()
	if parser.parse(file.get_as_text()) != OK:
		load_error = "Local profile is not valid JSON. The app will not write it."
		return
	var saved: Variant = parser.data
	if not saved is Dictionary or saved.get("version") != 1:
		load_error = "Local profile is invalid or uses an unsupported version. The app will not write it."
		return
	for key: String in state:
		if state[key] is Dictionary and saved.has(key) and not saved[key] is Dictionary:
			load_error = "Local profile contains an invalid section. The app will not write it."
			return
	if saved.has("lighting") and saved.lighting not in ["Local", "Night", "Dawn", "Day", "Dusk"]:
		load_error = "Local profile contains an invalid lighting setting. The app will not write it."
		return
	if saved.has("reduce_motion") and not saved.reduce_motion is bool:
		load_error = "Local profile contains an invalid motion setting. The app will not write it."
		return
	if saved.has("low_effects") and not saved.low_effects is bool:
		load_error = "Local profile contains an invalid effects setting. The app will not write it."
		return
	if saved.has("strong_focus") and not saved.strong_focus is bool:
		load_error = "Local profile contains an invalid keyboard focus setting. The app will not write it."
		return
	if saved.has("reading_size"):
		# Godot JSON parses numbers as floats. Validate the exact preset before converting.
		var size: Variant = saved.reading_size
		if not (size is float or size is int) or float(size) not in [100.0, 125.0, 150.0]:
			load_error = "Local profile contains an invalid reading size. The app will not write it."
			return
		saved.reading_size = int(size)
	# Preserve unknown same-version fields so newer optional data survives an older edit.
	state.merge(saved,true)

func save() -> Error:
	if read_only or not load_error.is_empty(): return ERR_UNAUTHORIZED
	var payload := JSON.stringify(state)
	if payload.to_utf8_buffer().size() > MAX_BYTES:
		return ERR_OUT_OF_MEMORY
	var file := FileAccess.open(path + ".tmp", FileAccess.WRITE)
	if file == null:
		return FileAccess.get_open_error()
	file.store_string(payload)
	file.flush()
	var result := file.get_error()
	file.close()
	if result != OK:
		return result
	return DirAccess.rename_absolute(ProjectSettings.globalize_path(path + ".tmp"), ProjectSettings.globalize_path(path))

func set_value(section: String, key: String, value: Variant) -> Error:
	var old: Variant = state[section].duplicate(true) if state[section] is Dictionary else state[section]
	if key.is_empty():
		state[section] = value
	else:
		state[section][key] = value
	var err := save()
	if err != OK:
		state[section] = old
	return err

# A catalog update and its layout invalidation must be saved together.
func set_values(sections: Dictionary) -> Error:
	for key: Variant in sections:
		if not state.has(key) or not state[key] is Dictionary or not sections[key] is Dictionary:
			return ERR_INVALID_PARAMETER
	var old := state.duplicate(true)
	state.merge(sections,true)
	var err := save()
	if err != OK: state = old
	return err

## Explicit point-in-time copy, never a live restore. Keep it private like the profile.
func save_recovery_copy() -> Dictionary:
	if read_only or not load_error.is_empty():
		return {"error":"Only the writer of a readable profile can make a recovery copy."}
	var copy := state.duplicate(true)
	# A saved worker ticket is a one-use authorization, not recoverable user data.
	copy.worker_handoff = {}
	if copy.workbench.is_empty():
		copy.workbench = {"next":1,"paused":true,"tasks":[],"events":[]}
	else:
		copy.workbench.paused = true
	var payload := JSON.stringify(copy)
	if payload.to_utf8_buffer().size() > MAX_BYTES:
		return {"error":"The recovery copy would exceed the supported profile size."}
	var suffix := Crypto.new().generate_random_bytes(12).hex_encode()
	if suffix.length() != 24: return {"error":"Could not allocate a unique recovery folder."}
	var folder := ProjectSettings.globalize_path(path.get_base_dir()).path_join("recovery-" + suffix)
	var result := DirAccess.make_dir_absolute(folder)
	if result != OK: return {"error":"Could not create the local recovery folder: " + error_string(result)}
	var pending := folder.path_join("profile.tmp")
	var target := folder.path_join("profile.json")
	var file := FileAccess.open(pending,FileAccess.WRITE)
	if file == null:
		result = FileAccess.get_open_error()
	else:
		file.store_string(payload)
		file.flush()
		result = file.get_error()
		file.close()
		if result == OK: result = DirAccess.rename_absolute(pending,target)
	if result != OK:
		DirAccess.remove_absolute(pending)
		DirAccess.remove_absolute(folder)
		return {"error":"Could not save the recovery copy: " + error_string(result)}
	return {"ok":true,"path":target}
