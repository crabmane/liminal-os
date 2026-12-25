extends "res://tests/packaged_evidence_stage.gd"
## The keyboard journey in fixtures/packaged-pasted.json, on the real desktop scene: the evidence
## stage with this journey's word. A headless engine has no clipboard, so where the journey pastes
## this stage puts the fixture's text in at the caret. The packaged runs use the system's own.

func _word() -> String:
	return "pasted"

func _key(station: Node, name: String) -> void:
	if name != "ctrl+v":
		super(station,name)
		return
	var at := station.get_viewport().gui_get_focus_owner()
	var plan: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/packaged-pasted.json"))
	if at is TextEdit and at.editable: at.insert_text_at_caret(plan.pasted)
