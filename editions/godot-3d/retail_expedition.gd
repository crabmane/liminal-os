extends Node3D
## Fixed coordinate envelope, three resident chunks, no file or network IO.
## The design seed affects only original cosmetic geometry. Each chunk's
## logical ID and walkable aisle remain stable across every seed.
const ORIGIN_X := 1024.0
const CHUNK_LENGTH := 16.0
const COUNT := 12
const WINDOW := 3
const START := Vector3(1026,0.9,0)
const END_X := ORIGIN_X+COUNT*CHUNK_LENGTH
const PALETTE := ["#969787","#7c8b83","#9b9384","#7f928e","#a69d8b"]
var seed := 42
var running := false
var prepared := false
var current := -1
var chunks: Dictionary = {}
var caps: Array[StaticBody3D] = []

static func design(value: int,index: int) -> Dictionary:
	if value < 0 or value > 9999 or index < 0 or index >= COUNT: return {}
	var digest := ("retail-expedition/v1:%d:%d" % [value,index]).sha256_text()
	var variants: Array[int] = []
	for i in range(6): variants.append(digest.substr(i*2,2).hex_to_int()%3)
	return {"id":"retail-expedition-v1/%02d" % index,"seed":value,"index":index,"palette":digest.substr(12,2).hex_to_int()%PALETTE.size(),"variants":variants}

static func signature(value: int,index: int) -> String:
	var model := design(value,index)
	return "" if model.is_empty() else JSON.stringify(model).sha256_text()

static func contains_point(at: Vector3) -> bool:
	return at.is_finite() and at.x >= ORIGIN_X and at.x <= END_X and absf(at.z) <= 4.0 and at.y >= 0.0 and at.y <= 3.0

static func index_at(at: Vector3) -> int:
	if not contains_point(at): return -1
	return clampi(floori((at.x-ORIGIN_X)/CHUNK_LENGTH),0,COUNT-1)

func prepare(value: int) -> bool:
	if value < 0 or value > 9999 or running or prepared: return false
	seed=value
	prepared=true
	for side in [-1,1]:
		var body := _box(self,Vector3(0,2.1,0),Vector3(0.4,4.2,8),Color("#535956"),true)
		body.name = "FrontierWest" if side<0 else "FrontierEast"
		caps.append(body)
	_stream(0)
	return true

func begin() -> bool:
	if not prepared or running or chunks.size()!=WINDOW: return false
	running=true
	return true

func track(at: Vector3) -> bool:
	if not running: return false
	var index := index_at(at)
	if index<0 or not chunks.has(index): return false
	if index!=current: _stream(index)
	return true

func clear() -> void:
	running=false
	prepared=false
	current=-1
	for node in get_children():
		remove_child(node)
		node.queue_free()
	chunks.clear()
	caps.clear()

func _stream(index: int) -> void:
	var first := clampi(index-1,0,COUNT-WINDOW)
	var desired := range(first,first+WINDOW)
	# Tear down old detached chunks before constructing replacements. The
	# visitor always remains in a retained chunk with a loaded neighbor.
	for old in chunks.keys():
		if old not in desired:
			var node: Node = chunks[old]
			remove_child(node)
			node.queue_free()
			chunks.erase(old)
	for next in desired:
		if not chunks.has(next): chunks[next]=_build_chunk(next)
	caps[0].position.x=ORIGIN_X+first*CHUNK_LENGTH
	caps[1].position.x=ORIGIN_X+(first+WINDOW)*CHUNK_LENGTH
	current=index

func _box(parent: Node3D, at: Vector3, dimensions: Vector3, color: Color, solid: bool) -> Node3D:
	var root: Node3D = StaticBody3D.new() if solid else Node3D.new()
	root.position=at
	parent.add_child(root)
	var visual := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size=dimensions
	visual.mesh=mesh
	var material := StandardMaterial3D.new()
	material.albedo_color=color
	visual.material_override=material
	root.add_child(visual)
	if solid:
		var collision := CollisionShape3D.new()
		var shape := BoxShape3D.new()
		shape.size=dimensions
		collision.shape=shape
		root.add_child(collision)
	return root

func _build_chunk(index: int) -> Node3D:
	var spec := design(seed,index)
	var room := Node3D.new()
	room.name = "RetailChunk_%02d" % index
	room.set_meta("chunk_id",spec.id)
	room.set_meta("design_sha256",signature(seed,index))
	room.position.x=ORIGIN_X+index*CHUNK_LENGTH
	add_child(room)
	var palette := Color(PALETTE[spec.palette])
	_box(room,Vector3(8,-0.15,0),Vector3(16,0.3,8),Color("#929487"),true)
	_box(room,Vector3(8,4.1,0),Vector3(16,0.4,8),Color("#555d59"),true)
	for side in [-1,1]:
		_box(room,Vector3(8,2.1,4*side),Vector3(16,4.2,0.4),palette,true)
		_box(room,Vector3(8,0.016,1.65*side),Vector3(16,0.025,0.07),Color("#b7b6a0"),false)
		for bay in range(3):
			var x := 3.0+bay*5.0
			var variant: int = spec.variants[bay+(0 if side<0 else 3)]
			# Three genuinely different fixed-width, bounded side displays:
			# low table, twin-tier cabinet, or tall open shelving silhouette.
			var height: float = [0.75,1.35,2.05][variant]
			_box(room,Vector3(x,height/2.0,2.85*side),Vector3(3.1,height,1.45),palette.darkened(0.18),true)
			for layer in range(variant+1):
				var y := height-float(layer)*0.55
				_box(room,Vector3(x,y,2.08*side),Vector3(3.0,0.12,0.12),Color("#c1bea7"),false)
	for x in [4.0,12.0]:
		_box(room,Vector3(x,3.82,0),Vector3(1.6,0.14,0.38),Color("#e1dec3"),false)
		var lamp := OmniLight3D.new()
		lamp.light_color = Color("#dedbc5")
		lamp.light_energy=0.8
		lamp.omni_range=7.0
		lamp.position=Vector3(x,3.45,0)
		room.add_child(lamp)
	var sign := Label3D.new()
	sign.text="SAMPLE AISLE %02d / %02d\nF · DIRECTORY / RETURN" % [index+1,COUNT]
	sign.font_size=36
	sign.pixel_size=0.005
	sign.position=Vector3(8,2.9,-3.75)
	room.add_child(sign)
	return room
