extends Control
## Platform 13 · Service Concourse: a proposed, optional place to walk, drawn from
## data/concourse.json. Three zones on a one metre walking grid over a two metre structural
## grid: an access corridor, a service bend and a platform overlook above a railway void that
## cannot be entered. Each piece is drawn by its asset id, the same way wherever it is placed.
## Walking and reading save nothing, start no case, give no ticket and need no train.

signal used(id: String)

const PaintedText = preload("res://src/painted_text.gd")

const ENTRY := "Service concourse · Platform 13 approach (optional)"
const NOTE := "A proposed environment, not shipped canon: a service approach behind the Hypernet hub. It is optional. It starts no case, gives no ticket, needs no train, unlocks nothing and saves nothing. The story The missing Platform 13 still starts only at the ticket booth in 12 Hypernet, in the Electron edition's Casebook."
const HELP := "Walk with the arrow keys or the pointer. Enter, or the pointer on a sign, reads it. Escape goes back to the mall."
## The brief's fourteen pieces and the doorway back to the mall.
const KIT := ["dw_floor_2m","dw_wall_concrete_2m","dw_wall_tile_2m","dw_ceiling_2m","dw_column_01",
	"dw_fluorescent_01","dw_directory_01","dw_sign_service_01","dw_shutter_01","dw_railing_2m",
	"dw_bench_01","dw_tactile_2m","dw_rail_segment_2m","dw_utility_box_01","dw_doorway_01"]

var data: Dictionary
var tile: Vector2i
var focus: Vector2i
var walk := 0
var reduce_motion := false
var tags := {}
var sx := 14.0
var sy := 7.0
var origin: Vector2
## What _draw painted as text, for tests/contrast_x11_smoke.py.
var text_marks: Array = []

func _init() -> void:
	data = JSON.parse_string(FileAccess.get_file_as_string("res://data/concourse.json"))
	reset()

func _ready() -> void:
	focus_mode = Control.FOCUS_ALL
	custom_minimum_size = Vector2(540, 400)
	clip_contents = true

## Back at the entry point. Called each time the concourse is opened.
func reset() -> void:
	walk += 1
	tile = cell(data.entry)
	focus = tile
	queue_redraw()

static func cell(at: Array) -> Vector2i:
	return Vector2i(int(at[0]), int(at[1]))

static func spot(at: Array) -> Vector2:
	return Vector2(float(at[0]), float(at[1]))

static func box(rect: Array) -> Rect2i:
	return Rect2i(int(rect[0]), int(rect[1]), int(rect[2]), int(rect[3]))

## The zone a cell is in, or an empty dictionary: walls, the void and everything outside.
func zone_at(q: Vector2i) -> Dictionary:
	for zone: Dictionary in data.zones:
		if box(zone.rect).has_point(q): return zone
	return {}

func open(q: Vector2i) -> bool:
	return not zone_at(q).is_empty()

func stand(id: String) -> Vector2i:
	return cell(data.interactions[id].stand)

## What a sign says, as plain lines of text. The directory lists the atlas's own districts.
func read(id: String, atlas: RefCounted) -> PackedStringArray:
	match id:
		"directory":
			var rows := PackedStringArray()
			for d: Dictionary in atlas.data.districts: rows.append("%s  %s" % [d.n, d.name])
			return PackedStringArray(["Directory · districts 01 to 12", "\n".join(rows), "The list ends at 12."])
		"sign":
			return PackedStringArray(["Maintenance sign", str(data.interactions.sign.label),
				"The arrow points along the service bend to the platform overlook. The shutter at the far end is closed, and nothing here opens it."])
	return PackedStringArray()

## The middle of a cell on screen.
func point(q: Vector2) -> Vector2:
	return (origin + Vector2((q.x - q.y) * sx, (q.x + q.y) * sy)).round()

## A grid corner on screen: corner (x, y) is the far corner of cell (x, y).
func vertex(v: Vector2) -> Vector2:
	return origin + Vector2((v.x - v.y) * sx, (v.x + v.y - 1.0) * sy)

## Heights are drawn low, as in a cutaway model, so that no wall hides the floor behind it.
func up(metres: float) -> Vector2:
	return Vector2(0, -metres * 0.55 * sy)

func path(goal: Vector2i) -> Array[Vector2i]:
	if not open(goal): return []
	var queue: Array[Vector2i] = [tile]
	var previous := {tile: tile}
	while not queue.is_empty():
		var at: Vector2i = queue.pop_front()
		if at == goal:
			var steps: Array[Vector2i] = []
			while at != tile:
				steps.push_front(at)
				at = previous[at]
			return steps
		for delta: Vector2i in [Vector2i.LEFT,Vector2i.RIGHT,Vector2i.UP,Vector2i.DOWN]:
			var next := at + delta
			if open(next) and not previous.has(next):
				previous[next] = at
				queue.append(next)
	return []

func move(goal: Vector2i) -> void:
	var steps := path(goal)
	walk += 1
	var route := walk
	for step: Vector2i in steps:
		if route != walk: return
		tile = step
		queue_redraw()
		if not reduce_motion:
			await get_tree().create_timer(.075).timeout

## Walk to where a sign is read from.
func go(id: String) -> void:
	focus = stand(id)
	move(focus)

func _face(a: Vector2, b: Vector2, low: float, high: float) -> PackedVector2Array:
	return PackedVector2Array([vertex(a) + up(low), vertex(b) + up(low), vertex(b) + up(high), vertex(a) + up(high)])

func _panel(a: Vector2, b: Vector2, low: float, high: float, fill: Color, edge: Color) -> PackedVector2Array:
	var shape := _face(a, b, low, high)
	draw_colored_polygon(shape, fill)
	draw_polyline(PackedVector2Array([shape[0],shape[1],shape[2],shape[3],shape[0]]), edge, 1)
	return shape

func _tag(id: String, caption: String, at: Vector2, color: Color) -> void:
	var font := get_theme_default_font()
	var width := font.get_string_size(caption, HORIZONTAL_ALIGNMENT_LEFT, -1, 12).x + 10
	var p := Vector2(clampf(at.x - width / 2.0, 2.0, maxf(2.0, size.x - width - 2.0)), maxf(2.0, at.y - 18.0)).round()
	var plate := Rect2(p, Vector2(width, 18))
	draw_rect(plate, Color("#12161a"))
	draw_rect(plate, color, false, 1)
	PaintedText.paint(self, text_marks, p + Vector2(5, 13), caption, 12, color)
	if not id.is_empty(): tags[id] = plate

func _draw() -> void:
	text_marks.clear()
	var k := minf(size.x / 470.0, size.y / 285.0)
	sx = 14.0 * k
	sy = 7.0 * k
	origin = Vector2(size.x / 2.0 - 0.5 * sx, size.y / 2.0 - 12.5 * sy)
	var pal: Dictionary = data.palette
	var concrete := Color(pal.concrete)
	var ceramic := Color(pal.ceramic)
	var steel := Color(pal.steel)
	var light := Color(pal.fluorescent)
	var shadow := Color(pal.shadow)
	draw_rect(Rect2(Vector2.ZERO, size), shadow)
	var late: Array[Dictionary] = []
	for p: Dictionary in data.props:
		match str(p.asset):
			"dw_rail_segment_2m":
				# The track bed lies below the platform edge. One sleeper for each two metre piece.
				var bed := box(p.rect)
				var drop := up(-1.1)
				var x0 := float(bed.position.x)
				var x1 := float(bed.end.x)
				var y0 := float(bed.position.y)
				draw_colored_polygon(PackedVector2Array([vertex(Vector2(x0,y0)) + drop, vertex(Vector2(x1,y0)) + drop,
					vertex(Vector2(x1,bed.end.y)) + drop, vertex(Vector2(x0,bed.end.y)) + drop]), shadow.lightened(.07))
				for i: int in range(0, bed.size.x + 1, 2):
					draw_line(vertex(Vector2(x0 + i, y0 + .7)) + drop, vertex(Vector2(x0 + i, y0 + 2.5)) + drop, concrete.darkened(.45), 2)
				for rail: float in [.9, 2.3]:
					draw_line(vertex(Vector2(x0, y0 + rail)) + drop, vertex(Vector2(x1, y0 + rail)) + drop, steel.lightened(.3), 2)
				draw_colored_polygon(PackedVector2Array([vertex(Vector2(x0,y0)), vertex(Vector2(x1,y0)),
					vertex(Vector2(x1,y0)) + drop, vertex(Vector2(x0,y0)) + drop]), concrete.darkened(.5))
			"dw_floor_2m":
				# The corridor and the bend are a little brighter than the overlook.
				for zone: Dictionary in data.zones:
					var base := concrete.darkened(.06) if zone.id == "platform_overlook" else concrete.lightened(.16)
					var area := box(zone.rect)
					for y: int in range(area.position.y, area.end.y):
						for x: int in range(area.position.x, area.end.x):
							var c := vertex(Vector2(x, y))
							var shape := PackedVector2Array([c, c + Vector2(sx, sy), c + Vector2(0, 2 * sy), c + Vector2(-sx, sy)])
							var color := base.lightened(.07) if posmod((x >> 1) + (y >> 1), 2) == 0 else base
							draw_colored_polygon(shape, color)
							draw_polyline(PackedVector2Array([shape[0],shape[1],shape[2],shape[3],shape[0]]), color.darkened(.1), 1)
			"dw_tactile_2m":
				# Told apart by its raised dots as well as its colour.
				var strip := box(p.rect)
				for y: int in range(strip.position.y, strip.end.y):
					for x: int in range(strip.position.x, strip.end.x):
						var c := vertex(Vector2(x, y))
						draw_colored_polygon(PackedVector2Array([c, c + Vector2(sx, sy), c + Vector2(0, 2 * sy), c + Vector2(-sx, sy)]), Color(pal.tactile))
						for dot: Vector2 in [Vector2(-.3,1), Vector2(.3,1)]:
							draw_circle(c + Vector2(dot.x * sx, dot.y * sy), maxf(1.0, sy * .14), shadow)
			"dw_railing_2m": late.append(p)
			_: pass
	# Where the floor stops: a dark line along every side with no floor beyond it.
	for zone: Dictionary in data.zones:
		var area := box(zone.rect)
		for y: int in range(area.position.y, area.end.y):
			for x: int in range(area.position.x, area.end.x):
				var here := Vector2(x, y)
				for side: Array in [[Vector2i.UP,Vector2(0,0),Vector2(1,0)],[Vector2i.LEFT,Vector2(0,0),Vector2(0,1)],
						[Vector2i.DOWN,Vector2(0,1),Vector2(1,1)],[Vector2i.RIGHT,Vector2(1,0),Vector2(1,1)]]:
					if not open(Vector2i(x, y) + side[0]):
						draw_line(vertex(here + side[1]), vertex(here + side[2]), shadow.lightened(.12), 2)
	for wall: Dictionary in data.walls:
		var a := spot(wall.a)
		var b := spot(wall.b)
		var color := ceramic.darkened(.28) if wall.asset == "dw_wall_tile_2m" else concrete.darkened(.32)
		draw_colored_polygon(_face(a, b, 0, wall.h), color)
		var modules := int(a.distance_to(b) / float(data.grid_m))
		for i: int in range(modules + 1):
			var joint := a.lerp(b, float(i) / maxf(modules, 1))
			draw_line(vertex(joint), vertex(joint) + up(wall.h), color.darkened(.22), 1)
		# dw_ceiling_2m: the ceiling is cut away, so only its edge is drawn.
		draw_line(vertex(a) + up(wall.h), vertex(b) + up(wall.h), color.lightened(.35), 1)
	for p: Dictionary in data.props:
		match str(p.asset):
			"dw_fluorescent_01":
				draw_colored_polygon(_face(spot(p.a), spot(p.b), float(p.h) - .5, float(p.h) - .32), light)
			"dw_doorway_01":
				_panel(spot(p.a), spot(p.b), 0, 2.1, shadow.darkened(.3), ceramic)
			"dw_utility_box_01":
				_panel(spot(p.a), spot(p.b), .8, 1.7, steel.lightened(.15), shadow)
			"dw_shutter_01":
				var a := spot(p.a)
				var b := spot(p.b)
				_panel(a, b, 0, 2.4, steel, shadow)
				for slat: int in range(1, 8):
					draw_line(vertex(a) + up(slat * .3), vertex(b) + up(slat * .3), steel.darkened(.3), 1)
			"dw_directory_01":
				var a := spot(p.a)
				var b := spot(p.b)
				_panel(a, b, .5, 2.5, shadow, ceramic)
				for i: int in range(12):
					var t := float(i / 6) * .5
					var h := 2.2 - float(i % 6) * .28
					draw_line(vertex(a.lerp(b, t + .08)) + up(h), vertex(a.lerp(b, t + .42)) + up(h), light, 1)
			"dw_sign_service_01":
				var a := spot(p.a)
				var b := spot(p.b)
				_panel(a, b, 1.0, 2.4, Color(pal.tactile), shadow)
				var tip := vertex(a.lerp(b, .82)) + up(1.7)
				draw_line(vertex(a.lerp(b, .18)) + up(1.7), tip, shadow, 2)
				draw_line(tip, vertex(a.lerp(b, .66)) + up(2.2), shadow, 2)
				draw_line(tip, vertex(a.lerp(b, .66)) + up(1.2), shadow, 2)
			"dw_column_01":
				draw_line(vertex(spot(p.at)), vertex(spot(p.at)) + up(p.h), concrete.lightened(.12), maxf(3.0, .35 * sx))
			"dw_bench_01":
				var a := spot(p.a)
				var b := spot(p.b)
				var deep := Vector2(0, .5) if is_equal_approx(a.y, b.y) else Vector2(.5, 0)
				draw_colored_polygon(_face(a + deep, b + deep, 0, .45), steel.darkened(.2))
				draw_colored_polygon(PackedVector2Array([vertex(a) + up(.45), vertex(b) + up(.45),
					vertex(b + deep) + up(.45), vertex(a + deep) + up(.45)]), ceramic)
			_: pass
	var f := vertex(Vector2(focus))
	draw_polyline(PackedVector2Array([f, f + Vector2(sx, sy), f + Vector2(0, 2 * sy), f + Vector2(-sx, sy), f]), Color("#f8d1a2"), 1)
	if open(tile):
		draw_rect(Rect2(point(Vector2(tile)) - Vector2(4,12), Vector2(8,11)), Color("#ffe6ae"))
		draw_rect(Rect2(point(Vector2(tile)) - Vector2(3,16), Vector2(6,5)), Color("#f2ac8d"))
	# The railing stands between the walker and the void, so it is drawn over the walker.
	for p: Dictionary in late:
		var a := spot(p.a)
		var b := spot(p.b)
		for rail: float in [.55, 1.1]:
			draw_line(vertex(a) + up(rail), vertex(b) + up(rail), steel.lightened(.25), 2)
		var posts := int(a.distance_to(b) / float(data.grid_m))
		for i: int in range(posts + 1):
			var post := a.lerp(b, float(i) / maxf(posts, 1))
			draw_line(vertex(post), vertex(post) + up(1.1), steel.lightened(.25), 2)
	tags.clear()
	for caption: Dictionary in data.captions:
		_tag("", str(caption.label), vertex(spot(caption.tag)) + up(caption.lift), ceramic.darkened(.2))
	for id: String in data.interactions:
		var it: Dictionary = data.interactions[id]
		_tag(id, str(it.label), vertex(spot(it.tag)) + up(it.lift), light)

func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		grab_focus()
		for id: String in tags:
			if tags[id].has_point(event.position):
				used.emit(id)
				return
		var p: Vector2 = event.position - origin
		var q := Vector2i(roundi((p.x / sx + p.y / sy) / 2), roundi((p.y / sy - p.x / sx) / 2))
		if open(q):
			focus = q
			move(q)
	elif event is InputEventKey and event.pressed:
		var deltas := {KEY_UP:Vector2i.UP,KEY_DOWN:Vector2i.DOWN,KEY_LEFT:Vector2i.LEFT,KEY_RIGHT:Vector2i.RIGHT}
		if deltas.has(event.keycode):
			var q: Vector2i = focus + deltas[event.keycode]
			if open(q):
				focus = q
				move(q)
			accept_event()
		elif event.echo:
			# A key still held from the button that opened this place reads and leaves nothing.
			accept_event()
		elif event.keycode == KEY_ENTER or event.keycode == KEY_KP_ENTER:
			# A sign is read from the cell in front of it or a cell beside that one.
			for id: String in data.interactions:
				var away := (stand(id) - tile).abs()
				if maxi(away.x, away.y) <= 1:
					used.emit(id)
					break
			accept_event()
		elif event.keycode == KEY_ESCAPE:
			used.emit("return")
			accept_event()
