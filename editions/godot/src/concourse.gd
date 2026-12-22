extends Control
## Platform 13 · Service Concourse: a proposed, optional place to walk, drawn from
## data/concourse.json. Three zones on a one metre walking grid over a two metre structural
## grid: an access corridor, a service bend and a platform overlook above a railway void that
## cannot be entered. Each piece is drawn by its asset id, the same way wherever it is placed.
## Walking and reading save nothing, start no case, give no ticket and need no train.

signal used(id: String)

const PaintedText = preload("res://src/painted_text.gd")
const Brush = preload("res://src/brush.gd")
const Art = preload("res://src/concourse_art.gd")
const FloorArt = preload("res://src/floor_art.gd")
const Spoken = preload("res://src/spoken.gd")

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
## The words of the sign read last, until the walker goes on. Said by a screen reader.
var heard := ""
## What _draw painted as text, for tests/contrast_x11_smoke.py.
var text_marks: Array = []

func _init() -> void:
	data = JSON.parse_string(FileAccess.get_file_as_string("res://data/concourse.json"))
	reset()

func _ready() -> void:
	focus_mode = Control.FOCUS_ALL
	custom_minimum_size = Vector2(540, 400)
	clip_contents = true
	accessibility_live = AccessibilityServer.LIVE_POLITE

func _notification(what: int) -> void:
	Spoken.role(self, what, AccessibilityServer.ROLE_REGION)

## Where the walker is going, in words: the zone, and the sign there or the nearest one.
func _tell() -> void:
	var near := ""
	for id: String in data.interactions:
		if near.is_empty() or _away(id) < _away(near): near = id
	var label: String = str(data.interactions[near].label).trim_prefix("← ")
	var says := "%s is %s." % [label, Spoken.way(focus, stand(near))]
	var id := in_reach(focus)
	if not id.is_empty(): says = "Enter goes back to the mall." if id == "return" else "Enter reads the sign: %s." % data.interactions[id].label
	Spoken.tell(self, "%s %s" % [heard if not heard.is_empty() else "%s. %s" % [zone_at(focus).name, says], Spoken.ways(self, focus)], HELP)

func _away(id: String) -> int:
	var by := (stand(id) - focus).abs()
	return by.x + by.y

## The sign that can be read from a cell: one read from there or from a cell beside it.
func in_reach(q: Vector2i) -> String:
	for id: String in data.interactions:
		var away := (stand(id) - q).abs()
		if maxi(away.x, away.y) <= 1: return id
	return ""

## Back at the entry point. Called each time the concourse is opened.
func reset() -> void:
	walk += 1
	tile = cell(data.entry)
	focus = tile
	heard = ""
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
	return Vector2(0, -metres * Art.RISE * sy)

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
	heard = ""
	queue_redraw()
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

## Hang a sign's words over the walls, clear of every floor and of the words hung before, and lead
## a line from them to the thing they name.
func _hang(brush: RefCounted, id: String, sign: Dictionary, color: Color, hung: Array[Dictionary]) -> void:
	var caption := str(sign.label)
	var target := vertex(spot(sign.tag)) + up(sign.lift)
	var wide := ceilf(get_theme_default_font().get_string_size(caption, HORIZONTAL_ALIGNMENT_LEFT, -1, 12).x) + 10
	# Words over a wall that falls to the right start at what they name; over one that rises they end there.
	var falls: bool = float(sign.tag[1]) < .5
	var left := clampf(target.x - 14 if falls else target.x + 14 - wide, 2, maxf(2, size.x - wide - 2))
	var plate := Rect2(Vector2(left, target.y - 24).round(), Vector2(wide, 18))
	for wall: Dictionary in data.walls:
		var a := vertex(spot(wall.a)) + up(wall.h)
		var b := vertex(spot(wall.b)) + up(wall.h)
		for x: float in [maxf(plate.position.x, minf(a.x, b.x)), minf(plate.end.x, maxf(a.x, b.x))]:
			if x < minf(a.x, b.x) or x > maxf(a.x, b.x) or x < plate.position.x or x > plate.end.x: continue
			plate.position.y = minf(plate.position.y, roundf(lerpf(a.y, b.y, (x - a.x) / (b.x - a.x)) - sy * .4 - 24))
	for other: Dictionary in hung:
		if plate.grow(3).intersects(other.plate): plate.position.y = other.plate.position.y - 22
	plate.position.y = maxf(2, plate.position.y)
	brush.draw_line(Vector2(target.x, plate.end.y).round(), target.round(), color.darkened(.25), 1.0)
	brush.draw_plate(plate, Color("#12161a"), color)
	hung.append({"plate": plate, "label": caption, "color": color})
	if not id.is_empty(): tags[id] = plate

func _draw() -> void:
	text_marks.clear()
	_tell()
	var k := minf(size.x / 470.0, size.y / 285.0)
	sx = 14.0 * k
	sy = 7.0 * k
	origin = Vector2(size.x / 2.0 - 0.5 * sx, size.y / 2.0 - 12.5 * sy)
	var brush := Brush.new(self)
	var art := Art.new(brush, vertex(Vector2.ZERO), sx * 2.0)
	art.dress(data.palette)
	art.behind(size)
	# From below to above and from the back to the front: the track, the floors, the light on them,
	# the walls and what hangs or stands at them, and the walker behind the railing.
	for p: Dictionary in _all("dw_rail_segment_2m"): art.track(Rect2(box(p.rect)))
	art.solid(Rect2(1, 4, 12, 2))
	for zone: Dictionary in data.zones:
		var area := Rect2(box(zone.rect))
		# The corridor and the bend are a little brighter than the overlook.
		var base := art.concrete.darkened(.1) if zone.id == "platform_overlook" else art.concrete.lightened(.13)
		art.slab(area, 1.1)
		for y: int in range(area.position.y, area.end.y):
			for x: int in range(area.position.x, area.end.x): art.floor_cell(x, y, base)
		for p: Dictionary in _all("dw_fluorescent_01"):
			var under := (spot(p.a) + spot(p.b)) / 2.0 + Vector2(0, 1.4)
			if area.has_point(under): art.lit_floor(area, under, 2.2)
	for p: Dictionary in _all("dw_tactile_2m"): art.tactile_strip(Rect2(box(p.rect)))
	for wall: Dictionary in data.walls: art.wall(spot(wall.a), spot(wall.b), wall.h, wall.asset == "dw_wall_tile_2m")
	for p: Dictionary in data.props:
		match str(p.asset):
			"dw_fluorescent_01": art.fluorescent(spot(p.a), spot(p.b), p.h, zone_at(cell(p.a)).rect[0])
			"dw_doorway_01": art.doorway(spot(p.a), spot(p.b))
			"dw_utility_box_01": art.utility_box(spot(p.a), spot(p.b))
			"dw_shutter_01": art.shutter(spot(p.a), spot(p.b))
			"dw_directory_01": art.directory(spot(p.a), spot(p.b))
			"dw_sign_service_01": art.service_sign(spot(p.a), spot(p.b))
	# The walker and the mark on the floor are those of the mall.
	var mall := FloorArt.new(brush, origin, sx)
	mall.marker(focus)
	for p: Dictionary in _all("dw_bench_01"): art.bench(spot(p.a), spot(p.b))
	for p: Dictionary in _all("dw_column_01"): art.column(p.at[0], p.at[1], p.h)
	if open(tile): mall.walker(tile)
	for p: Dictionary in _all("dw_railing_2m"): art.railing(spot(p.a), spot(p.b))
	tags.clear()
	var hung: Array[Dictionary] = []
	for caption: Dictionary in data.captions: _hang(brush, "", caption, art.ceramic.darkened(.2), hung)
	for id: String in data.interactions: _hang(brush, id, data.interactions[id], art.tube, hung)
	brush.flush()
	for sign: Dictionary in hung: PaintedText.paint(self, text_marks, sign.plate.position + Vector2(5, 13), sign.label, 12, sign.color)

## Every place where a piece of the kit stands.
func _all(asset: String) -> Array:
	return data.props.filter(func(p: Dictionary) -> bool: return p.asset == asset)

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
			var id := in_reach(tile)
			if not id.is_empty(): used.emit(id)
			accept_event()
		elif event.keycode == KEY_ESCAPE:
			used.emit("return")
			accept_event()
