extends SceneTree
## Draws the colony map alone on a real X11 display, at three sizes, and measures it.
## tests/colony_map_x11_smoke.py starts this and judges nothing itself: a failure is named here.

const Map = preload("res://src/map.gd")
const Atlas = preload("res://src/atlas.gd")
const Art = preload("res://src/colony_art.gd")
const Brush = preload("res://src/brush.gd")
const SIZES := [Vector2(540, 400), Vector2(745, 612), Vector2(1200, 760)]

var picked := ""

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() != 2 or args[0] != "--colony-map-stage" or DisplayServer.get_name() != "X11":
		printerr("Colony map stage needs an output folder and an X11 display.")
		quit(2)
		return
	root.size = Vector2i(1240, 800)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_DISABLED
	var problem := await _buildings()
	for extent: Vector2 in SIZES:
		if problem.is_empty(): problem = await _measure(extent, args[1])
	if problem.is_empty(): print("COLONY_MAP_STAGE_OK:%d sizes" % SIZES.size())
	else: printerr("Colony map stage failed: ", problem)
	quit(0 if problem.is_empty() else 1)

func _measure(extent: Vector2, out: String) -> String:
	var map: Control = Map.new()
	map.atlas = Atlas.new()
	root.add_child(map)
	map.size = extent
	map.district_selected.connect(func(id: String) -> void: picked = id)
	var full := await _picture(map)
	var where := "at %d by %d" % [extent.x, extent.y]
	full.save_png(out.path_join("map %d.png" % extent.x))
	var again := await _picture(map)
	if again.get_data() != full.get_data(): return "the map does not hold still " + where
	# At rest the whole picture costs few drawing calls, however many shapes it is made of.
	var calls := RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME)
	if calls < 1 or calls > 80: return "one frame takes %d drawing calls %s" % [calls, where]
	# Names: all of them on their plates, inside the map, and none over another, a gate or a door.
	var rows: Array = map.atlas.data.districts
	var tags: Dictionary = map.tags.duplicate()
	if tags.size() != rows.size() or map.text_marks.size() != rows.size(): return "%d names on %d plates %s" % [map.text_marks.size(), tags.size(), where]
	var signs: Array[Rect2] = []
	for gate: Dictionary in map.atlas.data.gates: signs.append(Rect2(map.point(gate.at) - Vector2(11, 6), Vector2(22, 12)))
	for door: Dictionary in map.atlas.data.hidden: signs.append(Rect2(map.point(door.at) - Vector2(6, 11), Vector2(12, 19)))
	var view := Rect2(Vector2.ONE * 2, extent - Vector2(4, 4))
	for id: String in tags:
		if not view.encloses(tags[id]): return "the name of %s leaves the map %s" % [id, where]
		for sign_box: Rect2 in signs:
			if tags[id].intersects(sign_box): return "the name of %s covers a gate or a door %s" % [id, where]
		for other: String in tags:
			if other != id and tags[id].intersects(tags[other]): return "the names of %s and %s overlap %s" % [id, other, where]
	for mark: Dictionary in map.text_marks:
		var on := false
		for id: String in tags: on = on or tags[id].encloses(mark.rect)
		if not on: return "'%s' is not on its plate %s" % [mark.text, where]
	var nexus_signs: Array = map.text_marks.filter(func(mark: Dictionary) -> bool: return tags["nexus"].encloses(mark.rect))
	if nexus_signs.size() != 1 or nexus_signs[0].text != "01 NEXUS": return "the actual painted Nexus map caption is not distinct " + where
	# Each building stands clear of the names, and its plate, tips and all, answers a click.
	for d: Dictionary in rows:
		var at: Vector2 = map.point(d.at)
		var s: float = map.half_width(d)
		var body := Rect2(at - Vector2(s * .6, s * .8), Vector2(s * 1.2, s * 1.05))
		if not view.encloses(body): return "%s leaves the map %s" % [d.id, where]
		for id: String in tags:
			if tags[id].intersects(body): return "the name of %s covers %s %s" % [id, d.id, where]
		for spot: Vector2 in [at, at + Vector2(-s + 2, 0), at + Vector2(s - 2, 0), at + Vector2(-s + 2, s * .2), at + Vector2(0, s * .78), at - Vector2(0, s * .9), tags[d.id].get_center(), tags[d.id].position + Vector2(1, 1)]:
			var got := _click(map, spot)
			if got != d.id: return "a click at %s, on %s, picks '%s' %s" % [spot - at, d.id, got, where]
	# Everywhere else is sky: no place away from every plate and name picks anything.
	var open := 0
	for y in range(5, int(extent.y), 17):
		for x in range(5, int(extent.x), 17):
			var place := Vector2(x, y)
			var near := false
			for d: Dictionary in rows: near = near or place.distance_to(map.point(d.at)) < map.half_width(d) * 1.35 or tags[d.id].grow(2).has_point(place)
			if near: continue
			open += 1
			var got := _click(map, place)
			if not got.is_empty(): return "a click on the sky at %s picks %s %s" % [place, got, where]
	if open < 200: return "only %d places are sky %s" % [open, where]
	# What can be switched must show: the choice, the train, each layer, the light, the effects.
	var pictures := {"plain": full}
	map.selected = "mall"
	pictures.choice = await _picture(map)
	# The ring goes all the way round: the middle of each of its two near edges shows, outside the plate.
	var mall: Dictionary = map.atlas.districts.mall
	for side: float in [-.6, .6]:
		var edge := Rect2i(Rect2(map.point(mall.at) + Vector2(side, .6) * map.half_width(mall) - Vector2.ONE, Vector2(3, 3)))
		var ring := false
		for y in range(edge.position.y, edge.end.y):
			for x in range(edge.position.x, edge.end.x): ring = ring or pictures.choice.get_pixel(x, y).to_html(false) == "fff2b9"
		if not ring: return "the ring round the choice is open " + where
	map.selected = "nexus"
	map.train = "archive"
	pictures.train = await _picture(map)
	map.train = ""
	for layer: String in map.layers:
		map.layers[layer] = not map.layers[layer]
		pictures[layer] = await _picture(map)
		map.layers[layer] = not map.layers[layer]
	for light: String in ["Dawn", "Day", "Dusk"]:
		map.phase = light
		pictures[light] = await _picture(map)
	map.phase = "Night"
	map.low_effects = true
	pictures.low = await _picture(map)
	map.low_effects = false
	if (await _picture(map)).get_data() != full.get_data(): return "the map does not come back as it was " + where
	var data := {}
	for name: String in pictures:
		var bytes: PackedByteArray = pictures[name].get_data()
		for other: String in data:
			if data[other] == bytes: return "'%s' and '%s' look the same %s" % [name, other, where]
		data[name] = bytes
	# Low effects leave a plain sky: in the corners, where nothing stands, each row is one colour.
	for corner: Rect2i in [Rect2i(4, 4, 36, 36), Rect2i(4, int(extent.y) - 60, 90, 54), Rect2i(int(extent.x) - 94, int(extent.y) - 60, 90, 54)]:
		if not _flat(pictures.low, corner): return "low effects leave something in the sky at %s %s" % [corner, where]
		if _flat(full, corner): return "the full sky is empty at %s %s" % [corner, where]
	map.queue_free()
	return ""

func _flat(picture: Image, box: Rect2i) -> bool:
	for y in range(box.position.y, box.end.y):
		for x in range(box.position.x, box.end.x):
			if picture.get_pixel(x, y) != picture.get_pixel(box.position.x, y): return false
	return true

func _click(map: Control, at: Vector2) -> String:
	picked = ""
	var click := InputEventMouseButton.new()
	click.button_index = MOUSE_BUTTON_LEFT
	click.pressed = true
	click.position = at
	map._gui_input(click)
	return picked

# Every building in a row, on plates of one size and colour: whatever differs is the building.
class Row extends Control:
	var ids: Array = []
	var ground := Color("#4c5a80")
	var color := Color("#a9b8e8")
	var s := 40.0
	func _draw() -> void:
		var brush := Brush.new(self)
		for i in ids.size():
			var art := Art.new(brush, Vector2(50 + i * 94, 70), s)
			art.plate(ground, color)
			if not ids[i].is_empty(): art.building(ids[i], color)
		brush.flush()

# No two buildings alike, none missing, and the map gives each district its own.
func _buildings() -> String:
	var row := Row.new()
	var atlas := Atlas.new()
	for d: Dictionary in atlas.data.districts: row.ids.append(d.id)
	row.ids.append("")
	root.add_child(row)
	row.size = root.size
	var alike := await _picture(row)
	for i in row.ids.size():
		for j in i:
			var apart := _apart(_part(alike, i, 40.0), _part(alike, j, 40.0))
			if apart < 12.0: return "'%s' and '%s' look alike: %.1f" % [row.ids[i], row.ids[j], apart]
	row.hide()
	var map: Control = Map.new()
	map.atlas = atlas
	map.selected = ""
	map.low_effects = true
	map.size = SIZES[1]
	root.add_child(map)
	var picture := await _picture(map)
	map.hide()
	row.show()
	for d: Dictionary in atlas.data.districts:
		row.ground = Color(d.ground)
		row.color = Color(d.color)
		row.s = map.half_width(d)
		var choices := await _picture(row)
		var at: Vector2 = map.point(d.at)
		var here := _cut(picture, at, row.s)
		var best := ""
		var least := INF
		for i in row.ids.size():
			var apart := _apart(here, _part(choices, i, row.s))
			if apart < least:
				least = apart
				best = row.ids[i]
		if best != d.id: return "the map draws %s as '%s'" % [d.id, best]
	map.queue_free()
	row.queue_free()
	return ""

func _part(picture: Image, i: int, s: float) -> PackedByteArray:
	return _cut(picture, Vector2(50 + i * 94, 70), s)

func _cut(picture: Image, at: Vector2, s: float) -> PackedByteArray:
	var part := picture.get_region(Rect2i(Rect2(at - Vector2(s * .7, s * .8), Vector2(s * 1.4, s * 1.1))))
	part.resize(24, 24, Image.INTERPOLATE_NEAREST)
	part.convert(Image.FORMAT_L8)
	return part.get_data()

# How far two parts lie apart on average, in steps of 1/255.
func _apart(one: PackedByteArray, other: PackedByteArray) -> float:
	var sum := 0
	for i in one.size(): sum += absi(one[i] - other[i])
	return float(sum) / one.size()

func _picture(map: Control) -> Image:
	map.queue_redraw()
	for frame in 2: await process_frame
	await RenderingServer.frame_post_draw
	return root.get_texture().get_image()
