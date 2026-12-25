extends Control

const PaintedText = preload("res://src/painted_text.gd")
const Art = preload("res://src/floor_art.gd")
const Brush = preload("res://src/brush.gd")
const Spoken = preload("res://src/spoken.gd")

signal room_opened(id: String)
var atlas: RefCounted
var tile := Vector2i(5, 8)
var focus := Vector2i(5, 8)
var walk := 0
var reduce_motion := false
var low_effects := false
var labels := {}
var sx := 25.0
var sy := 12.5
var origin: Vector2
## The labels painted by the last draw, for the contrast check.
var text_marks: Array = []

func _ready() -> void:
	focus_mode = Control.FOCUS_ALL
	custom_minimum_size = Vector2(540, 400)
	clip_contents = true
	accessibility_live = AccessibilityServer.LIVE_POLITE

func _notification(what: int) -> void:
	Spoken.role(self, what, AccessibilityServer.ROLE_REGION)

## Where the walker is going, in words: the room there, or the nearest one and the way to it. A few
## tiles can be chosen but not walked to; then it is told from where the walker stays.
func _tell() -> void:
	var lost := focus != tile and path(focus).is_empty()
	var from := tile if lost else focus
	var rooms := PackedStringArray()
	var near := ""
	for key: String in atlas.data.rooms:
		var room: Dictionary = atlas.data.rooms[key]
		rooms.append(room.label)
		if near.is_empty() or _away(key, from) < _away(near, from): near = key
	var label: String = atlas.data.rooms[near].label
	var says := "%s. Enter opens it." % label if _away(near, from) == 0 else "%s is %s." % [label, Spoken.way(from, _at(near))]
	if lost: says = "No way leads to the chosen place. " + says
	Spoken.tell(self, "Mall floor. %s %s" % [says, "Only a click leads on." if lost else Spoken.ways(self, focus)],
		"Walk with the arrow keys. Enter opens the room you stand at. Rooms: %s." % ", ".join(rooms))

func _at(key: String) -> Vector2i:
	return Vector2i(int(atlas.data.rooms[key].at[0]), int(atlas.data.rooms[key].at[1]))

func _away(key: String, from: Vector2i) -> int:
	var by := (_at(key) - from).abs()
	return by.x + by.y

func open(q: Vector2i) -> bool:
	return q.x >= 0 and q.y >= 0 and q.x < 12 and q.y < 12 and atlas.data.tiles[q.y][q.x]

func point(q: Vector2) -> Vector2:
	return (origin + Vector2((q.x - q.y) * sx, (q.x + q.y) * sy)).round()

func path(goal: Vector2i) -> Array[Vector2i]:
	if not open(goal):
		return []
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

func _draw() -> void:
	text_marks.clear()
	if atlas == null: return
	_tell()
	var scale_factor := minf(size.x / 650.0, size.y / 420.0)
	sx = 25.0 * scale_factor
	sy = sx * .5
	# A little low, so that the back walls have room.
	origin = Vector2(size.x / 2.0, size.y / 2.0 - 10 * sy).round()
	# Painted in order: the night, the room, the light in it, and what stands and walks there.
	var brush := Brush.new(self)
	var art := Art.new(brush, origin, sx)
	art.night(size, low_effects)
	brush.flush()
	if not low_effects: Art.glow(self, art.p(11, 11), sx * 17, Color("#5b57b8"), .3)
	art.slab()
	for y: int in range(12):
		for x: int in range(12): art.tile(x, y, open(Vector2i(x,y)))
	art.back_walls()
	brush.flush()
	if not low_effects: art.lights(self)
	_hang_signs()
	if open(focus): art.marker(focus)
	# From the back to the front, the walker among them.
	var walked := false
	for prop: Array in Art.ORDER:
		if not walked and prop[0] > tile.x + tile.y:
			_walker(art)
			walked = true
		if prop[3] != "arch": art.prop(prop[1], prop[2], prop[3])
	if not walked: _walker(art)
	# Outside the floor, before its low front edges: the arch, and the lines from two of the signs.
	art.front_edges()
	for prop: Array in Art.ORDER:
		if prop[3] == "arch": art.prop(prop[1], prop[2], prop[3])
	for key: String in Art.LEADS:
		var to := point(Art.LEADS[key])
		var plate: Rect2 = labels[key]
		art.lead(Vector2(clampf(to.x, plate.position.x + 9, plate.end.x - 9), plate.position.y + 2), to, Color(atlas.data.rooms[key].color))
	brush.draw_polyline(PackedVector2Array([Vector2.ONE, Vector2(size.x - 1, 1), size - Vector2.ONE, Vector2(1, size.y - 1), Vector2.ONE]), Color("#30345f"), 2)
	brush.flush()
	for key: String in atlas.data.rooms:
		var r: Dictionary = atlas.data.rooms[key]
		var color := Color(r.color)
		var plate := StyleBoxFlat.new()
		plate.bg_color = Color("#101328")
		plate.border_color = color.darkened(.35)
		plate.set_border_width_all(1)
		plate.set_corner_radius_all(4)
		draw_style_box(plate, labels[key])
		# In the middle of the sign, so that in no window size the foot of a g touches the sign's edge.
		PaintedText.paint(self,text_marks,labels[key].position + Vector2(7,13),r.label,12,color)

func _hang_signs() -> void:
	labels.clear()
	for key: String in atlas.data.rooms:
		var wide := get_theme_default_font().get_string_size(atlas.data.rooms[key].label,HORIZONTAL_ALIGNMENT_LEFT,-1,12).x
		labels[key] = Rect2(point(Art.SIGNS[key]) + Vector2(-16,-20),Vector2(ceilf(wide) + 14,19))

func _walker(art: RefCounted) -> void:
	if open(tile): art.walker(tile)

func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		grab_focus()
		for key: String in labels:
			if labels[key].has_point(event.position):
				room_opened.emit(key)
				return
		var p: Vector2 = event.position-origin
		var q := Vector2i(roundi((p.x/sx+p.y/sy)/2), roundi((p.y/sy-p.x/sx)/2))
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
		elif event.keycode == KEY_ENTER:
			for key: String in atlas.data.rooms:
				var at: Array = atlas.data.rooms[key].at
				if tile == Vector2i(int(at[0]),int(at[1])):
					room_opened.emit(key)
					break
			accept_event()

func move(goal: Vector2i) -> void:
	var steps := path(goal)
	walk += 1
	var route := walk
	queue_redraw()
	for step: Vector2i in steps:
		if route != walk: return
		tile = step
		queue_redraw()
		if not reduce_motion:
			await get_tree().create_timer(.075).timeout
