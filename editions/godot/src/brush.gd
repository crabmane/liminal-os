extends RefCounted
## Collects solid shapes and hands them to the canvas as one list of triangles, in the order they
## were painted. A canvas sends each shape it was given again with every frame, even when nothing
## has changed, so a picture of many hundred shapes is far cheaper as one.
##
## The names and arguments are those of CanvasItem. Polygons must be convex.

var _canvas: Control
var _points := PackedVector2Array()
var _colors := PackedColorArray()
var _order := PackedInt32Array()
## One pixel of the window, measured on the canvas. In a window smaller than the project's own size
## it is more than one, and a thinner line would fall between the pixels and be gone.
var _pixel := 1.0

func _init(canvas: Control) -> void:
	_canvas = canvas
	if canvas != null and canvas.is_inside_tree():
		_pixel = 1.0 / maxf(.01, (canvas.get_viewport_transform() * canvas.get_global_transform()).get_scale().x)

## Put everything painted so far on the canvas. Whatever the canvas draws next lies over it.
func flush() -> void:
	if _points.is_empty(): return
	RenderingServer.canvas_item_add_triangle_array(_canvas.get_canvas_item(), _order, _points, _colors)
	_points = PackedVector2Array()
	_colors = PackedColorArray()
	_order = PackedInt32Array()

func draw_polygon(points: PackedVector2Array, colors: PackedColorArray) -> void:
	var first := _points.size()
	_points.append_array(points)
	_colors.append_array(colors)
	for i: int in range(2, points.size()):
		_order.append(first)
		_order.append(first + i - 1)
		_order.append(first + i)

func draw_colored_polygon(points: PackedVector2Array, color: Color) -> void:
	var colors := PackedColorArray()
	colors.resize(points.size())
	colors.fill(color)
	draw_polygon(points, colors)

func draw_rect(rect: Rect2, color: Color) -> void:
	draw_colored_polygon(PackedVector2Array([rect.position, Vector2(rect.end.x, rect.position.y), rect.end, Vector2(rect.position.x, rect.end.y)]), color)

## A filled plate with a rim just inside its edge.
func draw_plate(rect: Rect2, fill: Color, rim: Color) -> void:
	draw_rect(rect, rim)
	draw_rect(rect.grow(-maxf(1.0, _pixel)), fill)

func draw_circle(centre: Vector2, radius: float, color: Color) -> void:
	var ring := PackedVector2Array()
	for i in 20: ring.append(centre + Vector2.from_angle(TAU * i / 20.0) * radius)
	draw_colored_polygon(ring, color)

func draw_line(from: Vector2, to: Vector2, color: Color, width: float) -> void:
	var side := (to - from).normalized().orthogonal() * maxf(width, _pixel) * .5
	draw_colored_polygon(PackedVector2Array([from + side, to + side, to - side, from - side]), color)

func draw_polyline(points: PackedVector2Array, color: Color, width: float) -> void:
	for i: int in range(1, points.size()):
		# A little longer at each end, so that the corners close.
		var along := (points[i] - points[i - 1]).normalized() * width * .35
		draw_line(points[i - 1] - along, points[i] + along, color, width)

func draw_dashed_line(from: Vector2, to: Vector2, color: Color, width: float, dash: float) -> void:
	var length := from.distance_to(to)
	var way := (to - from).normalized()
	var at := 0.0
	while at < length:
		draw_line(from + way * at, from + way * minf(at + dash, length), color, width)
		at += dash * 2.0
