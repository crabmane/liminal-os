extends Control

var view := "eternal-transit"
var moving := false
var low_effects := false
var second := 0
var outpost: Dictionary = {}

func _ready() -> void:
	custom_minimum_size = Vector2(540,400)
	clip_contents = true

func _draw() -> void:
	var ground := Color("#242842") if view == "eternal-transit" else (Color("#171d31") if view == "afterhours" else Color("#a886b0"))
	draw_rect(Rect2(Vector2.ZERO,size),ground)
	var model := size / Vector2(560, 400)
	draw_set_transform(Vector2.ZERO, 0.0, model)
	if view == "eternal-transit":
		_station()
	elif view == "afterhours":
		_afterhours()
	elif view == "dead-signal":
		_network_room()
	elif view == "crossroads":
		_crossroads()
	elif view == "abyssal":
		_abyssal()
	elif view == "poolnet":
		_poolnet()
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
	for i: int in range(0 if low_effects else 38):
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

	if not outpost.is_empty():
		draw_rect(Rect2(134,315,292,70),Color("#49436a"))
		for room: Dictionary in outpost.get("rooms",[]):
			var x := 146 + 91*int(room.x)
			var y := 321 + 31*int(room.y)
			draw_rect(Rect2(x,y,82,26),Color("#6e758c"))
			draw_string(get_theme_default_font(),Vector2(x+4,y+17),str(room.title).substr(0,13),HORIZONTAL_ALIGNMENT_LEFT,74,11,Color("#f1f8e9"))

func _afterhours() -> void:
	draw_rect(Rect2(54,39,452,230),Color("#282840"))
	draw_rect(Rect2(70,54,420,189),Color("#151d37"))
	for i: int in range(25):
		var x := 74 + posmod(i*37,403)
		var h := 20 + posmod(i*43,115)
		draw_rect(Rect2(x,240-h,12,h),Color("#303650"))
		for window: int in range(2, int(h/8)):
			draw_rect(Rect2(x+4,237-window*8,4,2),Color("#e0ad8a"))
	for i: int in range(52):
		var x := 72 + posmod(i*53,416)
		var y := 58 + posmod(i*i*37,174)
		draw_line(Vector2(x,y),Vector2(x-4,y+9),Color("#58638280"),1)
	for x: int in [72,172,278,384,486]:
		draw_rect(Rect2(x,51,4,196),Color("#685a73"))
	draw_rect(Rect2(0,250,560,150),Color("#332d43"))
	for x: int in [55,176,299,422]:
		draw_rect(Rect2(x,273,87,12),Color("#826f84"))
		draw_rect(Rect2(x+5,285,78,32),Color("#4a415d"))
		draw_rect(Rect2(x+20,252,19,19),Color("#171b2b"))
		draw_rect(Rect2(x+23,255,13,11),Color("#a0c0a3"))
		draw_rect(Rect2(x+57,278,15,2),Color("#eecbad"))
	draw_rect(Rect2(105,331,350,36),Color("#1f2233"))
	draw_string(get_theme_default_font(),Vector2(127,355),"AFTERHOURS  //  OPERATIONS FLOOR",
		HORIZONTAL_ALIGNMENT_LEFT,-1,19,Color("#f4c09c"))

func _network_room() -> void:
	draw_rect(Rect2(0,0,560,400),Color("#101e27"))
	draw_rect(Rect2(68,56,423,232),Color("#172d32"))
	for i: int in range(4):
		var x := 89 + i*98
		draw_rect(Rect2(x,66,87,224),Color("#293948"))
		for shelf: int in range(7):
			var y := 82 + shelf*26
			draw_rect(Rect2(x+7,y,73,16),Color("#111f28"))
			draw_rect(Rect2(x+10+(shelf%3)*6,y+6,4,4),Color("#9ee3b5"))
			draw_rect(Rect2(x+57,y+6,11,2),Color("#456472"))
	draw_rect(Rect2(183,210,199,117),Color("#426169"))
	draw_rect(Rect2(196,220,173,80),Color("#0c2229"))
	for row: int in range(6):
		draw_rect(Rect2(213,231+row*9,38+(row*17)%92,2),Color("#78caa3"))
	draw_rect(Rect2(145,342,272,34),Color("#15252e"))
	draw_string(get_theme_default_font(),Vector2(163,365),"DEAD SIGNAL  //  LOCAL REVIEW",
		HORIZONTAL_ALIGNMENT_LEFT,-1,18,Color("#a4e3bc"))

func _crossroads() -> void:
	draw_rect(Rect2(0,0,560,400),Color("#241a38"))
	draw_circle(Vector2(381,108),38,Color("#f1ad88"))
	draw_rect(Rect2(0,224,560,176),Color("#493043"))
	for i: int in range(29):
		var x := i * 21
		var h := 11 + posmod(i*43,53)
		draw_rect(Rect2(x,224-h,25,h),Color("#513454"))
	for i: int in range(8):
		draw_line(Vector2(0,249+i*i*3),Vector2(560,249+i*i*3),Color("#543649"),1)
	draw_colored_polygon(PackedVector2Array([Vector2(78,229),Vector2(115,149),Vector2(259,149),Vector2(288,229)]),Color("#735069"))
	draw_rect(Rect2(94,221,173,74),Color("#8b5f6e"))
	draw_rect(Rect2(111,237,37,28),Color("#f5bd88"))
	draw_rect(Rect2(161,233,37,62),Color("#332442"))
	draw_rect(Rect2(212,237,36,28),Color("#f5bd88"))
	draw_rect(Rect2(352,167,98,126),Color("#8e5172"))
	draw_rect(Rect2(365,180,72,112),Color("#4b325b"))
	for i: int in range(16):
		var x := 371 + posmod(i*37,61)
		var y := 187 + posmod(i*47,100)
		draw_rect(Rect2(x,y,3,3),Color("#bc84b7"))
	draw_rect(Rect2(112,330,340,41),Color("#301f34"))
	draw_string(get_theme_default_font(),Vector2(137,355),"CROSSROADS  //  STORY DEPOT",HORIZONTAL_ALIGNMENT_LEFT,-1,19,Color("#f5c68e"))

func _abyssal() -> void:
	draw_rect(Rect2(0,0,560,400),Color("#102c43"))
	for i: int in range(24):
		var x := posmod(i*137,560)
		var y := 22 + posmod(i*67,277)
		draw_rect(Rect2(x,y,3,3),Color("#2f7181"))
	draw_rect(Rect2(68,91,424,228),Color("#315c6a"))
	draw_rect(Rect2(81,105,398,200),Color("#102d48"))
	for x: int in [92,218,344,469]: draw_rect(Rect2(x,100,6,214),Color("#518996"))
	for x: int in [115,244,368]:
		draw_rect(Rect2(x,196,86,73),Color("#287383"))
		draw_rect(Rect2(x+10,206,66,35),Color("#0d394a"))
		draw_rect(Rect2(x+19,214,47,3),Color("#80e8db"))
		draw_rect(Rect2(x+19,223,26,3),Color("#4b98a3"))
	draw_rect(Rect2(113,334,334,39),Color("#142638"))
	draw_string(get_theme_default_font(),Vector2(137,360),"ABYSSAL  //  EVIDENCE ARCHIVE",HORIZONTAL_ALIGNMENT_LEFT,-1,19,Color("#9deded"))

func _poolnet() -> void:
	draw_rect(Rect2(0,0,560,400),Color("#b6dcd0"))
	draw_rect(Rect2(0,104,560,296),Color("#e3eddf"))
	for x: int in range(0,560,28):
		draw_line(Vector2(x,104),Vector2(x,400),Color("#b8cec7"),1)
	for y: int in range(112,400,20):
		draw_line(Vector2(0,y),Vector2(560,y),Color("#b8cec7"),1)
	for x: int in [87,207,327,447]:
		draw_rect(Rect2(x,47,29,171),Color("#dfece5"))
		draw_rect(Rect2(x+24,47,5,171),Color("#a9cbc3"))
	draw_colored_polygon(PackedVector2Array([Vector2(142,193),Vector2(417,193),Vector2(513,328),Vector2(42,328)]),Color("#7bb9b3"))
	draw_colored_polygon(PackedVector2Array([Vector2(157,209),Vector2(407,209),Vector2(488,315),Vector2(72,315)]),Color("#348f9a"))
	for i: int in range(37):
		var y := 217 + posmod(i*33,87)
		var x := 156 + posmod(i*127,249)
		draw_rect(Rect2(x,y,11+posmod(i*23,27),2),Color("#73caba"))
	draw_rect(Rect2(123,341,310,37),Color("#2f656b"))
	draw_string(get_theme_default_font(),Vector2(149,365),"POOLNET  //  FOCUS SANCTUARY",HORIZONTAL_ALIGNMENT_LEFT,-1,18,Color("#d7f9ef"))
