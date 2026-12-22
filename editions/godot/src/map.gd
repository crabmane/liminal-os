extends Control

const PaintedText = preload("res://src/painted_text.gd")
const Art = preload("res://src/colony_art.gd")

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
var _light: GradientTexture2D

func _ready() -> void:
	custom_minimum_size = Vector2(540, 400)
	mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	clip_contents = true

func point(at: Array) -> Vector2:
	return (offset + Vector2(float(at[0]), float(at[1])) * scale_factor).round()

func half_width(d: Dictionary) -> float:
	return maxf(float(d.r) * 10.6 * scale_factor, 22.0)

func _draw() -> void:
	text_marks.clear()
	if atlas == null:
		return
	scale_factor = minf(size.x / 846.0, size.y / 622.0)
	# The colony reaches further to the left than to the right.
	offset = size / 2.0 + Vector2(27, 4) * scale_factor
	_sky()
	if layers["Service deck"]:
		for bridge: Array in atlas.data.bridges:
			draw_dashed_line(point(atlas.districts[bridge[0]].at) + Vector2(0, 19),
				point(atlas.districts[bridge[1]].at) + Vector2(0, 19), Color("#59b39d"), 2, 6)
	if layers.Walkways:
		for bridge: Array in atlas.data.bridges: _walkway(point(atlas.districts[bridge[0]].at), point(atlas.districts[bridge[1]].at))
	if layers.Transit:
		for line: Dictionary in atlas.data.services:
			for i: int in range(line.stops.size() if line.loop else line.stops.size() - 1):
				var a := point(atlas.districts[line.stops[i]].at) + Vector2(0, 8)
				var b := point(atlas.districts[line.stops[(i + 1) % line.stops.size()]].at) + Vector2(0, 8)
				draw_line(a, b, Color(Color(line.color).darkened(.6), .8), 4)
				draw_dashed_line(a, b, Color(line.color), 2, 7)
	if layers["Hidden rooms"]:
		for door: Dictionary in atlas.data.hidden:
			var at := point(door.at)
			_glow(at, 26, Color(door.color), .5)
			draw_rect(Rect2(at - Vector2(6, 11), Vector2(12, 19)), Color(door.color).darkened(.55))
			draw_rect(Rect2(at - Vector2(4, 9), Vector2(8, 17)), Color(door.color))
			draw_rect(Rect2(at + Vector2(1, -1), Vector2(2, 2)), Color("#2a2140"))
	for gate: Dictionary in atlas.data.gates:
		var at := point(gate.at)
		draw_dashed_line(point(atlas.districts[gate.from].at), at, Color("#c484bd"), 2, 5)
		draw_colored_polygon(PackedVector2Array([at - Vector2(11, 0), at - Vector2(0, 6), at + Vector2(11, 0), at + Vector2(0, 6)]), Color("#2c2148"))
		draw_polyline(PackedVector2Array([at - Vector2(11, 0), at - Vector2(0, 6), at + Vector2(11, 0), at + Vector2(0, 6), at - Vector2(11, 0)]), Color("#ffd4ed"), 1.5)
		draw_line(at - Vector2(4, 0), at + Vector2(4, 0), Color("#ffd4ed"), 2)
		draw_line(at - Vector2(0, 3), at + Vector2(0, 3), Color("#ffd4ed"), 2)
	# From the back to the front, so that a tall building stands before what is behind it.
	var rows: Array = atlas.data.districts.duplicate()
	rows.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a.at[1] < b.at[1])
	for d: Dictionary in rows:
		var at := point(d.at)
		var s := half_width(d)
		var color := Color(d.color)
		var chosen: bool = selected == d.id
		_glow(at + Vector2(0, s * .2), s * (2.1 if chosen else 1.6), Color("#fff2b9") if chosen else color, .5 if chosen else .3)
		var art := Art.new(self, at, s)
		if chosen:
			var ring := s * 1.17
			draw_polyline(PackedVector2Array([at - Vector2(ring, 0), at - Vector2(0, ring / 2), at + Vector2(ring, 0), at + Vector2(0, ring / 2), at - Vector2(ring, 0)]), Color("#fff2b9"), 2)
		art.plate(Color(d.ground), Color("#fff2b9") if chosen else color)
		art.building(d.id, color)
	for d: Dictionary in rows: _name(d)
	if atlas.districts.has(train): _train(point(atlas.districts[train].at) + Vector2(0, half_width(atlas.districts[train]) * .5))
	draw_rect(Rect2(Vector2.ONE, size - Vector2(2, 2)), Color("#30345f"), false, 2)

func _sky() -> void:
	var high: Color = {"Night":Color("#0b0d22"), "Dawn":Color("#2b2145"), "Day":Color("#2d4569"), "Dusk":Color("#1d1638")}[phase]
	var low: Color = {"Night":Color("#24224a"), "Dawn":Color("#7a4a63"), "Day":Color("#5d7d98"), "Dusk":Color("#5a2f58")}[phase]
	draw_polygon(PackedVector2Array([Vector2.ZERO, Vector2(size.x, 0), size, Vector2(0, size.y)]), PackedColorArray([high, high, low, low]))
	if low_effects: return
	_glow(size * Vector2(.2, .3), size.x * .42, Color("#6b4fc0"), .2)
	_glow(size * Vector2(.84, .62), size.x * .4, Color("#2f8fa8"), .17)
	_glow(size * Vector2(.55, .02), size.x * .34, Color("#d268b0"), .13)
	for i: int in 150:
		var x := float(posmod(i * 131 + 45, 891)) / 891.0
		var y := float(posmod(i * i * 47 + 13, 607)) / 607.0
		var bright := i % 11 == 0
		var star := (Vector2(x, y) * size).round()
		draw_rect(Rect2(star, Vector2(2, 2) if bright else Vector2.ONE), Color("#dfe4ff", .8 if bright else .38))
		if bright: draw_rect(Rect2(star - Vector2(2, 0), Vector2(6, 2)), Color("#dfe4ff", .16))
	# A floor of large faint tiles under the whole colony.
	var step := 74.0 * scale_factor
	for i: int in range(-9, 10):
		draw_line(offset + Vector2(i - 9, (i + 9) * .5) * step, offset + Vector2(i + 9, (i - 9) * .5) * step, Color("#aab4ff", .055), 1)
		draw_line(offset + Vector2(i - 9, (-i - 9) * .5) * step, offset + Vector2(i + 9, (-i + 9) * .5) * step, Color("#aab4ff", .055), 1)

## A soft round light, flattened like everything that lies on the floor.
func _glow(at: Vector2, radius: float, color: Color, strength: float) -> void:
	if low_effects: return
	if _light == null:
		var fade := Gradient.new()
		fade.set_color(0, Color.WHITE)
		fade.set_color(1, Color(1, 1, 1, 0))
		_light = GradientTexture2D.new()
		_light.gradient = fade
		_light.fill = GradientTexture2D.FILL_RADIAL
		_light.fill_from = Vector2(.5, .5)
		_light.fill_to = Vector2(1, .5)
		_light.width = 128
		_light.height = 128
	draw_texture_rect(_light, Rect2(at - Vector2(radius, radius * .6), Vector2(radius * 2, radius * 1.2)), false, Color(color, strength))

func _walkway(a: Vector2, b: Vector2) -> void:
	draw_line(a + Vector2(0, 5), b + Vector2(0, 5), Color("#15172f"), 10)
	draw_line(a, b, Color("#6a659c"), 12)
	draw_line(a, b, Color("#3a3d63"), 10)
	draw_dashed_line(a, b, Color("#8d88bd"), 1, 6)

func _name(d: Dictionary) -> void:
	var at := point(d.at)
	var s := half_width(d)
	var color := Color(d.color)
	var name: String = d.n + " " + d.short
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
	draw_style_box(tag, Rect2(place - Vector2(7, 0), Vector2(ceilf(width) + 14, letters + 6 if small else 19)))
	PaintedText.paint(self, text_marks, place + Vector2(0, letters + (1 if small else 2)), name, letters, color)

func _train(at: Vector2) -> void:
	draw_rect(Rect2(at + Vector2(-15, -9), Vector2(30, 11)), Color("#2b2740"))
	draw_rect(Rect2(at + Vector2(-14, -10), Vector2(28, 9)), Color("#fff6ad"))
	for x: int in 4: draw_rect(Rect2(at + Vector2(-11 + x * 6, -8), Vector2(4, 3)), Color("#40507c"))
	draw_rect(Rect2(at + Vector2(-14, -3), Vector2(28, 1)), Color("#d8794f"))

func _gui_input(event: InputEvent) -> void:
	if atlas == null or not event is InputEventMouseButton or not event.pressed or event.button_index != MOUSE_BUTTON_LEFT:
		return
	var closest := ""
	var distance := INF
	for d: Dictionary in atlas.data.districts:
		# The plate and the building on it, which rises above the plate's middle.
		var delta: float = event.position.distance_to(point(d.at) - Vector2(0, half_width(d) * .25))
		if delta < minf(distance, half_width(d)):
			distance = delta
			closest = d.id
	if not closest.is_empty():
		district_selected.emit(closest)
		accept_event()
