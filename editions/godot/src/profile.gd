extends RefCounted

var path: String
var read_only := false
var state := {"version": 1, "notes": {}, "bays": {}, "lighting": "Local", "receipt": {}, "workbench": {}, "crew_chat": {}, "multiverse": {}, "agent_defaults": {}, "worker_handoff": {}, "model_usage": {}, "agent_policy": {}, "crew_memory": {}, "afterhours": {}, "dead_signal": {}, "poolnet": {}, "world_packages": {}, "abyssal": {}, "crossroads": {}}

func _init(location: String = "user://colony-v1.json") -> void:
	path = location
	if FileAccess.file_exists(path):
		var file := FileAccess.open(path, FileAccess.READ)
		if file != null and file.get_length() <= 1048576:
			var saved: Variant = JSON.parse_string(file.get_as_text())
			if saved is Dictionary and saved.get("version") == 1:
				for key: String in ["notes", "bays", "receipt", "workbench", "crew_chat", "multiverse", "agent_defaults", "worker_handoff", "model_usage", "agent_policy", "crew_memory", "afterhours", "crossroads", "abyssal", "poolnet", "world_packages", "dead_signal"]:
					if saved.get(key) is Dictionary:
						state[key] = saved[key]
				if saved.get("lighting") in ["Local", "Night", "Dawn", "Day", "Dusk"]:
					state.lighting = saved.lighting

func save() -> Error:
	if read_only: return ERR_UNAUTHORIZED
	var payload := JSON.stringify(state)
	if payload.to_utf8_buffer().size() > 1048576:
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
