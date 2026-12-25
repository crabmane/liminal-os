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

func _run() -> void:
	if OS.get_cmdline_user_args() != PackedStringArray(["--packaged-pasted-stage", "no-paste"]):
		await super()
		return
	var core := root.get_node_or_null("LiminalCore")
	if core == null or core.profile.read_only or FileAccess.file_exists(PROFILE):
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	await process_frame
	var plan: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/packaged-pasted.json"))
	for step: Dictionary in plan.first:
		if step.key == "ctrl+v":
			var at := station.get_viewport().gui_get_focus_owner()
			if not at is TextEdit or not at.editable or not at.text.is_empty():
				printerr("Tab from the title must reach the empty editable source field.")
				quit(3)
				return
			continue  # No headless clipboard, and deliberately do not inject any text.
		if step.key == "type":
			for letter: String in step.text: _letter(station,letter)
		else:
			for press in int(step.get("times",0)):
				_key(station,step.key)
				await process_frame
		await process_frame
		if step.name == "preview the import":
			var refused: bool = station.title.text == "ABYSSAL · Import source" and station.status.text == "Paste nonempty plain text within 32 KiB." and not FileAccess.file_exists(PROFILE)
			if refused: print("PACKAGED_PASTED_EMPTY_REFUSED")
			quit(0 if refused else 4)
			return
	quit(5)
