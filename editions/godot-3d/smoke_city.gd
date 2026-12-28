extends SceneTree
## Source rehearsal of the Infinite City in the 3D edition.
## godot --headless --path editions/godot-3d --script res://smoke_city.gd -- <path to test/fixtures/city/contract.json>
## Part 1: the generator here gives exactly the blocks the Electron edition's generator gives.
## Part 2: the city scene loads, the walker moves, stops at a wall, finds a door and leaves.

const Gen = preload("res://city_gen.gd")

func _initialize() -> void:
	call_deferred("_test")

func _norm(v: Variant) -> Variant:
	match typeof(v):
		TYPE_FLOAT:
			return int(v) if v == floor(v) else v
		TYPE_ARRAY:
			var out := []
			for x: Variant in v: out.append(_norm(x))
			return out
		TYPE_DICTIONARY:
			var d := {}
			for k: Variant in v: d[k] = _norm(v[k])
			return d
	return v

func _same(a: Variant, b: Variant) -> bool:
	return JSON.stringify(_norm(a), "", true) == JSON.stringify(_norm(b), "", true)

func _fail(code: int, why: String) -> void:
	printerr("CITY SMOKE FAIL ", code, ": ", why)
	quit(code)

func _test() -> void:
	var args := OS.get_cmdline_user_args()
	if args.is_empty():
		_fail(2, "Pass the path of test/fixtures/city/contract.json.")
		return
	var contract: Variant = JSON.parse_string(FileAccess.get_file_as_string(args[0]))
	if typeof(contract) != TYPE_DICTIONARY:
		_fail(3, "The contract file could not be read.")
		return
	var gen := Gen.new()
	if not gen.load_data():
		_fail(4, "city_data.json is missing or not liminal-city/1.")
		return
	if not _same(gen.data, contract.data):
		_fail(5, "city_data.json differs from the contract's tables. Run node scripts/city-contract.js.")
		return
	for pair: Array in contract.vectors.hashText:
		if Gen.hash_text(pair[0]) != int(pair[1]):
			_fail(6, "hash_text(%s)" % pair[0])
			return
	for row: Array in contract.vectors.mix:
		var values := []
		for v: Variant in row[1]: values.append(int(v))
		if Gen.mix(int(row[0]), values) != int(row[2]):
			_fail(7, "mix %s" % str(row))
			return
	var state := Gen.rng(Gen.mix(Gen.hash_text("liminal-city"), [3, -7]))
	for want: Variant in contract.vectors.rng:
		if Gen.next(state) != int(want):
			_fail(8, "rng sequence")
			return
	var checked := 0
	for entry: Dictionary in contract.blocks:
		var made := gen.chunk(entry.seed, int(entry.block.cx), int(entry.block.cz))
		if not _same(made, entry.block):
			_fail(9, "block %s %d,%d differs\n%s\n%s" % [entry.seed, int(entry.block.cx), int(entry.block.cz),
				JSON.stringify(_norm(made), "", true).left(600), JSON.stringify(_norm(entry.block), "", true).left(600)])
			return
		checked += 1
	print("CITY CONTRACT OK blocks=", checked)
	# A layout the Electron edition exported: read the same text, and make the same blocks from it.
	var layouts: Dictionary = contract.layouts
	var read := gen.read_layout(String(layouts.text))
	if read.has("error"):
		_fail(10, "The contract's layout was refused: " + String(read.error))
		return
	if not _same(read.edits, layouts.layout.edits) or String(read.seed) != String(layouts.layout.seed) or String(read.name) != String(layouts.layout.name):
		_fail(10, "The layout was read differently than it was written.")
		return
	var laid := 0
	for entry: Dictionary in layouts.blocks:
		var made := gen.block_of(String(read.seed), int(entry.cx), int(entry.cz), read.edits)
		if not _same(made, entry.block):
			_fail(11, "block %d,%d under the layout differs\n%s\n%s" % [int(entry.cx), int(entry.cz), JSON.stringify(_norm(made), "", true).left(900), JSON.stringify(_norm(entry.block), "", true).left(900)])
			return
		laid += 1
	# With no layout a block is the generated one, plus the station stairs where they stand.
	if not _same(gen.block_of("liminal-city", 5, 1), gen.chunk("liminal-city", 5, 1)):
		_fail(11, "A block with no layout must be the generated block.")
		return
	var refused := 0
	for bad: Dictionary in layouts.refused:
		if not gen.read_layout(String(bad.text)).has("error"):
			_fail(12, "A layout with %s was accepted." % String(bad.why))
			return
		refused += 1
	if not gen.read_layout("x".repeat(600 * 1024)).has("error"):
		_fail(12, "An oversized layout was accepted.")
		return
	print("CITY LAYOUT OK blocks=", laid, " refused=", refused)
	if args.has("contract-only"):
		quit(0)
		return
	await _walk(layouts)

func _walk(layouts: Dictionary) -> void:
	var City = load("res://city.gd")
	var city: Node3D = City.new()
	var left := [false]
	city.leave.connect(func() -> void: left[0] = true)
	root.add_child(city)
	await physics_frame
	if city.district_label.text != "01 Central District":
		_fail(20, "The walker should start in the Central District, got: " + city.district_label.text)
		return
	var start: Vector3 = city.walker
	# South, away from the fountain: three seconds at walking speed.
	city.yaw = PI
	for i in 180: city.step_walker(Vector2(0, 1), false, 1.0 / 60.0)
	if absf((city.walker.z - start.z) - 13.5) > 0.2:
		_fail(21, "Walking speed is wrong: moved %f" % (city.walker.z - start.z))
		return
	# Straight north into the Administration Tower's south wall.
	var tower: Dictionary = city.find_building("central.admin-tower")
	if tower.is_empty():
		_fail(22, "The Administration Tower is missing.")
		return
	city.walker = Vector3(float(tower.x) + 10.0, 0, float(tower.z + tower.d) + 3.0)
	city.yaw = 0
	for i in 200: city.step_walker(Vector2(0, 1), true, 1.0 / 60.0)
	var wall := float(tower.z + tower.d)
	if city.walker.z < wall + city.RADIUS - 0.001 or city.walker.z > wall + city.RADIUS + 0.4:
		_fail(23, "The walker did not stop at the wall: z=%f wall=%f" % [city.walker.z, wall])
		return
	# At its door the prompt names it and F opens its card.
	city.walker = Vector3(float(tower.door[0]), 0, float(tower.door[1]) + 1.5)
	city.refresh_hud()
	if not city.prompt_label.text.contains("Central Administration Tower"):
		_fail(24, "No door prompt: " + city.prompt_label.text)
		return
	city.use_door()
	if not city.card.visible or not city.card_text.text.contains("Command Mode"):
		_fail(25, "The building card did not open: " + city.card_text.text)
		return
	if not city.card_text.text.contains("Electron edition"):
		_fail(26, "The card must say where the app runs.")
		return
	city.close_card()
	# Task counts: none read, the card says so and the tower keeps its scenery windows; with a reading
	# the card gives the counts as a reading and the windows follow them.
	var tower_look: Dictionary = city.gen.data.looks[tower.style]
	if not city.card_text.text.contains("No task counts were read") or city.lit_share(tower, tower_look) != float(tower_look.lit):
		_fail(35, "With nothing observed the tower must say so: " + city.card_text.text)
		return
	city.observed = {"version": 1, "operation": "core_summary", "edition": "electron", "available": true, "dispatch_paused": false,
		"tasks": {"queued": 1, "running": 3, "waiting": 2, "done": 9, "failed": 0, "cancelled": 0, "other": 0}}
	city.observed_at = "2026-12-28 12:00:00"
	city.use_door()
	if not city.card_text.text.contains("read at 2026-12-28 12:00:00 (not live): 3 running, 2 waiting, 1 queued") or city.lit_share(tower, tower_look) <= float(tower_look.lit):
		_fail(36, "The observed counts are not shown: " + city.card_text.text)
		return
	city.observed["tasks"]["running"] = 0
	if city.lit_share(tower, tower_look) > 0.05 or city.lit_share(city.find_building("central.city-hall"), city.gen.data.looks.hall) != float(city.gen.data.looks.hall.lit):
		_fail(37, "Nothing running must be dark, and a building that shows no tasks must not change.")
		return
	city.observed = {}
	city.close_card()
	# Crossing into the next district streams new blocks in and names it.
	var before: int = city.loaded_key.hash()
	city.walker = Vector3(36 + 64 * 3, 0, 52)
	city.refresh_world()
	city.refresh_hud()
	if city.district_label.text != "02 Enterprise District" or city.loaded_key.hash() == before:
		_fail(27, "Blocks did not follow the walker: " + city.district_label.text)
		return
	if city.solid_count <= 0:
		_fail(28, "Nothing was built.")
		return
	# The same layout in the city itself: what was placed stands, what was removed is gone, the name is shown,
	# a refused file changes nothing, and the generated city comes back when asked.
	if city.load_layout_text(String(layouts.text)) != "":
		_fail(30, "The city refused the contract's layout: " + city.layout_label.text)
		return
	var hall: Dictionary = city.find_building("central.city-hall")
	if city.find_building("u_00000000-0000-4000-8000-0000000000a1").is_empty() or not city.find_building("central.notification-center").is_empty() or hall.get("name") != "Town Hall" or int(hall.get("h", 0)) != 28:
		_fail(31, "The layout's buildings are not the city's: " + city.layout_label.text)
		return
	if not city.layout_label.text.contains("Contract layout") or not city.layout_label.text.contains("1 imported models") or not city.layout_label.text.contains("theme Long dusk") or city.solid_count <= 0:
		_fail(32, "The layout is not named on screen: " + city.layout_label.text)
		return
	if city.load_layout_text(String(layouts.refused[1].text)) == "" or city.find_building("u_00000000-0000-4000-8000-0000000000a1").is_empty():
		_fail(33, "A refused layout must leave the loaded one in place.")
		return
	city.clear_layout()
	if city.find_building("central.notification-center").is_empty() or not city.find_building("u_00000000-0000-4000-8000-0000000000a1").is_empty():
		_fail(34, "The generated city did not come back.")
		return
	city.leave_city()
	if not left[0]:
		_fail(29, "Leaving must signal the mall.")
		return
	print("CITY WALK OK solids=", city.solid_count)
	city.queue_free()
	await process_frame
	await _from_the_mall()

func _key(code: Key) -> void:
	for pressed in [true, false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.physical_keycode = code
		event.pressed = pressed
		root.push_input(event, true)

## Part 3: the real scene. The Mall directory opens the city; Escape brings the visitor back unchanged.
func _from_the_mall() -> void:
	var scene = (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	await physics_frame
	var start: Vector3 = scene.walker.position
	var mall_camera := root.get_camera_3d()
	scene._open_directory()
	var entry: Button = null
	for child in scene.directory_panel.get_children():
		if child is Button and child.text.begins_with("Infinite City"): entry = child
	if entry == null:
		_fail(40, "The Mall directory has no Infinite City entry.")
		return
	entry.pressed.emit()
	await process_frame
	if scene.city_place == null or root.get_camera_3d() != scene.city_place.camera or scene.mall_hud.visible:
		_fail(41, "The city did not take the camera.")
		return
	if scene.city_place.district_label.text != "01 Central District":
		_fail(42, "The city did not start on the Central plaza.")
		return
	_key(KEY_ESCAPE)
	await process_frame
	if scene.city_place != null or root.get_camera_3d() != mall_camera or not scene.directory_button.has_focus() or not scene.mall_hud.visible:
		_fail(43, "Leaving the city lost the camera or the focus.")
		return
	if scene.walker.position != start:
		_fail(44, "The visit moved the visitor.")
		return
	print("CITY FROM MALL OK")
	quit(0)
