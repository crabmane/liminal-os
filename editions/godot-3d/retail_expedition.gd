extends Node3D
## Fixed coordinate envelope, three resident chunks, no file or network IO.
## The design seed affects only original cosmetic geometry. Each chunk's
## logical ID and walkable aisle remain stable across every seed.
const Scenario = preload("res://retail_scenario.gd")
const ORIGIN_X := 1024.0
const CHUNK_LENGTH := 16.0
const COUNT := 12
const SECTOR_COUNTS := [12,24,48]
const WINDOW := 3
const MAX_SOLID_BOXES := 10
const MAX_VISUAL_BOXES := 22
const MAX_LIGHTS := 2
const MAX_SIGNS := 1
const START := Vector3(1026,0.9,0)
const END_X := ORIGIN_X+COUNT*CHUNK_LENGTH
const PALETTE := ["#969787","#7c8b83","#9b9384","#7f928e","#a69d8b"]
var seed := 42
var sector_count := COUNT
var running := false
var prepared := false
var current := -1
var chunks: Dictionary = {}
var caps: Array[StaticBody3D] = []
var story := Scenario.new()
# Session-only diagnostic counters, not wall-clock performance claims.
var allocation_stats := {}
func _reset_stats() -> void:
	allocation_stats={"rooms_created":0,"rooms_reused":0,"solid_created":0,"solid_reused":0,"visual_created":0,"visual_reused":0,"lights_created":0,"lights_reused":0,"signs_created":0,"signs_reused":0,"retired_base_nodes":0}


static func design(value: int,index: int,total: int=COUNT) -> Dictionary:
	if not total in SECTOR_COUNTS or value < 0 or value > 9999 or index < 0 or index >= total: return {}
	var digest := ("retail-expedition/v1:%d:%d" % [value,index]).sha256_text()
	var variants: Array[int] = []
	for i in range(6): variants.append(digest.substr(i*2,2).hex_to_int()%3)
	return {"id":"retail-expedition-v1/%02d" % index,"seed":value,"index":index,"palette":digest.substr(12,2).hex_to_int()%PALETTE.size(),"variants":variants}

static func signature(value: int,index: int,total: int=COUNT) -> String:
	var model := design(value,index,total)
	return "" if model.is_empty() else JSON.stringify(model).sha256_text()

static func contains_point(at: Vector3,total: int=COUNT) -> bool:
	return total in SECTOR_COUNTS and at.is_finite() and at.x >= ORIGIN_X and at.x <= ORIGIN_X+total*CHUNK_LENGTH and absf(at.z) <= 4.0 and at.y >= 0.0 and at.y <= 3.0

static func index_at(at: Vector3,total: int=COUNT) -> int:
	if not contains_point(at,total): return -1
	return clampi(floori((at.x-ORIGIN_X)/CHUNK_LENGTH),0,total-1)

func prepare(value: int,total: int=COUNT) -> bool:
	if not total in SECTOR_COUNTS or value < 0 or value > 9999 or running or prepared: return false
	sector_count=total
	seed=value
	_reset_stats()
	story.disable()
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
	var index := index_at(at,sector_count)
	if index<0 or not chunks.has(index): return false
	if index!=current: _stream(index)
	return true

func clear() -> void:
	story.disable()
	running=false
	prepared=false
	current=-1
	sector_count=COUNT
	for node in get_children():
		remove_child(node)
		node.queue_free()
	chunks.clear()
	caps.clear()
	allocation_stats.clear()

func _stream(index: int) -> void:
	var first := clampi(index-1,0,sector_count-WINDOW)
	var desired := range(first,first+WINDOW)
	# Detach only evicted rooms, never the visitor's retained room. Reuse
	# the detached roots and their own bounded base-node slots during this
	# synchronous transfer. Nothing detached is retained after the transfer.
	var evicted: Array[Node3D]=[]
	for old in chunks.keys():
		if old not in desired:
			var node: Node3D = chunks[old]
			remove_child(node)
			evicted.append(node)
			chunks.erase(old)
	for next in desired:
		if not chunks.has(next):
			var recycled: Node3D=evicted.pop_front() if not evicted.is_empty() else null
			chunks[next]=_build_chunk(next,recycled)
	for unused in evicted: unused.queue_free()
	caps[0].position.x=ORIGIN_X+first*CHUNK_LENGTH
	caps[1].position.x=ORIGIN_X+(first+WINDOW)*CHUNK_LENGTH
	current=index
	if story.enabled: _sync_story()

func _box(parent: Node3D, at: Vector3, dimensions: Vector3, color: Color, solid: bool, reuse: Node3D=null) -> Node3D:
	var root: Node3D = reuse if reuse!=null else (StaticBody3D.new() if solid else Node3D.new())
	root.transform=Transform3D(Basis.IDENTITY,at)
	root.show()
	var visual: MeshInstance3D
	var mesh: BoxMesh
	var material: StandardMaterial3D
	if reuse!=null:
		visual=root.get_child(0)
		mesh=visual.mesh
		material=visual.material_override
	else:
		visual=MeshInstance3D.new()
		mesh=BoxMesh.new()
		material=StandardMaterial3D.new()
		visual.mesh=mesh
		visual.material_override=material
		root.add_child(visual)
	visual.transform=Transform3D.IDENTITY
	visual.show()
	mesh.size=dimensions
	material.albedo_color=color
	if solid:
		var body:=root as StaticBody3D
		body.collision_layer=1
		body.collision_mask=1
		body.constant_linear_velocity=Vector3.ZERO
		body.constant_angular_velocity=Vector3.ZERO
		var collision: CollisionShape3D
		var shape: BoxShape3D
		if reuse!=null:
			collision=body.get_child(1)
			shape=collision.shape
		else:
			collision=CollisionShape3D.new()
			shape=BoxShape3D.new()
			collision.shape=shape
			body.add_child(collision)
		collision.transform=Transform3D.IDENTITY
		collision.disabled=false
		shape.size=dimensions
	parent.add_child(root)
	return root

# All slots come only from a detached base chunk constructed by this class.
# Refuse unexpected shapes/types rather than reusing a partially formed node.
func _box_slot(node: Node3D,solid: bool) -> bool:
	if node.get_child_count()!=(2 if solid else 1): return false
	var visual:=node.get_child(0) as MeshInstance3D
	if visual==null or not visual.mesh is BoxMesh or not visual.material_override is StandardMaterial3D: return false
	if solid:
		var collision:=node.get_child(1) as CollisionShape3D
		if collision==null or not collision.shape is BoxShape3D: return false
	return true

func _base_box(room: Node3D,at: Vector3,dimensions: Vector3,color: Color,solid: bool,slots: Array[Node3D]) -> void:
	var reuse: Node3D=slots.pop_front() if not slots.is_empty() else null
	var key:=("solid_" if solid else "visual_")+("created" if reuse==null else "reused")
	allocation_stats[key]+=1
	_box(room,at,dimensions,color,solid,reuse)

func _build_chunk(index: int,recycled: Node3D=null) -> Node3D:
	var spec := design(seed,index,sector_count)
	var room := recycled if recycled!=null else Node3D.new()
	allocation_stats["rooms_reused" if recycled!=null else "rooms_created"]+=1
	var solids: Array[Node3D]=[]
	var visuals: Array[Node3D]=[]
	var lights: Array[OmniLight3D]=[]
	var signs: Array[Label3D]=[]
	# Never recycle story overlay children or leave stale collision in the
	# world. The old room is already detached; reconstruct exact child order.
	for child in room.get_children():
		room.remove_child(child)
		if child is StaticBody3D and solids.size()<MAX_SOLID_BOXES and _box_slot(child,true): solids.append(child)
		elif child.get_class()=="Node3D" and child.name!="FictionalStory" and visuals.size()<MAX_VISUAL_BOXES and _box_slot(child,false): visuals.append(child)
		elif child is OmniLight3D and lights.size()<MAX_LIGHTS: lights.append(child)
		elif child is Label3D and signs.size()<MAX_SIGNS: signs.append(child)
		else: child.queue_free()
	room.name = "RetailChunk_%02d" % index
	room.set_meta("chunk_id",spec.id)
	room.set_meta("design_sha256",signature(seed,index,sector_count))
	room.transform=Transform3D(Basis.IDENTITY,Vector3(ORIGIN_X+index*CHUNK_LENGTH,0,0))
	room.show()
	var palette := Color(PALETTE[spec.palette])
	_base_box(room,Vector3(8,-0.15,0),Vector3(16,0.3,8),Color("#929487"),true,solids)
	_base_box(room,Vector3(8,4.1,0),Vector3(16,0.4,8),Color("#555d59"),true,solids)
	for side in [-1,1]:
		_base_box(room,Vector3(8,2.1,4*side),Vector3(16,4.2,0.4),palette,true,solids)
		_base_box(room,Vector3(8,0.016,1.65*side),Vector3(16,0.025,0.07),Color("#b7b6a0"),false,visuals)
		for bay in range(3):
			var x := 3.0+bay*5.0
			var variant: int = spec.variants[bay+(0 if side<0 else 3)]
			var height: float = [0.75,1.35,2.05][variant]
			_base_box(room,Vector3(x,height/2.0,2.85*side),Vector3(3.1,height,1.45),palette.darkened(0.18),true,solids)
			for layer in range(variant+1):
				var y := height-float(layer)*0.55
				_base_box(room,Vector3(x,y,2.08*side),Vector3(3.0,0.12,0.12),Color("#c1bea7"),false,visuals)
	for x in [4.0,12.0]:
		_base_box(room,Vector3(x,3.82,0),Vector3(1.6,0.14,0.38),Color("#e1dec3"),false,visuals)
		var recycled_lamp:=not lights.is_empty()
		var lamp: OmniLight3D=lights.pop_front() if recycled_lamp else OmniLight3D.new()
		allocation_stats["lights_reused" if recycled_lamp else "lights_created"]+=1
		lamp.light_color = Color("#dedbc5")
		lamp.light_energy=0.8
		lamp.omni_range=7.0
		lamp.transform=Transform3D(Basis.IDENTITY,Vector3(x,3.45,0))
		lamp.show()
		room.add_child(lamp)
	var recycled_sign:=not signs.is_empty()
	var sign: Label3D=signs.pop_front() if recycled_sign else Label3D.new()
	allocation_stats["signs_reused" if recycled_sign else "signs_created"]+=1
	sign.text="SAMPLE AISLE %02d / %02d\nF · DIRECTORY / RETURN" % [index+1,sector_count]
	sign.font_size=36
	sign.pixel_size=0.005
	sign.transform=Transform3D(Basis.IDENTITY,Vector3(8,2.9,-3.75))
	sign.show()
	room.add_child(sign)
	# Variable decorative layer counts may shrink. Free spare base slots
	# instead of retaining a detached cache beyond this synchronous transfer.
	for unused in [solids,visuals,lights,signs]:
		for child in unused:
			allocation_stats.retired_base_nodes+=1
			child.queue_free()
	add_child(room)
	return room


## Optional fictional supplies and rest zones are independent of base
## geometry and operational state. No story prop has collision.
func story_marker(index: int) -> Vector3:
	var local := Scenario.marker_local(seed,index,sector_count)
	return local+Vector3(ORIGIN_X+index*CHUNK_LENGTH,0,0) if local.is_finite() else Vector3.INF

func story_safe(at: Vector3) -> bool:
	var index := index_at(at,sector_count)
	return index>=0 and index%3==0 and Vector2(at.x-(ORIGIN_X+index*CHUNK_LENGTH+13),at.z).length()<=1.4

func story_enable(now_ms: int) -> bool:
	if not running or not story.start(seed,sector_count,now_ms): return false
	_sync_story()
	return true

func story_disable() -> void:
	story.disable()
	_sync_story()

func story_calm() -> void:
	if not running or not story.enabled: return
	story.calm=not story.calm
	_sync_story()

func story_tick(now_ms: int,at: Vector3,paused: bool) -> void:
	if not running or not story.enabled: return
	var prior := story.night()
	story.tick(now_ms,story_safe(at),paused)
	if story.night()!=prior: _sync_story()

func story_collect(at: Vector3) -> bool:
	if not running or not story.enabled: return false
	var index := index_at(at,sector_count)
	var marker := story_marker(index)
	var near := marker.is_finite() and absf(at.y-0.9)<0.5 and Vector2(at.x-marker.x,at.z-marker.z).length()<=1.2
	if not story.collect(index,near): return false
	_sync_story()
	return true

func _story_sign(parent: Node3D, text: String, at: Vector3) -> void:
	var label := Label3D.new()
	label.text=text
	label.font_size=24
	label.pixel_size=0.007
	label.billboard=BaseMaterial3D.BILLBOARD_ENABLED
	label.position=at
	parent.add_child(label)

func _sync_story() -> void:
	for index in chunks:
		var room: Node3D=chunks[index]
		var prior := room.get_node_or_null("FictionalStory")
		if prior!=null:
			room.remove_child(prior)
			prior.queue_free()
		for lamp in room.find_children("*","OmniLight3D",true,false):
			lamp.light_energy=0.28 if story.enabled and story.night() and not story.calm else 0.8
		if not story.enabled: continue
		var overlay := Node3D.new()
		overlay.name="FictionalStory"
		room.add_child(overlay)
		if not story.collected.has(index):
			var at := Scenario.marker_local(seed,index,sector_count)
			var marker := _box(overlay,at,Vector3(0.42,0.5,0.42),Color("#9bbec5"),false)
			marker.name="SupplyMarker"
			_story_sign(overlay,"FICTIONAL SUPPLY",at+Vector3(0,0.72,0))
		if index%3==0:
			var rest := _box(overlay,Vector3(13,0.024,0),Vector3(2.5,0.025,2.5),Color("#9ab5a2"),false)
			rest.name="RestZone"
			_story_sign(overlay,"FICTIONAL REST ZONE",Vector3(13,2.65,0))
		# A static original mannequin silhouette, never an AI agent or moving
		# enemy, and never a collision obstacle. Calm visuals hide it entirely.
		if story.night() and not story.calm:
			var marker := Scenario.marker_local(seed,index,sector_count)
			var stocker := Node3D.new()
			stocker.name="FictionalStocker"
			stocker.position=Vector3(10.5 if marker.x==5.5 else 5.5,0,-marker.z)
			overlay.add_child(stocker)
			_box(stocker,Vector3(0,0.78,0),Vector3(0.38,1.35,0.35),Color("#5f6d68"),false)
			_box(stocker,Vector3(0,1.61,0),Vector3(0.32,0.32,0.32),Color("#a7a69b"),false)
			_box(stocker,Vector3(-0.27,0.95,0),Vector3(0.12,0.7,0.15),Color("#5f6d68"),false)
			_box(stocker,Vector3(0.27,0.95,0),Vector3(0.12,0.7,0.15),Color("#5f6d68"),false)
