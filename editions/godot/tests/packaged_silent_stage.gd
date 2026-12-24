extends "res://tests/packaged_traveler_stage.gd"
## The keyboard journey in fixtures/packaged-silent.json, on the real desktop scene: the
## traveler stage with this journey's word. After an approval that nothing answers, the stage
## waits until the app has given up. It asks for the stand-in, and learns that it is there, by
## files in the folder that packaged_silent_source_smoke.py names in LIMINAL_STAND_IN_GATE.

func _word() -> String:
	return "silent"

func _gate(name: String) -> String:
	return OS.get_environment("LIMINAL_STAND_IN_GATE").path_join(name)

func _answer() -> void:
	FileAccess.open(_gate("start"),FileAccess.WRITE).close()

func _asked(step: Dictionary) -> void:
	var chat: Node = root.get_node("LiminalCore").crew_chat
	var tries := 0
	while (step.has("fails") and not chat.running.is_empty() or step.has("late") and not FileAccess.file_exists(_gate("started"))) and tries < 200:
		await create_timer(0.05).timeout
		tries += 1
	await process_frame
	await process_frame
