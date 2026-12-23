extends "res://tests/packaged_chosen_stage.gd"
## The keyboard journey in fixtures/packaged-folder.json, on the real desktop scene: the chosen
## stage with this journey's word. Where a step asks for a folder, that stage answers with one.

func _word() -> String:
	return "folder"
