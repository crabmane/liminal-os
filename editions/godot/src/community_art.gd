extends "res://src/floor_art.gd"
## Original isometric art for a community room: a fixed kit of pieces, each drawn from one letter of
## the room's approved map. A map brings letters and one colour. It never brings a picture, a path
## or a script. Units are those of floor_art.gd: half tiles.

const Layout = preload("res://src/community_layout.gd")
const TALL := 1.9
const LOW := .35
const WOOD := Color("#c99a6a")

var rows: Array
var ground_color: Color
var wall_color: Color
var tint: Color
var _tall := {}
## The marks of doors that lead nowhere yet.
var shut := []

## The room's own colour is mixed into quiet ones, so that no map is glaring or black.
func dress(map: Array, accent: Color) -> void:
	rows = map
	tint = accent.lerp(Color("#9aa3d0"),.35)
	ground_color = accent.lerp(Color("#454a72"),.74)
	wall_color = accent.lerp(Color("#5a6396"),.72)
	_tall = {}
	for y: int in rows.size():
		for x: int in rows[y].length():
			if _may_be_tall(Vector2i(x,y)): _tall[Vector2i(x,y)] = true

func letter(q: Vector2i) -> String:
	return Layout.letter(rows,q)

func _square(q: Vector2i, inset: float, color: Color, z := 0.0) -> void:
	var a := q.x * 2.0
	var b := q.y * 2.0
	var r := 1.0 - inset
	quad(p(a - r,b - r,z),p(a + r,b - r,z),p(a + r,b + r,z),p(a - r,b + r,z),color)

## The floor under everything, with its rugs, still water, start and exit.
func cell(q: Vector2i) -> void:
	var kind := letter(q)
	if kind == "#": return
	var color := ground_color.lightened(.09) if (q.x + q.y) % 2 == 0 else ground_color
	var a := q.x * 2.0
	var b := q.y * 2.0
	_square(q,0,color)
	canvas.draw_polyline(PackedVector2Array([p(a - 1,b + 1),p(a - 1,b - 1),p(a + 1,b - 1)]),color.lightened(.14),1.0)
	canvas.draw_polyline(PackedVector2Array([p(a - 1,b + 1),p(a + 1,b + 1),p(a + 1,b - 1)]),color.darkened(.3),1.0)
	match kind:
		"R":
			# One rug, however many tiles it has: its border runs only round the outside.
			_square(q,0,tint.darkened(.3))
			_square(q,.55,tint.darkened(.05))
			_square(q,.75,tint.darkened(.3))
			_rim(q,"R",tint.lightened(.35))
		"W":
			_square(q,0,Color("#3b93a8"))
			for ripple: Array in [[-.4,-.1,.4],[.1,.35,.35]]: beam(p(a + ripple[0],b + ripple[1]),p(a + ripple[0] + ripple[2],b + ripple[1] - ripple[2]),Color(1,1,1,.45),.05)
			_rim(q,"W",wall_color.lightened(.4))
		"S": _square(q,.35,ground_color.lightened(.28))
		"E":
			_square(q,.08,Color("#ffe3a6"))
			_square(q,.28,Color("#c98f4a"))
			for i in 2: canvas.draw_polyline(PackedVector2Array([p(a - .35 + i * .4,b - .4),p(a + i * .4,b),p(a - .35 + i * .4,b + .4)]),Color("#fff6dc"),maxf(1.5,s * .07))

		"1","2","3","4":
			var closed: bool = kind in shut
			_square(q,.08,Color("#8b90ad") if closed else Color("#c9f1ff"))
			_square(q,.28,Color("#4b4f6c") if closed else Color("#2f7f9e"))
			# Two short bars where it is shut, else a step to go up.
			for i in 2:
				if closed: beam(p(a - .4,b - .3 + i * .6),p(a + .4,b - .3 + i * .6),Color("#a9aecb"),.1)
				else: canvas.draw_polyline(PackedVector2Array([p(a - .45 + i * .3,b + .45),p(a - .45 + i * .3,b - .45 + i * .3),p(a + .45,b - .45 + i * .3)]),Color("#eafaff"),maxf(1.5,s * .07))

## A line along the sides of a tile where the same kind of tile does not go on.
func _rim(q: Vector2i, kind: String, color: Color) -> void:
	var a := q.x * 2.0
	var b := q.y * 2.0
	for side: Array in [[Vector2i.LEFT,-1,-1,-1,1],[Vector2i.UP,-1,-1,1,-1],[Vector2i.RIGHT,1,-1,1,1],[Vector2i.DOWN,-1,1,1,1]]:
		if letter(q + side[0]) != kind: beam(p(a + side[1],b + side[2]),p(a + side[3],b + side[4]),color,.1)

## Light on a tile from the lamps on and around it. However many there are, the floor is not washed
## out, and the exit, which has to be found, keeps its own colours.
func lamplight(q: Vector2i) -> void:
	if letter(q) in ["#","E"] or Layout.DOORS.contains(letter(q)): return
	var light := 0.0
	for y in range(-1,2):
		for x in range(-1,2):
			if letter(q + Vector2i(x,y)) == "L": light += .3 if x == 0 or y == 0 else .16
	if light > 0.0: _square(q,0,Color("#ffd58a",minf(light,.36)))

## Tall walls stand at the back of the room, where they hide no place to stand. A wall in front of a
## low one stays low as well, or a thick wall would have towers.
func height(q: Vector2i) -> float:
	return TALL if _tall.has(q) else LOW

func _may_be_tall(q: Vector2i) -> bool:
	for back: Vector2i in [Vector2i(0,0),Vector2i(-1,-1),Vector2i(-1,0),Vector2i(0,-1),Vector2i(-2,-2),Vector2i(-2,-1),Vector2i(-1,-2)]:
		if letter(q + back) != "#": return false
	# Along the outer edge only the outside lies behind, and the wall may rise again after a gap.
	return q.x == 0 or q.y == 0 or (_tall.has(q + Vector2i(-1,-1)) and _tall.has(q + Vector2i.LEFT) and _tall.has(q + Vector2i.UP))

func piece(q: Vector2i) -> void:
	var a := q.x * 2.0
	var b := q.y * 2.0
	match letter(q):
		"#":
			var high := height(q)
			block(a - 1,b - 1,a + 1,b + 1,0,high,wall_color)
			if high == TALL:
				# A lit strip along the top of a tall wall, where it faces the room.
				if letter(q + Vector2i.DOWN) != "#": beam(p(a - 1,b + 1,high - .3),p(a + 1,b + 1,high - .3),tint.lightened(.35),.06)
				if letter(q + Vector2i.RIGHT) != "#": beam(p(a + 1,b + 1,high - .3),p(a + 1,b - 1,high - .3),tint.lightened(.1),.06)
		"T":
			for leg: Array in [[-.6,-.6],[.45,-.6],[-.6,.45],[.45,.45]]: block(a + leg[0],b + leg[1],a + leg[0] + .15,b + leg[1] + .15,0,.55,WOOD.darkened(.45))
			block(a - .75,b - .75,a + .75,b + .75,.55,.68,WOOD)
			block(a - .3,b - .2,a + .15,b + .15,.68,.76,Color("#fff0d8"))
			canvas.draw_circle(p(a + .4,b - .35,.78),maxf(1.5,s * .08),tint.lightened(.3))
		"B": prop(q.x,q.y,"bench")
		"L":
			block(a - .3,b - .3,a + .3,b + .3,0,.12,Color("#4a4f7c"))
			beam(p(a,b,.12),p(a,b,1.35),Color("#8f9ad0"),.08)
			canvas.draw_circle(p(a,b,1.6),s * .5,Color("#ffd58a",.28))
			canvas.draw_colored_polygon(PackedVector2Array([p(a,b,1.95) + Vector2(-s * .1,0),p(a,b,1.95) + Vector2(s * .1,0),p(a,b,1.35) + Vector2(s * .26,0),p(a,b,1.35) + Vector2(-s * .26,0)]),Color("#ffe3a6"))
		"P": prop(q.x,q.y,"fern")
		"K":
			block(a - .85,b - .5,a + .85,b + .4,0,1.4,WOOD.darkened(.3))
			for row in 3:
				var z := .1 + row * .43
				quad(p(a - .75,b + .41,z + .36),p(a + .75,b + .41,z + .36),p(a + .75,b + .41,z),p(a - .75,b + .41,z),WOOD.darkened(.72))
				for i in 6:
					var left := a - .7 + i * .24
					var tall := .24 + .04 * ((i * 2 + row) % 3)
					quad(p(left,b + .42,z + tall),p(left + .18,b + .42,z + tall),p(left + .18,b + .42,z),p(left,b + .42,z),[AMBER,ROSE,CYAN,LILAC,Color("#e8dcc0")][(i + row * 2) % 5].darkened(.15))
		"C": prop(q.x,q.y,"parcels")
		"1","2","3","4": _doorway(q,letter(q) in shut)
		"a","b","c","d","e","f":
			for x: float in [-.55,.45]: block(a + x,b - .05,a + x + .1,b + .05,0,.55,Color("#4a4f7c"))
			block(a - .7,b - .08,a + .7,b + .08,.5,1.25,WOOD.darkened(.35))
			quad(p(a - .58,b + .09,1.16),p(a + .58,b + .09,1.16),p(a + .58,b + .09,.6),p(a - .58,b + .09,.6),Color("#f3ead2"))
			for i in 3: beam(p(a - .42,b + .1,1.04 - i * .15),p(a + [.42,.3,.1][i],b + .1,1.04 - i * .15),Color("#5d5873"),.05)

## The thickness of the floor along its near edges, where the map ends.
func skirt(q: Vector2i) -> void:
	var a := q.x * 2.0
	var b := q.y * 2.0
	var color := wall_color if letter(q) == "#" else ground_color
	if q.y == rows.size() - 1: quad(p(a - 1,b + 1),p(a + 1,b + 1),p(a + 1,b + 1,-.5),p(a - 1,b + 1,-.5),color.darkened(.45))
	if q.x == rows[q.y].length() - 1: quad(p(a + 1,b + 1),p(a + 1,b - 1),p(a + 1,b - 1,-.5),p(a + 1,b + 1,-.5),color.darkened(.62))

## A door stands in the tall wall behind its tile, or in the opening when its tile is a gap in that
## wall. Where there is no tall wall, the mat on the floor is the way.
func _doorway(q: Vector2i, closed: bool) -> void:
	var a := q.x * 2.0
	var b := q.y * 2.0
	var frame := Color("#8b90ad") if closed else Color("#c9f1ff")
	var leaf := Color("#3c4060") if closed else Color("#2f7f9e")
	if q.x > 0 and (_opening(q,Vector2i.LEFT) if q.y == 0 else _tall.has(q + Vector2i.UP)):
		quad(p(a - .7,b - 1,1.5),p(a + .7,b - 1,1.5),p(a + .7,b - 1),p(a - .7,b - 1),frame)
		quad(p(a - .55,b - 1,1.36),p(a + .55,b - 1,1.36),p(a + .55,b - 1),p(a - .55,b - 1),leaf)
		canvas.draw_circle(p(a + .35,b - 1,.65),maxf(1.5,s * .06),AMBER)
	elif _opening(q,Vector2i.UP) if q.x == 0 else _tall.has(q + Vector2i.LEFT):
		quad(p(a - 1,b + .7,1.5),p(a - 1,b - .7,1.5),p(a - 1,b - .7),p(a - 1,b + .7),frame.darkened(.12))
		quad(p(a - 1,b + .55,1.36),p(a - 1,b - .55,1.36),p(a - 1,b - .55),p(a - 1,b + .55),leaf.darkened(.12))
		canvas.draw_circle(p(a - 1,b + .35,.65),maxf(1.5,s * .06),AMBER)

## Whether a gap in a back wall, which may hold several doors, begins at a tall wall.
func _opening(q: Vector2i, along: Vector2i) -> bool:
	while Layout.DOORS.contains(letter(q)): q += along
	return _tall.has(q)
