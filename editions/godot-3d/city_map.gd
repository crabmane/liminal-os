extends Control
## Read-only schematic of the registered plaza. Not a route planner or
## operational monitoring display; no agents, tasks, network or storage.
var buildings: Array = []
var visitor_position := Vector3.ZERO
var visitor_forward := Vector3.FORWARD
var visitor_in_city := false
const LEFT := -18.0
const RIGHT := 18.0
const NEAR_Z := 47.0
const FAR_Z := 87.0

func _ready() -> void:
	custom_minimum_size = Vector2(400,104)
	mouse_filter = Control.MOUSE_FILTER_IGNORE

func observe(registry: Dictionary, position: Vector3, forward: Vector3, inside: bool) -> void:
	buildings = registry.get("buildings",[]).filter(func(b): return b.district == "central").duplicate(true)
	visitor_position = position
	visitor_forward = forward
	visitor_in_city = inside
	queue_redraw()

func map_point(x: float, z: float) -> Vector2:
	# Positive X is right; positive Z is down. World coordinates, not compass.
	return Vector2(14.0+(x-LEFT)/(RIGHT-LEFT)*(size.x-28.0),14.0+(z-NEAR_Z)/(FAR_Z-NEAR_Z)*(size.y-28.0))

func _draw() -> void:
	var axis := Rect2(map_point(LEFT,NEAR_Z),map_point(RIGHT,FAR_Z)-map_point(LEFT,NEAR_Z))
	draw_rect(axis,Color("#27343b"))
	draw_rect(axis,Color("#cbd5ca"),false)
	var road := Rect2(map_point(-2.75,NEAR_Z),map_point(2.75,FAR_Z)-map_point(-2.75,NEAR_Z))
	draw_rect(road,Color("#45545a"))
	var font := ThemeDB.fallback_font
	draw_string(font,map_point(-17,NEAR_Z)+Vector2(0,12),"Mall passage ↑",HORIZONTAL_ALIGNMENT_LEFT,-1,11,Color("#f3f1d8"))
	for building in buildings:
		var p := map_point(float(building.x),float(building.z))
		draw_rect(Rect2(p-Vector2(4,4),Vector2(8,8)),Color("#a5c3bb"))
		draw_string(font,p+Vector2(8,4),str(building.service).capitalize(),HORIZONTAL_ALIGNMENT_LEFT,-1,11,Color("#edf3ee"))
	if visitor_in_city:
		var p := map_point(visitor_position.x,visitor_position.z)
		var end := map_point(visitor_position.x+visitor_forward.x*2.6,visitor_position.z+visitor_forward.z*2.6)
		var direction := (end-p).normalized()
		draw_circle(p,5,Color("#ffdf91"))
		draw_line(p,p+direction*13,Color("#ffdf91"),2.5,true)
		draw_line(p+direction*13,p+direction*7+direction.orthogonal()*4,Color("#ffdf91"),2,true)
		draw_line(p+direction*13,p+direction*7-direction.orthogonal()*4,Color("#ffdf91"),2,true)
