extends "res://tests/packaged_chosen_stage.gd"
## The keyboard journey in fixtures/packaged-rooms.json, on the real desktop scene: the chosen
## stage with this journey's word. A headless engine has no clipboard, and the copy button does
## nothing there. This stage keeps the reviewed text in the clipboard's place, says what the
## button says, and types the kept text where the journey pastes. The packaged runs use the
## system's own clipboard. After steps in a room it waits until the walker has arrived.

const COPIED := "Reviewed bundle copied. Nothing was published."
var _held := ""

func _word() -> String:
	return "rooms"

func _station() -> Node:
	for page: Node in root.get_children():
		if "room_view" in page: return page
	return null

func _key(station: Node, name: String) -> void:
	if name != "ctrl+v" and name not in ["Right","Up"]:
		super(station,name)
		return
	if name == "ctrl+v":
		var at := station.get_viewport().gui_get_focus_owner()
		if at is TextEdit and at.editable: at.insert_text_at_caret(_held)
		return
	for down: bool in [true,false]:
		var event := InputEventKey.new()
		event.keycode = KEY_RIGHT if name == "Right" else KEY_UP
		event.pressed = down
		station.get_viewport().push_input(event)

func _asked(step: Dictionary) -> void:
	await super(step)
	var station := _station()
	if step.has("copies"):
		for box: Node in station.features.get_children():
			if box is TextEdit and not box.editable: _held = box.text
		if not _held.is_empty(): station.status.text = COPIED
	if step.has("walks"):
		for _try in 40:
			if station.room_view.tile == station.room_view.focus: break
			await create_timer(0.05).timeout
		await process_frame
