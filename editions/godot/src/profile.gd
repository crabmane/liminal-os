extends RefCounted

const MAX_BYTES := 1048576

var path: String
var load_error := ""
var read_only := false
var state := {"version": 1, "notes": {}, "bays": {}, "lighting": "Local", "receipt": {}, "workbench": {}, "crew_chat": {}, "multiverse": {}, "agent_defaults": {}, "worker_handoff": {}, "model_usage": {}, "agent_policy": {}, "crew_memory": {}, "afterhours": {}, "dead_signal": {}, "poolnet": {}, "world_packages": {}, "abyssal": {}, "crossroads": {},"somnia": {}, "custom_crew": {}}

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
