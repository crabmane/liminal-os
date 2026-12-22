extends RefCounted
## Original isometric art for the colony map: one small building for each district, all made
## of a few solid shapes. Everything is painted by code, through one brush, and nothing moves.
##
## A place on a district's plate is x (towards the lower right), y (towards the lower left)
## and z (up). The plate reaches from -1 to 1 in x and y; s is half its width on the canvas.

const GLASS := Color("#bfeaf5")
const LAMP := Color("#ffe3a6")
const NIGHT := Color("#12142b")

var canvas: RefCounted
var at: Vector2
var s: float

func _init(brush: RefCounted, centre: Vector2, half_width: float) -> void:
	canvas = brush
	at = centre
	s = half_width

static var _light: GradientTexture2D

## A soft round light, flattened like everything that lies on the floor. It ends at the outline
## `within`, when one is given.
static func glow(on: Control, centre: Vector2, radius: float, color: Color, strength: float, within := PackedVector2Array()) -> void:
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
	var box := Rect2(centre - Vector2(radius, radius * .6), Vector2(radius * 2, radius * 1.2))
	if within.is_empty():
		on.draw_texture_rect(_light, box, false, Color(color, strength))
		return
	var around := PackedVector2Array([box.position, Vector2(box.end.x, box.position.y), box.end, Vector2(box.position.x, box.end.y)])
	for part: PackedVector2Array in Geometry2D.intersect_polygons(around, within):
		var places := PackedVector2Array()
		for corner: Vector2 in part: places.append((corner - box.position) / box.size)
		on.draw_colored_polygon(part, Color(color, strength), places, _light)

func p(x: float, y: float, z: float = 0.0) -> Vector2:
	return at + Vector2((x - y) * s * .5, (x + y) * s * .25 - z * s * .5)

func quad(a: Vector2, b: Vector2, c: Vector2, d: Vector2, color: Color) -> void:
	canvas.draw_colored_polygon(PackedVector2Array([a,b,c,d]),color)

## A solid block: lit on top, half lit towards the lower left, dark towards the lower right.
func block(x0: float, y0: float, x1: float, y1: float, z0: float, z1: float, color: Color) -> void:
	quad(p(x0,y1,z1),p(x1,y1,z1),p(x1,y1,z0),p(x0,y1,z0),color.darkened(.28))
	quad(p(x1,y1,z1),p(x1,y0,z1),p(x1,y0,z0),p(x1,y1,z0),color.darkened(.5))
	quad(p(x0,y0,z1),p(x1,y0,z1),p(x1,y1,z1),p(x0,y1,z1),color)
	canvas.draw_polyline(PackedVector2Array([p(x0,y1,z1),p(x1,y1,z1),p(x1,y0,z1)]),color.lightened(.3),1.0)

## Rows of windows on both faces that can be seen of a block.
func windows(x0: float, y0: float, x1: float, y1: float, z0: float, z1: float, across: int, rows: int, color: Color) -> void:
	for row in rows:
		var low := lerpf(z0,z1,(row + .25) / rows)
		var high := lerpf(z0,z1,(row + .75) / rows)
		for i in across:
			var a := (i + .25) / across
			var b := (i + .75) / across
			# Some are dark, always the same ones.
			var lit := color if (i * 5 + row * 3) % 4 != 1 else color.darkened(.65)
			quad(p(lerpf(x0,x1,a),y1,high),p(lerpf(x0,x1,b),y1,high),p(lerpf(x0,x1,b),y1,low),p(lerpf(x0,x1,a),y1,low),lit)
			quad(p(x1,lerpf(y1,y0,a),high),p(x1,lerpf(y1,y0,b),high),p(x1,lerpf(y1,y0,b),low),p(x1,lerpf(y1,y0,a),low),lit.darkened(.25))

## A pitched roof whose ridge runs along x.
func gable(x0: float, y0: float, x1: float, y1: float, z: float, rise: float, color: Color) -> void:
	var ridge := (y0 + y1) * .5
	quad(p(x0,y0,z),p(x1,y0,z),p(x1,ridge,z + rise),p(x0,ridge,z + rise),color.darkened(.35))
	quad(p(x0,ridge,z + rise),p(x1,ridge,z + rise),p(x1,y1,z),p(x0,y1,z),color)
	canvas.draw_colored_polygon(PackedVector2Array([p(x1,y0,z),p(x1,ridge,z + rise),p(x1,y1,z)]),color.darkened(.55))

## A round body seen from the side, such as a chimney or a drum.
func drum(x: float, y: float, z0: float, z1: float, radius: float, color: Color) -> void:
	var low := p(x,y,z0)
	var high := p(x,y,z1)
	var r := radius * s * .5
	for part: Array in [[-1.0,-.35,.12],[-.35,.35,.3],[.35,1.0,.52]]:
		canvas.draw_rect(Rect2(high.x + r * part[0],high.y,r * (part[1] - part[0]),low.y - high.y + r * .35),color.darkened(part[2]))
	oval(high,r,color.lightened(.08))

func oval(centre: Vector2, r: float, color: Color) -> void:
	var ring := PackedVector2Array()
	for i in 16: ring.append(centre + Vector2(cos(TAU * i / 16),sin(TAU * i / 16) * .5) * r)
	canvas.draw_colored_polygon(ring,color)

func tree(x: float, y: float, z: float, size: float, color: Color) -> void:
	var top := p(x,y,z)
	canvas.draw_line(p(x,y,z - .3),top,Color("#59402f"),maxf(1.0,s * .05))
	for leaf: Array in [[0.0,0.0,1.0,.25],[-.25,-.2,.72,0.0],[.1,-.45,.5,-.25]]:
		var shade: Color = color.darkened(leaf[3]) if leaf[3] >= 0 else color.lightened(-leaf[3])
		canvas.draw_circle(top + Vector2(leaf[0],leaf[1]) * size * s * .5,leaf[2] * size * s * .28,shade)

func beam(a: Vector2, b: Vector2, color: Color, width: float = .05) -> void:
	canvas.draw_line(a,b,color,maxf(1.0,s * width))

## The plate a district stands on, thick enough to float.
func plate(ground: Color, rim: Color) -> void:
	var deep := s * .3
	var drop := Vector2(0,deep)
	var left := p(-1,1)
	var front := p(1,1)
	var right := p(1,-1)
	quad(left,front,front + drop,left + drop * .8,ground.darkened(.42))
	quad(front,right,right + drop * .8,front + drop,ground.darkened(.62))
	quad(p(-1,-1),right,front,left,ground)
	for i in range(1,4):
		var t := -1.0 + i * .5
		canvas.draw_line(p(t,-1),p(t,1),ground.lightened(.09),1.0)
		canvas.draw_line(p(-1,t),p(1,t),ground.lightened(.09),1.0)
	canvas.draw_line(left + drop * .5,front + drop * .55,rim.darkened(.25),1.0)
	canvas.draw_line(front + drop * .55,right + drop * .5,rim.darkened(.45),1.0)
	canvas.draw_polyline(PackedVector2Array([left,p(-1,-1),right,front,left]),rim,1.5)

func building(id: String, color: Color) -> void:
	var wall := color.lerp(Color("#3a3d63"),.55)
	match id:
		"nexus":
			for corner: Array in [[-.72,-.72],[.72,-.72],[-.72,.72]]: _pylon(corner[0],corner[1],color)
			block(-.55,-.55,.55,.55,0,.35,wall)
			windows(-.55,-.55,.55,.55,.03,.32,4,1,LAMP)
			block(-.36,-.36,.36,.36,.35,1.15,wall.lightened(.08))
			windows(-.36,-.36,.36,.36,.38,1.12,3,4,color)
			block(-.2,-.2,.2,.2,1.15,1.6,color.darkened(.1))
			beam(p(0,0,1.6),p(0,0,2.15),color.lightened(.4))
			canvas.draw_circle(p(0,0,2.15),maxf(1.5,s * .07),Color.WHITE)
			_pylon(.72,.72,color)
		"mall":
			block(-.7,-.6,.7,.6,0,.4,wall)
			windows(-.7,-.6,.7,.6,.02,.3,6,1,LAMP)
			# A long glass vault over the main hall.
			var vault := PackedVector2Array()
			for i in 9: vault.append(p(.6,-.44 + i * .11,.4 + .38 * sin(PI * i / 8)))
			for i in 8:
				var a := -.44 + i * .11
				var rise := .4 + .38 * sin(PI * i / 8)
				var next := .4 + .38 * sin(PI * (i + 1) / 8)
				quad(p(-.6,a,rise),p(.6,a,rise),p(.6,a + .11,next),p(-.6,a + .11,next),GLASS.darkened(.5 - i * .06))
			canvas.draw_colored_polygon(vault,GLASS.darkened(.62))
			canvas.draw_polyline(vault,color,maxf(1.0,s * .03))
			for x: float in [-.6,-.2,.2]:
				beam(p(x,0,.78),p(x,.33,.55),color,.03)
				beam(p(x,.33,.55),p(x,.44,.4),color,.03)
			block(.3,.62,.62,.7,.1,.62,color)
		"engineering":
			block(-.7,-.65,.05,.1,0,1.0,wall)
			windows(-.7,-.65,.05,.1,.05,.95,3,4,color)
			block(.15,-.6,.7,.0,0,.55,wall.lightened(.06))
			windows(.15,-.6,.7,.0,.05,.5,3,2,LAMP)
			block(-.5,.3,.55,.7,0,.28,wall.darkened(.1))
			windows(-.5,.3,.55,.7,.04,.24,5,1,color)
			var mast := p(.42,-.3,1.75)
			beam(p(.42,-.3,.55),mast,Color("#ffc46b"),.06)
			beam(p(-.35,-.3,1.6),p(.85,-.3,1.6),Color("#ffc46b"))
			beam(mast,p(-.35,-.3,1.6),Color("#b98a4c"),.03)
			beam(mast,p(.85,-.3,1.6),Color("#b98a4c"),.03)
			beam(p(-.25,-.3,1.6),p(-.25,-.3,1.2),Color("#b98a4c"),.03)
		"archive":
			for step in 4:
				var w := .72 - step * .14
				var z := step * .32
				block(-w,-w,w,w,z,z + .32,wall.lightened(step * .06))
				windows(-w,-w,w,w,z + .04,z + .3,7 - step,1,color.lightened(.2) if step % 2 == 0 else LAMP)
			block(-.1,-.1,.1,.1,1.28,1.62,color)
		"observatory":
			block(-.68,-.68,.68,.68,0,.2,wall)
			drum(0,0,.2,.72,.85,wall.lightened(.12))
			_dome(p(0,0,.72),.85 * s * .5,color)
			block(.42,.42,.68,.68,.2,.42,wall.lightened(.1))
			windows(.42,.42,.68,.68,.22,.4,2,1,LAMP)
		"industrial":
			for x: float in [-.15,.4]:
				drum(x,-.52,0,1.45,.17,color.darkened(.3))
				drum(x,-.52,1.2,1.32,.18,Color("#e9e2d6"))
				for puff in 3:
					canvas.draw_circle(p(x,-.52,1.68 + puff * .3) + Vector2(puff * s * .08,0),s * (.09 + puff * .035),Color(.8,.78,.86,.34 - puff * .09))
			for i in 3:
				var x := -.7 + i * .42
				block(x,-.15,x + .4,.65,0,.42,wall)
				quad(p(x,-.15,.42),p(x,.65,.42),p(x + .4,.65,.75),p(x + .4,-.15,.75),wall.lightened(.16))
				quad(p(x + .4,-.15,.75),p(x + .4,.65,.75),p(x + .4,.65,.42),p(x + .4,-.15,.42),LAMP.darkened(.15))
				canvas.draw_colored_polygon(PackedVector2Array([p(x,.65,.42),p(x + .4,.65,.75),p(x + .4,.65,.42)]),wall.darkened(.3))
			windows(-.7,-.15,.54,.65,.06,.3,6,1,color)
		"residential":
			for house: Array in [[-.68,-.7,"#c9785f"],[.12,-.7,"#6f8fae"],[-.68,.1,"#8a7bb5"],[.12,.1,"#d09a58"]]:
				var x: float = house[0]
				var y: float = house[1]
				block(x,y,x + .55,y + .5,0,.38,Color("#d8cbb2").lerp(wall,.35))
				windows(x,y,x + .55,y + .5,.08,.34,2,1,LAMP)
				gable(x - .03,y - .04,x + .58,y + .54,.38,.34,Color(house[2]))
			tree(-.02,.78,.35,.36,Color("#79b886"))
			tree(.82,-.05,.35,.36,Color("#79b886"))
		"botanical":
			tree(-.6,-.6,.55,.7,color.darkened(.25))
			tree(.6,-.62,.5,.6,color.darkened(.35))
			block(-.5,-.45,.5,.45,0,.16,wall)
			for i in 8:
				var a := -.45 + i * .1125
				var rise := .16 + .72 * sin(PI * i / 8)
				var next := .16 + .72 * sin(PI * (i + 1) / 8)
				quad(p(-.5,a,rise),p(.5,a,rise),p(.5,a + .1125,next),p(-.5,a + .1125,next),color.lerp(GLASS,.3 + i * .06).darkened(.42 - i * .045))
			var arch := PackedVector2Array()
			for i in 9: arch.append(p(.5,-.45 + i * .1125,.16 + .72 * sin(PI * i / 8)))
			canvas.draw_colored_polygon(arch,color.darkened(.55))
			canvas.draw_polyline(arch,GLASS,1.0)
			for x: float in [-.5,-.17,.17]:
				beam(p(x,0,.88),p(x,.32,.66),GLASS,.025)
				beam(p(x,.32,.66),p(x,.45,.16),GLASS,.025)
			tree(-.62,.66,.42,.55,color)
			tree(.7,.6,.34,.44,color.lightened(.1))
		"midnight":
			block(-.7,-.7,-.2,-.2,0,1.35,wall.darkened(.25))
			windows(-.7,-.7,-.2,-.2,.05,1.3,3,6,Color("#8f7bd6"))
			block(.1,-.65,.6,-.15,0,.95,wall.darkened(.35))
			windows(.1,-.65,.6,-.15,.05,.9,3,4,LAMP)
			block(-.6,.1,-.05,.65,0,.7,wall.darkened(.3))
			windows(-.6,.1,-.05,.65,.05,.65,3,3,color)
			block(.2,.15,.7,.65,0,.4,wall.darkened(.2))
			quad(p(.24,.66,.36),p(.66,.66,.36),p(.66,.66,.12),p(.24,.66,.12),color)
			# A neon sign that stands clear of the tall block.
			beam(p(-.1,-.2,.75),p(-.1,-.2,1.5),color,.09)
			beam(p(-.1,-.2,.8),p(-.1,-.2,1.45),color.lightened(.65),.03)
		"dreamscape":
			quad(p(-.75,.05),p(.75,.05),p(.75,.75),p(-.75,.75),Color("#4f3f7d"))
			quad(p(-.65,.12),p(.65,.12),p(.65,.68),p(-.65,.68),Color("#8fd7e6"))
			for x: float in [-.35,.05,.4]: canvas.draw_line(p(x,.2),p(x + .15,.55),Color(1,1,1,.55),1.0)
			for x: float in [-.62,.42]: block(x,-.5,x + .2,-.3,0,1.05,color.lerp(Color.WHITE,.25).darkened(.08))
			block(-.7,-.55,.7,-.25,1.05,1.24,color.lerp(Color.WHITE,.35))
			canvas.draw_circle(p(-.1,-.4,.62),s * .15,Color("#fff3d6"))
			for stair in 4: block(-.32 + stair * .16,-.86,-.16 + stair * .16,-.64,1.45 + stair * .12,1.53 + stair * .12,color.lightened(.2))
		"backrooms":
			quad(p(-.8,-.8),p(.8,-.8),p(.8,.8),p(-.8,.8),Color("#a88f3f"))
			var paper := color.darkened(.08)
			for part: Array in [[-.8,-.8,.8,-.72],[-.8,-.72,-.72,.8],[-.3,-.72,-.22,-.1],[.2,-.4,.8,-.32],[-.72,.1,.1,.18],[.4,-.05,.48,.5],[-.2,.45,.4,.53],[-.72,.72,.2,.8],[.72,-.32,.8,.8]]:
				block(part[0],part[1],part[2],part[3],0,.42,paper)
			# Light panels where the ceiling would be.
			for lamp: Array in [[-.55,-.4],[.05,-.15],[.5,-.6],[-.4,.45],[.58,.2]]:
				var x: float = lamp[0]
				var y: float = lamp[1]
				quad(p(x - .1,y - .04,.66),p(x + .1,y - .04,.66),p(x + .1,y + .04,.66),p(x - .1,y + .04,.66),Color("#fffbe0"))
		"hypernet":
			block(-.75,-.75,.35,-.35,0,.62,wall)
			windows(-.75,-.75,.35,-.35,.05,.55,5,2,LAMP)
			block(.5,-.75,.75,-.5,0,1.5,wall.lightened(.08))
			canvas.draw_circle(p(.62,-.5,1.28),s * .058,Color("#fff6dd"))
			beam(p(.62,-.5,1.28),p(.62,-.5,1.36),NIGHT,.02)
			quad(p(-.95,.12),p(.95,.12),p(.95,.55),p(-.95,.55),NIGHT.lightened(.06))
			for y: float in [.2,.47]: canvas.draw_line(p(-.95,y),p(.95,y),Color("#8f94b8"),1.0)
			for x: float in [-.7,0,.7]: beam(p(x,-.05),p(x,-.05,.7),color)
			block(-.62,.2,.5,.46,.06,.36,GLASS.darkened(.12))
			windows(-.62,.2,.5,.46,.16,.34,7,1,NIGHT.lightened(.15))
			block(-.8,-.2,.8,.12,.7,.76,color.darkened(.05))

func _pylon(x: float, y: float, color: Color) -> void:
	block(x - .08,y - .08,x + .08,y + .08,0,.42,color.darkened(.35))
	canvas.draw_circle(p(x,y,.5),maxf(1.0,s * .045),LAMP)

func _dome(centre: Vector2, r: float, color: Color) -> void:
	for layer: Array in [[1.0,0.0,.42],[.82,-.1,.24],[.55,-.22,.05]]:
		var half := PackedVector2Array()
		for i in 13: half.append(centre + Vector2(-cos(PI * i / 12) * layer[0] + layer[1],-sin(PI * i / 12) * (.35 + layer[0] * .6)) * r)
		canvas.draw_colored_polygon(half,color.darkened(layer[2]))
	quad(centre + Vector2(.1,-.95) * r,centre + Vector2(.32,-.88) * r,centre + Vector2(.52,-.12) * r,centre + Vector2(.24,-.08) * r,NIGHT)
	canvas.draw_line(centre + Vector2(.3,-.55) * r,centre + Vector2(.72,-1.2) * r,Color("#e8ecff"),maxf(1.5,s * .07))
	oval(centre,r * .02,color)
