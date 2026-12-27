extends RefCounted
## Original passive housing for the two existing Research/Operations F
## consoles. Blank glass, no status, fake controls, light or data. MIT.
## Reuse the exact previously tested furniture chamfer geometry routine.
const Geometry=preload("res://memory_shelving.gd")
const BODY_SIZE:=Vector3(1.4,1.3,.52)
const DISPLAY_SIZE:=Vector3(1.20,.48,.06)
const BODY_TRIANGLES:=228
const DISPLAY_TRIANGLES:=60

static func _surface(label: String,tint: Color,rough:float,metal:float) -> SurfaceTool:
	var surface:=SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	surface.set_material(Geometry._finish(label,tint,rough,metal))
	return surface

static func _valid(mesh:ArrayMesh,size:Vector3,surfaces:int,triangles:int) -> bool:
	if mesh.get_surface_count()!=surfaces or not mesh.get_aabb().position.is_equal_approx(-size*.5) or not mesh.get_aabb().size.is_equal_approx(size): return false
	var vertices:=0
	for i in mesh.get_surface_count(): vertices+=mesh.surface_get_array_len(i)
	return vertices==triangles*3

static func body() -> ArrayMesh:
	var mesh:=ArrayMesh.new()
	var shell:=_surface("Console satin painted housing",Color("#4d605b"),.55,.12)
	# The original AABB is still the plinth and cap. The main body
	# is recessed behind the narrow front cabinet framing.
	Geometry._box(shell,Vector3(0,.025,-.04),Vector3(1.34,1.12,.44),.022)
	Geometry._box(shell,Vector3(0,-.58,0),Vector3(1.4,.14,.52),.018)
	Geometry._box(shell,Vector3(0,.60,0),Vector3(1.4,.10,.52),.014)
	for side: int in [-1,1]: Geometry._box(shell,Vector3(side*.65,.03,.21),Vector3(.10,1.06,.10))
	shell.commit(mesh)
	var panel:=_surface("Console inset service panel",Color("#35423e"),.77,.08)
	Geometry._box(panel,Vector3(0,.055,.205),Vector3(1.13,.78,.05))
	panel.commit(mesh)
	var grille:=_surface("Console passive metal ventilation",Color("#212e2c"),.53,.55)
	for y:float in [-.28,-.22,-.16,-.10,-.04]: Geometry._box(grille,Vector3(0,y,.239),Vector3(.78,.024,.018))
	grille.commit(mesh)
	return mesh if _valid(mesh,BODY_SIZE,3,BODY_TRIANGLES) else null

static func display() -> ArrayMesh:
	var mesh:=ArrayMesh.new()
	var bezel:=_surface("Console dark anodized bezel",Color("#2c3835"),.48,.48)
	for side: int in [-1,1]:
		Geometry._box(bezel,Vector3(0,side*.2175,0),Vector3(1.20,.045,.06))
		Geometry._box(bezel,Vector3(side*.5775,0,0),Vector3(.045,.39,.06))
	bezel.commit(mesh)
	# Blank, unlit smoked-glass appearance only. It is not a live display.
	var glass:=_surface("Console blank smoked green glass",Color("#536f64"),.29,.14)
	Geometry._box(glass,Vector3(0,0,-.013),Vector3(1.11,.39,.022))
	glass.commit(mesh)
	return mesh if _valid(mesh,DISPLAY_SIZE,2,DISPLAY_TRIANGLES) else null
