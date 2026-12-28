extends RefCounted
## Original, non-operational server cabinet appearance. No indicator lights,
## readings, moving fans or simulated device activity. Same visual bounds.
## All geometry and procedural finishes reuse the existing MIT authoring kit.
const Geometry=preload("res://memory_shelving.gd")
const Surfaces=preload("res://atrium_surfaces.gd")
const CASE_SIZE:=Vector3(1.8,2.7,1.2)
const TIER_SIZE:=Vector3(1.55,.22,.1)
const CASE_TRIANGLES:=44
const TIER_TRIANGLES:=380

static func _surface(material:StandardMaterial3D) -> SurfaceTool:
	var surface:=SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	surface.set_material(material)
	return surface

static func _valid(mesh:ArrayMesh,size:Vector3,surfaces:int,triangles:int) -> bool:
	if mesh.get_surface_count()!=surfaces or not mesh.get_aabb().position.is_equal_approx(-size*.5) or not mesh.get_aabb().size.is_equal_approx(size): return false
	var vertices:=0
	for i in mesh.get_surface_count():vertices+=mesh.surface_get_array_len(i)
	return vertices==triangles*3

static func casing() -> ArrayMesh:
	var textures:=Surfaces.textures("metal")
	var material:=Surfaces.finish(Geometry._finish("Rack powder-coated steel",Color("#414c50"),.68,.32),"metal",textures)
	if material==null:return null
	material.resource_name="Rack restrained brushed steel"
	material.metallic=.32
	material.normal_scale=.45
	var mesh:=ArrayMesh.new()
	var shell:=_surface(material)
	Geometry._box(shell,Vector3.ZERO,CASE_SIZE,.025)
	shell.commit(mesh)
	return mesh if _valid(mesh,CASE_SIZE,1,CASE_TRIANGLES) else null

static func tier() -> ArrayMesh:
	var mesh:=ArrayMesh.new()
	var frame:=_surface(Geometry._finish("Rack satin frame and slats",Color("#6b7676"),.58,.34))
	# Both aisle-facing sides use one non-directional shared mesh. Beveled
	# edges fit the unchanged old rectangular bounds, with open space
	# around the slats and a recessed opaque panel behind them.
	for side:int in [-1,1]:
		Geometry._box(frame,Vector3(side*.725,0,0),Vector3(.10,.22,.10),.007)
		Geometry._box(frame,Vector3(0,side*.0875,0),Vector3(1.35,.045,.10),.007)
	for side:int in [-1,1]:
		for x:float in [-.46,-.276,-.092,.092,.276,.46]:
			Geometry._box(frame,Vector3(x,0,side*.039),Vector3(.034,.11,.015))
		for x:float in [-.606,.606]:
			Geometry._box(frame,Vector3(x,0,side*.036),Vector3(.04,.105,.024))
	frame.commit(mesh)
	var backing:=_surface(Geometry._finish("Rack recessed passive vent",Color("#252e30"),.82,.08))
	Geometry._box(backing,Vector3.ZERO,Vector3(1.35,.135,.018))
	backing.commit(mesh)
	return mesh if _valid(mesh,TIER_SIZE,2,TIER_TRIANGLES) else null
