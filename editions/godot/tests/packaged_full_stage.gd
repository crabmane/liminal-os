extends "res://tests/packaged_chosen_stage.gd"
## The keyboard journey in fixtures/packaged-full.json, on the real desktop scene: the chosen stage
## with this journey's word, which also empties the folders that a step clears.

func _word() -> String:
	return "full"

func _asked(step: Dictionary) -> void:
	await super(step)
	for name: String in step.get("clears",[]):
		if not _emptied(OS.get_environment("LIMINAL_CHOSEN_FILES").path_join(name)): _wrong = name + " could not be cleared"

func _emptied(folder: String) -> bool:
	for name: String in DirAccess.get_directories_at(folder):
		if not _emptied(folder.path_join(name)): return false
	for name: String in DirAccess.get_files_at(folder):
		if DirAccess.remove_absolute(folder.path_join(name)) != OK: return false
	return DirAccess.remove_absolute(folder) == OK
