extends "res://src/colony_art.gd"
## Original isometric art for the seven worlds the train goes to: five rooms with their two near
## walls cut away, the open ground of CROSSROADS and the islands of SOMNIA. Painted by code,
## through one brush.
##
## Here s is half the width of a room of two by two, x and y are measured from its middle and z is
## up. None of these pictures knows anything about work, crew or sessions: no lit screen, light or
## number in them stands for something that happens. What is real is said by the panel beside them.

## The name of each world, on a plate below its picture: plate, start of the words, size, colours.
const SIGNS := {
	"eternal-transit":[Rect2(178,354,204,30),Vector2(197,374),"ETERNAL TRANSIT  //  13",14,"#ffdca3","#161a30"],
	"somnia":[Rect2(138,276,284,36),Vector2(157,301),"SOMNIA  //  FIELD STATION",19,"#f5e9fa","#49436a"],
	"afterhours":[Rect2(88,352,384,36),Vector2(110,377),"AFTERHOURS  //  OPERATIONS FLOOR",19,"#f4c09c","#1f2233"],
	"dead-signal":[Rect2(122,352,316,36),Vector2(140,376),"DEAD SIGNAL  //  LOCAL REVIEW",18,"#a4e3bc","#15252e"],
	"crossroads":[Rect2(118,352,324,36),Vector2(138,377),"CROSSROADS  //  STORY DEPOT",19,"#f5c68e","#301f34"],
	"abyssal":[Rect2(116,352,328,36),Vector2(136,377),"ABYSSAL  //  EVIDENCE ARCHIVE",19,"#9deded","#142638"],
	"poolnet":[Rect2(119,352,322,36),Vector2(137,376),"POOLNET  //  FOCUS SANCTUARY",18,"#d7f9ef","#24535a"],
}
## Each picture in a sentence, for a screen reader. It is scenery: none of it stands for work.
const SEEN := {
	"eternal-transit":"A drawing of a long saloon at night, with a row of seats, a desk with a lamp and a city outside the windows.",
	"somnia":"A drawing of three islands floating in a violet sky, with a glasshouse, a two-story house and a lookout.",
	"afterhours":"A drawing of an empty office at midnight, with four desks, their screens lit green, and a city outside the windows.",
	"dead-signal":"A drawing of a dark hall of equipment racks with small green lights and one large old terminal on a desk.",
	"crossroads":"A drawing of a small depot with lit windows at dusk, under a low sun, and a doorway that stands alone.",
	"abyssal":"A drawing of a reading room under the sea, with rows of drawers and a table with a lamp.",
	"poolnet":"A drawing of a quiet tiled hall with four columns, a still pool and a bench.",
}
## The middle and half the width of a picture on the sheet: outdoors, and of a room, which has to
## fit between the top of the sheet and the plate.
const OPEN := [Vector2(280,225),230.0]
const ROOM := [Vector2(280,233),214.0]
## The colour behind each picture, at the top and at the bottom of the window.
const BEHIND := {
	"eternal-transit":["#171a30","#2a2843"],"somnia":["#9a7aa8","#c9afcb"],"afterhours":["#12162a","#232439"],
	"dead-signal":["#0a151c","#13252d"],"crossroads":["#241a38","#7a4660"],"abyssal":["#071a2b","#12344d"],"poolnet":["#86aca5","#b4cfc4"],
}

## How far the two back walls of the room stand from its middle: along x and along y.
var far := Vector2.ONE

func shade(a: Vector2, b: Vector2, c: Vector2, d: Vector2, high: Color, low: Color) -> void:
	canvas.draw_polygon(PackedVector2Array([a,b,c,d]),PackedColorArray([high,high,low,low]))

## A place on a back wall: side 0 is the one that runs to the right, side 1 the one to the left.
func w(side: int, along: float, z: float) -> Vector2:
	return p(along,-far.y,z) if side == 0 else p(-far.x,along,z)

func on_wall(side: int, from: float, to: float, z0: float, z1: float, color: Color) -> void:
	if to > from: quad(w(side,from,z1),w(side,to,z1),w(side,to,z0),w(side,from,z0),color)

## Light that is brightest in the middle and gone at the rim.
func soft(centre: Vector2, wide: float, tall: float, color: Color, strength: float) -> void:
	var points := PackedVector2Array([centre])
	var colors := PackedColorArray([Color(color,strength)])
	for i in 25:
		points.append(centre + Vector2(cos(TAU * i / 24) * wide,sin(TAU * i / 24) * tall) * s)
		colors.append(Color(color,0))
	canvas.draw_polygon(points,colors)

## The same light on the floor of the room. It ends where the floor does.
func pool(x: float, y: float, wide: float, tall: float, color: Color, strength: float) -> void:
	var room := PackedVector2Array([p(-far.x,-far.y),p(far.x,-far.y),p(far.x,far.y),p(-far.x,far.y)])
	var middle := p(x,y)
	var reach := Vector2(wide,tall) * s
	for i in 24:
		var slice := PackedVector2Array([middle,middle + Vector2.from_angle(TAU * i / 24) * reach,middle + Vector2.from_angle(TAU * (i + 1) / 24) * reach])
		for part: PackedVector2Array in Geometry2D.intersect_polygons(slice,room):
			var colors := PackedColorArray()
			for point: Vector2 in part: colors.append(Color(color,strength * clampf(1.0 - ((point - middle) / reach).length(),0,1)))
			canvas.draw_polygon(part,colors)

## Part of a shape: what of it lies inside an opening.
func within(shape: PackedVector2Array, opening: PackedVector2Array, color: Color) -> void:
	for part: PackedVector2Array in Geometry2D.intersect_polygons(shape,opening): canvas.draw_colored_polygon(part,color)

## The floor of a room in tiles of two colours, and its thickness below the two near edges.
func ground_floor(one: Color, other: Color, line: Color, across: int, deep: int) -> void:
	for i in across:
		for j in deep:
			var x0 := lerpf(-far.x,far.x,float(i) / across)
			var x1 := lerpf(-far.x,far.x,float(i + 1) / across)
			var y0 := lerpf(-far.y,far.y,float(j) / deep)
			var y1 := lerpf(-far.y,far.y,float(j + 1) / deep)
			quad(p(x0,y0),p(x1,y0),p(x1,y1),p(x0,y1),one if (i + j) % 2 == 0 else other)
	for i in across + 1: beam(p(lerpf(-far.x,far.x,float(i) / across),-far.y),p(lerpf(-far.x,far.x,float(i) / across),far.y),line,.003)
	for j in deep + 1: beam(p(-far.x,lerpf(-far.y,far.y,float(j) / deep)),p(far.x,lerpf(-far.y,far.y,float(j) / deep)),line,.003)
	quad(p(-far.x,far.y),p(far.x,far.y),p(far.x,far.y,-.09),p(-far.x,far.y,-.09),one.darkened(.4))
	quad(p(far.x,far.y),p(far.x,-far.y),p(far.x,-far.y,-.09),p(far.x,far.y,-.09),one.darkened(.58))

## The top of the two back walls, seen from above.
func coping(z: float, color: Color) -> void:
	quad(p(-far.x - .05,-far.y - .05,z),p(far.x,-far.y - .05,z),p(far.x,-far.y,z),p(-far.x,-far.y,z),color)
	quad(p(-far.x - .05,far.y,z),p(-far.x - .05,-far.y - .05,z),p(-far.x,-far.y,z),p(-far.x,far.y,z),color.darkened(.12))

## A tower outside a window. It never reaches past the pane.
func tower(side: int, at_x: float, wide: float, pane: Rect2, tall: float, color: Color, lamp: Color, lit: int) -> void:
	var from := clampf(at_x,pane.position.x,pane.end.x)
	var to := clampf(at_x + wide,pane.position.x,pane.end.x)
	on_wall(side,from,to,pane.position.y,pane.position.y + tall,color)
	if lit == 0: return
	for row in int(tall / .06):
		for column in 2:
			var x := at_x + wide * (.2 + .4 * column)
			if (row * 3 + column + lit) % 4 == 0 or x < pane.position.x or x + wide * .2 > pane.end.x: continue
			on_wall(side,x,x + wide * .2,pane.position.y + .025 + row * .06,pane.position.y + .05 + row * .06,lamp)

func seat(x: float, y: float, color: Color) -> void:
	block(x - .1,y - .06,x + .1,y - .02,.05,.34,color.lightened(.06))
	block(x - .1,y - .02,x + .1,y + .16,.05,.14,color)

## A chair that stands with its back to the viewer.
func chair(x: float, y: float, color: Color) -> void:
	soft(p(x,y),.12,.06,Color.BLACK,.35)
	for leg: Array in [[-.07,-.07],[.07,-.07],[-.07,.07],[.07,.07]]: beam(p(x + leg[0],y + leg[1]),p(x + leg[0],y + leg[1],.15),color.darkened(.4),.008)
	block(x - .09,y - .09,x + .09,y + .09,.15,.18,color)
	block(x - .09,y + .07,x + .09,y + .1,.18,.38,color.lightened(.08))

func table(x0: float, y0: float, x1: float, y1: float, z: float, color: Color) -> void:
	quad(p(x0,y0),p(x1,y0),p(x1,y1),p(x0,y1),Color(0,0,0,.28))
	for leg: Array in [[x0 + .03,y0 + .03],[x1 - .03,y0 + .03],[x0 + .03,y1 - .03],[x1 - .03,y1 - .03]]:
		block(leg[0] - .02,leg[1] - .02,leg[0] + .02,leg[1] + .02,0,z,color.darkened(.35))
	block(x0,y0,x1,y1,z,z + .04,color)

func lamp_on(x: float, y: float, z: float, color: Color, metal: Color) -> void:
	oval(p(x,y,z),s * .035,metal)
	beam(p(x,y,z),p(x,y,z + .17),metal,.01)
	soft(p(x,y,z + .1),.26,.17,color,.4)
	canvas.draw_colored_polygon(PackedVector2Array([p(x,y,z + .27) + Vector2(-s * .022,0),p(x,y,z + .27) + Vector2(s * .022,0),p(x,y,z + .15) + Vector2(s * .06,0),p(x,y,z + .15) + Vector2(-s * .06,0)]),color)

## One long glazed saloon. It is the waiting room and the carriage alike, so it shows no train and
## no platform. Only what is outside moves, one step a second while a ride is on. The step comes
## from how long the program has been running, so nothing out there marks how far the ride has come.
func eternal_transit(moving: bool, second: int) -> void:
	far = Vector2(1.3,.7)
	var step := second if moving else 0
	var pane := Rect2(-1.22,.2,2.44,.56)
	quad(w(0,-1.3,.86),w(0,1.3,.86),w(0,1.3,0),w(0,-1.3,0),Color("#30284a"))
	quad(w(1,.7,.86),w(1,-.7,.86),w(1,-.7,0),w(1,.7,0),Color("#251f3b"))
	shade(w(0,-1.22,.76),w(0,1.22,.76),w(0,1.22,.2),w(0,-1.22,.2),Color("#0e1530"),Color("#2c2f52"))
	for i in 26: on_wall(0,-1.2 + (i * 89 % 240) / 100.0,-1.19 + (i * 89 % 240) / 100.0,.58 + (i * 37 % 17) / 100.0,.588 + (i * 37 % 17) / 100.0,Color("#cfd6ff",.55))
	for i in 17: tower(0,-1.42 + fposmod(i * .165 - step * .026,2.8),.13,pane,.14 + (i * 43 % 17) / 100.0,Color("#2b2a48"),Color.WHITE,0)
	for i in 13: tower(0,-1.42 + fposmod(i * .215 - step * .061,2.8),.1,pane,.08 + (i * 43 % 23) / 100.0,Color("#3b3556"),Color("#f5bb7f"),i + 1)
	if moving:
		for i in 4:
			var x := -1.3 + fposmod(i * .65 - step * .165,2.6)
			if absf(x) > 1.19: continue
			on_wall(0,x - .006,x + .006,.2,.5,Color("#191a31"))
			on_wall(0,x - .025,x + .025,.5,.53,Color("#ffd89a"))
	for x: float in [-1.22,-.42,.4,1.18]: on_wall(0,x,x + .045,.16,.86,Color("#5c496e"))
	on_wall(0,-1.3,1.3,.76,.82,Color("#5c496e"))
	on_wall(0,-1.3,1.3,.15,.2,Color("#74608a"))
	# The sliding door in the short wall is shut.
	on_wall(1,-.42,.36,0,.68,Color("#43375c"))
	on_wall(1,-.38,-.05,.04,.64,Color("#352c4b"))
	on_wall(1,-.01,.32,.04,.64,Color("#352c4b"))
	on_wall(1,-.33,-.1,.3,.58,Color("#141a33"))
	on_wall(1,.04,.27,.3,.58,Color("#141a33"))
	coping(.86,Color("#7a6791"))
	ground_floor(Color("#3a3049"),Color("#352b44"),Color("#504362"),13,7)
	quad(p(-1.3,.02),p(1.3,.02),p(1.3,.3),p(-1.3,.3),Color(0,0,0,.14))
	# A shelf for luggage under the ceiling, with nothing on it, and the row of seats.
	block(-1.2,-.7,.3,-.63,.78,.79,Color("#806c98"))
	quad(p(-1.2,-.68),p(.3,-.68),p(.3,-.4),p(-1.2,-.4),Color(0,0,0,.2))
	for i in 7: seat(-1.08 + i * .215,-.6,Color("#5a4871"))
	pool(.86,-.12,.62,.3,Color("#e5bd8c"),.34)
	table(.52,-.6,1.16,-.3,.24,Color("#7d5f63"))
	block(.62,-.5,.84,-.36,.28,.29,Color("#e9dcc6"))
	lamp_on(1.0,-.47,.28,Color("#f3cd98"),Color("#8a7562"))
	chair(.8,-.1,Color("#5a4871"))
	for x: float in [-.6,.1,.8]:
		beam(p(x,.05,1.0),p(x,.05,.86),Color("#5c496e"),.006)
		soft(p(x,.05,.84),.16,.1,Color("#f3cd98"),.28)
		oval(p(x,.05,.86),s * .045,Color("#caa57c"))
		oval(p(x,.05,.85),s * .036,Color("#fbe0b4"))
	# The end of one more bench, near the viewer.
	block(-1.2,.46,-.5,.62,0,.12,Color("#4a3a5e"))
	block(-1.2,.62,-.5,.66,0,.28,Color("#594770"))

func _island(at_x: float, at_y: float, size: float) -> RefCounted:
	var art: RefCounted = get_script().new(canvas,at + (Vector2(at_x,at_y) - Vector2(280,225)) * s / 230.0,size * s / 230.0)
	var deep: float = art.s
	# Below the lawn the rock narrows in three steps. Each hides the top of the one below it.
	for step: Array in [[.42,.52,.86,"#4c4577"],[.74,.26,.52,"#574f86"],[1.0,.0,.26,"#645b94"]]:
		var r: float = step[0]
		var top := Vector2(0,deep * step[1])
		var low := Vector2(0,deep * step[2])
		art.quad(art.p(-r,r) + top,art.p(r,r) + top,art.p(r * .8,r * .8) + low,art.p(-r * .8,r * .8) + low,Color(step[3]))
		art.quad(art.p(r,r) + top,art.p(r,-r) + top,art.p(r * .8,-r * .8) + low,art.p(r * .8,r * .8) + low,Color(step[3]).darkened(.22))
	art.quad(art.p(-1,-1),art.p(1,-1),art.p(1,1),art.p(-1,1),Color("#8cc6aa"))
	art.quad(art.p(-.8,-.8),art.p(.8,-.8),art.p(.8,.8),art.p(-.8,.8),Color("#95cfb3"))
	canvas.draw_polyline(PackedVector2Array([art.p(-1,1),art.p(-1,-1),art.p(1,-1),art.p(1,1),art.p(-1,1)]),Color("#b5ecd8"),1.5)
	return art

func somnia(plain: bool, view: Rect2) -> void:
	# Far islands, hardly to be seen.
	for i in 5:
		var middle := at + Vector2(-215 + i * 112,-52 - (i * 37 % 5) * 20) * s / 230.0
		var r := (16 + (i * 29) % 13) * s / 230.0
		canvas.draw_colored_polygon(PackedVector2Array([middle - Vector2(r,0),middle - Vector2(0,r * .5),middle + Vector2(r,0),middle + Vector2(0,r)]),Color("#9f83b0"))
	if not plain:
		var k := s / 230.0
		for i in 46:
			# Spread by the golden ratio: even, and never in rows.
			var spot := at + Vector2((fposmod(i * .618034,1.0) - .5) * (view.size.x / k + 40) - 20,-205 + i * 7.6) * k
			canvas.draw_rect(Rect2(spot,Vector2(43,5) * k),Color("#bda5cc"))
			canvas.draw_rect(Rect2(spot + Vector2(10,-3) * k,Vector2(26,4) * k),Color("#cbb3d7"))
	var trunk := Color("#6fa58c")
	var garden := _island(134,172,76)
	garden.quad(garden.p(-.1,.1),garden.p(.12,.1),garden.p(.12,1),garden.p(-.1,1),Color("#e3d3bd"))
	garden.tree(-.62,-.55,.62,.62,trunk)
	garden.block(-.5,-.4,.5,.2,0,.12,Color("#e8d4ba"))
	garden.block(-.46,-.36,.46,.16,.12,.42,Color("#9fd9cf"))
	garden.gable(-.5,-.4,.5,.2,.42,.34,Color("#c5f0e6"))
	for i in 4: garden.beam(garden.p(-.46 + i * .3,.16,.12),garden.p(-.46 + i * .3,.16,.42),Color("#eafff8"),.03)
	garden.tree(.7,-.2,.34,.4,trunk.lightened(.1))
	garden.tree(-.6,.6,.34,.4,trunk)
	garden._post(.55,.62)
	var stacks := _island(283,122,76)
	stacks.quad(stacks.p(-.12,.3),stacks.p(.12,.3),stacks.p(.12,1),stacks.p(-.12,1),Color("#e3d3bd"))
	stacks.block(-.5,-.5,.5,.3,0,.6,Color("#e8d4ba"))
	stacks.block(-.4,-.42,.4,.22,.6,1.15,Color("#efddc6"))
	stacks.gable(-.48,-.5,.48,.3,1.15,.5,Color("#795d9c"))
	stacks.quad(stacks.p(-.1,.3,.36),stacks.p(.12,.3,.36),stacks.p(.12,.3),stacks.p(-.1,.3),Color("#656689"))
	for x: float in [-.38,.22]: stacks.quad(stacks.p(x,.3,.46),stacks.p(x + .16,.3,.46),stacks.p(x + .16,.3,.24),stacks.p(x,.3,.24),Color("#656689"))
	for x: float in [-.28,-.06,.16]: stacks.quad(stacks.p(x,.22,1.0),stacks.p(x + .12,.22,1.0),stacks.p(x + .12,.22,.76),stacks.p(x,.22,.76),Color("#656689"))
	stacks._post(.66,.6)
	var lookout := _island(430,190,76)
	lookout.quad(lookout.p(-.3,.1),lookout.p(-.08,.1),lookout.p(-.08,1),lookout.p(-.3,1),Color("#e3d3bd"))
	lookout.block(-.7,-.6,.15,.1,0,.5,Color("#e8d4ba"))
	lookout.gable(-.78,-.68,.23,.18,.5,.36,Color("#795d9c"))
	lookout.quad(lookout.p(-.45,-.12,.73),lookout.p(-.1,-.12,.73),lookout.p(-.1,.06,.6),lookout.p(-.45,.06,.6),Color("#b9e7de"))
	lookout.quad(lookout.p(-.28,.1,.34),lookout.p(-.1,.1,.34),lookout.p(-.1,.1),lookout.p(-.28,.1),Color("#656689"))
	# The railed deck beside it.
	lookout.block(.3,-.75,.9,.25,0,.1,Color("#d9c3a6"))
	for y: float in [-.7,-.4,-.1,.2]: lookout.beam(lookout.p(.86,y,.1),lookout.p(.86,y,.38),Color("#795d9c"),.03)
	lookout.beam(lookout.p(.86,-.7,.38),lookout.p(.86,.2,.38),Color("#8f74b3"),.035)
	for x: float in [.35,.6]: lookout.beam(lookout.p(x,.2,.1),lookout.p(x,.2,.38),Color("#795d9c"),.03)
	lookout.beam(lookout.p(.35,.2,.38),lookout.p(.86,.2,.38),Color("#8f74b3"),.035)
	lookout._post(.3,.72)
	if not plain:
		for i in 7:
			var k := s / 230.0
			var spot := at + Vector2(-262 + i * 81,14 + (i * 23) % 26) * k
			canvas.draw_rect(Rect2(spot,Vector2(58,4) * k),Color("#cbb3d7",.7))
			canvas.draw_rect(Rect2(spot + Vector2(14,-3) * k,Vector2(30,3) * k),Color("#d8c5e1",.7))

## A lamp post whose lamp is off.
func _post(x: float, y: float) -> void:
	beam(p(x,y),p(x,y,.72),Color("#5d5683"),.03)
	oval(p(x,y,.74),s * .07,Color("#7d76a3"))

func afterhours() -> void:
	far = Vector2.ONE
	for side in 2:
		shade(w(side,-1,.94),w(side,1,.94),w(side,1,0),w(side,-1,0),Color("#101629"),Color("#222a49"))
		var pane := Rect2(-.97,.1,1.94,.8)
		for i in 9: tower(side,-1.0 + i * .23,.2,pane,.22 + ((i + side * 3) * 47 % 31) / 100.0,Color("#222843"),Color.WHITE,0)
		for i in 7: tower(side,-.92 + i * .29,.13,pane,.14 + ((i + side * 2) * 43 % 41) / 100.0,Color("#303650"),Color("#e0ad8a"),i + side + 1)
		# Rain, as it hangs in one moment.
		for i in 46:
			var x := -.95 + (i * 53 % 187) / 100.0
			var z := .16 + (i * i * 37 % 70) / 100.0
			beam(w(side,x,z),w(side,x - .012,z - .035),Color("#7f8cb5",.5),.004)
		for i in 6: on_wall(side,-1 + i * .394,-.97 + i * .394,.06,.94,Color("#685a73") if side == 0 else Color("#544961"))
		on_wall(side,-1,1,0,.1,Color("#33324c") if side == 0 else Color("#282840"))
		on_wall(side,-1,1,.52,.54,Color("#685a73") if side == 0 else Color("#544961"))
		on_wall(side,-1,1,.88,.94,Color("#685a73") if side == 0 else Color("#544961"))
	coping(.94,Color("#7d6d89"))
	ground_floor(Color("#3a3349"),Color("#332d43"),Color("#2b263a"),10,10)
	# The windows shine a little on the carpet.
	for i in 5: quad(p(-.95 + i * .394,-1),p(-.63 + i * .394,-1),p(-.63 + i * .394,-.62),p(-.95 + i * .394,-.62),Color("#7d8bc0",.07))
	pool(0,0,.95,.46,Color("#f5c399"),.15)
	block(.72,-.96,.96,-.72,0,.36,Color("#565170"))
	for z: float in [.12,.24]: quad(p(.74,-.719,z),p(.94,-.719,z),p(.94,-.719,z - .012),p(.74,-.719,z - .012),Color("#23223a"))
	# Four groups, alike in everything.
	for y: float in [-.42,.42]:
		for x: float in [-.44,.42]: _desk(x,y)
	_plant(-.84,.84)
	for y: float in [-.42,.42]:
		for x: float in [-.44,.42]:
			beam(p(x - .2,y,1.06),p(x - .2,y,.93),Color("#4a415d"),.004)
			beam(p(x + .2,y,1.06),p(x + .2,y,.93),Color("#4a415d"),.004)
			soft(p(x,y,.9),.26,.14,Color("#f5c399"),.16)
			block(x - .26,y - .018,x + .26,y + .018,.9,.925,Color("#ffe6c6"))

func _desk(x: float, y: float) -> void:
	quad(p(x - .3,y - .2),p(x + .32,y - .2),p(x + .32,y + .22),p(x - .3,y + .22),Color(0,0,0,.22))
	block(x - .3,y - .2,x + .3,y - .17,0,.4,Color("#5f5675"))
	block(x - .28,y - .16,x - .2,y + .08,0,.22,Color("#4a415d"))
	block(x + .2,y - .16,x + .28,y + .08,0,.22,Color("#4a415d"))
	block(x - .3,y - .17,x + .3,y + .1,.22,.25,Color("#826f84"))
	block(x - .03,y - .08,x + .03,y - .04,.25,.29,Color("#171b2b"))
	block(x - .12,y - .08,x + .12,y - .05,.28,.45,Color("#23283c"))
	quad(p(x - .105,y - .049,.435),p(x + .105,y - .049,.435),p(x + .105,y - .049,.3),p(x - .105,y - .049,.3),Color("#a0c0a3"))
	block(x - .1,y + .01,x + .08,y + .06,.25,.258,Color("#3a3f56"))
	chair(x,y + .2,Color("#4e4867"))

func _plant(x: float, y: float) -> void:
	block(x - .07,y - .07,x + .07,y + .07,0,.12,Color("#7b6a80"))
	for i in 8:
		var turn := TAU * i / 8.0 + .3
		beam(p(x,y,.12),p(x,y,.34 + .05 * (i % 3)) + Vector2(cos(turn) * s * .1,sin(turn) * s * .03),Color("#54776b").darkened(.1 * (i % 3)),.018)

func dead_signal() -> void:
	far = Vector2.ONE
	for side in 2:
		shade(w(side,-1,1.06),w(side,1,1.06),w(side,1,0),w(side,-1,0),Color("#0c1a21"),Color("#172d32") if side == 0 else Color("#12252b"))
		# Rows further back, each darker than the one before it.
		for row in 2:
			for i in 8:
				var tone := Color("#1b2d37") if row == 1 else Color("#14252d")
				on_wall(side,-.98 + i * .25 + row * .05,minf(1.0,-.78 + i * .25 + row * .05),0,1.0 - row * .08,tone if side == 0 else tone.darkened(.2))
	coping(1.06,Color("#24414a"))
	ground_floor(Color("#1f363c"),Color("#1b3036"),Color("#142529"),8,8)
	pool(.05,.62,.8,.42,Color("#8bdbad"),.34)
	for i in 6: _rack(-.74 + i * .3,-.86,0)
	for i in 5: _rack(-.86,-.44 + i * .3,1)
	# An empty frame, waiting for nothing.
	for corner: Array in [[.62,-.42],[.86,-.42],[.62,-.2],[.86,-.2]]: beam(p(corner[0],corner[1]),p(corner[0],corner[1],.72),Color("#3c5562"),.014)
	for z: float in [.02,.72]: canvas.draw_polyline(PackedVector2Array([p(.62,-.42,z),p(.86,-.42,z),p(.86,-.2,z),p(.62,-.2,z),p(.62,-.42,z)]),Color("#4a6674"),maxf(1.0,s * .012))
	# A loose cable that ends on the floor.
	var cable := PackedVector2Array()
	for i in 22:
		var t := i / 21.0
		cable.append(p(.74 + .1 * sin(t * 5.0),.36 + t * .48))
	canvas.draw_polyline(cable,Color("#0a1519"),maxf(1.5,s * .014))
	table(-.42,-.16,.68,.5,.24,Color("#4c626c"))
	block(-.2,-.12,.52,.24,.28,.33,Color("#38525a"))
	block(-.24,-.14,.56,.26,.33,.92,Color("#52757d"))
	quad(p(-.18,.262,.87),p(.42,.262,.87),p(.42,.262,.4),p(-.18,.262,.4),Color("#0c1c22"))
	# An even glow, six green lines and a resting cursor. The lines are drawn, not written: they say
	# nothing, never change and stand for no work.
	var screen := PackedVector2Array([p(.12,.264,.635)])
	var glow_colors := PackedColorArray([Color("#2c7a63")])
	for corner: Array in [[-.13,.85],[.37,.85],[.4,.81],[.4,.46],[.37,.42],[-.13,.42],[-.16,.46],[-.16,.81],[-.13,.85]]:
		screen.append(p(corner[0],.264,corner[1]))
		glow_colors.append(Color("#0f3530"))
	canvas.draw_polygon(screen,glow_colors)
	for row in 6: quad(p(-.11,.265,.8 - row * .053),p(.03 + (row * 17 % 92) * .0034,.265,.8 - row * .053),p(.03 + (row * 17 % 92) * .0034,.265,.783 - row * .053),p(-.11,.265,.783 - row * .053),Color("#78caa3"))
	quad(p(-.11,.265,.48),p(-.08,.265,.48),p(-.08,.265,.445),p(-.11,.265,.445),Color("#8bdbad"))
	for z: float in [.78,.7,.62,.54]: quad(p(.561,.12,z),p(.561,-.06,z),p(.561,-.06,z - .025),p(.561,.12,z - .025),Color("#20353c"))
	for i in 2: canvas.draw_circle(p(.48,.263,.5 + i * .09),maxf(1.0,s * .013),Color("#2a434a"))
	block(-.14,.32,.4,.44,.28,.31,Color("#6a878d"))
	for row in 3: beam(p(-.11,.345 + row * .035,.311),p(.37,.345 + row * .035,.311),Color("#3d565d"),.008)
	chair(-.2,.78,Color("#3b545c"))

func _rack(x: float, y: float, side: int) -> void:
	var body := Color("#33475a") if side == 0 else Color("#2c3e4f")
	block(x - .13,y - .12,x + .13,y + .12,0,.86,body)
	for i in 7:
		var z := .07 + i * .112
		if side == 0:
			quad(p(x - .11,y + .121,z + .085),p(x + .11,y + .121,z + .085),p(x + .11,y + .121,z),p(x - .11,y + .121,z),Color("#13222b"))
			quad(p(x + .03,y + .122,z + .05),p(x + .09,y + .122,z + .05),p(x + .09,y + .122,z + .035),p(x + .03,y + .122,z + .035),Color("#3a5562"))
			quad(p(x - .09 + i % 3 * .03,y + .122,z + .06),p(x - .065 + i % 3 * .03,y + .122,z + .06),p(x - .065 + i % 3 * .03,y + .122,z + .03),p(x - .09 + i % 3 * .03,y + .122,z + .03),Color("#9ee3b5"))
		else:
			quad(p(x + .131,y + .1,z + .085),p(x + .131,y - .1,z + .085),p(x + .131,y - .1,z),p(x + .131,y + .1,z),Color("#0f1b22"))
			quad(p(x + .132,y - .02,z + .05),p(x + .132,y - .08,z + .05),p(x + .132,y - .08,z + .035),p(x + .132,y - .02,z + .035),Color("#2c424d"))
			quad(p(x + .132,y + .085 - i % 3 * .03,z + .06),p(x + .132,y + .06 - i % 3 * .03,z + .06),p(x + .132,y + .06 - i % 3 * .03,z + .03),p(x + .132,y + .085 - i % 3 * .03,z + .03),Color("#8fd0a5"))

func crossroads(view: Rect2) -> void:
	var k := s / 230.0
	var horizon := at.y - 14 * k
	var ground := Color("#493043")
	shade(view.position,Vector2(view.end.x,view.position.y),Vector2(view.end.x,horizon),Vector2(view.position.x,horizon),Color("#241a38"),Color("#8a4f66"))
	var sun := at + Vector2(92,-114) * k
	soft(sun,.42,.42,Color("#f1ab88"),.3)
	var disc := PackedVector2Array()
	for i in 48: disc.append(sun + Vector2.from_angle(TAU * i / 48) * 39 * k)
	canvas.draw_colored_polygon(disc,Color("#f1ab88"))
	for depth in 2:
		var wide := (34 if depth == 0 else 26) * k
		# Counted from the middle, so that the skyline is the same in every window.
		var each := ceili(view.size.x / wide / 2) + 1
		for i: int in range(-each,each):
			var tall := (20 + posmod(floori(i / 2.0) * 43 + 18,37) if depth == 0 else 8 + posmod(floori(i / 3.0) * 31 + 12,27)) * k
			canvas.draw_rect(Rect2(at.x + i * wide,horizon - tall,wide + 1,tall),Color("#6d4059") if depth == 0 else Color("#513454"))
	shade(Vector2(view.position.x,horizon),Vector2(view.end.x,horizon),view.end,Vector2(view.position.x,view.end.y),Color("#5d3c50"),Color("#33213a"))
	# Two worn tracks cross in front of the depot and fade out whichever way they go.
	var clear := Color("#7a5264",0)
	var worn := Color("#7a5264",.75)
	for track: Array in [[Vector2(-.85,.9),Vector2(-.1,.9),Vector2(1.9,.9),Vector2(0,.09)],[Vector2(-.02,.1),Vector2(-.02,.9),Vector2(-.02,2.1),Vector2(.09,0)]]:
		for half: Array in [[track[0],track[1],clear,worn],[track[1],track[2],worn,clear]]:
			var from: Vector2 = half[0]
			var to: Vector2 = half[1]
			var side: Vector2 = track[3]
			canvas.draw_polygon(PackedVector2Array([p(from.x - side.x,from.y - side.y),p(to.x - side.x,to.y - side.y),p(to.x + side.x,to.y + side.y),p(from.x + side.x,from.y + side.y)]),PackedColorArray([half[2],half[3],half[3],half[2]]))
	# Closed lockers in one long wall, which runs into the dusk.
	var depot: RefCounted = get_script().new(canvas,at + Vector2(-92,18) * k,150 * k)
	for i in 12:
		var x := .8 + i * .17
		var fade := pow(1.0 - i / 12.0,1.6)
		depot.quad(depot.p(x,-.42,.5),depot.p(x + .17,-.42,.5),depot.p(x + .17,-.14,.5),depot.p(x,-.14,.5),Color("#80607a",fade))
		depot.quad(depot.p(x,-.14,.5),depot.p(x + .17,-.14,.5),depot.p(x + .17,-.14),depot.p(x,-.14),Color("#5b3f57",fade))
		for z: float in [.03,.27]: depot.quad(depot.p(x + .015,-.139,z + .2),depot.p(x + .155,-.139,z + .2),depot.p(x + .155,-.139,z),depot.p(x + .015,-.139,z),Color("#6f4f68",fade))
	depot.soft(depot.p(0,.6),1.1,.5,Color("#f5bd88"),.2)
	depot.block(-.8,-.45,.8,.35,0,.64,Color("#a8757f"))
	for x: float in [-.64,.3]:
		depot.quad(depot.p(x,.351,.5),depot.p(x + .34,.351,.5),depot.p(x + .34,.351,.2),depot.p(x,.351,.2),Color("#f5bd88"))
		depot.beam(depot.p(x + .17,.352,.5),depot.p(x + .17,.352,.2),Color("#8b5f6e"),.02)
		depot.beam(depot.p(x,.352,.2),depot.p(x + .34,.352,.2),Color("#b98a8c"),.03)
	depot.quad(depot.p(-.16,.351,.48),depot.p(.13,.351,.48),depot.p(.13,.351),depot.p(-.16,.351),Color("#332442"))
	depot.quad(depot.p(.801,.1,.46),depot.p(.801,-.2,.46),depot.p(.801,-.2,.2),depot.p(.801,.1,.2),Color("#3b2946"))
	depot.gable(-.88,-.54,.88,.4,.64,.36,Color("#8a6079"))
	depot.quad(depot.p(-.88,.4,.64),depot.p(.88,.4,.64),depot.p(.88,.4,.6),depot.p(-.88,.4,.6),Color("#5b3f57"))
	depot.block(-.26,.35,.23,.52,0,.05,Color("#7d5767"))
	# The framed doorway stands by itself. What its specks are is not said anywhere.
	var door: RefCounted = get_script().new(canvas,at + Vector2(168,22) * k,84 * k)
	door.soft(door.p(0,.3),1.0,.5,Color("#8e5172"),.3)
	door.block(-.85,-.4,.85,.4,0,.12,Color("#5e3f58"))
	door.block(-.62,-.14,.62,.14,.12,2.1,Color("#8e5172"))
	door.quad(door.p(-.46,.141,1.94),door.p(.46,.141,1.94),door.p(.46,.141,.12),door.p(-.46,.141,.12),Color("#4b325b"))
	for i in 18:
		var x := -.42 + (i * 37 % 80) / 100.0
		var z := .2 + (i * 47 % 164) / 100.0
		door.quad(door.p(x,.142,z + .045),door.p(x + .045,.142,z + .045),door.p(x + .045,.142,z),door.p(x,.142,z),Color("#bc84b7"))
	for stone: Array in [[-.5,1.32,.05],[.75,1.12,.06],[-.75,1.22,.04],[1.2,.1,.04]]: block(stone[0] - stone[2],stone[1] - stone[2],stone[0] + stone[2],stone[1] + stone[2],0,stone[2],Color("#6a4a5c"))
	soft(p(-.9,.95),.05,.025,Color.BLACK,.4)
	beam(p(-.9,.95),p(-.9,.95,.6),Color("#2c1d33"),.013)
	block(-.95,.91,-.85,.99,.58,.63,Color("#4a3247"))

func abyssal() -> void:
	far = Vector2.ONE
	for side in 2:
		shade(w(side,-1,1.0),w(side,1,1.0),w(side,1,.2),w(side,-1,.2),Color("#071a2b"),Color("#1b4a64") if side == 0 else Color("#153d55"))
		for i in 9: on_wall(side,-1.0 + i * .22,-.78 + i * .22,.2,.27 + ((i * 5 + side * 3) % 7) / 60.0,Color("#123248") if side == 0 else Color("#0f2a3d"))
		for i in 34:
			var x := -.94 + (i * 71 % 186) / 100.0
			var z := .34 + (i * i * 29 % 56) / 100.0
			on_wall(side,x,x + .009,z,z + .018,Color("#3f8794",.8))
		var frame := Color("#3d6d7b") if side == 0 else Color("#315c6a")
		on_wall(side,-1,1,0,.22,frame.darkened(.35))
		on_wall(side,-1,1,.2,.27,frame)
		on_wall(side,-1,1,.92,1.02,frame)
		for i in 4: on_wall(side,-1 + i * .64,-.92 + i * .64,.2,1.0,Color("#518996") if side == 0 else Color("#3f7280"))
	coping(1.02,Color("#5f97a4"))
	ground_floor(Color("#20465a"),Color("#1b3b4c"),Color("#132c3b"),8,8)
	pool(.1,.3,.8,.42,Color("#80d9e2"),.26)
	# Card drawers under the glass, with blank holders, and closed boxes on a shelf.
	quad(p(-.7,-.7),p(1,-.7),p(1,-.62),p(-.7,-.62),Color(0,0,0,.25))
	block(-.72,-.98,.98,-.72,0,.3,Color("#2f8b98"))
	for i in 10:
		for row in 2:
			var x := -.7 + i * .168
			var z := .03 + row * .135
			quad(p(x,-.719,z + .115),p(x + .15,-.719,z + .115),p(x + .15,-.719,z),p(x,-.719,z),Color("#1d5665"))
			quad(p(x + .045,-.718,z + .085),p(x + .105,-.718,z + .085),p(x + .105,-.718,z + .055),p(x + .045,-.718,z + .055),Color("#4b98a3"))
	block(-.98,-.6,-.74,.94,0,.3,Color("#2b7f8c"))
	for i in 9:
		for row in 2:
			var y := .92 - i * .168
			var z := .03 + row * .135
			quad(p(-.739,y,z + .115),p(-.739,y - .15,z + .115),p(-.739,y - .15,z),p(-.739,y,z),Color("#143f4c"))
			quad(p(-.738,y - .045,z + .085),p(-.738,y - .105,z + .085),p(-.738,y - .105,z + .055),p(-.738,y - .045,z + .055),Color("#36737e"))
	block(-.98,.4,-.72,.96,.3,.84,Color("#235f70"))
	for row in 2:
		quad(p(-.719,.93,.55 + row * .25),p(-.719,.43,.55 + row * .25),p(-.719,.43,.34 + row * .25),p(-.719,.93,.34 + row * .25),Color("#0b2f3e"))
		for i in 5: quad(p(-.718,.92 - i * .098,.52 + row * .25),p(-.718,.84 - i * .098,.52 + row * .25),p(-.718,.84 - i * .098,.34 + row * .25),p(-.718,.92 - i * .098,.34 + row * .25),Color("#2b6472"))
	table(-.3,.0,.62,.5,.26,Color("#3f7886"))
	soft(p(.34,.2,.3),.3,.15,Color("#b8f1f5"),.4)
	block(-.2,.14,.08,.36,.3,.36,Color("#28596a"))
	for x: float in [-.13,-.0]: quad(p(x,.361,.35),p(x + .03,.361,.35),p(x + .03,.361,.325),p(x,.361,.325),Color("#80b9c2"))
	block(.22,.26,.44,.42,.3,.31,Color("#c3e2e2"))
	lamp_on(.48,.1,.3,Color("#80d9e2"),Color("#4d8490"))
	chair(.18,.68,Color("#2c6373"))

func poolnet() -> void:
	far = Vector2.ONE
	for side in 2:
		var wall := Color("#a9cbc1") if side == 0 else Color("#97bbb1")
		on_wall(side,-1,1,0,.98,wall)
		on_wall(side,-1,1,.84,.98,wall.lightened(.12))
		on_wall(side,-1,1,0,.14,Color("#86aca5") if side == 0 else Color("#779d96"))
		for i in 21: beam(w(side,-1 + i * .1,0),w(side,-1 + i * .1,.98),wall.darkened(.1),.003)
		for i in 10: beam(w(side,-1,i * .1),w(side,1,i * .1),wall.darkened(.1),.003)
	coping(.98,Color("#cfe3da"))
	# A plain ventilation grille. Whether air comes out of it cannot be seen here.
	on_wall(0,-.42,.1,.6,.76,Color("#c3dad1"))
	on_wall(0,-.4,.08,.62,.74,Color("#5d7f7b"))
	for i in 4: on_wall(0,-.4,.08,.635 + i * .028,.645 + i * .028,Color("#8fb0a9"))
	ground_floor(Color("#d3dfd1"),Color("#cbd8ca"),Color("#aec4bc"),14,14)
	for x: float in [-.6,.5]:
		quad(p(x - .02,-.82),p(x + .2,-.82),p(x + .2,-.6),p(x - .02,-.6),Color("#7e9f97",.45))
		_column(x,-.84)
	for y: float in [-.36,.5]:
		quad(p(-.86,y - .02),p(-.6,y - .02),p(-.6,y + .18),p(-.86,y + .18),Color("#7e9f97",.45))
		_column(-.84,y)
	# The pool: a rim, the two inner walls that can be seen, and still water below them.
	block(-.5,-.5,.86,.76,0,.03,Color("#7fb5af"))
	var a := p(-.42,-.42,.03)
	var b := p(.78,-.42,.03)
	var c := p(.78,.68,.03)
	var d := p(-.42,.68,.03)
	canvas.draw_polygon(PackedVector2Array([a,b,c,d]),PackedColorArray([Color("#1f606d"),Color("#28737f"),Color("#3f9aa3"),Color("#2f838f")]))
	var opening := PackedVector2Array([a,b,c,d])
	within(PackedVector2Array([a,b,p(.78,-.42,-.1),p(-.42,-.42,-.1)]),opening,Color("#8fc7bf"))
	within(PackedVector2Array([d,a,p(-.42,-.42,-.1),p(-.42,.68,-.1)]),opening,Color("#78b1aa"))
	for i in 9: beam(p(-.42 + i * .12,-.42,.03),p(-.42 + i * .12,-.42,-.1),Color("#6fa59f"),.003)
	for i in 8: beam(p(-.42,-.42 + i * .12,.03),p(-.42,-.42 + i * .12,-.1),Color("#5f958f"),.003)
	# Reflections, as they lie in one moment.
	for x: float in [-.2,.16]: shade(p(x,-.42,-.1),p(x + .14,-.42,-.1),p(x + .14,-.42,-.42),p(x,-.42,-.42),Color("#6cc0b1",.4),Color("#6cc0b1",0))
	for i in 15:
		var x := -.24 + (i * 37 % 84) / 100.0
		var y := -.1 + (i * 53 % 68) / 100.0
		beam(p(x,y),p(x + .07 + (i % 3) * .03,y),Color("#7fd0c0",.75),.007)
	canvas.draw_polyline(PackedVector2Array([a,b,c,d,a]),Color("#9aeccf"),1.0)
	# Two shallow steps at the near corner.
	quad(p(.5,.68,.03),p(.78,.68,.03),p(.78,.4,.03),p(.5,.4,.03),Color("#5fb0b0",.75))
	quad(p(.62,.68,.03),p(.78,.68,.03),p(.78,.52,.03),p(.62,.52,.03),Color("#86c8c2"))
	quad(p(-.92,.8),p(-.3,.8),p(-.3,.98),p(-.92,.98),Color("#7e9f97",.35))
	for x: float in [-.86,-.4]: block(x,.82,x + .06,.94,0,.12,Color("#8aa9a2"))
	block(-.92,.8,-.3,.96,.12,.15,Color("#b9ccc2"))
	block(-.72,.84,-.5,.94,.15,.165,Color("#f1f4e8"))

func _column(x: float, y: float) -> void:
	block(x - .09,y - .09,x + .09,y + .09,0,.06,Color("#b9d0c6"))
	quad(p(x - .07,y + .07,.98),p(x + .07,y + .07,.98),p(x + .07,y + .07,.06),p(x - .07,y + .07,.06),Color("#d9e6de"))
	quad(p(x + .07,y + .07,.98),p(x + .07,y - .07,.98),p(x + .07,y - .07,.06),p(x + .07,y + .07,.06),Color("#93b5ad"))
	quad(p(x - .07,y - .07,.98),p(x + .07,y - .07,.98),p(x + .07,y + .07,.98),p(x - .07,y + .07,.98),Color("#edf5ef"))
