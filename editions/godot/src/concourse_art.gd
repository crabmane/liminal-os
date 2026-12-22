extends "res://src/world_art.gd"
## Original isometric art for the proposed Service Concourse: each piece of the kit, drawn the
## same way wherever data/concourse.json puts it. Painted by code, through one brush; only the
## walker moves.
##
## Here x and y are metres on the walking grid, z is metres up, and s is the width of one cell.

## Heights are drawn low, as in a cutaway model, so that no wall hides the floor behind it.
const RISE := .85

var ceramic: Color
var concrete: Color
var steel: Color
var tube: Color
var tactile: Color
var shadow: Color

func dress(palette: Dictionary) -> void:
	ceramic = Color(palette.ceramic)
	concrete = Color(palette.concrete)
	steel = Color(palette.steel)
	tube = Color(palette.fluorescent)
	tactile = Color(palette.tactile)
	shadow = Color(palette.shadow)

func p(x: float, y: float, z: float = 0.0) -> Vector2:
	return at + Vector2((x - y) * s * .5,(x + y) * s * .25 - z * RISE * s * .25)

## A place on the wall from a to b: metres along it and metres up.
func on(a: Vector2, b: Vector2, along: float, z: float) -> Vector2:
	var q := a + (b - a).normalized() * along
	return p(q.x,q.y,z)

func face(a: Vector2, b: Vector2, from: float, to: float, z0: float, z1: float, color: Color) -> void:
	quad(on(a,b,from,z1),on(a,b,to,z1),on(a,b,to,z0),on(a,b,from,z0),color)

func behind(size: Vector2) -> void:
	shade(Vector2.ZERO,Vector2(size.x,0),size,Vector2(0,size.y),shadow.darkened(.3),shadow.lightened(.03))

## The track bed below the platform's edge. It runs on into the dark at both ends.
func track(bed: Rect2) -> void:
	var low := -1.1
	var y0 := bed.position.y
	var y1 := bed.end.y
	var x0 := bed.position.x
	var x1 := bed.end.x
	var ground := concrete.darkened(.62)
	for part: Array in [[x0 - 1.4,x0,0.0,1.0],[x0,x1,1.0,1.0],[x1,x1 + 1.8,1.0,0.0]]:
		var left := Color(ground,part[2])
		var right := Color(ground,part[3])
		canvas.draw_polygon(PackedVector2Array([p(part[0],y0,low),p(part[1],y0,low),p(part[1],y1 - .5,low),p(part[0],y1 - .5,low)]),PackedColorArray([left,right,right,left]))
		canvas.draw_polygon(PackedVector2Array([p(part[0],y1 - .5,low),p(part[1],y1 - .5,low),p(part[1],y1,low),p(part[0],y1,low)]),PackedColorArray([left,right,Color(ground,0),Color(ground,0)]))
	shade(p(x0,y0),p(x1,y0),p(x1,y0,low),p(x0,y0,low),concrete.darkened(.45),shadow.darkened(.3))
	for i in 150:
		var x := x0 + fposmod(i * .618034,1.0) * (x1 - x0)
		var y := y0 + .15 + fposmod(i * .7548,1.0) * (y1 - y0 - .7)
		oval(p(x,y,low),s * .035,concrete.darkened(.5 if i % 3 else .38))
	for i in int((x1 - x0) / .8):
		var x := x0 + .25 + i * .8
		quad(p(x,y0 + .55,low),p(x + .28,y0 + .55,low),p(x + .28,y0 + 2.45,low),p(x,y0 + 2.45,low),concrete.darkened(.74))
	for y: float in [y0 + .9,y0 + 2.1]:
		beam(p(x0 - .4,y,low),p(x1 + .5,y,low),shadow.darkened(.4),.075)
		beam(p(x0 - .4,y,low + .12),p(x1 + .5,y,low + .12),steel.lightened(.28),.04)

## What was never dug out: between the corridor's floor and the wall behind the overlook.
func solid(area: Rect2) -> void:
	quad(p(area.position.x,area.position.y),p(area.end.x,area.position.y),p(area.end.x,area.end.y),p(area.position.x,area.end.y),concrete.darkened(.6))

## The thickness of a floor below its two near edges.
func slab(area: Rect2, deep: float) -> void:
	var x0 := area.position.x
	var x1 := area.end.x
	var y0 := area.position.y
	var y1 := area.end.y
	quad(p(x0,y1),p(x1,y1),p(x1,y1,-deep),p(x0,y1,-deep),concrete.darkened(.55))
	quad(p(x1,y1),p(x1,y0),p(x1,y0,-deep),p(x1,y1,-deep),concrete.darkened(.68))

func floor_cell(x: int, y: int, base: Color) -> void:
	var color := base.lightened(.06) if posmod((x >> 1) + (y >> 1),2) == 0 else base
	# Some slabs are older than others, always the same ones.
	color = color.darkened(.018 * ((x * 7 + y * 13) % 5))
	quad(p(x,y),p(x + 1,y),p(x + 1,y + 1),p(x,y + 1),color)
	canvas.draw_polyline(PackedVector2Array([p(x,y + 1),p(x,y),p(x + 1,y)]),base.darkened(.16),1.0)

## The light of a tube on the floor below it. It ends where the floor of its zone does.
func lit_floor(area: Rect2, middle: Vector2, wide: float) -> void:
	var edge := PackedVector2Array([p(area.position.x,area.position.y),p(area.end.x,area.position.y),p(area.end.x,area.end.y),p(area.position.x,area.end.y)])
	var centre := p(middle.x,middle.y)
	var reach := Vector2(wide,wide * .5) * s
	for i in 20:
		var slice := PackedVector2Array([centre,centre + Vector2.from_angle(TAU * i / 20) * reach,centre + Vector2.from_angle(TAU * (i + 1) / 20) * reach])
		for part: PackedVector2Array in Geometry2D.intersect_polygons(slice,edge):
			var colors := PackedColorArray()
			for point: Vector2 in part: colors.append(Color(tube,.34 * clampf(1.0 - ((point - centre) / reach).length(),0,1)))
			canvas.draw_polygon(part,colors)

func tactile_strip(area: Rect2) -> void:
	var y0 := area.position.y
	quad(p(area.position.x,y0 + .1),p(area.end.x,y0 + .1),p(area.end.x,y0 + .78),p(area.position.x,y0 + .78),tactile)
	quad(p(area.position.x,y0 + .84),p(area.end.x,y0 + .84),p(area.end.x,y0 + 1),p(area.position.x,y0 + 1),ceramic.darkened(.1))
	for i in int(area.size.x) * 3:
		for row in 2:
			var spot := p(area.position.x + (i + .5) / 3.0,y0 + .29 + row * .3)
			oval(spot + Vector2(0,s * .008),s * .055,tactile.darkened(.42))
			oval(spot,s * .042,tactile.lightened(.22))

func wall(a: Vector2, b: Vector2, h: float, tiled: bool) -> void:
	var long := a.distance_to(b)
	# The wall that runs down to the left is turned away from the light.
	var dim := .0 if is_equal_approx(a.y,b.y) else .14
	var color := (ceramic.darkened(.26) if tiled else concrete.darkened(.24)).darkened(dim)
	shade(on(a,b,0,h),on(a,b,long,h),on(a,b,long,0),on(a,b,0,0),color,color.darkened(.16))
	if tiled:
		for i in range(1,int(long * 2)): canvas.draw_line(on(a,b,i * .5,0),on(a,b,i * .5,h),color.darkened(.12),1.0)
		for row in range(1,int(h / .6)): canvas.draw_line(on(a,b,0,row * .6),on(a,b,long,row * .6),color.darkened(.12),1.0)
		face(a,b,0,long,1.2,1.42,steel.darkened(dim))
		face(a,b,0,long,0,.2,color.darkened(.45))
	else:
		face(a,b,0,long,0,1.0,steel.darkened(.22 + dim))
		face(a,b,0,long,1.0,1.08,ceramic.darkened(.3 + dim))
		face(a,b,0,long,0,.14,shadow)
		for i in range(1,ceili(long / 2)): canvas.draw_line(on(a,b,i * 2,1.08),on(a,b,i * 2,h),color.darkened(.24),1.0)
		for i in int(long): for z: float in [1.5,2.2]: canvas.draw_rect(Rect2(on(a,b,i + .5,z),Vector2.ONE * maxf(1.0,s * .03)),color.darkened(.24))
	# dw_ceiling_2m: the ceiling is cut away, so only its edge is drawn, along the top of the wall.
	var back := Vector2(0,-.2) if is_equal_approx(a.y,b.y) else Vector2(-.2,0)
	if is_equal_approx(a.y,b.y): quad(p(b.x,b.y,h),p(b.x,b.y - .2,h),p(b.x,b.y - .2,0),p(b.x,b.y,0),color.darkened(.45))
	var corner := .2 if is_equal_approx(a.y,b.y) else 0.0
	if not is_equal_approx(a.y,b.y): quad(p(b.x - .2,b.y,h),p(b.x,b.y,h),p(b.x,b.y,0),p(b.x - .2,b.y,0),color.darkened(.45))
	quad(p(a.x + back.x - corner,a.y + back.y,h),p(b.x + back.x,b.y + back.y,h),p(b.x,b.y,h),p(a.x - corner,a.y,h),color.lightened(.3))

## `start` is where the wall behind it begins.
func fluorescent(a: Vector2, b: Vector2, h: float, start: float) -> void:
	var long := a.distance_to(b)
	# Its light on the wall ends where the wall does.
	var middle := on(a,b,long / 2,h - .42)
	var from := maxf(-1.6,start - a.x)
	var wall_face := PackedVector2Array([on(a,b,from,h),on(a,b,long + 1.6,h),on(a,b,long + 1.6,0),on(a,b,from,0)])
	var reach := Vector2(1.5,.95) * s
	for i in 20:
		var slice := PackedVector2Array([middle,middle + Vector2.from_angle(TAU * i / 20) * reach,middle + Vector2.from_angle(TAU * (i + 1) / 20) * reach])
		for part: PackedVector2Array in Geometry2D.intersect_polygons(slice,wall_face):
			var colors := PackedColorArray()
			for point: Vector2 in part: colors.append(Color(tube,.3 * clampf(1.0 - ((point - middle) / reach).length(),0,1)))
			canvas.draw_polygon(part,colors)
	face(a,b,-.06,long + .06,h - .6,h - .24,steel.darkened(.35))
	face(a,b,0,long,h - .52,h - .32,tube.lightened(.35))

func doorway(a: Vector2, b: Vector2) -> void:
	var long := a.distance_to(b)
	face(a,b,-.14,long + .14,0,2.3,ceramic.darkened(.2))
	face(a,b,0,long,0,2.12,shadow.darkened(.45))
	shade(on(a,b,long * .25,1.9),on(a,b,long * .75,1.9),on(a,b,long * .9,0),on(a,b,long * .1,0),Color(tube,0),Color(tube,.2))

func directory(a: Vector2, b: Vector2) -> void:
	var long := a.distance_to(b)
	face(a,b,-.08,long + .08,.42,2.12,ceramic.darkened(.12))
	face(a,b,0,long,.5,2.04,shadow)
	# Twelve rows in two columns, as the sign lists them.
	for i in 12:
		var x := .12 + (i / 6) * long * .5
		var z := 1.86 - (i % 6) * .225
		face(a,b,x,x + .14,z - .1,z,tactile)
		face(a,b,x + .22,x + .5 + (i * 5 % 4) * .08,z - .09,z - .01,tube)

func service_sign(a: Vector2, b: Vector2) -> void:
	var long := a.distance_to(b)
	face(a,b,-.05,long + .05,.95,2.05,shadow)
	face(a,b,0,long,1.0,2.0,tactile)
	face(a,b,.24,long - .55,1.4,1.6,shadow)
	canvas.draw_colored_polygon(PackedVector2Array([on(a,b,long - .7,1.86),on(a,b,long - .2,1.5),on(a,b,long - .7,1.14)]),shadow)

func shutter(a: Vector2, b: Vector2) -> void:
	var long := a.distance_to(b)
	face(a,b,-.12,long + .12,0,2.4,shadow)
	face(a,b,0,long,.1,2.4,steel)
	for i in 9: face(a,b,0,long,.16 + i * .25,.23 + i * .25,steel.darkened(.32))
	face(a,b,0,long,0,.12,concrete)
	face(a,b,-.12,long + .12,2.36,2.72,steel.lightened(.14))
	face(a,b,long * .46,long * .54,.1,.34,tactile)

func utility_box(a: Vector2, b: Vector2) -> void:
	var long := a.distance_to(b)
	beam(on(a,b,long * .5,1.7),on(a,b,long * .5,2.8),steel.lightened(.1),.04)
	face(a,b,0,long,.75,1.75,shadow)
	face(a,b,.06,long - .06,.8,1.7,steel.lightened(.2))
	face(a,b,long * .72,long * .8,1.15,1.4,shadow)

func column(x: float, y: float, h: float) -> void:
	# The one in the corner stands inside the room, and no shadow climbs a wall.
	var ring := PackedVector2Array()
	for i in 16: ring.append(p(x + .1,y + .3) + Vector2(cos(TAU * i / 16),sin(TAU * i / 16) * .5) * s * .3)
	for part: PackedVector2Array in Geometry2D.intersect_polygons(ring,PackedVector2Array([p(0,y),p(x + 1,y),p(x + 1,y + 1),p(0,y + 1)])): canvas.draw_colored_polygon(part,Color(0,0,0,.22))
	block(maxf(0,x - .2),y,x + .2,y + .3,0,h,concrete.lightened(.2))
	block(maxf(0,x - .24),y,x + .24,y + .34,0,.24,steel)

func bench(a: Vector2, b: Vector2) -> void:
	# Both benches stand along the overlook's back wall, a little short of the columns.
	a.x += .3
	b.x -= .3
	var end := b + Vector2(0,.5)
	quad(p(a.x,a.y + .1),p(end.x,a.y + .1),p(end.x,end.y + .12),p(a.x,end.y + .12),Color(0,0,0,.25))
	for t: float in [.12,.82]:
		var leg := a.lerp(b,t)
		block(leg.x,leg.y + .1,leg.x + .12,leg.y + .45,0,.4,steel.darkened(.15))
	block(a.x,a.y + .04,end.x,end.y,.4,.52,ceramic)
	for i in range(1,4): canvas.draw_line(p(a.x,a.y + .04 + i * .115,.52),p(end.x,a.y + .04 + i * .115,.52),ceramic.darkened(.25),1.0)

func railing(a: Vector2, b: Vector2) -> void:
	var long := a.distance_to(b)
	for i in int(long) + 1: beam(on(a,b,i,0),on(a,b,i,1.1),steel.lightened(.12),.055 if i % 2 == 0 else .03)
	for z: float in [.4,.75]: beam(on(a,b,0,z),on(a,b,long,z),steel.lightened(.2),.03)
	beam(on(a,b,0,1.1),on(a,b,long,1.1),steel.lightened(.42),.06)
