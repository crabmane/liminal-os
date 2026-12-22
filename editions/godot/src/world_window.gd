extends Control
## The picture of the world the person has travelled to, or of the train that takes them there.

const PaintedText = preload("res://src/painted_text.gd")
const Art = preload("res://src/world_art.gd")
const Brush = preload("res://src/brush.gd")
const Spoken = preload("res://src/spoken.gd")
## Each picture is laid out on a sheet of this size, which is enlarged evenly to fit the window.
const SHEET := Vector2(560, 400)

var view := "eternal-transit"
var moving := false
var low_effects := false
var second := 0
var outpost: Dictionary = {}
var model := Vector2.ONE
## The signs painted by the last draw, for the contrast check.
var text_marks: Array = []

func _ready() -> void:
	custom_minimum_size = Vector2(540,400)
	clip_contents = true

func _notification(what: int) -> void:
	Spoken.role(self, what, AccessibilityServer.ROLE_IMAGE)

## The picture in words: its sign and what is drawn, and for SOMNIA the rooms it lists.
func _tell(id: String) -> void:
	var more: String = Art.SEEN[id]
	if id == "somnia" and not outpost.get("rooms",[]).is_empty():
		more += " Rooms of the outpost: %s." % ", ".join(PackedStringArray(outpost.rooms.map(func(room: Dictionary) -> String: return str(room.title))))
	Spoken.tell(self,"Picture: " + str(Art.SIGNS[id][2]).replace("  //  ",", "),more)

func _draw() -> void:
	text_marks.clear()
	# A world without a picture of its own shows SOMNIA.
	var id := view if Art.SIGNS.has(view) else "somnia"
	_tell(id)
	var scale_factor := minf(size.x / SHEET.x,size.y / SHEET.y)
	model = Vector2.ONE * scale_factor
	var corner := (size - SHEET * scale_factor) / 2.0
	var whole := Rect2(Vector2.ZERO,size)
	var brush := Brush.new(self)
	var place: Array = Art.OPEN if id in ["somnia","crossroads"] else Art.ROOM
	var art := Art.new(brush,corner + place[0] * scale_factor,place[1] * scale_factor)
	art.shade(Vector2.ZERO,Vector2(size.x,0),size,Vector2(0,size.y),Color(Art.BEHIND[id][0]),Color(Art.BEHIND[id][1]))
	match id:
		"eternal-transit": art.eternal_transit(moving,second)
		"afterhours": art.afterhours()
		"dead-signal": art.dead_signal()
		"crossroads": art.crossroads(whole)
		"abyssal": art.abyssal()
		"poolnet": art.poolnet()
		_: art.somnia(low_effects,whole)
	var sign_board: Array = Art.SIGNS[id]
	_board(brush,corner,sign_board[0],Color(sign_board[5]),Color(sign_board[4]).darkened(.35))
	var rooms: Array = outpost.get("rooms",[]) if id == "somnia" else []
	if not rooms.is_empty():
		_board(brush,corner,Rect2(94,318,372,72),Color("#49436a"),Color("#7b739f"))
		for room: Dictionary in rooms: _board(brush,corner,_tile(room),Color("#555b74"),Color("#555b74"))
	brush.flush()
	draw_set_transform(Vector2.ZERO,0.0,model)
	_sign(corner / scale_factor + sign_board[1],sign_board[2],sign_board[3],Color(sign_board[4]))
	for room: Dictionary in rooms:
		var tile := _tile(room)
		_sign(corner / scale_factor + tile.position + Vector2(5,18),str(room.title),11,Color("#f1f8e9"),tile.size.x - 8)
	draw_set_transform(Vector2.ZERO)

## Where a room of the outpost stands in the list: three across and two down.
func _tile(room: Dictionary) -> Rect2:
	return Rect2(100 + 121 * int(room.x),324 + 32 * int(room.y),118,28)

func _board(brush: RefCounted, corner: Vector2, box: Rect2, fill: Color, rim: Color) -> void:
	var place := Rect2((corner + box.position * model).round(),(box.size * model).round())
	brush.draw_plate(place,fill,rim)

func _sign(at: Vector2, words: String, font_size: int, color: Color, width := -1.0) -> void:
	PaintedText.paint(self,text_marks,at,words,font_size,color,width,model)
