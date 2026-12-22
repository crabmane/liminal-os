extends SceneTree
## Draws the seven painted worlds on a real X11 display, at three sizes, and measures them.
## tests/worlds_x11_smoke.py starts this and judges nothing itself: a failure is named here.

const Window_ = preload("res://src/world_window.gd")
const Art = preload("res://src/world_art.gd")
const Somnia = preload("res://src/somnia.gd")
const SIZES := [Vector2(540, 400), Vector2(747, 612), Vector2(1200, 760)]
const VIEWS := ["eternal-transit", "somnia", "afterhours", "dead-signal", "crossroads", "abyssal", "poolnet"]
const WORDS := {
	"eternal-transit": "ETERNAL TRANSIT  //  13", "somnia": "SOMNIA  //  FIELD STATION", "afterhours": "AFTERHOURS  //  OPERATIONS FLOOR",
	"dead-signal": "DEAD SIGNAL  //  LOCAL REVIEW", "crossroads": "CROSSROADS  //  STORY DEPOT", "abyssal": "ABYSSAL  //  EVIDENCE ARCHIVE", "poolnet": "POOLNET  //  FOCUS SANCTUARY",
}
const FOUR := [[0, 0, "Glass Greenhouse"], [1, 0, "Workshop"], [2, 0, "Observatory"], [0, 1, "Quarters"]]

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() != 2 or args[0] != "--worlds-stage" or DisplayServer.get_name() != "X11":
		printerr("Worlds stage needs an output folder and an X11 display.")
		quit(2)
		return
	root.size = Vector2i(1240, 800)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_DISABLED
	var problem := ""
	for extent: Vector2 in SIZES:
		if problem.is_empty(): problem = await _measure(extent, args[1])
	if problem.is_empty(): print("WORLDS_STAGE_OK:%d sizes" % SIZES.size())
	else: printerr("Worlds stage failed: ", problem)
	quit(0 if problem.is_empty() else 1)

func _rooms(rows: Array) -> Dictionary:
	return {"rooms": rows.map(func(row: Array) -> Dictionary: return {"x": row[0], "y": row[1], "title": row[2]})}

func _measure(extent: Vector2, out: String) -> String:
	var scene: Control = Window_.new()
	root.add_child(scene)
	scene.size = extent
	scene.outpost = _rooms(FOUR)
	var pictures := {}
	for view: String in VIEWS:
		var where := "%s at %d by %d" % [view, extent.x, extent.y]
		scene.view = view
		var full := await _picture(scene)
		pictures[view] = full
		full.save_png(out.path_join("%s %d.png" % [view, extent.x]))
		var calls := RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME)
		if calls < 1 or calls > 20: return "%s takes %d drawing calls" % [where, calls]
		# The name, exactly, whole on its plate; the plate whole in the view.
		var board := _on_sheet(scene, Art.SIGNS[view][0])
		if not Rect2(Vector2.ZERO, extent).encloses(board): return "%s: the plate leaves the view" % where
		if scene.text_marks.is_empty() or scene.text_marks[0].text != WORDS[view]: return "%s: the name is missing" % where
		if not board.encloses(scene.text_marks[0].rect): return "%s: the name runs past its plate" % where
		if scene.text_marks.size() != (5 if view == "somnia" else 1): return "%s: %d texts" % [where, scene.text_marks.size()]
		# A room stands whole in the window: round its rim there is only the ground, one colour a row.
		if view not in ["somnia", "crossroads"]:
			for y: int in range(0, int(extent.y), 3):
				for x: int in [1, 3, int(extent.x) - 4, int(extent.x) - 2]:
					if full.get_pixel(x, y) != full.get_pixel(0, y): return "%s: something reaches the edge at (%d, %d)" % [where, x, y]
			for y: int in [0, 1, int(board.position.y) - 2]:
				for x in int(extent.x):
					if full.get_pixel(x, y) != full.get_pixel(0, y): return "%s: the room is cut off at (%d, %d)" % [where, x, y]
			var drawn := 0
			for y: int in range(0, int(board.position.y) - 2, 4):
				for x: int in range(0, int(extent.x), 4):
					if full.get_pixel(x, y) != full.get_pixel(0, y): drawn += 1
			if drawn * 16 < extent.x * extent.y / 5: return "%s: no picture" % where
		# Nothing moves by itself, and nothing follows the clock unless a ride is on.
		scene.second = 9
		await create_timer(.3).timeout
		if (await _picture(scene)).get_data() != full.get_data(): return "%s does not hold still" % where
		scene.second = 0
		# Low effects take the clouds from SOMNIA and nothing from anywhere else.
		scene.low_effects = true
		var low := await _picture(scene)
		scene.low_effects = false
		if view != "somnia" and low.get_data() != full.get_data(): return "%s changes with low effects" % where
		if view == "somnia":
			if low.get_data() == full.get_data(): return "%s keeps its clouds with low effects" % where
			# Behind the islands a cloud is one of two colours; in front of them it is a veil in one band.
			var veil := _on_sheet(scene, Rect2(0, 232, 560, 44))
			for y: int in range(0, int(extent.y), 2):
				for x: int in range(0, int(extent.x), 2):
					if low.get_pixel(x, y) == full.get_pixel(x, y) or (y >= veil.position.y and y <= veil.end.y): continue
					if full.get_pixel(x, y).to_html(false) not in ["bda5cc", "cbb3d7"]: return "%s: low effects take more than clouds, at (%d, %d)" % [where, x, y]
			for box: Rect2 in [board, _on_sheet(scene, Rect2(94, 318, 372, 72))]:
				var inside := Rect2i(box.grow(-2))
				if low.get_region(inside).get_data() != full.get_region(inside).get_data(): return "%s: low effects change the words" % where
	var sheet := Rect2i(_on_sheet(scene, Rect2(0, 0, 560, 400)))
	for one: String in VIEWS:
		for other: String in VIEWS:
			if one < other and _apart(pictures[one].get_region(sheet), pictures[other].get_region(sheet)) < 12.0: return "%s and %s look alike" % [one, other]
	for found: String in [await _ride(scene, pictures["eternal-transit"]), await _outpost(scene, pictures.somnia), _quiet(scene, pictures)]:
		if not found.is_empty(): return "%s at %d by %d" % [found, extent.x, extent.y]
	scene.queue_free()
	return ""

# On a ride only what is outside the window moves, at every step, and always the same way round.
func _ride(scene: Control, still: Image) -> String:
	scene.view = "eternal-transit"
	scene.moving = true
	var art := _art(scene, Vector2(1.3, .7))
	var pane: PackedVector2Array = Geometry2D.offset_polygon(PackedVector2Array([art.w(0, -1.22, .76), art.w(0, 1.225, .76), art.w(0, 1.225, .2), art.w(0, -1.22, .2)]), 2.0)[0]
	var before := await _picture(scene)
	if before.get_data() == still.get_data(): return "a ride looks like the waiting room"
	for step in range(1, 7):
		scene.second = step * 5 if step > 3 else step
		var after := await _picture(scene)
		var changed := 0
		for y in range(0, int(scene.size.y), 2):
			for x in range(0, int(scene.size.x), 2):
				if after.get_pixel(x, y) == before.get_pixel(x, y): continue
				changed += 1
				if not Geometry2D.is_point_in_polygon(Vector2(x, y), pane): return "a ride moves something inside, at (%d, %d)" % [x, y]
		if changed < 40: return "a ride stands still at step %d" % step
		before = after
	scene.low_effects = true
	if (await _picture(scene)).get_data() != before.get_data(): return "low effects change a ride"
	scene.low_effects = false
	await create_timer(1.1).timeout
	if (await _picture(scene)).get_data() != before.get_data(): return "a ride moves between its steps"
	scene.moving = false
	scene.second = 0
	if (await _picture(scene)).get_data() != still.get_data(): return "the waiting room does not come back"
	return ""

# The list in SOMNIA is real: every room by its whole name, in its place. A world without a
# picture shows SOMNIA too.
func _outpost(scene: Control, four: Image) -> String:
	scene.view = "nowhere"
	if (await _picture(scene)).get_data() != four.get_data(): return "an unknown world does not show SOMNIA"
	scene.view = "somnia"
	var store: RefCounted = Somnia.new(null)
	var plans: Array = [{}, _rooms(FOUR)]
	for seed_words: String in ["moss", "a second outpost", "3", "tea and oil", "the quiet stacks", "night"]: plans.append(store.layout_of(seed_words))
	for plan: Dictionary in plans:
		scene.outpost = plan
		await _picture(scene)
		var rooms: Array = plan.get("rooms", [])
		if not plan.is_empty() and rooms.is_empty(): return "a plan without rooms"
		if scene.text_marks.size() != rooms.size() + 1: return "%d texts for %d rooms" % [scene.text_marks.size(), rooms.size()]
		for i in rooms.size():
			var mark: Dictionary = scene.text_marks[i + 1]
			if mark.text != rooms[i].title: return "'%s' is shown as '%s'" % [rooms[i].title, mark.text]
			var tile := _on_sheet(scene, Rect2(100 + 121 * int(rooms[i].x), 324 + 32 * int(rooms[i].y), 118, 28))
			if not tile.grow(1).encloses(mark.rect): return "'%s' leaves its tile" % mark.text
			var whole: float = scene.get_theme_default_font().get_string_size(mark.text, HORIZONTAL_ALIGNMENT_LEFT, -1, mark.size).x
			if mark.rect.size.x < whole - .5: return "'%s' is cut short" % mark.text
	return ""

# Nothing in these rooms may look like work going on: the desks of AFTERHOURS are alike and their
# screens dark, and in DEAD SIGNAL nothing shines but the one resting screen.
func _quiet(scene: Control, pictures: Dictionary) -> String:
	var art := _art(scene, Vector2.ONE)
	var office: Image = pictures.afterhours
	var screens: Array[float] = []
	for y: float in [-.42, .42]:
		for x: float in [-.44, .42]:
			for i in 21:
				for j in 26: screens.append(office.get_pixelv(art.p(x - .085 + i * .0085, y - .049, .32 + j * .0038)).get_luminance())
	# The tubes over the desks reach a little further over one than over another.
	if screens.max() > .22 or screens.max() - screens.min() > .02: return "the screens of AFTERHOURS show light from %.2f to %.2f" % [screens.min(), screens.max()]
	var hall: Image = pictures["dead-signal"]
	# On its glass there is the glow and the cursor, and no line of text.
	for i in 55:
		for j in 42:
			var spot := Vector2(-.15 + i * .01, .43 + j * .01)
			if Rect2(-.11, .715, .08, .095).has_point(spot): continue
			var light := hall.get_pixelv(art.p(spot.x, .265, spot.y)).get_luminance()
			if light > .5: return "the terminal of DEAD SIGNAL shows something at %s" % spot
	# The terminal and the desk it stands on.
	var terminal := PackedVector2Array()
	for x: float in [-.44, .7]:
		for y: float in [-.18, .52]: terminal.append(art.p(x, y, .29))
	for x: float in [-.26, .58]:
		for y: float in [-.16, .28]: terminal.append(art.p(x, y, .94))
	terminal = Geometry2D.convex_hull(terminal)
	var board := _on_sheet(scene, Art.SIGNS["dead-signal"][0]).grow(2)
	for y in range(0, int(scene.size.y), 2):
		for x in range(0, int(scene.size.x), 2):
			var place := Vector2(x, y)
			if hall.get_pixel(x, y).get_luminance() > .65 and not board.has_point(place) and not Geometry2D.is_point_in_polygon(place, terminal): return "something shines in DEAD SIGNAL at (%d, %d)" % [x, y]
	# The low sun of CROSSROADS is round in every window.
	var dusk: Image = pictures.crossroads
	var sun := Rect2i()
	for y in range(0, int(scene.size.y)):
		for x in range(0, int(scene.size.x)):
			if dusk.get_pixel(x, y).to_html(false) == "f1ab88": sun = Rect2i(x, y, 1, 1) if sun.size == Vector2i.ZERO else sun.merge(Rect2i(x, y, 1, 1))
	if sun.size.x < 40 or absi(sun.size.x - sun.size.y) > 2: return "the sun of CROSSROADS measures %s" % sun.size
	return ""

func _art(scene: Control, far: Vector2) -> RefCounted:
	var k := minf(scene.size.x / 560.0, scene.size.y / 400.0)
	var art: RefCounted = Art.new(null, (scene.size - Vector2(560, 400) * k) / 2.0 + Art.ROOM[0] * k, Art.ROOM[1] * k)
	art.far = far
	return art

func _on_sheet(scene: Control, box: Rect2) -> Rect2:
	var k := minf(scene.size.x / 560.0, scene.size.y / 400.0)
	return Rect2((scene.size - Vector2(560, 400) * k) / 2.0 + box.position * k, box.size * k)

# How far two pictures lie apart on average, in steps of 1/255.
func _apart(one: Image, other: Image) -> float:
	var parts: Array = []
	for picture: Image in [one, other]:
		var small: Image = picture.duplicate()
		small.resize(64, 48, Image.INTERPOLATE_NEAREST)
		small.convert(Image.FORMAT_RGB8)
		parts.append(small.get_data())
	var sum := 0
	for i in parts[0].size(): sum += absi(parts[0][i] - parts[1][i])
	return float(sum) / parts[0].size()

func _picture(scene: Control) -> Image:
	scene.queue_redraw()
	for frame in 2: await process_frame
	await RenderingServer.frame_post_draw
	return root.get_texture().get_image()
