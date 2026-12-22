extends Control

const PaintedText = preload("res://src/painted_text.gd")

signal room_opened(id: String)
var atlas: RefCounted
var tile := Vector2i(5, 8)
var focus := Vector2i(5, 8)
var walk := 0
var reduce_motion := false
var labels := {}
var sx := 25.0
var sy := 13.0
var origin: Vector2
## The labels painted by the last draw, for the contrast check.
var text_marks: Array = []

func _ready() -> void:
	focus_mode = Control.FOCUS_ALL
	custom_minimum_size = Vector2(540, 400)
	clip_contents = true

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
	var scale_factor := minf(size.x / 650.0, size.y / 420.0)
	sx = 25.0 * scale_factor
	sy = 13.0 * scale_factor
	origin = Vector2(size.x / 2.0, size.y / 2.0 - 11 * sy)
	draw_rect(Rect2(Vector2.ZERO, size), Color("#13182d"))
	for y: int in range(12):
		for x: int in range(12):
			var p := point(Vector2(x,y))
			var shape := PackedVector2Array([p-Vector2(sx,0),p-Vector2(0,sy),p+Vector2(sx,0),p+Vector2(0,sy)])
			var color := Color("#4b5a78") if atlas.data.tiles[y][x] else Color("#272a4d")
			if posmod(x+y,2) == 0: color = color.lightened(.11)
			if Rect2i(5,6,2,2).has_point(Vector2i(x,y)): color = Color("#386d77")
			draw_colored_polygon(shape,color)
			draw_polyline(PackedVector2Array([shape[0],shape[1],shape[2],shape[3],shape[0]]),
				Color("#f8d1a2") if focus == Vector2i(x,y) else Color("#252d4f"),1)
	if open(tile):
		draw_rect(Rect2(point(Vector2(tile)) - Vector2(4,12),Vector2(8,11)),Color("#ffe6ae"))
		draw_rect(Rect2(point(Vector2(tile)) - Vector2(3,16),Vector2(6,5)),Color("#f2ac8d"))
	var font := get_theme_default_font()
	labels.clear()
	for key: String in atlas.data.rooms:
		var r: Dictionary = atlas.data.rooms[key]
		var p := point(Vector2(float(r.tag[0]),float(r.tag[1]))) + Vector2(-16,-18)
		var w := font.get_string_size(r.label,HORIZONTAL_ALIGNMENT_LEFT,-1,12).x + 8
		labels[key] = Rect2(p,Vector2(w,16))
		draw_rect(labels[key],Color("#17182c"))
		PaintedText.paint(self,text_marks,p+Vector2(4,12),r.label,12,Color(r.color))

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
	for step: Vector2i in steps:
		if route != walk: return
		tile = step
		queue_redraw()
		if not reduce_motion:
			await get_tree().create_timer(.075).timeout
