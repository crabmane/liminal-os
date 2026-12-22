extends SceneTree
## Draws the colony map alone on a real X11 display, at three sizes, and measures it.
## tests/colony_map_x11_smoke.py starts this and judges nothing itself: a failure is named here.

const Map = preload("res://src/map.gd")
const Atlas = preload("res://src/atlas.gd")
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
	var problem := ""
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
	# Names: all of them, inside the map, and none over another.
	var marks: Array = map.text_marks.duplicate()
	if marks.size() != map.atlas.data.districts.size(): return "%d names %s" % [marks.size(), where]
	for i in marks.size():
		if not Rect2(Vector2.ZERO, extent).encloses(marks[i].rect.grow(3)): return "'%s' leaves the map %s" % [marks[i].text, where]
		for j in i:
			if marks[i].rect.grow(3).intersects(marks[j].rect.grow(3)): return "'%s' and '%s' overlap %s" % [marks[i].text, marks[j].text, where]
	# Buildings: each its own, of several colours, and none hidden by a name.
	var seen := {}
	for d: Dictionary in map.atlas.data.districts:
		var at: Vector2 = map.point(d.at)
		var s: float = map.half_width(d)
		var body := Rect2(at - Vector2(s * .6, s * .8), Vector2(s * 1.2, s * 1.05))
		if not Rect2(Vector2.ZERO, extent).encloses(body): return "%s leaves the map %s" % [d.id, where]
		for mark: Dictionary in marks:
			if mark.rect.intersects(body): return "'%s' covers %s %s" % [mark.text, d.id, where]
		var part := full.get_region(Rect2i(body))
		var colours := {}
		for y in part.get_height():
			for x in part.get_width(): colours[part.get_pixel(x, y).to_html(false)] = true
		if colours.size() < 12: return "%s is drawn in %d colours %s" % [d.id, colours.size(), where]
		# The same district without its building: the plate alone must look different.
		part.resize(24, 24, Image.INTERPOLATE_NEAREST)
		part.convert(Image.FORMAT_L8)
		for other: String in seen:
			var apart := 0
			for i in 576: apart += absi(part.get_data()[i] - seen[other][i])
			if apart < 576 * 8: return "%s looks like %s %s" % [d.id, other, where]
		seen[d.id] = part.get_data()
		# The middle of the plate, its near corners and the building all answer a click.
		for spot: Vector2 in [Vector2.ZERO, Vector2(-s * .55, 0), Vector2(s * .55, 0), Vector2(0, s * .3), Vector2(0, -s * .6)]:
			picked = ""
			var click := InputEventMouseButton.new()
			click.button_index = MOUSE_BUTTON_LEFT
			click.pressed = true
			click.position = at + spot
			map._gui_input(click)
			if picked != d.id: return "a click on %s picks '%s' %s" % [d.id, picked, where]
	picked = ""
	var corner := InputEventMouseButton.new()
	corner.button_index = MOUSE_BUTTON_LEFT
	corner.pressed = true
	corner.position = Vector2(6, 6)
	map._gui_input(corner)
	if not picked.is_empty(): return "a click on the sky picks %s %s" % [picked, where]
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
	# Low effects leave a plain sky: far fewer colours than the full one.
	if _colours(pictures.low, extent) * 2 > _colours(full, extent): return "low effects are not plainer " + where
	map.queue_free()
	return ""

func _colours(picture: Image, extent: Vector2) -> int:
	var found := {}
	for y in range(0, int(extent.y), 3):
		for x in range(0, int(extent.x), 3): found[picture.get_pixel(x, y).to_rgba32()] = true
	return found.size()

func _picture(map: Control) -> Image:
	map.queue_redraw()
	for frame in 2: await process_frame
	await RenderingServer.frame_post_draw
	return root.get_texture().get_image()
