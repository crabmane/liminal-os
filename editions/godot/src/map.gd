extends Control

const PaintedText = preload("res://src/painted_text.gd")

signal district_selected(id: String)

var atlas: RefCounted
var selected := "nexus"
var train := ""
var low_effects := false
var phase := "Night"
var layers := {"Walkways": true, "Transit": true, "Service deck": false, "Hidden rooms": true}
var offset: Vector2
var scale_factor: float
## The names painted by the last draw, for the contrast check.
var text_marks: Array = []

func _ready() -> void:
	custom_minimum_size = Vector2(540, 400)
	mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	clip_contents = true

func point(at: Array) -> Vector2:
	return (offset + Vector2(float(at[0]), float(at[1])) * scale_factor).round()

func _draw() -> void:
	text_marks.clear()
	if atlas == null:
		return
	scale_factor = minf(size.x / 890.0, size.y / 600.0)
	offset = size / 2.0 + Vector2(18, 0)
	var sky := {"Night":"#14152c", "Dawn":"#493050", "Day":"#415a79", "Dusk":"#392347"}
	draw_rect(Rect2(Vector2.ZERO, size), Color(sky[phase]))
	for i: int in range(0 if low_effects else 112):
		var x := float(posmod(i * 131 + 45, 891)) / 891.0
		var y := float(posmod(i * i * 47 + 13, 607)) / 607.0
		var color := Color("#adb7da") if phase == "Night" or phase == "Dusk" else Color("#8c7fa4")
		draw_rect(Rect2((Vector2(x, y) * size).round(), Vector2(2, 1)), Color(color, 0.5))
	if layers["Service deck"]:
		for bridge: Array in atlas.data.bridges:
			draw_dashed_line(point(atlas.districts[bridge[0]].at) + Vector2(0, 13),
				point(atlas.districts[bridge[1]].at) + Vector2(0, 13), Color("#59b39d"), 2, 6)
	if layers.Walkways:
		for bridge: Array in atlas.data.bridges:
			var a := point(atlas.districts[bridge[0]].at)
			var b := point(atlas.districts[bridge[1]].at)
			draw_line(a, b, Color("#323753"), 9)
			draw_line(a, b, Color("#837bb0"), 2)
	if layers.Transit:
		for line: Dictionary in atlas.data.services:
			for i: int in range(line.stops.size() if line.loop else line.stops.size() - 1):
				draw_dashed_line(point(atlas.districts[line.stops[i]].at) + Vector2(0, 6),
					point(atlas.districts[line.stops[(i + 1) % line.stops.size()]].at) + Vector2(0, 6),
					Color(line.color), 2, 5)
	if layers["Hidden rooms"]:
		for door: Dictionary in atlas.data.hidden:
			draw_rect(Rect2(point(door.at) - Vector2(3, 7), Vector2(7, 12)), Color(door.color))
	for gate: Dictionary in atlas.data.gates:
		var at := point(gate.at)
		draw_dashed_line(point(atlas.districts[gate.from].at), at, Color("#c484bd"), 1, 4)
		draw_rect(Rect2(at - Vector2(4, 4), Vector2(8, 8)), Color("#ffd4ed"), false, 1)
	for d: Dictionary in atlas.data.districts:
		var at := point(d.at)
		var s := maxf(float(d.r) * 6.0 * scale_factor, 19.0)
		var color := Color(d.color)
		var iso := PackedVector2Array([at - Vector2(s, 0), at - Vector2(0, s/2),
			at + Vector2(s, 0), at + Vector2(0, s/2)])
		var underside := PackedVector2Array([iso[0], iso[3], iso[2], iso[2] + Vector2(0, 9),
			iso[3] + Vector2(0, 9), iso[0] + Vector2(0, 9)])
		draw_colored_polygon(underside, Color(d.ground).darkened(.45))
		draw_colored_polygon(iso, Color(d.ground))
		draw_polyline(PackedVector2Array([iso[0],iso[1],iso[2],iso[3],iso[0]]),
			Color("#fff2b9") if selected == d.id else color, 2)
		var building := Rect2(at - Vector2(9, 16), Vector2(18, 15))
		draw_rect(building, color.darkened(0.58))
		draw_rect(Rect2(building.position - Vector2(0, 2), Vector2(18, 3)), color)
		for w: int in range(3):
			draw_rect(Rect2(building.position + Vector2(3 + w * 5, 6), Vector2(2, 5)), color)
		var name: String = d.n + " " + d.short
		var font := get_theme_default_font()
		var width := font.get_string_size(name, HORIZONTAL_ALIGNMENT_LEFT, -1, 11).x
		var p := at + Vector2(-width/2, s/2 + 11)
		draw_rect(Rect2(p - Vector2(3, 0), Vector2(width + 6, 15)), Color("#101328"))
		PaintedText.paint(self, text_marks, p + Vector2(0, 11), name, 11, color)
	if atlas.districts.has(train):
		draw_rect(Rect2(point(atlas.districts[train].at) + Vector2(-7, -25), Vector2(14, 7)), Color("#fff6ad"))

func _gui_input(event: InputEvent) -> void:
	if atlas == null or not event is InputEventMouseButton or not event.pressed or event.button_index != MOUSE_BUTTON_LEFT:
		return
	var closest := ""
	var distance := 27.0
	for d: Dictionary in atlas.data.districts:
		var delta: float = event.position.distance_to(point(d.at))
		if delta < distance:
			distance = delta
			closest = d.id
	if not closest.is_empty():
		district_selected.emit(closest)
		accept_event()
