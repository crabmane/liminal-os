extends "res://tests/packaged_chosen_stage.gd"
## The keyboard journey in fixtures/packaged-several.json, on the real desktop scene: the chosen
## stage with this journey's word. A step may also change a file, by adding the line that
## packaged_several_expect.py adds in the packaged runs.

func _word() -> String:
	return "several"

func _asked(step: Dictionary) -> void:
	await super(step)
	for name: String in step.get("changes",[]):
		var file := FileAccess.open(OS.get_environment("LIMINAL_CHOSEN_FILES").path_join(name),FileAccess.READ_WRITE)
		file.seek_end()
		file.store_string("lamps = 4\n")
		file.close()
