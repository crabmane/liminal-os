extends "res://tests/packaged_traveler_stage.gd"
## The keyboard journey in fixtures/packaged-busy.json, on the real desktop scene: the traveler
## stage with this journey's word and the HR Department's list of leads. The stand-in for the
## model holds its answers. It is told to let one go, and tells that a request has come, by
## files in the folder that packaged_busy_source_smoke.py names in LIMINAL_STAND_IN_GATE.

func _word() -> String:
	return "busy"

func _gate(name: String) -> String:
	return OS.get_environment("LIMINAL_STAND_IN_GATE").path_join(name)

func _answer() -> void:
	FileAccess.open(_gate("go"),FileAccess.WRITE).close()

func _asked(step: Dictionary) -> void:
	if step.get("saves") not in ["dispatch","ask"]: return
	var tries := 0
	while not FileAccess.file_exists(_gate(step.saves)) and tries < 200:
		await create_timer(0.05).timeout
		tries += 1

func _where(station: Node) -> String:
	var at := station.get_viewport().gui_get_focus_owner()
	if at is OptionButton and at.item_count > 0 and at.get_item_text(0) == "Reports to June":
		return "lead: " + at.get_item_text(maxi(at.selected,0))
	return super(station)
