extends Node3D
## The Infinite City in the 3D edition: the same twelve districts the Electron edition draws, built
## from the same seed by city_gen.gd. A place of its own with its own camera, reached from the Mall
## directory. It renders and observes: a door shows what the building opens in the Electron edition
## and runs nothing here. No agent, no task, no file and no network is touched.
## Since M18 it also shows the season and the weather the seed and the calendar give (generated, not a
## forecast), lists the subway stations and moves the walker between them, and walks into the room a
## building has: the same room, part for part, as the Electron edition generates.
signal leave

const Gen = preload("res://city_gen.gd")
const RADIUS := 0.45
const WALK := 4.5
const SPRINT := 9.0
const TURN := 2.2
const VIEW := 2 ## blocks loaded around the walker in every direction
const REACH := 4.5

var gen := Gen.new()
var seed_text := "liminal-city"
var walker := Vector3(36, 0, 52)
var yaw := 0.0
var camera := Camera3D.new()
var sky := Environment.new()
var sun := DirectionalLight3D.new()
var hud := CanvasLayer.new()
var district_label := Label.new()
var prompt_label := Label.new()
var help_label := Label.new()
var card := PanelContainer.new()
var card_text := Label.new()
var close_button := Button.new()
var leave_button := Button.new()
var layout_label := Label.new()
var load_button := Button.new()
var clear_button := Button.new()
var file_dialog := FileDialog.new()
## The changes of a layout the Electron edition exported, or empty for the city as generated.
var edits := {}
var layout_name := ""
## Task counts the owner read through the optional observer or imported as a report in the Archive
## (core_snapshot.gd checked them). Empty when there are none. A reading at one moment, never live.
var observed := {}
var observed_at := ""
var loaded_key := ""
var solid_count := 0
var night := 0.0
var _blocks := {}
var _parts: Array[Node] = []
var _near := {}
var _hud_due := 0.0
var _minute := -1
var _building_material := ShaderMaterial.new()
var _plain_material := StandardMaterial3D.new()
var _glow_material := StandardMaterial3D.new()
## The season and the sky now, from the device's calendar and the seed (city_gen.gd sky_of).
var season_now := ""
var sky_now := {}
var air_label := Label.new()
var notice_label := Label.new()
var rain := CPUParticles3D.new()
## The subway: the list of stations, and the station whose stairs are in reach.
var travel_panel := PanelContainer.new()
var travel_list := ItemList.new()
var _stations := []
var _stairs := {}
## Inside a building: the room and its building, the nodes drawn for it, the point in reach, and
## where the walker stood on the street. Empty on the street.
var inside := {}
var _room_nodes: Array[Node] = []
var _point := {}
var _street := Vector3.ZERO
var _street_yaw := 0.0

func _ready() -> void:
	if not gen.load_data():
		district_label.text = "The city tables could not be read."
		_build_hud()
		return
	seed_text = str(gen.data.defaultSeed)
	walker = Vector3(float(gen.data.spawn.x), 0, float(gen.data.spawn.z))
	camera.environment = sky
	camera.fov = 70
	camera.near = 0.25
	camera.far = 420
	add_child(camera)
	camera.make_current()
	sky.background_mode = Environment.BG_COLOR
	sky.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	sky.fog_enabled = true
	add_child(sun)
	_building_material.shader = preload("res://city_building.gdshader")
	_plain_material.vertex_color_use_as_albedo = true
	_plain_material.roughness = 0.92
	_glow_material.vertex_color_use_as_albedo = true
	_glow_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	# Rain or snow: small streaks that fall around the walker. Scenery, like the weather itself.
	var drop := BoxMesh.new()
	drop.size = Vector3(0.03, 0.5, 0.03)
	rain.mesh = drop
	rain.material_override = _glow_material
	rain.local_coords = false
	rain.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	rain.emission_box_extents = Vector3(14, 0.5, 14)
	rain.direction = Vector3.DOWN
	rain.spread = 2.0
	rain.gravity = Vector3.ZERO
	rain.lifetime = 1.2
	rain.emitting = false
	add_child(rain)
	_build_hud()
	_light()
	refresh_world()
	refresh_hud()
	_place_camera()

func _build_hud() -> void:
	add_child(hud)
	var column := VBoxContainer.new()
	column.position = Vector2(12, 10)
	hud.add_child(column)
	column.add_child(district_label)
	column.add_child(air_label)
	help_label.text = "W A S D walk · Q E turn · Shift sprints · F uses what is in reach · R goes inside · T lists the stations · Esc leaves"
	column.add_child(help_label)
	column.add_child(prompt_label)
	notice_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	notice_label.custom_minimum_size.x = 520
	column.add_child(notice_label)
	leave_button.text = "Leave the city"
	leave_button.pressed.connect(leave_city)
	column.add_child(leave_button)
	# A layout saved by the Electron edition's City Hall can be looked at here. It is a file the owner
	# picks; this edition opens no profile and no database, and changes nothing in the file.
	layout_label.text = "The city as generated. A layout saved in City Hall (Electron edition) can be loaded."
	column.add_child(layout_label)
	load_button.text = "Load a city layout…"
	load_button.pressed.connect(func() -> void: file_dialog.popup_centered_ratio(0.6))
	column.add_child(load_button)
	clear_button.text = "Back to the generated city"
	clear_button.pressed.connect(clear_layout)
	clear_button.hide()
	column.add_child(clear_button)
	file_dialog.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	file_dialog.access = FileDialog.ACCESS_FILESYSTEM
	file_dialog.filters = PackedStringArray(["*.json ; City layout"])
	file_dialog.title = "Load a city layout"
	file_dialog.file_selected.connect(load_layout_file)
	hud.add_child(file_dialog)
	card.position = Vector2(12, 150)
	card.custom_minimum_size = Vector2(440, 0)
	hud.add_child(card)
	var inside := VBoxContainer.new()
	card.add_child(inside)
	card_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	card_text.custom_minimum_size.x = 420
	inside.add_child(card_text)
	close_button.text = "Close"
	close_button.pressed.connect(close_card)
	inside.add_child(close_button)
	card.hide()
	# The stations, as a list to pick from. A ride here is a change of place: this edition has no platforms.
	travel_panel.position = Vector2(12, 150)
	travel_panel.custom_minimum_size = Vector2(520, 320)
	hud.add_child(travel_panel)
	travel_list.custom_minimum_size = Vector2(500, 300)
	travel_list.item_activated.connect(func(index: int) -> void: ride_to(_stations[index]))
	travel_panel.add_child(travel_list)
	travel_panel.hide()

## Light for the device's local hour: overcast days, deep nights. A reading of the clock, not weather.
func _light() -> void:
	var now := Time.get_datetime_dict_from_system()
	var hours := float(now.hour) + float(now.minute) / 60.0
	var up := sin((hours - 6.0) / 12.0 * PI)
	var day := clampf(up * 2.2 + 0.25, 0.0, 1.0)
	night = 1.0 - day
	var fog := Color(0.045, 0.055, 0.09).lerp(Color(0.6, 0.66, 0.72), day)
	sky.background_color = fog
	sky.fog_light_color = fog
	sky.fog_density = 0.006 + night * 0.003
	sky.ambient_light_color = Color(0.16, 0.17, 0.24).lerp(Color(0.5, 0.52, 0.56), day)
	sky.ambient_light_energy = 1.0
	sun.light_energy = 0.15 + day * 0.85
	sun.light_color = Color(0.5, 0.55, 0.8).lerp(Color(0.85, 0.82, 0.76), day)
	sun.rotation_degrees = Vector3(-35.0 - 30.0 * maxf(up, 0.0), hours / 24.0 * 360.0, 0)
	# The season and the sky of this hour: made up from the seed and the calendar with the Electron
	# edition's tables, the same for both editions, and said to be generated. Clouds dim the sun, mist
	# thickens the air, and rain or snow falls around the walker.
	season_now = Gen.season_of(int(now.month) - 1)
	sky_now = gen.sky_of(seed_text, int(now.year), int(now.month) - 1, int(now.day), int(now.hour), season_now)
	var clouds := float(sky_now.clouds)
	var mist := float(sky_now.mist)
	var grey := Color(0.5, 0.52, 0.55) * (0.25 + 0.75 * day)
	var air := fog.lerp(Color(grey.r, grey.g, grey.b), minf(0.85, clouds * 0.6 + mist * 0.4))
	sky.background_color = air
	sky.fog_light_color = air
	sky.fog_density = (0.006 + night * 0.003) * (1.0 + mist * 3.0)
	sun.light_energy *= 1.0 - 0.55 * clouds
	air_label.text = "%s · %02d:%02d" % [String(sky_now.words), int(now.hour), int(now.minute)]
	var falls := String(sky_now.fall)
	rain.emitting = falls != "dry" and inside.is_empty()
	rain.amount = int(120.0 + 500.0 * float(sky_now.strength))
	rain.initial_velocity_min = 2.0 if falls == "snow" else 16.0
	rain.initial_velocity_max = 3.0 if falls == "snow" else 20.0
	rain.lifetime = 6.0 if falls == "snow" else 1.2
	rain.color = Color(0.92, 0.94, 0.98) if falls == "snow" else Color(0.62, 0.7, 0.82)
	if not inside.is_empty():
		# Indoors the light is the room's own: even, with no fog and no weather.
		sky.background_color = Color(0.05, 0.05, 0.06)
		sky.fog_density = 0.0
		sky.ambient_light_color = Color(0.62, 0.62, 0.6)
		sun.light_energy = 0.35
	_building_material.set_shader_parameter("night", night)
	_minute = int(now.minute)

func block_at(cx: int, cz: int) -> Dictionary:
	var key := "%d,%d" % [cx, cz]
	if not _blocks.has(key): _blocks[key] = gen.block_of(seed_text, cx, cz, edits)
	return _blocks[key]

## Reads a layout file the owner picked. The file is checked whole before anything is shown.
func load_layout_file(path: String) -> void:
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null:
		layout_label.text = "That file could not be opened. The city is unchanged."
		return
	if file.get_length() > Gen.LAYOUT_BYTES:
		layout_label.text = "A city layout file is at most 512 KB. The city is unchanged."
		return
	load_layout_text(file.get_as_text())

## Shows a layout given as text. Returns "" or the reason it was refused; a refused layout changes nothing.
func load_layout_text(text: String) -> String:
	var read := gen.read_layout(text)
	if read.has("error"):
		layout_label.text = "Layout not loaded: %s The city is unchanged." % read.error
		return String(read.error)
	seed_text = String(read.seed)
	edits = read.edits
	layout_name = String(read.name)
	var skipped := []
	if int(read.skipped.models) > 0: skipped.append("%d imported models" % int(read.skipped.models))
	if int(read.skipped.posts) > 0: skipped.append("%d agent workplaces" % int(read.skipped.posts))
	if int(read.skipped.homes) > 0: skipped.append("%d agent homes" % int(read.skipped.homes))
	if int(read.skipped.wear) > 0: skipped.append("%d agent outfits" % int(read.skipped.wear))
	layout_label.text = "Layout: %s · %d placed, %d changed, %d removed · %d room edits · theme %s%s" % [layout_name, edits.buildings.size(), edits.overrides.size(), edits.removed.size(), edits.rooms.size(),
		String(gen.data.themes[edits.theme].name), "" if skipped.is_empty() else " · not shown in this edition: " + ", ".join(skipped)]
	clear_button.show()
	_reload()
	return ""

func clear_layout() -> void:
	seed_text = str(gen.data.defaultSeed)
	edits = {}
	layout_name = ""
	layout_label.text = "The city as generated. A layout saved in City Hall (Electron edition) can be loaded."
	clear_button.hide()
	_reload()

func _reload() -> void:
	if not inside.is_empty(): leave_room()
	_blocks.clear()
	loaded_key = ""
	_light()
	refresh_world()
	refresh_hud()

func _chunk_of(v: float) -> int:
	return int(floor(v / float(gen.chunk_size)))

func find_building(id: String) -> Dictionary:
	for cz in range(-4, 5):
		for cx in range(-4, 8):
			for b: Dictionary in block_at(cx, cz).buildings:
				if b.id == id: return b
	return {}

## The building or street part a circle of radius r at (x, z) would cross, or an empty dictionary.
func solid(x: float, z: float, r: float = RADIUS) -> Dictionary:
	var block := block_at(_chunk_of(x), _chunk_of(z))
	for b: Dictionary in block.buildings:
		if x + r > b.x and x - r < b.x + b.w and z + r > b.z and z - r < b.z + b.d: return b
	for p: Dictionary in block.props:
		if gen.part_hits(String(p.part), float(p.x), float(p.z), int(p.rot), x, z, r): return p
	return {}

## Whether the walker cannot stand at (x, z): a wall or a part of the room it is in, or a building
## or a street part outside.
func blocked(x: float, z: float) -> bool:
	if not inside.is_empty(): return gen.room_solid(inside.room, x, z, RADIUS)
	return not solid(x, z).is_empty()

## One step. input.y is forward (+1) or back (-1), input.x is right (+1) or left (-1).
func step_walker(input: Vector2, sprint: bool, delta: float) -> float:
	if input == Vector2.ZERO: return 0.0
	var forward := Vector2(sin(yaw), -cos(yaw))
	var move := Vector2(forward.x * input.y - forward.y * input.x, forward.y * input.y + forward.x * input.x).normalized()
	var distance := (SPRINT if sprint else WALK) * delta
	var start := walker
	# Each axis on its own, so the walker slides along a wall instead of sticking to it.
	if not blocked(walker.x + move.x * distance, walker.z): walker.x += move.x * distance
	if not blocked(walker.x, walker.z + move.y * distance): walker.z += move.y * distance
	return walker.distance_to(start)

func nearest_door() -> Dictionary:
	var best := {}
	var best_distance := REACH
	for j in range(-1, 2):
		for i in range(-1, 2):
			for b: Dictionary in block_at(_chunk_of(walker.x) + i, _chunk_of(walker.z) + j).buildings:
				var d := Vector2(float(b.door[0]) - walker.x, float(b.door[1]) - walker.z).length()
				if d <= best_distance:
					best = b
					best_distance = d
	return best

func refresh_hud() -> void:
	if not inside.is_empty():
		# In a room: its name, and the point in reach (the way out, the terminal, the game's cabinet).
		district_label.text = "%s · %s" % [String(inside.building.name), String(inside.room.name)]
		_near = {}
		_stairs = {}
		_point = gen.room_point(inside.room, walker.x, walker.z)
		prompt_label.text = "" if _point.is_empty() else "F · %s" % String(_point.label)
		return
	_point = {}
	var where := gen.district_at(_chunk_of(walker.x), _chunk_of(walker.z))
	var named: Variant = edits.districts.get(where.id) if not edits.is_empty() else null
	district_label.text = "%s %s" % [where.core.n, where.core.name] if where.core != null else String(named.name) if named != null else "Outer city"
	_near = nearest_door()
	# A station's stairs on the street, in front of them: nearer than any door, they are what F uses.
	_stairs = {}
	var here: Dictionary = gen.station(seed_text, edits, int(where.grid[0]), int(where.grid[1]))
	if here.entrance != null:
		var to_stairs := Vector2(float(here.entrance.x) - walker.x, float(here.entrance.z) + 5.0 - walker.z).length()
		var to_door := INF if _near.is_empty() else Vector2(float(_near.door[0]) - walker.x, float(_near.door[1]) - walker.z).length()
		if to_stairs <= 4.0 and to_stairs < to_door: _stairs = here
	if not _stairs.is_empty():
		prompt_label.text = "F · Stairs down to %s station: choose where to ride" % String(_stairs.name)
	elif _near.is_empty():
		prompt_label.text = ""
	else:
		var opens: Variant = gen.opens_of(_near)
		var room_words := "" if gen.room_kind(_near) == "" else " · R goes inside"
		prompt_label.text = ("F · %s" % _near.name if opens != null else "%s · %s" % [_near.name, _closed_reason(_near)]) + room_words

func _closed_reason(b: Dictionary) -> String:
	var t: Dictionary = gen.data.types.get(b.type, {})
	return "Scenery. Nothing runs here." if t.get("scenery", false) else "No app is assigned to this building."

func _opens_label(opens: Dictionary) -> String:
	return gen.opens_label(opens)

## F: what is in reach. In a room, its point; on the street, a station's stairs or the nearest door.
func use() -> void:
	if not inside.is_empty():
		if _point.is_empty(): return
		if _point.kind == "exit": leave_room()
		elif _point.kind == "app":
			_near = inside.building
			use_door()
		elif _point.kind == "game":
			card_text.text = "Lamp Round\nA game of the Electron edition's Arcade: light every lamp on a small grid at once.\nIt is played there. The 3D preview renders and observes, and runs nothing here."
			card.show()
			close_button.grab_focus()
		return
	if not _stairs.is_empty(): open_travel()
	else: use_door()

func use_door() -> void:
	if _near.is_empty(): return
	var t: Dictionary = gen.data.types.get(_near.type, {})
	var opens: Variant = gen.opens_of(_near)
	var lines := [str(_near.name), str(t.get("about", ""))]
	if opens == null: lines.append(_closed_reason(_near))
	else:
		lines.append("In the Electron edition this door opens %s." % _opens_label(opens))
		lines.append("The 3D preview renders and observes. It runs no agent and opens no app here.")
	if t.get("fiction", false): lines.append("Fiction: it changes no real record.")
	if t.get("live") == "tasks": lines.append(observed_line())
	card_text.text = "\n".join(lines)
	card.show()
	close_button.grab_focus()

## What is known about tasks in the Electron edition, in words. Never a guess: with no reading it says so.
func observed_line() -> String:
	if observed.is_empty(): return "No task counts were read. The Archive's report panel can read them from the Electron edition (optional, read-only)."
	var tasks: Dictionary = observed.tasks
	var when := "an imported report (not live)" if observed_at.is_empty() else "read at %s (not live)" % observed_at
	return "Tasks in the Electron edition, %s: %d running, %d waiting, %d queued." % [when, int(tasks.running), int(tasks.waiting), int(tasks.queued)]

## The share of a building's windows that are lit. A building that shows tasks is lit by the observed
## counts when there are any: dark with nothing running, brighter the more of the open work is running.
func lit_share(b: Dictionary, look: Dictionary) -> float:
	var t: Dictionary = gen.data.types.get(b.type, {})
	if observed.is_empty() or t.get("live") != "tasks": return float(look.lit)
	var tasks: Dictionary = observed.tasks
	var running := float(tasks.running)
	var open_work := running + float(tasks.waiting) + float(tasks.queued)
	return 0.02 if running <= 0.0 else clampf(0.15 + 0.7 * running / maxf(1.0, open_work), 0.0, 0.9)

func close_card() -> void:
	card.hide()

# ---- the subway ------------------------------------------------------------------------------------

## The list of stations, with the ride to each from the station of the district the walker is in.
func open_travel() -> void:
	if not inside.is_empty(): return
	var where := gen.district_at(_chunk_of(walker.x), _chunk_of(walker.z))
	_stations = gen.stations_for(seed_text, edits)
	travel_list.clear()
	for st: Dictionary in _stations:
		var ride := Gen.trip(where.grid, st.grid)
		travel_list.add_item("%s station · %s · %s" % [String(st.name), " and ".join(st.lines), Gen.trip_words(ride)])
	card.hide()
	travel_panel.show()
	travel_list.grab_focus()
	if travel_list.item_count > 0: travel_list.select(0)

func close_travel() -> void:
	travel_panel.hide()

## A ride is a change of place and nothing more: the walker stands at the other station's stairs on
## the street, or by the door of a building over the station where it has no stairs. No time passes.
func ride_to(st: Dictionary) -> bool:
	var from := gen.district_at(_chunk_of(walker.x), _chunk_of(walker.z))
	var words := Gen.trip_words(Gen.trip(from.grid, st.grid))
	close_travel()
	if st.entrance != null:
		walker = Vector3(float(st.entrance.x), 0, float(st.entrance.z) + 5.4)
		yaw = 0.0
		notice_label.text = "%s. You are at the stairs of %s station. A ride is a change of place; no time passed." % [words, String(st.name)]
	else:
		var over := {}
		for b: Dictionary in block_at(int(st.block[0]), int(st.block[1])).buildings:
			if over.is_empty() or (int(over.floors) < 3 and int(b.floors) >= 3): over = b
		if over.is_empty():
			notice_label.text = "%s station has no way down from the street here." % String(st.name)
			return false
		var rot := int(over.rot)
		walker = Vector3(float(over.door[0]) + (-1.5 if rot == 1 else 1.5 if rot == 3 else 0.0), 0, float(over.door[1]) + (1.5 if rot == 0 else -1.5 if rot == 2 else 0.0))
		yaw = 0.0
		notice_label.text = "%s. %s station is under %s; this edition has no platforms, so you stand at its door. No time passed." % [words, String(st.name), String(over.name)]
	loaded_key = ""
	refresh_world()
	refresh_hud()
	_place_camera()
	return true

# ---- inside a building -----------------------------------------------------------------------------

## R at a door. Rendering and walking use the very same list of pieces.
func enter_room(b: Dictionary) -> bool:
	if not inside.is_empty() or b.is_empty(): return false
	var result: Dictionary = gen.room_for(b, edits)
	var room: Dictionary = result.room
	if room.is_empty():
		notice_label.text = "%s has no inside." % String(b.name)
		return false
	_street = walker
	_street_yaw = yaw
	inside = {"building": b, "room": room}
	walker = Vector3(float(room.spawn.x), 0, float(room.spawn.z))
	yaw = 0.0
	card.hide()
	travel_panel.hide()
	for part in _parts: part.visible = false
	_draw_room(room)
	var furniture := "Generated room."
	if result.has("error"): furniture = "%s Showing the generated room." % result.error
	elif edits.get("rooms", {}).has(b.id): furniture = "Furniture from the loaded layout."
	notice_label.text = "%s · %s. %s" % [String(b.name), String(room.name), furniture]
	_light()
	refresh_hud()
	_place_camera()
	return true

func leave_room() -> void:
	if inside.is_empty(): return
	for node in _room_nodes: node.queue_free()
	_room_nodes.clear()
	for part in _parts: part.visible = true
	inside = {}
	walker = _street
	yaw = _street_yaw
	card.hide()
	notice_label.text = "Back on the street."
	_light()
	refresh_hud()
	_place_camera()

## The room as boxes: floor, walls, ceiling with lit panels, and every part of the shared kit in its place.
func _draw_room(room: Dictionary) -> void:
	var plain := []
	var glow := []
	var cyls := []
	var cones := []
	var prisms := []
	var w := float(room.w)
	var d := float(room.d)
	var h := float(room.h)
	var wall := _rgb(String(room.wall))
	plain.append([_at(w / 2.0, -0.2, d / 2.0, w, 0.2, d), _rgb(String(room.floor))])
	plain.append([_at(w / 2.0, h, d / 2.0, w, 0.2, d), _rgb(String(room.ceiling))])
	plain.append([_at(w / 2.0, 0.0, -0.1, w + 0.4, h, 0.2), wall])
	plain.append([_at(w / 2.0, 0.0, d + 0.1, w + 0.4, h, 0.2), wall])
	plain.append([_at(-0.1, 0.0, d / 2.0, 0.2, h, d), wall])
	plain.append([_at(w + 0.1, 0.0, d / 2.0, 0.2, h, d), wall])
	var lx := 2.0
	while lx < w:
		var lz := 2.0
		while lz < d:
			glow.append([_at(lx, h - 0.06, lz, 1.2, 0.05, 0.4), Color(0.95, 0.93, 0.85)])
			lz += 4.0
		lx += 4.0
	var slots := {"$accent": _rgb(String(room.slots["$accent"])), "$wall": _rgb(String(room.slots["$wall"]))}
	for p: Dictionary in room.parts:
		var part: Variant = gen.kit.get(String(p.part))
		if part != null: _draw_part(part, float(p.x), float(p.y), float(p.z), int(p.rot), slots, gen.data.palette, plain, glow, cyls, cones, prisms)
	var cube := BoxMesh.new()
	cube.size = Vector3.ONE
	var pole := CylinderMesh.new()
	pole.top_radius = 0.5
	pole.bottom_radius = 0.5
	pole.height = 1.0
	pole.radial_segments = 8
	var cone := CylinderMesh.new()
	cone.top_radius = 0.0
	cone.bottom_radius = 0.5
	cone.height = 1.0
	cone.radial_segments = 6
	var prism := PrismMesh.new()
	prism.size = Vector3.ONE
	var before := _parts.size()
	_batch(cube, plain, _plain_material, false)
	_batch(cube, glow, _glow_material, false)
	_batch(pole, cyls, _plain_material, false)
	_batch(cone, cones, _plain_material, false)
	_batch(prism, prisms, _plain_material, false)
	# The batches just made are the room's, not the city's: they go when the walker leaves.
	while _parts.size() > before: _room_nodes.append(_parts.pop_back())

func leave_city() -> void:
	leave.emit()

func _place_camera() -> void:
	camera.position = Vector3(walker.x, 1.7, walker.z)
	camera.rotation = Vector3(0, -yaw, 0)
	rain.position = Vector3(walker.x, 11.0, walker.z)

func _process(delta: float) -> void:
	if gen.data.is_empty(): return
	if not card.visible and not travel_panel.visible:
		var turn := float(Input.is_physical_key_pressed(KEY_E)) - float(Input.is_physical_key_pressed(KEY_Q))
		yaw += turn * TURN * delta
		var input := Vector2(float(Input.is_physical_key_pressed(KEY_D)) - float(Input.is_physical_key_pressed(KEY_A)),
			float(Input.is_physical_key_pressed(KEY_W)) - float(Input.is_physical_key_pressed(KEY_S)))
		step_walker(input, Input.is_physical_key_pressed(KEY_SHIFT), delta)
	refresh_world()
	_hud_due -= delta
	if _hud_due <= 0.0:
		_hud_due = 0.1
		refresh_hud()
		if int(Time.get_datetime_dict_from_system().minute) != _minute: _light()
	_place_camera()

func _unhandled_key_input(event: InputEvent) -> void:
	var key := event as InputEventKey
	if key == null or not key.pressed or key.echo: return
	if key.physical_keycode == KEY_ESCAPE:
		get_viewport().set_input_as_handled()
		if card.visible: close_card()
		elif travel_panel.visible: close_travel()
		elif not inside.is_empty(): leave_room()
		else: leave_city()
	elif card.visible or travel_panel.visible:
		return
	elif key.physical_keycode == KEY_F:
		get_viewport().set_input_as_handled()
		use()
	elif key.physical_keycode == KEY_R:
		get_viewport().set_input_as_handled()
		if not inside.is_empty(): leave_room()
		elif not _near.is_empty(): enter_room(_near)
	elif key.physical_keycode == KEY_T and inside.is_empty():
		get_viewport().set_input_as_handled()
		open_travel()

# ---- drawing ------------------------------------------------------------------------------------

func _rgb(hex: String, factor: float = 1.0) -> Color:
	var c := Color(hex)
	return Color(c.r * factor, c.g * factor, c.b * factor)

static func _id_number(id: String) -> float:
	var h := 0
	for i in id.length(): h = (h * 31 + id.unicode_at(i)) % 9973
	return float(h) / 9973.0

## Rebuild the drawn blocks when the walker crosses into another one.
func refresh_world() -> void:
	if not inside.is_empty(): return # a room is its own picture; the street comes back when the walker leaves
	var cx := _chunk_of(walker.x)
	var cz := _chunk_of(walker.z)
	var key := "%d,%d" % [cx, cz]
	if key == loaded_key: return
	loaded_key = key
	for part in _parts: part.queue_free()
	_parts.clear()
	var walls := [] ## [Transform3D, Color, Color(lit, id number, has windows, 0)]
	var plain := []
	var glow := []
	var cyls := []
	var cones := []
	var prisms := []
	var palette: Dictionary = gen.data.palette
	for j in range(cz - VIEW, cz + VIEW + 1):
		for i in range(cx - VIEW, cx + VIEW + 1):
			_draw_block(block_at(i, j), palette, walls, plain, glow, cyls, cones, prisms)
	var cube := BoxMesh.new()
	cube.size = Vector3.ONE
	var pole := CylinderMesh.new()
	pole.top_radius = 0.5
	pole.bottom_radius = 0.5
	pole.height = 1.0
	pole.radial_segments = 8
	pole.rings = 1
	var cone := CylinderMesh.new()
	cone.top_radius = 0.0
	cone.bottom_radius = 0.5
	cone.height = 1.0
	cone.radial_segments = 6
	cone.rings = 1
	var prism := PrismMesh.new()
	prism.size = Vector3.ONE
	_batch(cube, walls, _building_material, true)
	_batch(cube, plain, _plain_material, false)
	_batch(cube, glow, _glow_material, false)
	_batch(pole, cyls, _plain_material, false)
	_batch(cone, cones, _plain_material, false)
	_batch(prism, prisms, _plain_material, false)
	solid_count = walls.size() + plain.size() + glow.size() + cyls.size() + cones.size() + prisms.size()
	# Blocks far behind the walker are forgotten; they come back from the seed.
	if _blocks.size() > 160:
		for k: String in _blocks.keys():
			var at := k.split(",")
			if absi(int(at[0]) - cx) + absi(int(at[1]) - cz) > 8: _blocks.erase(k)

func _batch(mesh: Mesh, items: Array, material: Material, custom: bool) -> void:
	if items.is_empty(): return
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	mm.use_custom_data = custom
	mm.mesh = mesh
	mm.instance_count = items.size()
	for n in items.size():
		mm.set_instance_transform(n, items[n][0])
		mm.set_instance_color(n, items[n][1])
		if custom: mm.set_instance_custom_data(n, items[n][2])
	var part := MultiMeshInstance3D.new()
	part.multimesh = mm
	part.material_override = material
	add_child(part)
	_parts.append(part)

## A solid whose base centre is at (x, y, z).
static func _at(x: float, y: float, z: float, sx: float, sy: float, sz: float, turn: float = 0.0) -> Transform3D:
	return Transform3D(Basis(Vector3.UP, turn).scaled_local(Vector3(sx, sy, sz)), Vector3(x, y + sy / 2.0, z))

func _draw_block(block: Dictionary, palette: Dictionary, walls: Array, plain: Array, glow: Array, cyls: Array, cones: Array, prisms: Array) -> void:
	var size := float(gen.chunk_size)
	var road := float(gen.road)
	var x0 := float(block.cx) * size
	var z0 := float(block.cz) * size
	var mid := size / 2.0
	var bm := road + (size - road) / 2.0
	var bs := size - road
	var core: Variant = gen.district_at(int(block.cx), int(block.cz)).core
	var ground := _rgb(core.ground if core != null else palette.outerGround)
	var accent := _rgb(core.color if core != null else palette.outerAccent)
	var asphalt := _rgb(palette.asphalt)
	plain.append([_at(x0 + mid, -0.3, z0 + mid, size, 0.3, size), asphalt])
	plain.append([_at(x0 + bm, 0.0, z0 + bm, bs, 0.18, bs), _rgb(palette.concrete)])
	var inner := _rgb(palette.grass) if block.pattern == "park" else _rgb(palette.paving) if block.pattern == "plaza" else Color(ground.r * 1.15, ground.g * 1.15, ground.b * 1.15)
	plain.append([_at(x0 + bm, 0.18, z0 + bm, bs - 4.0, 0.04, bs - 4.0), inner])
	for b: Dictionary in block.buildings:
		var look: Dictionary = gen.data.looks.get(b.style, gen.data.looks.brutalist)
		var wall := _rgb(look.wall[int(b.get("tint", 0)) % 4])
		if not edits.is_empty():
			# A layout's theme tints the walls, as it does in the Electron edition.
			var tw: Array = gen.data.themes[edits.theme].wall
			wall = Color(minf(1.0, wall.r * float(tw[0])), minf(1.0, wall.g * float(tw[1])), minf(1.0, wall.b * float(tw[2])))
		var cx := float(b.x) + float(b.w) / 2.0
		var cz := float(b.z) + float(b.d) / 2.0
		var n := _id_number(b.id)
		var top := 0.2 + float(b.h)
		walls.append([_at(cx, 0.2, cz, b.w, b.h, b.d), wall, Color(lit_share(b, look), n, 1.0 if look.windows else 0.0, 0.0)])
		if look.roof == "gable":
			var along: bool = b.w >= b.d
			prisms.append([_at(cx, top, cz, b.w if along else b.d, minf(4.0, minf(b.w, b.d) / 3.0), b.d if along else b.w, 0.0 if along else PI / 2.0), _rgb(look.wall[int(b.tint) % 4], 0.62)])
		elif look.roof == "saw":
			for i in 3: prisms.append([_at(cx, top, float(b.z) + float(b.d) * (float(i) + 0.5) / 3.0, b.w, 2.2, float(b.d) / 3.0), _rgb(look.wall[int(b.tint) % 4], 0.66)])
		else:
			plain.append([_at(cx, top, cz, float(b.w) + 0.5, 0.5, float(b.d) + 0.5), _rgb(look.wall[int(b.tint) % 4], 0.7)])
		if look.crown and int(b.floors) >= 6:
			walls.append([_at(cx, top + 0.5, cz, float(b.w) * 0.5, 5.0, float(b.d) * 0.5), _rgb(look.wall[int(b.tint) % 4], 0.85), Color(float(look.lit), n + 0.31, 1.0 if look.windows else 0.0, 0.0)])
			cyls.append([_at(cx, top + 5.5, cz, 0.4, 9.0, 0.4), _rgb(palette.pole)])
			glow.append([_at(cx, top + 14.2, cz, 0.6, 0.6, 0.6), Color(1.0, 0.25, 0.2)])
		var rot := int(b.rot)
		var ns := rot == 0 or rot == 2
		var ox := 1.0 if rot == 1 else -1.0 if rot == 3 else 0.0
		var oz := -1.0 if rot == 0 else 1.0 if rot == 2 else 0.0
		var dx := float(b.door[0])
		var dz := float(b.door[1])
		plain.append([_at(dx + ox * 0.9, 0.2, dz + oz * 0.9, 2.2 if ns else 0.3, 2.7, 0.3 if ns else 2.2), _rgb(palette.door)])
		if gen.opens_of(b) != null:
			var fiction: bool = gen.data.types.get(b.type, {}).get("fiction", false)
			glow.append([_at(dx + ox * 0.85, 3.2, dz + oz * 0.85, minf(float(b.w) - 1.0, 6.0) if ns else 0.25, 0.9, 0.25 if ns else minf(float(b.d) - 1.0, 6.0)), _rgb(palette.fiction) if fiction else accent])
		if look.canopy:
			plain.append([_at(dx + ox * 0.2, 4.4, dz + oz * 0.2, minf(b.w, 10.0) if ns else 3.0, 0.25, 3.0 if ns else minf(b.d, 10.0)), _rgb(look.wall[int(b.tint) % 4], 0.55)])
	var slots := {"$accent": accent}
	for p: Dictionary in block.props:
		var part: Variant = gen.kit.get(String(p.part))
		if part == null: continue
		_draw_part(part, float(p.x), 0.06 if part.on == "road" else 0.2, float(p.z), int(p.rot), slots, palette, plain, glow, cyls, cones, prisms)

## One part of the shared kit as instances: every solid turned by quarter turns and moved into place.
func _draw_part(part: Dictionary, x: float, y: float, z: float, quarter: int, slots: Dictionary, palette: Dictionary, plain: Array, glow: Array, cyls: Array, cones: Array, prisms: Array) -> void:
	var swap := (quarter & 1) == 1
	for s: Array in part.solids:
		var mesh := String(s[0])
		var at: Vector2 = gen.turn(float(s[1]), float(s[3]), quarter)
		var name := String(s[7])
		var color: Color = slots[name] if slots.has(name) else _rgb(gen.data.slotDefaults[name]) if name.begins_with("$") else _rgb(palette[name])
		var lit: bool = s.size() > 8 and s[8] == "glow"
		var sx := float(s[6]) if swap and mesh != "wedge" else float(s[4])
		var sz := float(s[4]) if swap and mesh != "wedge" else float(s[6])
		var item := [_at(x + at.x, y + float(s[2]), z + at.y, sx, float(s[5]), sz, -float(quarter) * PI / 2.0 if mesh == "wedge" else 0.0), color]
		if mesh == "cyl": cyls.append(item)
		elif mesh == "cone": cones.append(item)
		elif mesh == "wedge": prisms.append(item)
		elif lit: glow.append(item)
		else: plain.append(item)
