extends RefCounted
## Original bounded rounded architectural modules. The visible mesh fits
## inside the exact old box AABB; collision remains the original solid.
## No runtime nodes, imported meshes, effects, lights or host settings.

const TYPES := {
	"pillar": [Vector3(.52,4.9,.52),.025],
	"plinth": [Vector3(.69,.4,.69),.035],
	"capital": [Vector3(.72,.35,.72),.035],
	"basin": [Vector3(4.6,.60,3.4),.055],
	"bench": [Vector3(2.2,.07,.64),.012],
	"station_side_trim": [Vector3(1.42,.14,.06),.008],
	"station_end_trim": [Vector3(.06,.14,.39),.008],
}
const GRID := 6
const TRIANGLES := 300

static func dimensions(kind: String) -> Vector3:
	return TYPES[kind][0] if TYPES.has(kind) else Vector3.ZERO

## 0, 26.6, 45 degrees on each adjacent face's half of a rounded edge.
## At shared face borders both patches project to exactly the same
## rounded box position and normal. Large face interiors remain planar.
static func _coordinates(half: float,radius: float) -> PackedFloat32Array:
	return PackedFloat32Array([-half,-half+radius*.5,-half+radius,half-radius,half-radius*.5,half])

static func rounded_box(kind: String) -> ArrayMesh:
	if not TYPES.has(kind): return null
	var half := dimensions(kind)*.5
	var radius: float = TYPES[kind][1]
	var core := half-Vector3.ONE*radius
	if radius<=0.0 or minf(core.x,minf(core.y,core.z))<=0.0: return null
	var vertices := PackedVector3Array()
	var normals := PackedVector3Array()
	var tangents := PackedFloat32Array()
	var uvs := PackedVector2Array()
	var indices := PackedInt32Array()
	for axis in 3:
		var u: int = (axis+1)%3
		var v: int = (axis+2)%3
		var us:=_coordinates(half[u],radius)
		var vs:=_coordinates(half[v],radius)
		var along_u:=Vector3.ZERO
		var along_v:=Vector3.ZERO
		along_u[u]=1.0
		along_v[v]=1.0
		for side: int in [-1,1]:
			var offset:=vertices.size()
			for row in GRID:
				for col in GRID:
					var p:=Vector3.ZERO
					p[axis]=side*half[axis]
					p[u]=us[col]
					p[v]=vs[row]
					var nearest:=p.clamp(-core,core)
					var n:Vector3=(p-nearest).normalized()
					var tangent:Vector3=(along_u-n*n.dot(along_u)).normalized()
					var handedness:=1.0 if n.cross(tangent).dot(along_v)>=0.0 else -1.0
					vertices.append(nearest+n*radius)
					normals.append(n)
					tangents.append_array(PackedFloat32Array([tangent.x,tangent.y,tangent.z,handedness]))
					uvs.append(Vector2((p[u]+half[u])/(2.0*half[u]),(p[v]+half[v])/(2.0*half[v])))
			for row in GRID-1:
				for col in GRID-1:
					var a:=offset+row*GRID+col
					var b:=a+1
					var d:=a+GRID
					var c:=d+1
					# Godot uses clockwise front faces when seen from outside.
					indices.append_array(PackedInt32Array([a,c,b,a,d,c] if side>0 else [a,b,c,a,c,d]))
	if indices.size()!=TRIANGLES*3: return null
	var arrays:= []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX]=vertices
	arrays[Mesh.ARRAY_NORMAL]=normals
	arrays[Mesh.ARRAY_TANGENT]=tangents
	arrays[Mesh.ARRAY_TEX_UV]=uvs
	arrays[Mesh.ARRAY_INDEX]=indices
	var mesh:=ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,arrays)
	return mesh if mesh.get_surface_count()==1 and mesh.get_aabb().position.is_equal_approx(-half) and mesh.get_aabb().size.is_equal_approx(half*2.0) else null


## Four closed original rounded rails arranged precisely around the
## existing 1.30 x .14 x .38 m diffuser. This one shared mesh has a
## clear center and no additional light, collision or frame animation.
static func station_fixture_frame() -> ArrayMesh:
	var rails: Array[ArrayMesh]=[rounded_box("station_side_trim"),rounded_box("station_end_trim")]
	if rails[0]==null or rails[1]==null: return null
	var vertices:=PackedVector3Array()
	var normals:=PackedVector3Array()
	var tangents:=PackedFloat32Array()
	var uvs:=PackedVector2Array()
	var indices:=PackedInt32Array()
	for index in 4:
		var at:=Vector3(0,0,-.225 if index==0 else .225) if index<2 else Vector3(-.68 if index==2 else .68,0,0)
		var face: Array=rails[0 if index<2 else 1].surface_get_arrays(0)
		var offset:=vertices.size()
		for p: Vector3 in face[Mesh.ARRAY_VERTEX]: vertices.append(p+at)
		normals.append_array(face[Mesh.ARRAY_NORMAL])
		tangents.append_array(face[Mesh.ARRAY_TANGENT])
		uvs.append_array(face[Mesh.ARRAY_TEX_UV])
		for i: int in face[Mesh.ARRAY_INDEX]: indices.append(offset+i)
	if indices.size()!=TRIANGLES*4*3: return null
	var arrays: Array=[]
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX]=vertices
	arrays[Mesh.ARRAY_NORMAL]=normals
	arrays[Mesh.ARRAY_TANGENT]=tangents
	arrays[Mesh.ARRAY_TEX_UV]=uvs
	arrays[Mesh.ARRAY_INDEX]=indices
	var result:=ArrayMesh.new()
	result.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,arrays)
	var bounds:=result.get_aabb()
	return result if bounds.position.is_equal_approx(Vector3(-.71,-.07,-.255)) and bounds.size.is_equal_approx(Vector3(1.42,.14,.51)) else null
