extends Control

var view := "eternal-transit"
var moving := false
var second := 0

func _ready() -> void:
	custom_minimum_size = Vector2(540,400)
	clip_contents = true

func _draw() -> void:
	var ground := Color("#242842") if view == "eternal-transit" else Color("#a886b0")
	draw_rect(Rect2(Vector2.ZERO,size),ground)
	var model := size / Vector2(560, 400)
	draw_set_transform(Vector2.ZERO, 0.0, model)
	if view == "eternal-transit":
		_station()
	else:
		_colony()
	draw_set_transform(Vector2.ZERO)

func _station() -> void:
	draw_rect(Rect2(68,48,424,222),Color("#30284a"))
	draw_rect(Rect2(82,67,396,170),Color("#161f3c"))
	for i: int in range(15):
		var offset := second * 7 if moving else 0
		var x := 87 + posmod(i*71-offset,377)
		var h := 14 + posmod(i*43,79)
		draw_rect(Rect2(x,231-h,9,h),Color("#373251"))
		draw_rect(Rect2(x+3,226-h,3,3),Color("#f5bb7f"))
	for x: int in [96, 219, 340, 461]:
		draw_rect(Rect2(x,57,9,201),Color("#5c496e"))
	draw_rect(Rect2(0,270,560,130),Color("#332a43"))
	for h: int in range(7):
		draw_line(Vector2(0,276+h*17),Vector2(560,276+h*17),Color("#665371"),1)
	for i: int in range(15):
		draw_line(Vector2(270+(i-7)*20,270),Vector2((i-1)*46,400),Color("#504362"),1)
	draw_rect(Rect2(189,284,182,29),Color("#161a30"))
	draw_string(get_theme_default_font(),Vector2(203,303),"ETERNAL TRANSIT  //  13",
		HORIZONTAL_ALIGNMENT_LEFT,-1,14,Color("#ffdca3"))
	if moving:
		draw_rect(Rect2(92+posmod(second*19,343),249,24,9),Color("#fdd191"))

func _colony() -> void:
	for i: int in range(38):
		var x := float(posmod(i*61,557))
		var y := float(42+posmod(i*29,312))
		draw_rect(Rect2(x,y,43,5),Color("#bda5cc"))
		draw_rect(Rect2(x+10,y-3,26,4),Color("#cbb3d7"))
	for at: Vector2 in [Vector2(140,178),Vector2(283,130),Vector2(424,206)]:
		var top := PackedVector2Array([at-Vector2(67,0),at-Vector2(0,34),at+Vector2(67,0),at+Vector2(0,34)])
		draw_colored_polygon(PackedVector2Array([top[0],top[3],top[2],at+Vector2(0,64)]),Color("#645b94"))
		draw_colored_polygon(top,Color("#8cc6aa"))
		draw_rect(Rect2(at-Vector2(16,26),Vector2(32,25)),Color("#e8d4ba"))
		draw_colored_polygon(PackedVector2Array([at-Vector2(21,26),at-Vector2(0,42),at+Vector2(21,-26)]),Color("#795d9c"))
		draw_rect(Rect2(at-Vector2(4,14),Vector2(8,9)),Color("#656689"))
	draw_string(get_theme_default_font(),Vector2(168,303),"SOMNIA  //  FIELD STATION",
		HORIZONTAL_ALIGNMENT_LEFT,-1,19,Color("#f5e9fa"))
