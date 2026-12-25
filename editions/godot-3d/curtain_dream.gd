extends Node3D
## Optional finite dream corridor; deterministic local geometry only.
## No save, task, network, live clock or agent activity.
const Assets=preload("res://city_assets.gd")
const ORIGIN := Vector3(-1024,0,0)
const START := Vector3(-1022,0.9,0)
const CONFIGURATIONS := [[8.0,17.0],[17.0,26.0],[26.0,8.0]]
const PALETTE := ["#5d414e","#635264","#53625e"]
var running := false
var prepared := false
var spec: Dictionary = {}

static func design(seed: int) -> Dictionary:
	if seed<0 or seed>9999: return {}
	var digest:=("curtain-dream/v1:%d"%seed).sha256_text()
	var variant:=digest.substr(0,8).hex_to_int()%CONFIGURATIONS.size()
	return {"seed":seed,"variant":variant,"branches":CONFIGURATIONS[variant].duplicate(),"palette":digest.substr(8,8).hex_to_int()%PALETTE.size()}

func contains(at: Vector3) -> bool:
	if not at.is_finite() or spec.is_empty(): return false
	var p:=at-ORIGIN
	if p.y<0 or p.y>3: return false
	if p.x>=0 and p.x<=34 and absf(p.z)<=3.1: return true
	for i in range(2):
		var side:= -1 if i==0 else 1
		if absf(p.x-spec.branches[i])<=4.1 and p.z*side>=2.9 and p.z*side<=11.1: return true
	return false

func _box(at: Vector3,size: Vector3,tint: Color,solid: bool=true) -> MeshInstance3D:
	var body: Node3D=StaticBody3D.new() if solid else Node3D.new()
	body.position=at
	add_child(body)
	var visual:=MeshInstance3D.new()
	var mesh:=BoxMesh.new()
	mesh.size=size
	visual.mesh=mesh
	var mat:=StandardMaterial3D.new()
	mat.albedo_color=tint
	visual.material_override=mat
	body.add_child(visual)
	if solid:
		var collider:=CollisionShape3D.new()
		var shape:=BoxShape3D.new()
		shape.size=size
		collider.shape=shape
		body.add_child(collider)
	return visual

func _wall_segment(a: float,b: float,z: float,tint: Color) -> void:
	if b>a: _box(Vector3((a+b)*0.5,2.1,z),Vector3(b-a,4.2,.4),tint)

func _sign(copy: String,at: Vector3,yaw: float) -> void:
	var label:=Label3D.new()
	label.text=copy
	label.position=at
	label.rotation.y=yaw
	label.pixel_size=.009
	label.modulate=Color("#ecddbd")
	label.no_depth_test=false
	add_child(label)

func prepare(seed: int) -> bool:
	if prepared or running: return false
	spec=design(seed)
	if spec.is_empty(): return false
	position=ORIGIN
	prepared=true
	var wall:=Color(PALETTE[spec.palette])
	_box(Vector3(17,-.15,0),Vector3(34,.3,6),Color("#6e706b"))
	_box(Vector3(17,4.1,0),Vector3(34,.4,6),Color("#46434b"))
	for x in [0.0,34.0]: _box(Vector3(x,2.1,0),Vector3(.4,4.2,6),wall)
	var drape_scene:=Assets.load_curtain_drape()
	var bench_scene:=Assets.load_curtain_banquette()
	for i in range(2):
		var side:= -1 if i==0 else 1
		var x: float=spec.branches[i]
		var z:=3.0*side
		# Exactly one 3m opening per side. Interior is bounded and both
		# directions of every door use the same fixed floor and collision.
		_wall_segment(0,x-1.5,z,wall)
		_wall_segment(x+1.5,34,z,wall)
		_box(Vector3(x,-.15,7*side),Vector3(8,.3,8),Color("#7c746f"))
		_box(Vector3(x,4.1,7*side),Vector3(8,.4,8),Color("#46434b"))
		for edge in [-4,4]: _box(Vector3(x+edge,2.1,7*side),Vector3(.4,4.2,8),wall)
		_box(Vector3(x,2.1,11*side),Vector3(8,4.2,.4),wall)
		for j in range(8):
			var at:=Vector3(x-3.5+j,0.05,10.65*side)
			var drape: Node3D=drape_scene.instantiate() if drape_scene!=null else null
			if drape!=null:
				drape.position=at
				drape.rotation.y=0 if side<0 else PI
				add_child(drape)
			else:
				_box(at+Vector3(0,2,0),Vector3(.52,4,.16),Color("#6b445e"),false)
		var seat:=_box(Vector3(x,.45,9.1*side),Vector3(5,.9,1),Color("#5c5363"))
		var bench: Node3D=bench_scene.instantiate() if bench_scene!=null else null
		if bench!=null:
			bench.position=Vector3(x,0,9.1*side)
			bench.rotation.y=0 if side<0 else PI
			add_child(bench)
			seat.hide()
		for offset in [-2.8,2.8]:
			_box(Vector3(x+offset,.012,7*side),Vector3(.20,.018,5),Color("#bca77a"),false)
		_sign("WAITING ROOM %s · FICTION"%("A" if i==0 else "B"),Vector3(x,2.8,10.5*side),0 if side<0 else PI)
	_sign("DREAM CORRIDOR · F DIRECTORY · ESC RETURN",Vector3(.23,2.8,0),PI/2)
	_sign("END OF FINITE CORRIDOR · ESC RETURN",Vector3(33.77,2.8,0),-PI/2)
	return true

func begin() -> bool:
	if not prepared or running: return false
	running=true
	return true

func clear() -> void:
	running=false
	prepared=false
	spec={}
	for child in get_children():
		remove_child(child)
		child.queue_free()
