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
	# The air: the season and the generated weather on a spread of days, as the Electron edition has them.
	for v: Dictionary in contract.air:
		var at: Array = v.at
		var season := Gen.season_of(int(at[1]), bool(v.south))
		var made_sky := gen.sky_of(String(v.seed), int(at[0]), int(at[1]), int(at[2]), int(at[3]), season)
		var want: Dictionary = v.sky
		if season != String(v.season) or made_sky.kind != want.kind or made_sky.fall != want.fall or made_sky.words != want.words or int(made_sky.wind) != int(want.wind) \
			or absf(float(made_sky.strength) - float(want.strength)) > 1e-9 or absf(float(made_sky.mist) - float(want.mist)) > 1e-9 or absf(float(made_sky.clouds) - float(want.clouds)) > 1e-9:
			_fail(13, "the sky of %s on %s differs: %s, wanted %s %s" % [String(v.seed), str(at), JSON.stringify(made_sky), String(v.season), JSON.stringify(want)])
			return
	print("CITY AIR OK skies=", contract.air.size())
	# The subway: the stations a rider is offered, in the generated city and under the layout, and a few rides.
	var station_count := 0
	for group: Dictionary in contract.stations.generated:
		var made_stations := gen.stations_for(String(group.seed), {})
		if not _same(made_stations, group.stations):
			_fail(14, "the stations of %s differ\n%s\n%s" % [String(group.seed), JSON.stringify(_norm(made_stations), "", true).left(700), JSON.stringify(_norm(group.stations), "", true).left(700)])
			return
		station_count += made_stations.size()
	var laid_stations := gen.stations_for(String(read.seed), read.edits)
	if not _same(laid_stations, contract.stations.laid):
		_fail(14, "the stations under the layout differ\n%s" % JSON.stringify(_norm(laid_stations), "", true).left(900))
		return
	station_count += laid_stations.size()
	for ride: Dictionary in contract.stations.trips:
		var made_trip := Gen.trip(ride.from, ride.to)
		if int(made_trip.stops) != int(ride.stops) or absf(float(made_trip.minutes) - float(ride.minutes)) > 1e-9 or Gen.trip_words(made_trip) != String(ride.words):
			_fail(15, "the ride %s to %s differs: %s" % [str(ride.from), str(ride.to), Gen.trip_words(made_trip)])
			return
	print("CITY STATIONS OK stations=", station_count, " rides=", contract.stations.trips.size())
	# Rooms: twelve compared whole, and every room of the first plan, a few far blocks and the layout as one number each.
	for entry: Dictionary in contract.rooms:
		var room := gen.interior(entry.building)
		if not _same(room, entry.room):
			_fail(16, "the room of %s differs\n%s\n%s" % [String(entry.building.id), JSON.stringify(_norm(room), "", true).left(900), JSON.stringify(_norm(entry.room), "", true).left(900)])
			return
	var digests := 0
	var sets := []
	for group: Dictionary in contract.roomDigests.generated: sets.append([gen.chunk(String(group.seed), int(group.cx), int(group.cz)), group.rooms])
	for group: Dictionary in contract.roomDigests.laid: sets.append([gen.block_of(String(read.seed), int(group.cx), int(group.cz), read.edits), group.rooms])
	for pair: Array in sets:
		var block: Dictionary = pair[0]
		var rows: Array = pair[1]
		if block.buildings.size() != rows.size():
			_fail(17, "block %d,%d has %d buildings, the contract %d" % [int(block.cx), int(block.cz), block.buildings.size(), rows.size()])
			return
		for i in rows.size():
			var row: Array = rows[i]
			var room := gen.interior(block.buildings[i])
			var same: bool = room.is_empty() if row[1] == null else (not room.is_empty() and String(room.kind) == String(row[1]) and int(room.w) == int(row[2]) and int(room.d) == int(row[3])
				and room.parts.size() == int(row[4]) and room.points.size() == int(row[5]) and room.seats.size() == int(row[6]) and Gen.room_digest(room) == int(row[7]))
			if String(block.buildings[i].id) != String(row[0]) or not same:
				_fail(17, "the room of %s differs: %s, wanted %s" % [String(row[0]), "none" if room.is_empty() else "%s %dx%d %d parts digest %d" % [room.kind, int(room.w), int(room.d), room.parts.size(), Gen.room_digest(room)], str(row)])
				return
			digests += 1
	print("CITY ROOMS OK rooms=", contract.rooms.size(), " numbers=", digests)
	# The same room edits and expected outcomes used in test/city-editions.test.mjs.
	var furniture: Variant = JSON.parse_string(FileAccess.get_file_as_string(String(args[0]).get_base_dir().path_join("furniture.json")))
	if typeof(furniture) != TYPE_DICTIONARY or not _same(furniture.cases[0].edit, read.edits.rooms[furniture.id]):
		_fail(81, "The room fixtures do not include the exported layout.")
		return
	var office := {}
	for b: Dictionary in gen.block_of(String(read.seed), 1, -1, read.edits).buildings:
		if b.id == furniture.id: office = b
	if office.is_empty():
		_fail(81, "The furnished building is absent.")
		return
	var original := gen.interior(office)
	var room_refusals := 0
	for example: Dictionary in furniture.cases:
		var source: Dictionary = layouts.layout.duplicate(true)
		source.edits.rooms[furniture.id] = example.edit
		var parsed := gen.read_layout(JSON.stringify(source))
		if parsed.has("error"):
			_fail(82, "Valid room data refused for %s" % example.name)
			return
		var result := gen.room_for(office, parsed.edits)
		if not _same(parsed.edits.rooms[furniture.id], example.edit):
			_fail(83, "An imported edit was changed.")
			return
		if example.has("refusal"):
			room_refusals += 1
			if not result.has("error") or not _same(result.room, original):
				_fail(84, "Unsafe room did not fall back intact for %s" % example.name)
				return
		elif result.has("error") or Gen.room_digest(result.room) != int(example.digest):
			_fail(85, "Furniture differs for %s (%s): %d" % [example.name, result.get("error", "accepted"), Gen.room_digest(result.room)])
			return
	print("CITY FURNITURE OK cases=", furniture.cases.size(), " refused=", room_refusals)
	if args.has("contract-only"):
		quit(0)
		return
	await _walk(layouts, furniture, original)

func _walk(layouts: Dictionary, furniture: Dictionary, original: Dictionary) -> void:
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
	# The air. The season and the sky are the generator's for this hour and say that they are generated;
	# rain or snow falls only when the sky says so. (The hour can turn between two readings: read twice.)
	var air_ok := false
	for attempt in 2:
		city._light()
		var now := Time.get_datetime_dict_from_system()
		var season := Gen.season_of(int(now.month) - 1)
		var want_sky: Dictionary = city.gen.sky_of(city.seed_text, int(now.year), int(now.month) - 1, int(now.day), int(now.hour), season)
		if city.season_now == season and String(city.sky_now.words) == String(want_sky.words) and city.air_label.text.begins_with(String(want_sky.words)) \
			and city.air_label.text.contains("generated weather, not a forecast") and city.rain.emitting == (String(want_sky.fall) != "dry"):
			air_ok = true
			break
	if not air_ok:
		_fail(50, "The sky line is not the generator's: " + city.air_label.text)
		return
	# The subway. T lists the twelve stations with the ride to each; a ride is a change of place.
	city.walker = Vector3(float(city.gen.data.spawn.x), 0, float(city.gen.data.spawn.z))
	city.refresh_hud()
	city.open_travel()
	var to_tech := -1
	for i in city.travel_list.item_count:
		if city.travel_list.get_item_text(i) == "Technology station · Line D and Line 1 · Line 2 east, 2 stops, then Line D north, 1 stop": to_tech = i
	if not city.travel_panel.visible or city.travel_list.item_count != 12 or to_tech < 0:
		_fail(51, "The station list is wrong: %d entries, first: %s" % [city.travel_list.item_count, city.travel_list.get_item_text(0) if city.travel_list.item_count > 0 else ""])
		return
	var tech: Dictionary = city._stations[to_tech]
	if not city.ride_to(tech) or city.travel_panel.visible:
		_fail(52, "The ride to Technology did not happen: " + city.notice_label.text)
		return
	city.refresh_hud()
	if city.district_label.text != "06 Technology District" or not city.notice_label.text.contains("Line 2 east, 2 stops, then Line D north, 1 stop") or not city.notice_label.text.to_lower().contains("no time passed"):
		_fail(53, "After the ride: %s / %s" % [city.district_label.text, city.notice_label.text])
		return
	if tech.entrance != null and (city.walker.distance_to(Vector3(float(tech.entrance.x), 0, float(tech.entrance.z) + 5.4)) > 0.01 or not city.prompt_label.text.contains("Stairs down to Technology station")):
		_fail(53, "The rider is not at the stairs: " + city.prompt_label.text)
		return
	if tech.entrance == null and (city.nearest_door().is_empty() or not city.notice_label.text.contains("this edition has no platforms")):
		_fail(53, "A station with no stairs must lead to a door over it: " + city.notice_label.text)
		return
	if city.blocked(city.walker.x, city.walker.z):
		_fail(53, "The rider was put inside something.")
		return
	# Back to Central, whose stairs stand on the plaza: there F opens the list.
	var central: Dictionary = city.gen.station(city.seed_text, city.edits, 1, 1)
	if central.entrance == null or not city.ride_to(central):
		_fail(54, "Central station has stairs on the plaza.")
		return
	city.refresh_hud()
	if city.prompt_label.text != "F · Stairs down to Central station: choose where to ride":
		_fail(54, "No stairs prompt: " + city.prompt_label.text)
		return
	city.use()
	if not city.travel_panel.visible or not city.travel_list.get_item_text(0).contains("station"):
		_fail(54, "F at the stairs must list the stations.")
		return
	city.close_travel()
	# Inside. R at the tower's door: its lobby, the Electron edition's room part for part; walls and
	# furniture stop the walker; the terminal says what it opens there; the way out leads back to the street.
	city.walker = Vector3(float(tower.door[0]), 0, float(tower.door[1]) + 1.5)
	city.refresh_hud()
	if not city.prompt_label.text.ends_with("R goes inside"):
		_fail(55, "The door does not offer the way in: " + city.prompt_label.text)
		return
	var street: Vector3 = city.walker
	if not city.enter_room(city._near) or city.inside.is_empty():
		_fail(55, "The lobby could not be entered: " + city.notice_label.text)
		return
	var lobby: Dictionary = city.inside.room
	if city.district_label.text != "Central Administration Tower · Lobby" or not _same(lobby, city.gen.interior(tower)) or city._room_nodes.is_empty() or city.rain.emitting:
		_fail(56, "Inside: " + city.district_label.text)
		return
	for part: Node in city._parts:
		if part.visible:
			_fail(56, "The street is still drawn inside the room.")
			return
	if city.walker.distance_to(Vector3(float(lobby.spawn.x), 0, float(lobby.spawn.z))) > 0.01 or city.blocked(city.walker.x, city.walker.z):
		_fail(57, "The walker does not stand by the door inside.")
		return
	# North, into the reception desk: the walker stops in front of it and never leaves the room.
	city.yaw = 0
	for i in 600: city.step_walker(Vector2(0, 1), true, 1.0 / 60.0)
	if city.walker.z < 2.2 or city.walker.z > float(lobby.d) - 2.0 or not city.blocked(float(lobby.w) / 2.0, 2.2) or not city.blocked(-1.0, 5.0) or not city.blocked(float(lobby.w) / 2.0, float(lobby.d) + 1.0):
		_fail(57, "The desk or the walls do not stop the walker: z=%f" % city.walker.z)
		return
	city.refresh_hud()
	if city.prompt_label.text != "F · Open Command Mode":
		_fail(58, "No terminal prompt in front of the desk: " + city.prompt_label.text)
		return
	city.use()
	if not city.card.visible or not city.card_text.text.contains("Command Mode") or not city.card_text.text.contains("Electron edition"):
		_fail(58, "The terminal's card: " + city.card_text.text)
		return
	city.close_card()
	var way_out: Dictionary = lobby.points[0]
	city.walker = Vector3(float(way_out.x), 0, float(way_out.z) - 0.6)
	city.refresh_hud()
	if city.prompt_label.text != "F · Back to the street":
		_fail(59, "No way out: " + city.prompt_label.text)
		return
	city.use()
	if not city.inside.is_empty() or city.walker != street or not city._room_nodes.is_empty() or city.district_label.text != "01 Central District":
		_fail(59, "The way out did not lead back to the door.")
		return
	for part: Node in city._parts:
		if not part.visible:
			_fail(59, "The street did not come back.")
			return
	# The Arcade's cabinet says where the game is played, and Escape leaves a room before it leaves the city.
	var arcade: Dictionary = city.find_building("entertainment.arcade")
	if arcade.is_empty() or city.gen.room_kind(arcade) != "arcade" or not city.enter_room(arcade):
		_fail(60, "The Arcade has no room.")
		return
	city.walker = Vector3(3.4, 0, 6.4)
	city.refresh_hud()
	city.use()
	if not city.prompt_label.text.contains("Play Lamp Round") or not city.card.visible or not city.card_text.text.contains("runs nothing here"):
		_fail(60, "The cabinet: %s / %s" % [city.prompt_label.text, city.card_text.text])
		return
	city.close_card()
	_key(KEY_ESCAPE)
	await process_frame
	if not city.inside.is_empty() or left[0]:
		_fail(61, "Escape in a room must leave the room, not the city.")
		return
	if city.enter_room({}):
		_fail(61, "Nothing is not a building to enter.")
		return
	print("CITY INSIDE OK sky=", String(city.sky_now.kind), " stations=", city._stations.size())
	city.walker = Vector3(float(tower.door[0]), 0, float(tower.door[1]) + 1.5)
	city.loaded_key = ""
	city.refresh_world()
	city.refresh_hud()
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
	var furnished: Dictionary = city.find_building(furniture.id)
	if not city.enter_room(furnished) or city._room_nodes.is_empty() or not city.notice_label.text.contains("Furniture from the loaded layout"):
		_fail(86, "The city did not open the furnished office.")
		return
	if not city.blocked(4, 15) or not city.blocked(8.5, 14.5) or city.blocked(6, 5.8) or city.blocked(city.walker.x, city.walker.z):
		_fail(87, "The new sofa, pot, cleared desk or doorway has the wrong collision.")
		return
	city.leave_room()
	if not city.enter_room(furnished) or Gen.room_digest(city.inside.room) != int(furniture.cases[0].digest):
		_fail(88, "Revisiting a furnished room changed the furniture.")
		return
	city.leave_room()
	var unsafe: Dictionary = layouts.layout.duplicate(true)
	unsafe.edits.rooms[furniture.id] = {"added": [{"id":"f_0000000b", "part":"sofa", "x":9, "z":15.5}]}
	if city.load_layout_text(JSON.stringify(unsafe)) != "" or not city.enter_room(city.find_building(furniture.id)) or not _same(city.inside.room, original) or not city.notice_label.text.contains("blocks the entrance"):
		_fail(89, "An obstructed entrance must give the original room and a reason.")
		return
	city.clear_layout()
	if not city.inside.is_empty() or not city.enter_room(city.find_building(furniture.id)) or not _same(city.inside.room, original) or not city.blocked(6, 5.8) or city.blocked(4, 15):
		_fail(90, "Clearing the layout must remove its furniture and restore the desk.")
		return
	city.leave_room()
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
