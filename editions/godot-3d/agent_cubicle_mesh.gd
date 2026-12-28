extends RefCounted
## Original, empty office furniture. The previous solid collision volumes
## remain authoritative; visible knee recesses are not new walkable space.
## No computers, people, occupancy, agent activity, storage or permissions.
const Geometry=preload("res://memory_shelving.gd")
const Surfaces=preload("res://atrium_surfaces.gd")
const DESK_SIZE:=Vector3(1.6,.8,2.3)
const TOP_SIZE:=Vector3(1.6,.15,2.3)
const PARTITION_SIZE:=Vector3(3.2,1.7,.18)
const DESK_TRIANGLES:=772
const TOP_TRIANGLES:=88
const PARTITION_TRIANGLES:=220

static func _surface(material:StandardMaterial3D) -> SurfaceTool:
	var surface:=SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	surface.set_material(material)
	return surface

static func _valid(mesh:ArrayMesh,size:Vector3,surfaces:int,triangles:int) -> bool:
	if mesh.get_surface_count()!=surfaces or not mesh.get_aabb().position.is_equal_approx(-size*.5) or not mesh.get_aabb().size.is_equal_approx(size):return false
	var vertices:=0
	for i in mesh.get_surface_count():vertices+=mesh.surface_get_array_len(i)
	return vertices==triangles*3

static func desk() -> ArrayMesh:
	var mesh:=ArrayMesh.new()
	var cabinet:=_surface(Geometry._finish("Office satin walnut cabinet",Color("#827667"),.57,.0))
	# Two supporting drawer cabinets at the old long ends and a narrow
	# top rail. Empty center knee space; both visitor-facing sides match.
	for side:int in [-1,1]:
		Geometry._box(cabinet,Vector3(0,-.02,side*.84),Vector3(1.52,.76,.62),.018)
	Geometry._box(cabinet,Vector3(0,.37,0),Vector3(1.46,.06,1.06))
	cabinet.commit(mesh)
	var drawer:=_surface(Geometry._finish("Office beveled laminate drawer face",Color("#a89880"),.5,0.0))
	for x:int in [-1,1]:
		for z:int in [-1,1]:
			for y:float in [-.24,-.04,.16]:
				Geometry._box(drawer,Vector3(x*.766,y,z*.84),Vector3(.036,.17,.52),.006)
	drawer.commit(mesh)
	var handle:=_surface(Geometry._finish("Office inert satin bronze pulls",Color("#655b49"),.44,.56))
	for x:int in [-1,1]:
		for z:int in [-1,1]:
			for y:float in [-.24,-.04,.16]:
				Geometry._box(handle,Vector3(x*.792,y,z*.84),Vector3(.016,.028,.24))
	handle.commit(mesh)
	return mesh if _valid(mesh,DESK_SIZE,3,DESK_TRIANGLES) else null

static func top() -> ArrayMesh:
	var mesh:=ArrayMesh.new()
	var board:=_surface(Geometry._finish("Office warm laminate worktop",Color("#c4bca9"),.46,0.0))
	Geometry._box(board,Vector3(0,.015,0),Vector3(1.6,.12,2.3),.018)
	board.commit(mesh)
	var edging:=_surface(Geometry._finish("Office darker worktop edge",Color("#837462"),.61,0.0))
	Geometry._box(edging,Vector3(0,-.06,0),Vector3(1.6,.03,2.3),.006)
	edging.commit(mesh)
	return mesh if _valid(mesh,TOP_SIZE,2,TOP_TRIANGLES) else null

static func partition() -> ArrayMesh:
	var textures:=Surfaces.textures("fabric")
	var material:=Surfaces.finish(Geometry._finish("Office subdued woven fabric",Color("#676e67"),.87,0.0),"fabric",textures)
	if material==null:return null
	material.resource_name="Office subdued woven fabric"
	var mesh:=ArrayMesh.new()
	var frame:=_surface(Geometry._finish("Office painted metal partition trim",Color("#444b46"),.56,.20))
	for side:int in [-1,1]:
		Geometry._box(frame,Vector3(side*1.55,0,0),Vector3(.10,1.7,.18),.008)
		Geometry._box(frame,Vector3(0,side*.8,0),Vector3(3.0,.10,.18),.008)
	frame.commit(mesh)
	var panel:=_surface(material)
	Geometry._box(panel,Vector3.ZERO,Vector3(3.0,1.5,.12),.012)
	panel.commit(mesh)
	return mesh if _valid(mesh,PARTITION_SIZE,2,PARTITION_TRIANGLES) else null
