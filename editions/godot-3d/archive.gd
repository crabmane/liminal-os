extends Node3D

const NOTE := "user://archive-preview-v1.txt"
const MAX_BYTES := 8192
var walker: CharacterBody3D
var desk: Vector3 = Vector3(0, 0, -2.6)
var archive_button: Button
var panel: VBoxContainer
var note: TextEdit
var status: Label
var saved_text := ""
var archive_rehearsal := "--archive-rehearsal" in OS.get_cmdline_user_args()

func _ready() -> void:
	var env := WorldEnvironment.new()
	env.environment = Environment.new()
	env.environment.background_mode = Environment.BG_COLOR
	env.environment.background_color = Color("#171c26")
	env.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.environment.ambient_light_color = Color("#d0d6cc")
	env.environment.ambient_light_energy = 0.52
	add_child(env)
	_solid(Vector3(0,-0.15,0),Vector3(10,0.3,10),Color("#535751"))
	_solid(Vector3(0,1.5,-5),Vector3(10,3,0.3),Color("#667168"))
	_solid(Vector3(0,1.5,5),Vector3(10,3,0.3),Color("#667168"))
	for side in [-1, 1]:
		_solid(Vector3(side*5,1.5,0),Vector3(0.3,3,10),Color("#596561"))
		for i in range(3):
			_solid(Vector3(side*3.9,0.85,-3.3+i*2),Vector3(0.7,1.7,1.35),Color("#323c40"))
			for level in range(3):
				_solid(Vector3(side*3.51,0.3+level*0.55,-3.3+i*2),Vector3(0.10,0.08,1.35),Color("#77867e"))
	for i in range(4):
		_solid(Vector3(0,2.9,-3.3+i*2.2),Vector3(2.6,0.10,0.25),Color("#d9debf"),true)
	_solid(desk+Vector3(0,0.45,0),Vector3(2.2,0.9,0.65),Color("#556665"))
	var sign := Label3D.new()
	sign.text = "ARCHIVE • 01"
	sign.font_size = 64
	sign.pixel_size = 0.008
	sign.position = Vector3(0,2.15,-4.8)
	add_child(sign)
	walker = CharacterBody3D.new()
	walker.position = Vector3(0,0.9,3.2)
	var shape := CollisionShape3D.new()
	shape.shape = CapsuleShape3D.new()
	shape.shape.radius = 0.28
	shape.shape.height = 1.55
	walker.add_child(shape)
	var camera := Camera3D.new()
	camera.position.y = 0.6
	camera.rotation_degrees.x = -8.0
	walker.add_child(camera)
	add_child(walker)
	_build_ui()

func _solid(at: Vector3, dimensions: Vector3, tint: Color, unlit: bool = false) -> void:
	var block := StaticBody3D.new()
	block.position = at
	var visual := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = dimensions
	visual.mesh = box
	var material := StandardMaterial3D.new()
	material.albedo_color = tint
	if unlit: material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	visual.material_override = material
	block.add_child(visual)
	var collision := CollisionShape3D.new()
	collision.shape = BoxShape3D.new()
	collision.shape.size = dimensions
	block.add_child(collision)
	add_child(block)

func _build_ui() -> void:
	var overlay := CanvasLayer.new()
	add_child(overlay)
	var hud := VBoxContainer.new()
	hud.position = Vector2(20,20)
	hud.size.x = 440
	overlay.add_child(hud)
	var heading := Label.new()
	heading.text = "ARCHIVE 01  /  3D PREVIEW\nWASD move · Q/E turn · F at desk · Tab / Enter use controls · Esc closes notebook"
	heading.text += "\nNotebook: %s+S to save locally" % ("Cmd" if OS.get_name() == "macOS" else "Ctrl")
	hud.add_child(heading)
	archive_button = Button.new()
	archive_button.text = "Open Archive"
	archive_button.pressed.connect(_open)
	hud.add_child(archive_button)
	var background := PanelContainer.new()
	hud.add_child(background)
	panel = VBoxContainer.new()
	background.add_child(panel)
	# This mint strip is the notebook's visible boundary, not a scene decoration.
	var notebook_border := ColorRect.new()
	notebook_border.color = Color("#31f5bd")
	notebook_border.custom_minimum_size.y = 4
	notebook_border.mouse_filter = Control.MOUSE_FILTER_IGNORE
	panel.add_child(notebook_border)
	status = Label.new()
	status.text = "Local notebook · isolated 3D profile"
	panel.add_child(status)
	note = TextEdit.new()
	note.tab_input_mode = false
	note.custom_minimum_size = Vector2(400,140)
	panel.add_child(note)
	note.text_changed.connect(_show_save_state)
	var save := Button.new()
	save.text = "Save note locally"
	save.tooltip_text = "Save note locally (%s+S)" % ("Cmd" if OS.get_name() == "macOS" else "Ctrl")
	save.pressed.connect(_save)
	panel.add_child(save)
	var close := Button.new()
	close.text = "Close notebook"
	close.pressed.connect(_close)
	panel.add_child(close)
	# Keep keyboard traversal in the notebook while it is open.
	note.focus_next = note.get_path_to(save)
	save.focus_previous = save.get_path_to(note)
	save.focus_next = save.get_path_to(close)
	close.focus_previous = close.get_path_to(save)
	close.focus_next = close.get_path_to(note)
	note.focus_previous = note.get_path_to(close)
	panel.hide()
	background.hide()
	archive_button.grab_focus()

func _open() -> void:
	if panel.visible: return
	if not _has_draft():
		_read_note()
	_show_save_state()
	panel.get_parent().show()
	panel.show()
	note.grab_focus()
	_rehearsal_state("open", panel.is_visible_in_tree(), note.has_focus())

func _read_note() -> void:
	note.editable = true
	saved_text = ""
	note.text = ""
	if FileAccess.file_exists(NOTE):
		var file := FileAccess.open(NOTE, FileAccess.READ)
		if file == null or file.get_length() > MAX_BYTES:
			note.editable = false
		else:
			saved_text = file.get_as_text()
			note.text = saved_text

func _has_draft() -> bool:
	return note.editable and note.text != saved_text

func _show_save_state() -> void:
	if not note.editable:
		status.text = "Cannot read the note. Saving disabled."
	elif _has_draft():
		status.text = "Unsaved draft. Kept until you quit."
	else:
		status.text = "No unsaved changes."

func _close() -> void:
	panel.hide()
	panel.get_parent().hide()
	archive_button.grab_focus()
	_rehearsal_state("closed", not panel.is_visible_in_tree(), archive_button.has_focus())

func _rehearsal_state(state: String, visibility_ok: bool, focus_ok: bool) -> void:
	if not archive_rehearsal: return
	var file := FileAccess.open("user://archive-rehearsal.state", FileAccess.WRITE)
	if file == null: return
	file.store_string("%s %s %s\n" % [state, visibility_ok, focus_ok])
	file.close()

func _save() -> void:
	if not note.editable: return
	if note.text.to_utf8_buffer().size() > MAX_BYTES:
		status.text = "Note exceeds 8 KiB. Nothing saved."
		return
	var pending := NOTE + ".tmp"
	var file := FileAccess.open(pending, FileAccess.WRITE)
	if file == null:
		status.text = "Could not open local preview storage."
		return
	file.store_string(note.text)
	file.flush()
	var ok := file.get_error() == OK
	file.close()
	if ok:
		ok = DirAccess.rename_absolute(pending, NOTE) == OK
	if not ok:
		DirAccess.remove_absolute(pending)
	if ok:
		saved_text = note.text
	status.text = "Saved locally." if ok else "Save failed. Draft not saved."

func _physics_process(delta: float) -> void:
	if panel.visible: return
	var turn := float(Input.is_physical_key_pressed(KEY_Q)) - float(Input.is_physical_key_pressed(KEY_E))
	walker.rotate_y(turn*delta*1.8)
	var axis := Vector3(float(Input.is_physical_key_pressed(KEY_D))-float(Input.is_physical_key_pressed(KEY_A)),0,float(Input.is_physical_key_pressed(KEY_S))-float(Input.is_physical_key_pressed(KEY_W)))
	_move(axis)

func _move(axis: Vector3) -> void:
	walker.velocity = walker.basis * axis.normalized() * 3.0
	walker.move_and_slide()

func _input(event: InputEvent) -> void:
	if not panel.visible or not event is InputEventKey or not event.pressed or event.echo:
		return
	if event.keycode == KEY_ESCAPE:
		get_viewport().set_input_as_handled()
		_close()
	elif note.editable and event.keycode == KEY_S and not event.shift_pressed and not event.alt_pressed:
		var mac := OS.get_name() == "macOS"
		if (mac and event.meta_pressed and not event.ctrl_pressed) or (not mac and event.ctrl_pressed and not event.meta_pressed):
			get_viewport().set_input_as_handled()
			_save()

func _unhandled_key_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo and event.physical_keycode == KEY_F and not panel.visible:
		if walker.position.distance_to(desk) < 2.0:
			_open()

