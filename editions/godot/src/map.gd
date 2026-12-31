extends Control

const PaintedText = preload("res://src/painted_text.gd")
const Art = preload("res://src/colony_art.gd")
const Brush = preload("res://src/brush.gd")
const Spoken = preload("res://src/spoken.gd")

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
## The plate each district's name is on.
var tags := {}

func _ready() -> void:
	custom_minimum_size = Vector2(540, 400)
	mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	clip_contents = true

func _notification(what: int) -> void:
	Spoken.role(self, what, AccessibilityServer.ROLE_IMAGE)

## The map in words. It is used with the pointer; the list of districts beside it does the same.
func _tell() -> void:
	var shown := PackedStringArray(["districts", "gates"])
	for name: String in layers:
		if layers[name]: shown.append(name)
	var d: Dictionary = atlas.districts.get(selected, {})
	Spoken.tell(self, "Colony map. Nothing chosen" if d.is_empty() else "Colony map. Chosen: %s %s" % [d.n, d.name], "A drawing of the twelve districts of the colony. Shown: %s. The list of districts beside the map chooses the same places." % ", ".join(shown))

func point(at: Array) -> Vector2:
	return (offset + Vector2(float(at[0]), float(at[1])) * scale_factor).round()

func half_width(d: Dictionary) -> float:
	return maxf(float(d.r) * 10.6 * scale_factor, 22.0)

func _draw() -> void:
	text_marks.clear()
	tags.clear()
	if atlas == null:
		return
	_tell()
	scale_factor = minf(size.x / 846.0, size.y / 622.0)
	# The colony reaches further to the left than to the right.
	offset = size / 2.0 + Vector2(27, 4) * scale_factor
	var brush := Brush.new(self)
	_sky(brush)
	if layers["Service deck"]:
		for bridge: Array in atlas.data.bridges:
			brush.draw_dashed_line(point(atlas.districts[bridge[0]].at) + Vector2(0, 19),
				point(atlas.districts[bridge[1]].at) + Vector2(0, 19), Color("#59b39d"), 2, 6)
	if layers.Walkways:
		for bridge: Array in atlas.data.bridges: _walkway(brush, point(atlas.districts[bridge[0]].at), point(atlas.districts[bridge[1]].at))
	if layers.Transit:
		for line: Dictionary in atlas.data.services:
			for i: int in range(line.stops.size() if line.loop else line.stops.size() - 1):
				var a := point(atlas.districts[line.stops[i]].at) + Vector2(0, 8)
				var b := point(atlas.districts[line.stops[(i + 1) % line.stops.size()]].at) + Vector2(0, 8)
				brush.draw_line(a, b, Color(Color(line.color).darkened(.6), .8), 4)
				brush.draw_dashed_line(a, b, Color(line.color), 2, 7)
	for gate: Dictionary in atlas.data.gates:
		brush.draw_dashed_line(point(atlas.districts[gate.from].at), point(gate.at), Color("#c484bd"), 2, 5)
	brush.flush()
	# From the back to the front, so that a tall building stands before what is behind it.
	var rows: Array = atlas.data.districts.duplicate()
	rows.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a.at[1] < b.at[1])
	if layers["Hidden rooms"]:
		for door: Dictionary in atlas.data.hidden: _glow(point(door.at), 26, Color(door.color), .5)
	for d: Dictionary in rows:
		var s := half_width(d)
		var chosen: bool = selected == d.id
		_glow(point(d.at) + Vector2(0, s * .2), s * (2.1 if chosen else 1.6), Color("#fff2b9") if chosen else Color(d.color), .5 if chosen else .3)
	if layers["Hidden rooms"]:
		for door: Dictionary in atlas.data.hidden:
			var at := point(door.at)
			brush.draw_rect(Rect2(at - Vector2(6, 11), Vector2(12, 19)), Color(door.color).darkened(.55))
			brush.draw_rect(Rect2(at - Vector2(4, 9), Vector2(8, 17)), Color(door.color))
			brush.draw_rect(Rect2(at + Vector2(1, -1), Vector2(2, 2)), Color("#2a2140"))
	for gate: Dictionary in atlas.data.gates:
		var at := point(gate.at)
		var shape := PackedVector2Array([at - Vector2(11, 0), at - Vector2(0, 6), at + Vector2(11, 0), at + Vector2(0, 6), at - Vector2(11, 0)])
		brush.draw_colored_polygon(shape, Color("#2c2148"))
		brush.draw_polyline(shape, Color("#ffd4ed"), 1.5)
		brush.draw_line(at - Vector2(4, 0), at + Vector2(4, 0), Color("#ffd4ed"), 2)
		brush.draw_line(at - Vector2(0, 3), at + Vector2(0, 3), Color("#ffd4ed"), 2)
	for d: Dictionary in rows:
		var at := point(d.at)
		var s := half_width(d)
		var art := Art.new(brush, at, s)
		if selected == d.id: _ring(brush, at, s)
		art.plate(Color(d.ground), Color("#fff2b9") if selected == d.id else Color(d.color))
		art.building(d.id, Color(d.color))
	brush.flush()
	for d: Dictionary in rows: _name(d)
	if atlas.districts.has(train): _train(brush, point(atlas.districts[train].at) + Vector2(0, half_width(atlas.districts[train]) * .5))
	brush.draw_polyline(PackedVector2Array([Vector2.ONE, Vector2(size.x - 1, 1), size - Vector2.ONE, Vector2(1, size.y - 1), Vector2.ONE]), Color("#30345f"), 2)
	brush.flush()

# Round the foot of the chosen plate, all the way: its near half lies below the plate's own edge.
func _ring(brush: RefCounted, at: Vector2, s: float) -> void:
	var wide := s * 1.2
	var foot := s * .3
	brush.draw_polyline(PackedVector2Array([at + Vector2(-wide, foot), at + Vector2(-wide, 0), at - Vector2(0, wide / 2), at + Vector2(wide, 0),
		at + Vector2(wide, foot), at + Vector2(0, wide / 2 + foot), at + Vector2(-wide, foot)]), Color("#fff2b9"), 2)

func _sky(brush: RefCounted) -> void:
	var high: Color = {"Night":Color("#0b0d22"), "Dawn":Color("#2b2145"), "Day":Color("#2d4569"), "Dusk":Color("#1d1638")}[phase]
	var low: Color = {"Night":Color("#24224a"), "Dawn":Color("#7a4a63"), "Day":Color("#5d7d98"), "Dusk":Color("#5a2f58")}[phase]
	brush.draw_polygon(PackedVector2Array([Vector2.ZERO, Vector2(size.x, 0), size, Vector2(0, size.y)]), PackedColorArray([high, high, low, low]))
	brush.flush()
	if low_effects: return
	_glow(size * Vector2(.2, .3), size.x * .42, Color("#6b4fc0"), .2)
	_glow(size * Vector2(.84, .62), size.x * .4, Color("#2f8fa8"), .17)
	_glow(size * Vector2(.55, .02), size.x * .34, Color("#d268b0"), .13)
	for i: int in 150:
		var x := float(posmod(i * 131 + 45, 891)) / 891.0
		var y := float(posmod(i * i * 47 + 13, 607)) / 607.0
		var bright := i % 11 == 0
		var star := (Vector2(x, y) * size).round()
		brush.draw_rect(Rect2(star, Vector2(2, 2) if bright else Vector2.ONE), Color("#dfe4ff", .8 if bright else .38))
		if bright: brush.draw_rect(Rect2(star - Vector2(2, 0), Vector2(6, 2)), Color("#dfe4ff", .16))
	# A floor of large faint tiles under the whole colony.
	var step := 74.0 * scale_factor
	for i: int in range(-9, 10):
		brush.draw_line(offset + Vector2(i - 9, (i + 9) * .5) * step, offset + Vector2(i + 9, (i - 9) * .5) * step, Color("#aab4ff", .055), 1)
		brush.draw_line(offset + Vector2(i - 9, (-i - 9) * .5) * step, offset + Vector2(i + 9, (-i + 9) * .5) * step, Color("#aab4ff", .055), 1)

func _glow(at: Vector2, radius: float, color: Color, strength: float) -> void:
	if not low_effects: Art.glow(self, at, radius, color, strength)

func _walkway(brush: RefCounted, a: Vector2, b: Vector2) -> void:
	brush.draw_line(a + Vector2(0, 5), b + Vector2(0, 5), Color("#15172f"), 10)
	brush.draw_line(a, b, Color("#6a659c"), 12)
	brush.draw_line(a, b, Color("#3a3d63"), 10)
	brush.draw_dashed_line(a, b, Color("#8d88bd"), 1, 6)

## The physical map sign has a distinct caption; the atlas identity,
## accessible name, picker, routes and click target remain unchanged.
func district_caption(d: Dictionary) -> String:
	return d.n + " " + ("NEXUS" if d.id == "nexus" else d.short)

func _name(d: Dictionary) -> void:
	var at := point(d.at)
	var s := half_width(d)
	var color := Color(d.color)
	var name: String = district_caption(d)
	# A small map has less room between a name and the next building.
	var small := scale_factor < .75
	var letters := 11 if small else 12
	var width := get_theme_default_font().get_string_size(name, HORIZONTAL_ALIGNMENT_LEFT, -1, letters).x
	var place := (at + Vector2(-width / 2, s * .8 + (0.0 if small else 4.0))).round()
	var tag := StyleBoxFlat.new()
	tag.bg_color = Color("#101328")
	tag.border_color = Color("#fff2b9") if selected == d.id else color.darkened(.45)
	tag.set_border_width_all(1)
	tag.set_corner_radius_all(4)
	var margin := 4 if small else 7
	tags[d.id] = Rect2(place - Vector2(margin, 0), Vector2(ceilf(width) + margin * 2, letters + 6 if small else 19))
	draw_style_box(tag, tags[d.id])
	PaintedText.paint(self, text_marks, place + Vector2(0, letters + (1 if small else 2)), name, letters, color)

func _train(brush: RefCounted, at: Vector2) -> void:
	brush.draw_rect(Rect2(at + Vector2(-15, -9), Vector2(30, 11)), Color("#2b2740"))
	brush.draw_rect(Rect2(at + Vector2(-14, -10), Vector2(28, 9)), Color("#fff6ad"))
	for x: int in 4: brush.draw_rect(Rect2(at + Vector2(-11 + x * 6, -8), Vector2(4, 3)), Color("#40507c"))
	brush.draw_rect(Rect2(at + Vector2(-14, -3), Vector2(28, 1)), Color("#d8794f"))

## The district whose plate, building or name is at this place, or none.
func district_at(place: Vector2) -> String:
	var closest := ""
	var distance := INF
	for d: Dictionary in atlas.data.districts:
		var at := point(d.at)
		var s := half_width(d)
		var plate := PackedVector2Array([at - Vector2(s, 0), at - Vector2(0, s / 2), at + Vector2(s, 0), at + Vector2(s, s * .24), at + Vector2(0, s * .8), at + Vector2(-s, s * .24)])
		var body := at - Vector2(0, s * .4)
		var hit: bool = tags.get(d.id, Rect2()).has_point(place) or Geometry2D.is_point_in_polygon(place, plate) or place.distance_to(body) < s * .8
		if hit and place.distance_to(at) < distance:
			distance = place.distance_to(at)
			closest = d.id
	return closest

func _gui_input(event: InputEvent) -> void:
	if atlas == null or not event is InputEventMouseButton or not event.pressed or event.button_index != MOUSE_BUTTON_LEFT:
		return
	var closest := district_at(event.position)
	if not closest.is_empty():
		district_selected.emit(closest)
		accept_event()
