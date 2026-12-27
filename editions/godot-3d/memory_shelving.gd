extends RefCounted
## Original, empty, double-sided library shelving. Open compartments are
## passive scenery, not documents or user storage. One shared mesh, exact
## original 3.6 × 2.0 × .8 metre solid footprint. MIT.
const SIZE := Vector3(3.6,2,.8)
const TRIANGLES := 260

static func _tri(surface: SurfaceTool,a: Vector3,b: Vector3,c: Vector3,n: Vector3) -> void:
	# Godot front face winding is clockwise. Supply actual face normals.
	var vertices := [a,b,c] if (b-a).cross(c-a).dot(n)<0 else [a,c,b]
	for vertex: Vector3 in vertices:
		surface.set_normal(n)
		surface.add_vertex(vertex)

static func _quad(surface: SurfaceTool,a: Vector3,b: Vector3,c: Vector3,d: Vector3,n: Vector3) -> void:
	_tri(surface,a,b,c,n)
	_tri(surface,a,c,d,n)

static func _axis(index: int,sign_value: float) -> Vector3:
	var v:=Vector3.ZERO
	v[index]=sign_value
	return v

static func _box(surface: SurfaceTool,at: Vector3,size: Vector3,bevel:=0.0) -> void:
	var half:=size*.5
	var core:=half-Vector3.ONE*bevel
	# Six broad planar faces. A positive bevel adds twelve edge planes and
	# eight corner triangles; no shader or stacked decorative mesh nodes.
	for axis in 3:
		var u: int=(axis+1)%3
		var v: int=(axis+2)%3
		for side: int in [-1,1]:
			var center:=at+_axis(axis,half[axis]*side)
			var along_u:=_axis(u,core[u])
			var along_v:=_axis(v,core[v])
			_quad(surface,center-along_u-along_v,center+along_u-along_v,center+along_u+along_v,center-along_u+along_v,_axis(axis,side))
	if bevel<=0: return
	for free in 3:
		var u: int=(free+1)%3
		var v: int=(free+2)%3
		var span:=_axis(free,core[free])
		for su: int in [-1,1]:
			for sv: int in [-1,1]:
				var a:=at+_axis(u,half[u]*su)+_axis(v,core[v]*sv)
				var b:=at+_axis(u,core[u]*su)+_axis(v,half[v]*sv)
				_quad(surface,a-span,b-span,b+span,a+span,(_axis(u,su)+_axis(v,sv)).normalized())
	for sx: int in [-1,1]:
		for sy: int in [-1,1]:
			for sz: int in [-1,1]:
				var sign_v:=Vector3(sx,sy,sz)
				var corner:=at+sign_v*core
				_tri(surface,corner+Vector3(sx*bevel,0,0),corner+Vector3(0,sy*bevel,0),corner+Vector3(0,0,sz*bevel),sign_v.normalized())

static func _finish(name: String,tint: Color,rough: float,metal: float) -> StandardMaterial3D:
	var mat:=StandardMaterial3D.new()
	mat.resource_name=name
	mat.albedo_color=tint
	mat.roughness=rough
	mat.metallic=metal
	return mat

static func build() -> ArrayMesh:
	var mesh:=ArrayMesh.new()
	var shell:=SurfaceTool.new()
	shell.begin(Mesh.PRIMITIVE_TRIANGLES)
	shell.set_material(_finish("Memory walnut framing",Color("#756353"),.56,0.0))
	# Bilateral framing fits both shelf rows without rotating their nodes.
	for side: int in [-1,1]:
		_box(shell,Vector3(side*1.745,0,0),Vector3(.11,2,.8),.018)
		_box(shell,Vector3(0,side*.945,0),Vector3(3.38,.11,.8),.014)
	# Existing three front lips align with these actual interior shelf boards.
	for y: float in [-.7,-.1,.5]: _box(shell,Vector3(0,y,0),Vector3(3.38,.09,.8))
	_box(shell,Vector3.ZERO,Vector3(.10,1.78,.8))
	shell.commit(mesh)
	var backing:=SurfaceTool.new()
	backing.begin(Mesh.PRIMITIVE_TRIANGLES)
	backing.set_material(_finish("Memory recessed backing",Color("#414640"),.83,0.0))
	# A real recessed central spine; empty compartments on both faces.
	_box(backing,Vector3.ZERO,Vector3(3.38,1.78,.08))
	backing.commit(mesh)
	var metal:=SurfaceTool.new()
	metal.begin(Mesh.PRIMITIVE_TRIANGLES)
	metal.set_material(_finish("Memory satin bronze edging",Color("#a08b6f"),.48,.62))
	for side: int in [-1,1]: _box(metal,Vector3(0,.87,side*.38),Vector3(3.38,.04,.04))
	metal.commit(mesh)
	if mesh.get_surface_count()!=3 or not mesh.get_aabb().position.is_equal_approx(-SIZE*.5) or not mesh.get_aabb().size.is_equal_approx(SIZE): return null
	var vertices:=0
	for i in mesh.get_surface_count(): vertices+=mesh.surface_get_array_len(i)
	return mesh if vertices==TRIANGLES*3 else null
