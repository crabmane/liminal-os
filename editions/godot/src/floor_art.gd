extends "res://src/colony_art.gd"
## Original isometric art for the walkable mall floor: what stands on each tile that cannot be
## walked on, the shell around them and the walker. Painted by code, through one brush; only the
## walker moves.
##
## Here x and y count half tiles, so the middle of tile (3, 4) is x 6, y 8 and its edges are one
## away on each side; s is half the width of a tile on the canvas.

const WALL := Color("#4a5280")
const RIM := Color("#8f9ad0")
const ROSE := Color("#f08cc8")
const CYAN := Color("#7fe6f2")
const LILAC := Color("#b79cff")
const AMBER := Color("#ffc070")

## Every tile that cannot be walked on, and what stands there. The fountain fills four.
const PROPS := [
	[1,1,"shop wall"],[2,1,"shop wall"],[3,1,"shop wall"],[4,1,"shop wall"],[1,2,"shop wall"],[1,3,"shop wall"],
	[2,2,"clothes"],[4,2,"goods"],[2,3,"till"],
	[7,1,"arcade wall"],[8,1,"arcade wall"],[9,1,"arcade wall"],[10,1,"arcade wall"],[9,2,"cabinet"],[10,2,"cabinet"],[10,3,"cabinet"],
	[5,0,"files"],[6,0,"files"],[6,1,"files"],[11,2,"ticket gate"],[11,5,"lift"],[11,6,"timetable"],
	[0,6,"fern"],[0,7,"fern"],[2,6,"bench"],[3,6,"bench"],[4,6,"blossom"],[7,7,"blossom"],[6,7,"fountain"],
	[1,8,"fern"],[1,9,"fern"],[2,10,"fern"],[3,8,"escalator"],[3,9,"escalator"],
	[9,7,"desk"],[10,7,"parcels"],[10,8,"parcels"],
	[7,10,"home"],[8,10,"bench"],[9,10,"home"],[10,10,"fern"],[11,10,"home"],[10,11,"home"],
]
const FOUNTAIN := [Vector2i(5,6),Vector2i(6,6),Vector2i(5,7),Vector2i(6,7)]
## Where the signs hang: on the walls and beside the floor, so that none covers the middle of a tile
## one can walk on or hides whoever stands there.
const SIGNS := {"arcade":Vector2(8.5,-.75),"archive":Vector2(5.5,-.75),"garden":Vector2(-2,6.5),"shop":Vector2(-1.5,-.75),"atrium":Vector2(6.25,13.25),"residence":Vector2(9.5,13.25),"passage":Vector2(12.75,9.25),"transit":Vector2(12.5,3.5),"outbox":Vector2(12.75,12)}
## Two signs find no room by the things they name. A line leads from each to this place.
static var LEADS := {"atrium":Vector2(3.1,9.6),"outbox":Vector2(10.42,8.12)}
## Doorways in the low front edges: along the lower left at these x, along the lower right at these y.
const DOORS_LEFT := [1,8]
const DOORS_RIGHT := [8]
static var LIGHTS := [[5.5,6.5,4.6,"#ffcf9e"],[2.6,2.8,2.6,"#f08cc8"],[9,2.6,2.8,"#8f7bff"],[9.4,7.8,2.3,"#7fe6f2"],[11,4.4,2.4,"#8fb8ff"],[11,8,2.2,"#ffc070"],[5.4,1.4,2.2,"#ffc070"],[.7,7,2.4,"#8ff0b0"],[8.8,10.6,2.8,"#ffb4be"],[3,8.6,1.8,"#a9c4ff"]]

## PROPS with the depth each is drawn at, from the back to the front.
static var ORDER: Array = _order()

static func _order() -> Array:
	var rows: Array = []
	for prop: Array in PROPS:
		# The fountain stands behind whoever is on the tiles along its near edges.
		var depth := float(prop[0] + prop[1]) - (.6 if prop[2] == "fountain" else 0.0)
		rows.append([depth,prop[0],prop[1],prop[2]])
	# The arch of the Passage Gate stands on a step outside the floor, clear of whoever goes there.
	rows.append([19.5,11,8,"arch"])
	rows.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0] or (a[0] == b[0] and a[1] < b[1]))
	return rows

func night(size: Vector2, plain: bool) -> void:
	var high := Color("#0b0d22")
	var low := Color("#1d1c3d")
	canvas.draw_polygon(PackedVector2Array([Vector2.ZERO,Vector2(size.x,0),size,Vector2(0,size.y)]),PackedColorArray([high,high,low,low]))
	if not plain:
		for i in 90:
			var star := (Vector2(posmod(i * 131 + 45,891) / 891.0,posmod(i * i * 47 + 13,607) / 607.0) * size).round()
			canvas.draw_rect(Rect2(star,Vector2.ONE * (2 if i % 11 == 0 else 1)),Color("#dfe4ff",.7 if i % 11 == 0 else .35))

## The thickness of the floor below its two near edges.
func slab() -> void:
	quad(p(-1,23),p(23,23),p(23,23,-1.0),p(-1,23,-1.0),Color("#2b2d54"))
	quad(p(23,23),p(23,-1),p(23,-1,-1.0),p(23,23,-1.0),Color("#1e1f40"))
	beam(p(-1,23,-.45),p(23,23,-.45),Color("#6f78c8",.7),.04)
	beam(p(23,23,-.45),p(23,-1,-.45),Color("#4f5698",.7),.04)

func ground(x: int, y: int) -> Color:
	if x == 11 and y == 8: return Color("#a9763a")
	if x in [5,6] and y < 3: return Color("#6b6250")
	if x < 2 and y in [5,6,7]: return Color("#427560")
	if x >= 10 and y >= 2 and y <= 6: return Color("#3a6f94")
	if y >= 10 and x >= 6: return Color("#705a7c")
	if y < 5 and x < 5: return Color("#834f72")
	if y < 5 and x > 6: return Color("#5a4d92")
	if y > 6 and x > 7: return Color("#387e80")
	return Color("#52628a")

func tile(x: int, y: int, walkable: bool) -> void:
	var a := x * 2.0
	var b := y * 2.0
	var color := ground(x,y).darkened(.12)
	if posmod(x + y,2) == 0: color = color.lightened(.09)
	if not walkable: color = color.darkened(.3)
	quad(p(a - 1,b - 1),p(a + 1,b - 1),p(a + 1,b + 1),p(a - 1,b + 1),color)
	canvas.draw_polyline(PackedVector2Array([p(a - 1,b + 1),p(a - 1,b - 1),p(a + 1,b - 1)]),color.lightened(.14),1.0)
	canvas.draw_polyline(PackedVector2Array([p(a - 1,b + 1),p(a + 1,b + 1),p(a + 1,b - 1)]),color.darkened(.3),1.0)
	if not walkable: return
	# Polished stone: a short streak of light on some of the tiles, always the same ones.
	if (x * 5 + y * 3) % 7 in [1,4]:
		beam(p(a - .5,b + .1),p(a + .1,b - .5),Color(1,.93,.86,.22),.06)
		beam(p(a - .1,b + .3),p(a + .3,b - .1),Color(1,.93,.86,.14),.05)

func back_walls() -> void:
	var tall := 2.1
	quad(p(-1,-1,tall),p(23,-1,tall),p(23,-1),p(-1,-1),WALL.darkened(.12))
	quad(p(-1,23,tall),p(-1,-1,tall),p(-1,-1),p(-1,23),WALL.darkened(.36))
	for i in 12:
		var a := i * 2.0
		# Tall windows onto the night, a lit strip over them and a skirting under them.
		quad(p(a - .7,-1,1.65),p(a + .7,-1,1.65),p(a + .7,-1,.45),p(a - .7,-1,.45),Color("#171b3c"))
		quad(p(a - .7,-1,1.0),p(a + .7,-1,.8),p(a + .7,-1,.45),p(a - .7,-1,.45),Color("#262b5a"))
		beam(p(a,-1,1.65),p(a,-1,.45),RIM.darkened(.35),.04)
		quad(p(-1,a + .7,1.65),p(-1,a - .7,1.65),p(-1,a - .7,.45),p(-1,a + .7,.45),Color("#12152f"))
		quad(p(-1,a + .7,.95),p(-1,a - .7,.8),p(-1,a - .7,.45),p(-1,a + .7,.45),Color("#1e2249"))
		beam(p(-1,a,1.65),p(-1,a,.45),RIM.darkened(.5),.04)
	beam(p(-1,-1,1.85),p(23,-1,1.85),CYAN,.05)
	beam(p(-1,23,1.85),p(-1,-1,1.85),ROSE.darkened(.1),.05)
	quad(p(-1.25,-1.25,tall),p(23,-1.25,tall),p(23,-1,tall),p(-1,-1,tall),RIM)
	quad(p(-1.25,23,tall),p(-1.25,-1.25,tall),p(-1,-1,tall),p(-1,23,tall),RIM.darkened(.12))

func front_edges() -> void:
	for i in 12:
		var a := i * 2.0
		if i not in DOORS_LEFT: block(a - 1,22.8,a + 1,23,0,.3,WALL.lightened(.12))
		if i not in DOORS_RIGHT: block(22.8,a - 1,23,a + 1,0,.3,WALL.lightened(.12))

## Pools of light on the floor and the walls. Each ends where the room does.
func lights(on: Control) -> void:
	var room := PackedVector2Array([p(23,23),p(-1,23),p(-1,23,2.1),p(-1,-1,2.1),p(23,-1,2.1),p(23,-1)])
	for light: Array in LIGHTS: glow(on,p(light[0] * 2.0,light[1] * 2.0),light[2] * s,Color(light[3]),.34,room)

## The line from a sign that hangs away from its room.
func lead(from: Vector2, to: Vector2, color: Color) -> void:
	canvas.draw_line(from,to,Color(color,.75),maxf(1.0,s * .05))
	oval(to,s * .14,color)

func marker(q: Vector2i) -> void:
	var a := q.x * 2.0
	var b := q.y * 2.0
	quad(p(a - 1,b - 1),p(a + 1,b - 1),p(a + 1,b + 1),p(a - 1,b + 1),Color("#ffe7a8",.24))
	canvas.draw_polyline(PackedVector2Array([p(a - 1,b - 1),p(a + 1,b - 1),p(a + 1,b + 1),p(a - 1,b + 1),p(a - 1,b - 1)]),Color("#ffe7a8"),2.0)

func walker(q: Vector2i) -> void:
	var foot := p(q.x * 2.0,q.y * 2.0)
	var u := s / 25.0
	var stride := 1.0 if (q.x + q.y) % 2 == 0 else -1.0
	oval(foot + Vector2(0,1) * u,9 * u,Color(0,0,0,.35))
	for leg: float in [-1.0,1.0]: canvas.draw_rect(Rect2(foot + Vector2(leg * 2.4 - 1.5,-7 + leg * stride) * u,Vector2(3,7) * u),Color("#3a3f6b"))
	canvas.draw_rect(Rect2(foot + Vector2(-5,-17) * u,Vector2(10,11) * u),Color("#ffd98f"))
	canvas.draw_rect(Rect2(foot + Vector2(1,-17) * u,Vector2(4,11) * u),Color("#e0a95f"))
	canvas.draw_rect(Rect2(foot + Vector2(-6.5,-16) * u,Vector2(2,8) * u),Color("#f0bd73"))
	canvas.draw_rect(Rect2(foot + Vector2(-4,-25) * u,Vector2(8,8) * u),Color("#f6c3a0"))
	canvas.draw_rect(Rect2(foot + Vector2(-4.5,-27) * u,Vector2(9,4) * u),Color("#5a3b52"))
	canvas.draw_rect(Rect2(foot + Vector2(-4.5,-25) * u,Vector2(2,4) * u),Color("#5a3b52"))
	for eye: float in [-1.4,2.0]: canvas.draw_rect(Rect2(foot + Vector2(eye,-21.5) * u,Vector2(1.4,2) * u),Color("#2a2140"))

func prop(x: int, y: int, kind: String) -> void:
	var a := x * 2.0
	var b := y * 2.0
	match kind:
		"shop wall": _front(a,b,Color("#5d7f86"),ROSE)
		"arcade wall": _front(a,b,Color("#51598f"),LILAC)
		"clothes":
			beam(p(a - .7,b,1.1),p(a + .7,b,1.1),RIM,.05)
			for end: float in [-.7,.7]: beam(p(a + end,b),p(a + end,b,1.1),RIM.darkened(.2),.05)
			for i in 5:
				var at_x := a - .52 + i * .26
				quad(p(at_x,b - .16,1.05),p(at_x,b + .3,1.0),p(at_x,b + .34,.3),p(at_x,b - .2,.34),[ROSE,AMBER,CYAN,LILAC,Color("#fff0d8")][i])
		"goods":
			block(a - .75,b - .6,a + .75,b + .6,0,.3,Color("#7b86b4"))
			block(a - .75,b - .6,a + .75,b + .1,.3,.75,Color("#7b86b4"))
			for i in 5:
				block(a - .66 + i * .28,b + .2,a - .46 + i * .28,b + .45,.3,.52,[ROSE,CYAN,AMBER,LILAC,Color("#9be8a8")][i])
				block(a - .66 + i * .28,b - .45,a - .46 + i * .28,b - .15,.75,1.02,[AMBER,LILAC,Color("#9be8a8"),ROSE,CYAN][i])
		"till":
			block(a - .8,b - .55,a + .8,b + .55,0,.62,Color("#a86f8f"))
			beam(p(a - .8,b + .55,.45),p(a + .8,b + .55,.45),ROSE,.06)
			block(a - .25,b - .3,a + .2,b + .1,.62,.85,Color("#dfe4ff"))
			_screen(a - .2,a + .15,b + .12,.88,1.2,CYAN)
		"cabinet":
			var tone: Color = [LILAC,CYAN,ROSE][(x + y) % 3]
			block(a - .55,b - .6,a + .55,b + .5,0,1.35,tone.lerp(WALL,.62))
			_screen(a - .42,a + .42,b + .51,.72,1.12,tone)
			quad(p(a - .5,b + .52,1.32),p(a + .5,b + .52,1.32),p(a + .5,b + .52,1.18),p(a - .5,b + .52,1.18),AMBER)
			block(a - .55,b + .5,a + .55,b + .78,.42,.56,tone.darkened(.25))
			for i in 3: canvas.draw_circle(p(a - .3 + i * .3,b + .64,.6),maxf(1.0,s * .045),[ROSE,AMBER,CYAN][i])
		"files":
			block(a - .7,b - .6,a + .7,b + .6,0,1.1,Color("#8a7a62"))
			for row in 3:
				for i in 2:
					var left := a - .62 + i * .64
					quad(p(left,b + .61,.32 + row * .34),p(left + .56,b + .61,.32 + row * .34),p(left + .56,b + .61,.07 + row * .34),p(left,b + .61,.07 + row * .34),Color("#b8a27c").darkened(row * .07))
					beam(p(left + .18,b + .62,.2 + row * .34),p(left + .38,b + .62,.2 + row * .34),Color("#4b4236"),.05)
			for i in 4: block(a - .5 + i * .25,b - .35,a - .34 + i * .25,b + .2,1.1,1.34 + .08 * (i % 2),[AMBER,ROSE,CYAN,Color("#e8dcc0")][(i + x) % 4])
		"ticket gate":
			for side: float in [-.7,.7]: block(a + side - .16,b - .7,a + side + .16,b + .7,0,.62,Color("#6f8fc4"))
			for side: float in [-.7,.7]: canvas.draw_circle(p(a + side,b + .3,.66),maxf(1.5,s * .07),Color("#9be8a8"))
			quad(p(a - .52,b,.58),p(a + .52,b,.58),p(a + .52,b,.16),p(a - .52,b,.16),Color(GLASS,.6))
			for side: float in [-.8,.8]: beam(p(a + side,b - .7,.6),p(a + side,b - .7,1.75),RIM)
			block(a - .9,b - .8,a + .9,b - .6,1.5,1.85,Color("#33457e"))
			for i in 4: beam(p(a - .66 + i * .36,b - .59,1.67),p(a - .46 + i * .36,b - .59,1.67),AMBER,.07)
		"lift":
			block(a - .85,b - .85,a + .85,b + .85,0,.14,Color("#7f9fd6"))
			block(a - .5,b - .5,a + .5,b + .5,.3,.95,AMBER.darkened(.12))
			quad(p(a - .7,b + .7,2.3),p(a + .7,b + .7,2.3),p(a + .7,b + .7,.14),p(a - .7,b + .7,.14),Color(GLASS,.3))
			quad(p(a + .7,b + .7,2.3),p(a + .7,b - .7,2.3),p(a + .7,b - .7,.14),p(a + .7,b + .7,.14),Color(GLASS,.2))
			for corner: Array in [[-.7,.7],[.7,.7],[.7,-.7]]: beam(p(a + corner[0],b + corner[1],.14),p(a + corner[0],b + corner[1],2.3),Color("#d3eaff"),.05)
			block(a - .8,b - .8,a + .8,b + .8,2.3,2.5,Color("#8fb0e6"))
		"timetable":
			for side: float in [-.55,.55]: beam(p(a + side,b),p(a + side,b,.6),RIM,.06)
			block(a - .8,b - .12,a + .8,b + .12,.5,1.45,Color("#2f3b70"))
			for row in 4: beam(p(a - .62,b + .13,.68 + row * .19),p(a + .1 + .12 * (row % 3),b + .13,.68 + row * .19),[CYAN,AMBER][row % 2],.05)
		"fern":
			block(a - .5,b - .5,a + .5,b + .5,0,.42,Color("#b98d6a"))
			var leaf := Color("#6fc48a") if (x + y) % 2 == 0 else Color("#5aa88a")
			for blade in 9:
				var turn := TAU * blade / 9.0 + x
				var tip := p(a,b,.95 + .3 * (blade % 3)) + Vector2(cos(turn) * s * .52,sin(turn) * s * .14)
				beam(p(a,b,.42),tip,leaf.darkened(.12 * (blade % 3)),.09)
				canvas.draw_circle(tip,s * .1,leaf.lightened(.08 * (blade % 3)))
		"blossom":
			block(a - .6,b - .6,a + .6,b + .6,0,.36,Color("#7a86bd"))
			beam(p(a,b,.36),p(a,b,1.5),Color("#6a4a48"),.12)
			for puff: Array in [[-.36,1.5,.34,.16],[.36,1.45,.32,.24],[0,1.35,.36,.3],[-.12,1.85,.34,0.0],[.22,1.8,.26,-.1]]:
				var shade: Color = Color("#ffb0d4").darkened(puff[3]) if puff[3] >= 0 else Color("#ffd9ea")
				canvas.draw_circle(p(a,b,puff[1]) + Vector2(puff[0] * s,0),puff[2] * s,shade)
		"fountain": _fountain()
		"bench":
			for side: float in [-.6,.6]: block(a + side - .1,b - .3,a + side + .1,b + .3,0,.3,WALL.darkened(.1))
			for slat in 3: block(a - .85,b - .34 + slat * .24,a + .85,b - .16 + slat * .24,.3,.38,Color("#c99a6a"))
		"escalator":
			for step: int in range(5,-1,-1):
				var z := .16 + step * .16 if y == 9 else 1.12 + step * .16
				var from := b + 1 - (step + 1) / 3.0
				block(a - .68,from,a + .68,from + 1 / 3.0,0,z,Color("#7f8cc4"))
			for side: float in [-.78,.78]:
				var z0 := .5 if y == 9 else 1.46
				beam(p(a + side,b + 1,z0),p(a + side,b - 1,z0 + .96),Color("#c5d2ff"),.09)
		"desk":
			block(a - .85,b - .6,a + .95,b + .55,0,.62,Color("#3f8f96"))
			beam(p(a - .85,b + .56,.42),p(a + .95,b + .56,.42),CYAN,.06)
			_screen(a - .55,a - .05,b + .1,.72,1.12,CYAN)
			block(a + .3,b - .1,a + .65,b + .2,.62,.7,Color("#fff0d8"))
		"parcels":
			for box: Array in [[-.7,-.6,0,.62,"#c99a6a"],[.05,-.55,0,.5,"#b5865a"],[-.6,.1,0,.42,"#d6ab7c"],[.1,.1,0,.36,"#c08f62"],[-.45,-.4,.62,1.0,"#dfb98c"]]:
				var left: float = a + box[0]
				var back: float = b + box[1]
				block(left,back,left + .56,back + .52,box[2],box[3],Color(box[4]))
				quad(p(left + .23,back,box[3]),p(left + .33,back,box[3]),p(left + .33,back + .52,box[3]),p(left + .23,back + .52,box[3]),Color("#f3e3c4"))
		"home":
			var tone: Color = [Color("#c98aa0"),Color("#8a93cf"),Color("#c9a06f"),Color("#79a89f")][(x + y * 2) % 4]
			block(a - .8,b - .8,a + .8,b + .8,0,.95,tone.lerp(WALL,.25))
			quad(p(a - .5,b + .81,.72),p(a - .1,b + .81,.72),p(a - .1,b + .81,0),p(a - .5,b + .81,0),Color("#3a2f4d"))
			quad(p(a + .15,b + .81,.72),p(a + .6,b + .81,.72),p(a + .6,b + .81,.34),p(a + .15,b + .81,.34),LAMP)
			quad(p(a + .81,b + .5,.72),p(a + .81,b - .3,.72),p(a + .81,b - .3,.34),p(a + .81,b + .5,.34),LAMP.darkened(.2))
			block(a - .9,b - .9,a + .9,b + .9,.95,1.08,tone.lightened(.12))
			block(a + .2,b - .6,a + .55,b - .25,1.08,1.3,tone.darkened(.1))
		"arch":
			block(a + 1,b - 1,a + 1.75,b + 1,-.5,0,Color("#a9763a"))
			for side: float in [-.85,.85]: block(a + 1.4,b + side - .12,a + 1.66,b + side + .12,0,2.7,Color("#7f6fc0"))
			quad(p(a + 1.53,b + .72,2.7),p(a + 1.53,b - .72,2.7),p(a + 1.53,b - .72,0),p(a + 1.53,b + .72,0),Color(AMBER,.2))
			block(a + 1.4,b - .97,a + 1.66,b + .97,2.7,3.0,Color("#9a8ae0"))
			beam(p(a + 1.67,b + .85,2.85),p(a + 1.67,b - .85,2.85),AMBER,.07)

func _screen(x0: float, x1: float, y: float, z0: float, z1: float, color: Color) -> void:
	quad(p(x0,y,z1),p(x1,y,z1),p(x1,y,z0),p(x0,y,z0),color.darkened(.72))
	var wide := x1 - x0
	for row in 3: beam(p(x0 + wide * .15,y,lerpf(z0,z1,.25 + row * .25)),p(x0 + wide * (.55 + .15 * ((row + 1) % 3)),y,lerpf(z0,z1,.25 + row * .25)),color,.05)

## A stretch of shop front: solid, with a lit window on each side that can be seen.
func _front(a: float, b: float, color: Color, neon: Color) -> void:
	block(a - 1,b - 1,a + 1,b + 1,0,1.15,color)
	quad(p(a - .75,b + 1,.82),p(a + .75,b + 1,.82),p(a + .75,b + 1,.2),p(a - .75,b + 1,.2),LAMP.lerp(neon,.35).darkened(.12))
	quad(p(a + 1,b + .75,.82),p(a + 1,b - .75,.82),p(a + 1,b - .75,.2),p(a + 1,b + .75,.2),LAMP.lerp(neon,.45).darkened(.35))
	for i in 3:
		var tall := .3 + .12 * ((i + int(a)) % 3)
		block(a - .55 + i * .4,b + .98,a - .35 + i * .4,b + 1,.2,.2 + tall,color.darkened(.45))
	beam(p(a - 1,b + 1,.98),p(a + 1,b + 1,.98),neon,.07)
	beam(p(a + 1,b + 1,.98),p(a + 1,b - 1,.98),neon.darkened(.3),.06)

## The Atrium's fountain, round its four tiles, with the directory post in the middle.
func _fountain() -> void:
	var middle := p(11,13)
	# The rim is a circle that touches the outer edges of the four tiles and does not cross them.
	var rim := 1.4
	canvas.draw_rect(Rect2(middle + Vector2(-rim,-.28) * s,Vector2(rim * 2,.28) * s),Color("#39406f"))
	for ring: Array in [[rim,0.0,"#39406f"],[rim,-.28,"#8f9ad0"],[1.22,-.28,"#2c6d84"],[1.06,-.24,"#4fb3c4"]]: oval(middle + Vector2(0,ring[1] * s),ring[0] * s,Color(ring[2]))
	for ripple: Array in [[-.72,-.16,.4],[.3,-.42,.3],[.25,.16,.4],[-.5,.1,.24]]:
		canvas.draw_line(middle + Vector2(ripple[0],ripple[1] - .16) * s,middle + Vector2(ripple[0] + ripple[2],ripple[1] - .16) * s,Color(1,1,1,.5),maxf(1.0,s * .05))
	block(10.55,12.55,11.45,13.45,.3,1.5,Color("#6a76bd"))
	_screen(10.65,11.35,13.46,.75,1.35,CYAN)
	block(10.4,12.4,11.6,13.6,1.5,1.7,ROSE.lerp(Color.WHITE,.3))
	# Four thin jets, standing still.
	for jet: Array in [[-.78,-.14],[.78,-.14],[-.44,.22],[.44,.22]]:
		var foot := middle + Vector2(jet[0],jet[1] - .1) * s
		canvas.draw_line(foot,foot - Vector2(0,s * .5),Color(GLASS,.75),maxf(1.0,s * .06))
		oval(foot,s * .16,Color(1,1,1,.45))
