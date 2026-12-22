extends SceneTree
## Draws the Service Concourse on a real X11 display, at three sizes, and looks at what it shows.
## tests/concourse_x11_smoke.py starts this; a failure is named here.

const Concourse = preload("res://src/concourse.gd")
const SIZES := [Vector2(540, 400), Vector2(747, 612), Vector2(1200, 760)]
const NAMES := ["Maintenance shutter · closed", "← Back to the mall", "Directory · 01 to 12", "SERVICE ACCESS — PLATFORM 13 →"]

var used: Array[String] = []

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() != 2 or args[0] != "--concourse-stage" or DisplayServer.get_name() != "X11":
		printerr("Concourse stage needs an output folder and an X11 display.")
		quit(2)
		return
	root.size = Vector2i(1240, 800)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_DISABLED
	var problem := ""
	for extent: Vector2 in SIZES:
		if problem.is_empty(): problem = await _measure(extent, args[1])
	if problem.is_empty(): problem = await _small_window()
	if problem.is_empty(): print("CONCOURSE_STAGE_OK:%d sizes" % SIZES.size())
	else: printerr("Concourse stage failed: ", problem)
	quit(0 if problem.is_empty() else 1)

func _measure(extent: Vector2, out: String) -> String:
	var where := "at %d by %d" % [extent.x, extent.y]
	var hall: Control = Concourse.new()
	root.add_child(hall)
	hall.size = extent
	hall.reduce_motion = true
	hall.used.connect(func(id: String) -> void: used.append(id))
	var full := await _picture(hall)
	full.save_png(out.path_join("concourse %d.png" % extent.x))
	var calls := RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME)
	if calls < 1 or calls > 20: return "%d drawing calls %s" % [calls, where]
	# Every floor cell and every sign lies in the view.
	var view := Rect2(Vector2.ZERO, extent)
	var cells: Array[Vector2i] = []
	for y in 12:
		for x in 16:
			if hall.open(Vector2i(x, y)): cells.append(Vector2i(x, y))
	for q: Vector2i in cells:
		for corner: Vector2 in _outline(hall, q):
			if not view.has_point(corner): return "%s leaves the view %s" % [q, where]
	# The four signs: their exact words, whole on their plates, apart, and clear of all that is
	# walked on. A line leads from each to what it names.
	if hall.text_marks.map(func(mark: Dictionary) -> String: return mark.text) != NAMES: return "the signs say %s %s" % [hall.text_marks.map(func(mark: Dictionary) -> String: return mark.text), where]
	var plates: Array[Rect2] = []
	for mark: Dictionary in hall.text_marks:
		var plate: Rect2 = mark.rect.grow(1)
		if not view.encloses(plate): return "'%s' leaves the view %s" % [mark.text, where]
		for other: Rect2 in plates:
			if plate.intersects(other): return "'%s' lies over another sign %s" % [mark.text, where]
		plates.append(plate)
		for q: Vector2i in cells:
			var shape := PackedVector2Array([plate.position, Vector2(plate.end.x, plate.position.y), plate.end, Vector2(plate.position.x, plate.end.y)])
			if not Geometry2D.intersect_polygons(shape, _outline(hall, q)).is_empty(): return "'%s' covers the floor at %s %s" % [mark.text, q, where]
	for id: String in hall.data.interactions:
		if not hall.tags[id].encloses(hall.text_marks[1 + hall.data.interactions.keys().find(id)].rect): return "the words of '%s' run past their plate %s" % [id, where]
	var broken := _broken_line(hall, full, 1.0)
	if not broken.is_empty(): return "%s %s" % [broken, where]
	# In every place for a tube, a tube shines.
	for piece: Dictionary in hall.data.props:
		if piece.asset != "dw_fluorescent_01": continue
		var middle: Vector2 = hall.vertex((hall.spot(piece.a) + hall.spot(piece.b)) / 2) + hall.up(float(piece.h) - .42)
		if full.get_pixelv(middle.round()).get_luminance() < .8: return "no tube shines at %s %s" % [piece.a, where]
	# The floor is laid in every cell, and the edge of the cut-away ceiling runs along every wall.
	for q: Vector2i in cells:
		var light := 0.0
		for part: Vector2 in [Vector2(.5, .2), Vector2(.2, .5), Vector2(.8, .5), Vector2(.5, .8)]: light = maxf(light, full.get_pixelv(hall.vertex(Vector2(q) + part).round()).get_luminance())
		if light < .25: return "no floor is laid at %s %s" % [q, where]
	for wall: Dictionary in hall.data.walls:
		var a: Vector2 = hall.spot(wall.a)
		var b: Vector2 = hall.spot(wall.b)
		var back := Vector2(0, -.1) if is_equal_approx(a.y, b.y) else Vector2(-.1, 0)
		var edge := full.get_pixelv((hall.vertex(a.lerp(b, .4) + back) + hall.up(wall.h)).round())
		var face := full.get_pixelv((hall.vertex(a.lerp(b, .4)) + hall.up(float(wall.h) - .3)).round())
		if edge.get_luminance() < face.get_luminance() + .08: return "no ceiling edge along the wall at %s %s" % [wall.a, where]
	# Each piece of the kit can be seen where the data puts it. Leaving it out changes the picture
	# there.
	for kind: String in ["props", "walls"]:
		for i in hall.data[kind].size():
			var piece: Dictionary = hall.data[kind][i]
			if piece.asset in ["dw_floor_2m", "dw_ceiling_2m"]: continue
			var kept: Array = hall.data[kind]
			hall.data[kind] = kept.filter(func(p: Dictionary) -> bool: return not is_same(p, piece))
			var without := await _picture(hall)
			hall.data[kind] = kept
			var changed := 0
			var box := _place(hall, piece)
			for y in range(maxi(0, int(box.position.y)), mini(int(extent.y), int(box.end.y)), 2):
				for x in range(maxi(0, int(box.position.x)), mini(int(extent.x), int(box.end.x)), 2):
					if without.get_pixel(x, y) != full.get_pixel(x, y): changed += 1
			if changed < 12: return "%s number %d cannot be seen %s" % [piece.asset, i, where]
	# The walker can be seen on every cell, also behind the railing, and stands on the right one.
	var ink := Color("#ffd98f").to_html(false)
	var coat := 0
	for q: Vector2i in cells:
		hall.tile = q
		hall.focus = q
		var walked := await _picture(hall)
		var foot: Vector2 = hall.point(Vector2(q))
		var found := 0
		for y in range(maxi(0, int(foot.y - hall.sx * 1.2)), mini(int(extent.y), int(foot.y + 2))):
			for x in range(maxi(0, int(foot.x - hall.sx * .4)), mini(int(extent.x), int(foot.x + hall.sx * .4))):
				if walked.get_pixel(x, y).to_html(false) == ink: found += 1
		coat = maxi(coat, found)
		if found < maxi(6, coat / 2): return "the walker is hidden at %s %s" % [q, where]
	# Nothing moves by itself.
	hall.reset()
	var still := await _picture(hall)
	await create_timer(.4).timeout
	if (await _picture(hall)).get_data() != still.get_data() or still.get_data() != full.get_data(): return "the picture does not hold still %s" % where
	# A click on a sign reads it, one on a floor cell walks there, one on the void does nothing.
	for id: String in hall.data.interactions:
		used.clear()
		_click(hall, hall.tags[id].get_center())
		if used != [id]: return "a click on '%s' gives %s %s" % [id, used, where]
	for q: Vector2i in cells:
		_click(hall, hall.point(Vector2(q)))
		if hall.tile != q or used.size() != 1: return "a click on %s leads to %s %s" % [q, hall.tile, where]
	for x in 16:
		_click(hall, hall.point(Vector2(x, 13)))
		if hall.tile != cells[-1] or hall.focus != cells[-1]: return "a click on the void leads to %s %s" % [hall.focus, where]
	hall.queue_free()
	return ""

# A line from each sign, without a gap, down to what it names. `scale` is the window's to the canvas.
func _broken_line(hall: Control, picture: Image, scale: float) -> String:
	var named: Array = hall.data.captions + hall.data.interactions.values()
	for i in named.size():
		var mark: Dictionary = hall.text_marks[i]
		var target: Vector2 = hall.vertex(hall.spot(named[i].tag)) + hall.up(named[i].lift)
		var ink := Color(mark.color).darkened(.25)
		for y: int in range(ceili((mark.rect.end.y + 4) * scale), floori((target.y - 1) * scale)):
			var seen := false
			for dx in [-1, 0, 1]:
				var there := picture.get_pixel(int(round(target.x) * scale) + dx, y)
				seen = seen or absf(there.r - ink.r) + absf(there.g - ink.g) + absf(there.b - ink.b) < .06
			if not seen: return "the line of '%s' is broken" % mark.text
	return ""

# The application lays its canvas out at 1184 by 760 and shrinks it for a smaller window. The lines
# must not fall between the pixels there.
func _small_window() -> String:
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_size = Vector2i(1184, 760)
	var hall: Control = Concourse.new()
	root.add_child(hall)
	hall.size = Vector2(747, 612)
	for wide: int in [640, 800, 980, 1060, 1120]:
		root.size = Vector2i(wide, roundi(wide * 760.0 / 1184.0))
		for frame in 3: await process_frame
		var small := await _picture(hall)
		var scale := root.get_final_transform().get_scale().x
		var broken := _broken_line(hall, small, scale)
		if broken.is_empty(): broken = _broken_frame(hall, small, scale)
		if not broken.is_empty(): return "%s in a window %d wide" % [broken, wide]
	hall.queue_free()
	return ""

# All four sides of the plate of each sign that can be read.
func _broken_frame(hall: Control, picture: Image, scale: float) -> String:
	for i in hall.tags.size():
		var id: String = hall.tags.keys()[i]
		var plate := Rect2(hall.tags[id].position * scale, hall.tags[id].size * scale)
		var ink := Color(hall.text_marks[hall.data.captions.size() + i].color)
		var middle := plate.get_center()
		for side: Array in [[Vector2(plate.position.x, middle.y), Vector2.RIGHT], [Vector2(plate.end.x, middle.y), Vector2.RIGHT], [Vector2(middle.x, plate.position.y), Vector2.DOWN], [Vector2(middle.x, plate.end.y), Vector2.DOWN]]:
			var seen := false
			for step in [-1, 0, 1]:
				var there := picture.get_pixelv(Vector2i((side[0] + side[1] * step).floor()))
				seen = seen or absf(there.r - ink.r) + absf(there.g - ink.g) + absf(there.b - ink.b) < .1
			if not seen: return "the frame of '%s' is open" % id
	return ""

func _outline(hall: Control, q: Vector2i) -> PackedVector2Array:
	var c: Vector2 = hall.vertex(Vector2(q))
	return PackedVector2Array([c, c + Vector2(hall.sx, hall.sy), c + Vector2(0, 2 * hall.sy), c + Vector2(-hall.sx, hall.sy)])

# Where a piece is to be seen.
func _place(hall: Control, piece: Dictionary) -> Rect2:
	var points: Array[Vector2] = []
	if piece.has("rect"):
		var area := Rect2(hall.box(piece.rect))
		for corner: Vector2 in [area.position, Vector2(area.end.x, area.position.y), area.end, Vector2(area.position.x, area.end.y)]: points.append(hall.vertex(corner))
	elif piece.has("at"): points = [hall.vertex(hall.spot(piece.at))]
	else: points = [hall.vertex(hall.spot(piece.a)), hall.vertex(hall.spot(piece.b))]
	var box := Rect2(points[0], Vector2.ZERO)
	for point: Vector2 in points: box = box.expand(point)
	if not piece.has("rect"): box = box.expand(box.position + hall.up(piece.get("h", 2.6)))
	return box.grow(2)

func _click(hall: Control, at: Vector2) -> void:
	var event := InputEventMouseButton.new()
	event.button_index = MOUSE_BUTTON_LEFT
	event.pressed = true
	event.position = at
	hall._gui_input(event)

func _picture(hall: Control) -> Image:
	hall.queue_redraw()
	await process_frame
	await RenderingServer.frame_post_draw
	return root.get_texture().get_image()
