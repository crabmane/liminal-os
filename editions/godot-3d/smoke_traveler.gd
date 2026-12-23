extends SceneTree
## Plays a list of steps on the real 3D scene and prints what it showed after each one.
## A step is a key, sent through the engine's input as a person's would be, or a small order that no key can give here:
## the native file chooser cannot be driven in a headless engine process, so its own signal is
## answered with a path. `smoke-traveler.py` writes the steps and decides whether each is right.

const KEYS := {"tab":KEY_TAB,"back":KEY_TAB,"enter":KEY_ENTER,"down":KEY_DOWN,"escape":KEY_ESCAPE,"f":KEY_F,"x":KEY_X}
var scene: Node

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var steps: Variant = JSON.parse_string(FileAccess.get_file_as_string(OS.get_cmdline_user_args()[0]))
	scene = (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	await physics_frame
	var seen := [_screen()]
	for step: Variant in steps:
		if not await _step(step):
			printerr("Traveler stage failed at ",step," after ",seen[-1])
			quit(1)
			return
		seen.append(_screen())
	print("TRAVELER_SEEN:" + JSON.stringify(seen))
	quit(0)

func _step(step: Variant) -> bool:
	if step is String:
		await _key(KEYS[step],step == "back")
		return true
	var order: String = step.keys()[0]
	match order:
		"file", "cancel":
			var chooser := _chooser()
			if chooser == null or not chooser.use_native_dialog or chooser.filters != PackedStringArray(["*.json ; Crew file"]): return false
			if chooser.file_mode != FileDialog.FILE_MODE_OPEN_FILE: return false
			if order == "file": chooser.file_selected.emit(step.file)
			else: chooser.canceled.emit()
			await process_frame
			return _chooser() == null
		"click":
			for button: Button in [scene.archive_button,scene.card_button]:
				if button.text == step.click: button.pressed.emit()
			return true
		"at_desk":
			scene.walker.position = scene.desk + Vector3(0,0.9,1.2)
			return true
		"walk":
			var from: Vector3 = scene.walker.position
			_held(KEY_W,true)
			for frame in 20: await physics_frame
			_held(KEY_W,false)
			await physics_frame
			return (scene.walker.position.distance_to(from) > 0.2) == step.walk
		"remove":
			return DirAccess.remove_absolute(step.remove) == OK
	return false

func _chooser() -> FileDialog:
	for child: Node in scene.get_children():
		if child is FileDialog and not child.is_queued_for_deletion(): return child
	return null

func _key(code: Key, shift: bool) -> void:
	for pressed in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.physical_keycode = code
		event.shift_pressed = shift
		event.unicode = "x".unicode_at(0) if code == KEY_X else 0
		event.pressed = pressed
		Input.parse_input_event(event)
		await physics_frame
		await process_frame

func _held(code: Key, pressed: bool) -> void:
	var event := InputEventKey.new()
	event.physical_keycode = code
	event.pressed = pressed
	Input.parse_input_event(event)

func _screen() -> Dictionary:
	var owner := root.gui_get_focus_owner()
	var buttons := []
	for child: Node in scene.card_panel.get_children():
		if child is Button and child.is_visible_in_tree(): buttons.append(child.text)
	var names := []
	if scene.card_list.is_visible_in_tree():
		for index in scene.card_list.item_count: names.append(scene.card_list.get_item_text(index))
	return {"focus":owner.text if owner is Button else (owner.get_class() if owner != null else ""),"card":scene.card_panel.is_visible_in_tree(),
		"notebook":scene.panel.is_visible_in_tree(),"note":scene.note.text,"status":scene.card_status.text if scene.card_status.is_visible_in_tree() else "",
		"buttons":buttons,"names":names,"chosen":Array(scene.card_list.get_selected_items()) if not names.is_empty() else [],"visitor":scene.visitor.text}
