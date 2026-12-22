extends SceneTree
## Draws the mall floor alone on a real X11 display, at three sizes, and measures it.
## tests/mall_floor_x11_smoke.py starts this and judges nothing itself: a failure is named here.

const Floor = preload("res://src/floor.gd")
const Art = preload("res://src/floor_art.gd")
const Atlas = preload("res://src/atlas.gd")
const Brush = preload("res://src/brush.gd")
const SIZES := [Vector2(540, 400), Vector2(745, 612), Vector2(1200, 760)]

## What belongs to each room, for the signs.
const BELONGS := {
	"arcade": ["arcade wall", "cabinet"], "archive": ["files"], "atrium": ["fountain", "escalator", "blossom"],
	"garden": ["fern"], "outbox": ["desk", "parcels"], "passage": ["arch"], "residence": ["home"],
	"shop": ["shop wall", "clothes", "goods", "till"], "transit": ["ticket gate", "lift", "timetable"],
}
## What stands elsewhere than in the middle of its tile.
const PLACES := {"fountain": Vector2(5.5, 6.5), "arch": Vector2(11.75, 8)}
## Tiles with nothing tall in front of them.
const OPEN := [Vector2i(5, 8), Vector2i(0, 0), Vector2i(3, 2), Vector2i(7, 2), Vector2i(6, 9), Vector2i(0, 11), Vector2i(7, 8), Vector2i(2, 0)]

var opened := ""

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() != 2 or args[0] != "--mall-floor-stage" or DisplayServer.get_name() != "X11":
		printerr("Mall floor stage needs an output folder and an X11 display.")
		quit(2)
		return
	root.size = Vector2i(1240, 800)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_DISABLED
	var problem := _furnished()
	if problem.is_empty(): problem = await _kinds()
	for extent: Vector2 in SIZES:
		if problem.is_empty(): problem = await _measure(extent, args[1])
	if problem.is_empty(): print("MALL_FLOOR_STAGE_OK:%d sizes" % SIZES.size())
	else: printerr("Mall floor stage failed: ", problem)
	quit(0 if problem.is_empty() else 1)

# Something stands on every tile that cannot be walked on, and on no other.
func _furnished() -> String:
	var ground: Control = Floor.new()
	ground.atlas = Atlas.new()
	var stands := {}
	for prop: Array in Art.PROPS:
		for at: Vector2i in (Art.FOUNTAIN if prop[2] == "fountain" else [Vector2i(prop[0], prop[1])]):
			if stands.has(at): return "two things stand on %s" % at
			stands[at] = prop[2]
	for y in 12:
		for x in 12:
			var at := Vector2i(x, y)
			if ground.open(at) == stands.has(at): return "tile %s: open %s, holds '%s'" % [at, ground.open(at), stands.get(at, "")]
	ground.free()
	return ""

func _measure(extent: Vector2, out: String) -> String:
	var ground: Control = Floor.new()
	ground.atlas = Atlas.new()
	root.add_child(ground)
	ground.size = extent
	ground.room_opened.connect(func(id: String) -> void: opened = id)
	var where := "at %d by %d" % [extent.x, extent.y]
	var full := await _picture(ground)
	full.save_png(out.path_join("floor %d.png" % extent.x))
	# Nothing moves on its own, with the motion setting as it comes: not at once and not in a while.
	for wait: float in [0.0, .4, 1.1]:
		await create_timer(wait).timeout
		if (await _picture(ground)).get_data() != full.get_data(): return "the floor does not hold still " + where
	ground.reduce_motion = true
	# At rest the whole picture costs few drawing calls, however many shapes it is made of.
	var calls := RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME)
	if calls < 1 or calls > 80: return "one frame takes %d drawing calls %s" % [calls, where]
	# The four corners of the floor and the back walls are inside the view.
	var art := Art.new(null, ground.origin, ground.sx)
	for corner: Vector2 in [art.p(-1.25, 23, 2.1), art.p(-1.25, -1.25, 2.1), art.p(23, -1.25, 2.1), art.p(23, 23, -1.0)]:
		if not Rect2(Vector2.ZERO, extent).has_point(corner): return "the floor leaves the view at %s %s" % [corner, where]
	# Signs: all of them, inside the view, none over another, each opening its room.
	var signs: Dictionary = ground.labels.duplicate()
	if signs.size() != ground.atlas.data.rooms.size(): return "%d signs %s" % [signs.size(), where]
	for key: String in signs:
		if not Rect2(Vector2.ZERO, extent).encloses(signs[key]): return "the sign of %s leaves the view %s" % [key, where]
		for other: String in signs:
			if other != key and signs[key].grow(1).intersects(signs[other].grow(1)): return "the signs of %s and %s overlap %s" % [key, other, where]
		# It hangs nearer to something of its own room than to anything of another. A line may lead there.
		var from: Vector2 = signs[key].get_center() if not Art.LEADS.has(key) else ground.point(Art.LEADS[key])
		var nearest := ""
		var least := INF
		for prop: Array in Art.ORDER:
			var away := from.distance_to(ground.point(PLACES.get(prop[3], Vector2(prop[1], prop[2]))))
			if away < least:
				least = away
				nearest = prop[3]
		if nearest not in BELONGS[key]: return "the sign of %s hangs by a %s %s" % [key, nearest, where]
		if Art.LEADS.has(key):
			var foot := Vector2i(Art.LEADS[key].round())
			for other: String in signs:
				var at: Array = ground.atlas.data.rooms[other].at
				if other != key and foot == Vector2i(int(at[0]), int(at[1])): return "the line of %s ends in %s %s" % [key, other, where]
		opened = ""
		_click(ground, signs[key].get_center())
		if opened != key: return "the sign of %s opens '%s' %s" % [key, opened, where]
	var reached := 0
	for y in 12:
		for x in 12:
			var at := Vector2i(x, y)
			var middle: Vector2 = ground.point(Vector2(at))
			if not ground.open(at): continue
			# Every tile that can be walked on takes a click on its middle and near each edge.
			for key: String in signs:
				if signs[key].has_point(middle): return "the sign of %s hangs over tile %s %s" % [key, at, where]
				var covered := 0
				for i in 81: covered += int(signs[key].has_point(ground.point(Vector2(at) + Vector2(i % 9 - 4, i / 9 - 4) / 9.0)))
				if covered > 20: return "the sign of %s covers %d of 81 places on tile %s %s" % [key, covered, at, where]
			# A few tiles behind the shops and the ticket gate can be chosen but not walked to.
			var goal: Vector2i = at if at == ground.tile or not ground.path(at).is_empty() else ground.tile
			reached += int(goal == at)
			for off: Vector2 in [Vector2.ZERO, Vector2(.4, 0), Vector2(-.4, 0), Vector2(0, .4), Vector2(0, -.4)]:
				var spot: Vector2 = ground.point(Vector2(at) + off)
				var hung := false
				for key: String in signs: hung = hung or signs[key].has_point(spot)
				if hung: continue
				ground.focus = Vector2i(5, 8)
				_click(ground, spot)
				if ground.tile != goal or ground.focus != at: return "a click on tile %s leads to %s %s" % [at, ground.tile, where]
	# Beside the floor there is nothing to walk to.
	var stood: Vector2i = ground.tile
	for spot: Vector2 in [Vector2(9, 9), Vector2(extent.x - 9, 9), Vector2(9, extent.y - 9), extent - Vector2(9, 9), art.p(-3, 19), art.p(5, 25), art.p(25, 3)]:
		opened = ""
		_click(ground, spot)
		if ground.tile != stood or not opened.is_empty(): return "a click beside the floor at %s does something %s" % [spot, where]
	if reached < 91: return "only %d tiles could be walked to %s" % [reached, where]
	# Wherever the walker can go they can be seen: whole in the open and where a room is entered,
	# partly hidden behind a tall thing in front of them, never lost.
	var bare: Array = []
	for away: Vector2i in [Vector2i(4, 9), Vector2i(8, 4)]:
		ground.focus = Vector2i(5, 9)
		ground.tile = away
		bare.append(await _picture(ground))
	var whole := await _walker_pixels(ground, Vector2i(1, 11), bare)
	if whole < 100: return "the walker is %d pixels %s" % [whole, where]
	var entered: Array = []
	for key: String in signs: entered.append(Vector2i(int(ground.atlas.data.rooms[key].at[0]), int(ground.atlas.data.rooms[key].at[1])))
	for y in 12:
		for x in 12:
			var at := Vector2i(x, y)
			ground.tile = Vector2i(5, 8)
			if not ground.open(at) or (at != ground.tile and ground.path(at).is_empty()): continue
			var seen := await _walker_pixels(ground, at, bare)
			if seen * 100 < whole * (90 if at in entered + OPEN else 40): return "the walker on %s is hidden: %d of %d pixels %s" % [at, seen, whole, where]
	var under := await _walker_pixels(ground, Vector2i(3, 5), bare)
	if under * 10 > whole * 9: return "the blossom tree leaves %d of the walker's %d pixels %s" % [under, whole, where]
	ground.tile = Vector2i(5, 8)
	ground.focus = Vector2i(5, 8)
	ground.low_effects = true
	var low := await _picture(ground)
	# With low effects the night is plain: in the corners each row is one colour.
	for corner: Rect2i in [Rect2i(4, 4, 90, 50), Rect2i(int(extent.x) - 94, 4, 90, 50), Rect2i(4, int(extent.y) - 60, 90, 54)]:
		if not _flat(low, corner): return "low effects leave something in the night at %s %s" % [corner, where]
		if _flat(full, corner): return "the full night is empty at %s %s" % [corner, where]
	ground.low_effects = false
	if (await _picture(ground)).get_data() != full.get_data(): return "the floor does not come back as it was " + where
	var outside := await _lines_and_light(ground)
	if not outside.is_empty(): return outside + " " + where
	if extent == SIZES[1]:
		var problem := await _stands(ground)
		if not problem.is_empty(): return problem + " " + where
	ground.queue_free()
	return ""

# A line runs unbroken from its sign to its place, and the pools of light end where the room does.
func _lines_and_light(ground: Control) -> String:
	ground.tile = Vector2i(5, 8)
	var full := await _picture(ground)
	var leads: Dictionary = Art.LEADS
	Art.LEADS = {}
	var plain := await _picture(ground)
	Art.LEADS = leads
	for key: String in leads:
		var plate: Rect2 = ground.labels[key]
		var to: Vector2 = ground.point(leads[key])
		var x := roundi(clampf(to.x, plate.position.x + 9, plate.end.x - 9))
		for y in range(roundi(to.y), int(plate.position.y) - 1):
			var drawn := false
			for beside: int in [-1, 0, 1]: drawn = drawn or full.get_pixel(x + beside, y) != plain.get_pixel(x + beside, y)
			if not drawn: return "the line of %s is broken at %d" % [key, y]
	var lights: Array = Art.LIGHTS
	Art.LIGHTS = []
	var dark := await _picture(ground)
	Art.LIGHTS = lights
	var art := Art.new(null, ground.origin, ground.sx)
	# The arch stands outside the low front edge, so nothing of the edge crosses its far post.
	var post := full.get_pixelv(art.p(23.53, 15.27, 2.0))
	for height: float in [.2, .4, .6, .8, 1.0, 1.5]:
		if full.get_pixelv(art.p(23.53, 15.27, height)) != post: return "something crosses the arch's post at %.1f" % height
	var room := PackedVector2Array([art.p(23, 23), art.p(-1, 23), art.p(-1, 23, 2.1), art.p(-1, -1, 2.1), art.p(23, -1, 2.1), art.p(23, -1)])
	var around: PackedVector2Array = Geometry2D.offset_polygon(room, 2.0)[0]
	var lit := 0
	for y in range(0, int(ground.size.y), 2):
		for x in range(0, int(ground.size.x), 2):
			if full.get_pixel(x, y) == dark.get_pixel(x, y): continue
			lit += 1
			if not Geometry2D.is_point_in_polygon(Vector2(x, y), around): return "light falls outside the room at (%d, %d)" % [x, y]
	return "" if lit > 2000 else "the lights change only %d places" % lit

# On the floor as it is drawn, each thing stands on its tile, and the ground of tiles that cannot
# be walked on is darker. Each thing is left out once: what changes in the picture is that thing.
func _stands(ground: Control) -> String:
	ground.low_effects = true
	var rows: Array = Art.ORDER.duplicate()
	var full := await _picture(ground)
	var around := Rect2(Vector2.ZERO, ground.size)
	for prop: Array in rows:
		Art.ORDER = rows.filter(func(row: Array) -> bool: return row != prop)
		var without := await _picture(ground)
		var foot: Vector2 = ground.point(PLACES.get(prop[3], Vector2(prop[1], prop[2])))
		var count := 0
		var across := 0.0
		var lowest := 0
		var near := Rect2i(around.intersection(Rect2(foot - Vector2(4, 4) * ground.sx, Vector2(8, 7) * ground.sx)))
		for y in range(near.position.y, near.end.y):
			for x in range(near.position.x, near.end.x):
				if full.get_pixel(x, y) == without.get_pixel(x, y): continue
				count += 1
				across += x
				lowest = maxi(lowest, y)
		if count < 60: return "the %s on (%d, %d) is not drawn: %d pixels" % [prop[3], prop[1], prop[2], count]
		if absf(across / count - foot.x) > ground.sx * .7 or lowest > foot.y + ground.sx * .8 or lowest < foot.y - ground.sx * .5:
			return "the %s on (%d, %d) stands %.0f to the side and ends %.0f below its tile" % [prop[3], prop[1], prop[2], across / count - foot.x, lowest - foot.y]
	Art.ORDER = []
	ground.tile = Vector2i(-1, -1)
	ground.focus = Vector2i(-1, -1)
	var empty := await _picture(ground)
	var art := Art.new(null, ground.origin, ground.sx)
	for y in 12:
		for x in 12:
			var middle := Vector2i(ground.point(Vector2(x, y)))
			var hung := false
			for key: String in ground.labels: hung = hung or ground.labels[key].grow(2).has_point(middle)
			if hung: continue
			var bright := empty.get_pixelv(middle).get_luminance() / art.ground(x, y).get_luminance()
			if (bright > .8) != ground.open(Vector2i(x, y)): return "the ground of tile (%d, %d) is %.2f of its colour" % [x, y, bright]
	Art.ORDER = rows
	return ""

# How much of the walker's body can be seen on this tile: the pixels that differ from the same
# picture with the walker elsewhere.
func _walker_pixels(ground: Control, at: Vector2i, bare: Array) -> int:
	ground.focus = Vector2i(5, 9)
	ground.tile = at
	var there := await _picture(ground)
	var gone: Image = bare[0] if at.distance_to(Vector2i(4, 9)) > 3 else bare[1]
	var u: float = ground.sx / 25.0
	var body := Rect2i(Rect2(ground.point(Vector2(at)) - Vector2(5, 27) * u, Vector2(10, 27) * u))
	var changed := 0
	for y in range(body.position.y, body.end.y):
		for x in range(body.position.x, body.end.x):
			if there.get_pixel(x, y) != gone.get_pixel(x, y): changed += 1
	return changed

func _click(ground: Control, at: Vector2) -> void:
	var click := InputEventMouseButton.new()
	click.button_index = MOUSE_BUTTON_LEFT
	click.pressed = true
	click.position = at
	ground._gui_input(click)

func _flat(picture: Image, box: Rect2i) -> bool:
	for y in range(box.position.y, box.end.y):
		for x in range(box.position.x, box.end.x):
			if picture.get_pixel(x, y) != picture.get_pixel(box.position.x, y): return false
	return true

# Every kind of thing in a row, each on a bare tile of its own.
class Row extends Control:
	var kinds: Array = []
	func _draw() -> void:
		var brush := Brush.new(self)
		for i in kinds.size():
			var art := Art.new(brush, Vector2(60 + i % 8 * 140, 110 + i / 8 * 190), 30.0)
			art.tile(0, 0, false)
			# The fountain is drawn round its four tiles, wherever the floor's middle is.
			if kinds[i] == "fountain": art.at -= art.p(11, 13) - art.at
			if not kinds[i].is_empty(): art.prop(0, 0, kinds[i])
		brush.flush()

# Each kind of thing is drawn, and none looks like another. The two shop fronts share a shape.
func _kinds() -> String:
	var row := Row.new()
	for prop: Array in Art.ORDER:
		if prop[3] not in row.kinds: row.kinds.append(prop[3])
	row.kinds.append("")
	root.add_child(row)
	row.size = root.size
	var picture := await _picture(row)
	var parts: Array = []
	for i in row.kinds.size():
		var part := picture.get_region(Rect2i(60 + i % 8 * 140 - 40, 110 + i / 8 * 190 - 60, 80, 80))
		part.resize(20, 20, Image.INTERPOLATE_NEAREST)
		part.convert(Image.FORMAT_RGB8)
		parts.append(part.get_data())
		for j in i:
			var apart := 0
			for n in 1200: apart += absi(parts[i][n] - parts[j][n])
			if apart < 1200 * 4: return "'%s' and '%s' look alike: %.1f" % [row.kinds[i], row.kinds[j], apart / 1200.0]
	row.queue_free()
	return ""

func _picture(ground: Control) -> Image:
	ground.queue_redraw()
	for frame in 2: await process_frame
	await RenderingServer.frame_post_draw
	return root.get_texture().get_image()
