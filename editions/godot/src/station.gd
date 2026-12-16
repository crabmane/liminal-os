extends Control

const Atlas = preload("res://src/atlas.gd")
const Map = preload("res://src/map.gd")
const Floor = preload("res://src/floor.gd")
const Profile = preload("res://src/profile.gd")
const Demo = preload("res://src/demo_check.gd")

var atlas := Atlas.new()
var profile: RefCounted
var map: Control
var floor_view: Control
var time_label: Label
var title: Label
var info: Label
var status: Label
var features: VBoxContainer
var directory: OptionButton
var selected := "nexus"
var ride_epoch := 0
var wing := {}
var block := 0
var smoke: bool

func _ready() -> void:
	smoke = "--smoke" in OS.get_cmdline_user_args()
	profile = Profile.new() if not smoke else Profile.new("user://smoke-%d.json" % OS.get_process_id())
	_layout()
	_select("nexus")
	_set_time()
	var timer := Timer.new()
	timer.wait_time = 1
	timer.timeout.connect(_set_time)
	timer.autostart = true
	add_child(timer)
	if smoke:
		_smoke.call_deferred()

func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_FOCUS_IN and is_instance_valid(time_label):
		_set_time()

func _layout() -> void:
	var frame := MarginContainer.new()
	add_child(frame)
	frame.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	for side: String in ["left", "right", "top", "bottom"]:
		frame.add_theme_constant_override("margin_" + side, 17)
	var base := VBoxContainer.new()
	frame.add_child(base)
	base.add_theme_constant_override("separation", 10)
	var bar := HBoxContainer.new()
	base.add_child(bar)
	var logo := _label("◈  LIMINAL OS  /  THE DREAM COLONY", 24)
	logo.modulate = Color("#eac7ff")
	logo.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bar.add_child(logo)
	time_label = _label("--:--:--", 18)
	bar.add_child(time_label)
	var local := Button.new()
	local.text = "Local floor"
	bar.add_child(local)
	local.pressed.connect(func() -> void:
		floor_view.visible = not floor_view.visible
		map.visible = not floor_view.visible
		local.text = "Colony map" if floor_view.visible else "Local floor"
		if floor_view.visible: floor_view.grab_focus())
	var layout := HBoxContainer.new()
	layout.add_theme_constant_override("separation", 14)
	layout.size_flags_vertical = Control.SIZE_EXPAND_FILL
	base.add_child(layout)
	var left := VBoxContainer.new()
	left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	layout.add_child(left)
	map = Map.new()
	map.atlas = atlas
	map.size_flags_vertical = Control.SIZE_EXPAND_FILL
	map.district_selected.connect(_select)
	left.add_child(map)
	floor_view = Floor.new()
	floor_view.atlas = atlas
	floor_view.size_flags_vertical = Control.SIZE_EXPAND_FILL
	floor_view.room_opened.connect(_open_room)
	floor_view.hide()
	left.add_child(floor_view)
	var layers := HBoxContainer.new()
	left.add_child(layers)
	for name: String in map.layers.keys():
		var toggle := CheckButton.new()
		toggle.text = name
		toggle.button_pressed = map.layers[name]
		toggle.toggled.connect(func(active: bool) -> void: map.layers[name] = active; map.queue_redraw())
		layers.add_child(toggle)
	var side := VBoxContainer.new()
	side.custom_minimum_size.x = 360
	layout.add_child(side)
	directory = OptionButton.new()
	side.add_child(directory)
	for d: Dictionary in atlas.data.districts:
		directory.add_item(d.n + "  " + d.name)
	directory.item_selected.connect(func(i: int) -> void: _select(atlas.data.districts[i].id))
	title = _label("", 22)
	side.add_child(title)
	info = _label("", 15)
	side.add_child(info)
	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	side.add_child(scroll)
	features = VBoxContainer.new()
	features.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(features)
	status = _label("Godot preview · Offline · Own local profile", 14)
	base.add_child(status)

func _open_room(id: String) -> void:
	var room: Dictionary = atlas.data.rooms[id]
	var at: Array = room.at
	var goal := Vector2i(int(at[0]), int(at[1]))
	floor_view.focus = goal
	floor_view.move(goal)
	title.text = str(room.label)
	info.text = "Local floor · Room " + str(room.code)
	match id:
		"archive": _archive()
		"arcade", "shop": _sample()
		"outbox": _receipt()
		"atrium": _settings()
		_:
			_clear_details()
			features.add_child(_label("This room is accessible on the native floor. Its full tool is still in the Electron edition."))
			_btn("Back to district", _select.bind(selected))

func _set_time() -> void:
	var clock := Time.get_time_dict_from_system()
	var mode: String = profile.state.lighting
	var light: String = Atlas.phase(clock.hour) if mode == "Local" else mode
	time_label.text = "%02d:%02d:%02d  ·  %s" % [clock.hour, clock.minute, clock.second, light.to_upper()]
	if light != map.phase:
		map.phase = light
		map.queue_redraw()

func _select(id: String) -> void:
	ride_epoch += 1
	selected = id
	wing = {}
	map.selected = id
	map.train = ""
	map.queue_redraw()
	var d: Dictionary = atlas.districts[id]
	directory.select(int(d.n) - 1)
	title.text = d.n + "  " + d.name
	info.text = d.landmark + "\n" + d.role
	_clear_details()
	match id:
		"nexus":
			_btn("Comfort and display", _settings)
			_btn("Offline sample check (not AI)", _sample)
		"archive": _btn("Open local Archive", _archive)
		"engineering": _btn("Open Arcade QA fixture", _sample)
		"mall": _btn("Open latest receipt", _receipt)
	for gate: Dictionary in atlas.data.gates:
		if gate.from == id:
			_btn("Enter " + str(gate.name), _enter_wing.bind(gate))
	features.add_child(_label("Transit · choose a destination", 18))
	var stops := OptionButton.new()
	features.add_child(stops)
	var destinations: Array[String] = []
	for other: Dictionary in atlas.data.districts:
		if other.id != id:
			destinations.append(other.id)
			stops.add_item(other.n + " " + other.name)
	var itinerary := _label("")
	features.add_child(itinerary)
	var preview := func(index: int) -> void:
		var path := atlas.ride(id, destinations[index])
		var names := PackedStringArray()
		for step: String in path:
			names.append(atlas.districts[step].n)
		itinerary.text = "Route: " + " → ".join(names)
	stops.item_selected.connect(preview)
	preview.call(0)
	_btn("Board train or lift", func() -> void: _ride(destinations[stops.selected]))

func _ride(to: String) -> void:
	var path := atlas.ride(selected, to)
	if path.is_empty():
		return
	ride_epoch += 1
	var ticket := ride_epoch
	for stop: String in path:
		if ticket != ride_epoch: return
		map.train = stop
		map.queue_redraw()
		status.text = "Transit · " + str(atlas.districts[stop].name)
		await get_tree().create_timer(0.26).timeout
	if ticket == ride_epoch:
		_select(to)
		status.text = "Arrived at " + str(atlas.districts[to].name)

func _settings() -> void:
	_clear_details()
	features.add_child(_label("Lighting", 19))
	for mode: String in ["Local", "Dawn", "Day", "Dusk", "Night"]:
		_btn("Follow local time" if mode == "Local" else mode, func() -> void:
			_write("lighting", "", mode, "Lighting: " + mode)
			_set_time())
	_btn("Back to district", _select.bind(selected))

func _archive() -> void:
	_clear_details()
	features.add_child(_label("Archive · stored in this Godot profile", 18))
	var notes: Dictionary = profile.state.notes
	var name := LineEdit.new()
	name.placeholder_text = "Note title (1–60 characters)"
	name.max_length = 60
	features.add_child(name)
	var body := TextEdit.new()
	body.placeholder_text = "Write a local note"
	body.custom_minimum_size.y = 140
	body.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	features.add_child(body)
	_btn("Save note", func() -> void:
		var key := name.text.strip_edges()
		if key.is_empty() or body.text.length() > 20000:
			status.text = "Use a title and at most 20,000 characters."
			return
		_write("notes", key, body.text, "Saved note: " + key)
		_archive())
	for key: String in notes.keys():
		_btn(key, func() -> void: name.text = key; body.text = str(notes[key]))
	_btn("Back to district", _select.bind(selected))

func _sample() -> void:
	_clear_details()
	features.add_child(_label("Arcade QA · offline fixture (not AI)", 18))
	features.add_child(_label("Scope: two app-owned sample strings. Nothing in your workspace is read or changed.\n\nOriginal: " + Demo.ORIGINAL + "\nDraft: " + Demo.DRAFT))
	var fingerprint := Demo.approval()
	_btn("Approve and run exact fixture", func() -> void:
		var out := Demo.run(fingerprint)
		if out.is_empty():
			status.text = "The preview no longer matches. Reopen the fixture."
			return
		_write("receipt", "", out, "Offline check finished; fixture left intact.")
		_receipt())
	_btn("Back to district", _select.bind(selected))

func _receipt() -> void:
	_clear_details()
	var receipt: Dictionary = profile.state.receipt
	features.add_child(_label("Latest saved receipt", 18))
	if receipt.is_empty():
		features.add_child(_label("No check yet. Run the Arcade QA fixture first."))
	else:
		features.add_child(_label("%s\n%s (local)\n\n%s\n%s\n\n%s\n%s" % [receipt.get("kind", ""), receipt.get("at", ""),
			"Original passed: " + str(receipt.get("original_passed")), receipt.get("original", ""),
			"Draft passed: " + str(receipt.get("draft_passed")), receipt.get("draft", "")]))
	_btn("Back to district", _select.bind(selected))

func _enter_wing(gate: Dictionary) -> void:
	wing = gate
	block = 0
	_wing_details()

func _wing_details() -> void:
	_clear_details()
	features.add_child(_label("%s · Block %d" % [wing.name, block + 1], 18))
	var rng := RandomNumberGenerator.new()
	rng.seed = (str(wing.side) + ":" + str(block)).hash()
	var corridor := PackedStringArray()
	for i: int in range(6):
		corridor.append("%s%s%s" % ["■".repeat(rng.randi_range(1, 4)), "◉", "■".repeat(rng.randi_range(1, 4))])
	features.add_child(_label("Threshold → " + " ─ ".join(corridor) + " → Outward"))
	var key := "%s:%d" % [wing.side, block]
	var bay := LineEdit.new()
	bay.placeholder_text = "Name this block’s bay"
	bay.max_length = 40
	bay.text = str(profile.state.bays.get(key, ""))
	features.add_child(bay)
	_btn("Save bay", func() -> void:
		if not bay.text.strip_edges().is_empty():
			_write("bays", key, bay.text.strip_edges(), "Bay saved."))
	if block < 4095:
		_btn("Explore outward", func() -> void: block += 1; _wing_details())
	if block > 0:
		_btn("Previous block", func() -> void: block -= 1; _wing_details())
	_btn("Return to station", _select.bind(selected))

func _write(section: String, key: String, value: Variant, message: String) -> void:
	var err: Error = profile.set_value(section, key, value)
	status.text = message if err == OK else "Could not save: " + error_string(err)

func _clear_details() -> void:
	for child: Node in features.get_children():
		features.remove_child(child)
		child.queue_free()

func _btn(caption: String, action: Callable) -> Button:
	var control := Button.new()
	control.text = caption
	control.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	control.pressed.connect(action)
	features.add_child(control)
	return control

func _label(copy: String, font_size: int = 15) -> Label:
	var label := Label.new()
	label.text = copy
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.add_theme_font_size_override("font_size", font_size)
	return label

func _smoke() -> void:
	var ok: bool = atlas.districts.size() == 12 and atlas.data.gates.size() == 4
	for from: String in atlas.districts:
		for to: String in atlas.districts:
			if from != to:
				var path := atlas.ride(from, to)
				if path.is_empty() or path.front() != from or path.back() != to:
					ok = false
	for pair: Array in [[5,"Night"],[6,"Dawn"],[7,"Day"],[18,"Dusk"],[20,"Night"]]:
		ok = ok and Atlas.phase(pair[0]) == pair[1]
	_select("archive")
	ok = ok and title.text == "04  The Archive" and ":" in time_label.text
	ok = ok and not floor_view.path(Vector2i(5,2)).is_empty() and floor_view.path(Vector2i(5,6)).is_empty()
	_archive()
	ok = ok and profile.set_value("notes", "Smoke note", "Stored locally.") == OK
	var receipt := Demo.run(Demo.approval())
	ok = ok and not receipt.is_empty() and not receipt.original_passed and receipt.draft_passed
	ok = ok and Demo.run("stale").is_empty() and profile.set_value("receipt", "", receipt) == OK
	_enter_wing(atlas.data.gates[1])
	ok = ok and profile.set_value("bays", "E:0", "Freight test bay") == OK
	var reopened := Profile.new(profile.path)
	ok = ok and reopened.state.notes.get("Smoke note") == "Stored locally." and reopened.state.receipt.get("draft_passed") == true
	ok = ok and reopened.state.bays.get("E:0") == "Freight test bay"
	DirAccess.remove_absolute(ProjectSettings.globalize_path(profile.path))
	if ok:
		print("GODOT_SMOKE_OK")
	else:
		push_error("Godot smoke failed")
	get_tree().quit(0 if ok else 1)
