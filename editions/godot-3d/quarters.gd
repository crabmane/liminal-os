extends Node3D
## A roster gallery. The models are identity portraits, not simulated work or
## presence. No status, permissions, providers, or profile storage live here.
const START := Vector3(0,0.9,43.0)
const DESK := Vector3(0,0,30.0)
const THRESHOLD := 27.0
const PALETTE := ["#7a9294","#b49a72","#78819c","#8ca58a","#ad8485","#a5a39a"]
var portraits: Node3D

func _ready() -> void:
	_box(Vector3(0,-0.15,37),Vector3(18,0.3,20),Color("#696e67"),true)
	for side in [-1,1]:
		_box(Vector3(side*5.2,2.5,47),Vector3(7.6,5,0.3),Color("#59645c"),true)
	_box(Vector3(0,4.0,47),Vector3(2.8,2,0.3),Color("#59645c"),true)
	_label(self,"CITY CENTRAL",Vector3(0,2.75,46.78),0.006).rotation.y = PI
	for side in [-1,1]:
		_box(Vector3(side*9,2.5,37),Vector3(0.3,5,20),Color("#747b70"),true)
		_box(Vector3(side*4.3,0.012,37),Vector3(0.12,0.024,19.3),Color("#ac9d7d"))
		for i in range(8):
			var z := 31.8+i*1.86
			_box(Vector3(side*6.4,0.28,z),Vector3(1.6,0.56,1.35),Color("#434c49"),true)
			_box(Vector3(side*8.6,2.0,z),Vector3(0.12,2.9,1.5),Color("#374c50"))
	_box(Vector3(0,5.03,37),Vector3(18,0.15,20),Color("#414844"))
	for z in [30,34,38,42,46]:
		_box(Vector3(0,4.82,z),Vector3(4.4,0.1,0.3),Color("#e1d8b8"),false,true)
	_box(DESK+Vector3(0,0.55,0),Vector3(1.7,1.1,0.7),Color("#364c47"),true)
	_box(DESK+Vector3(0,1.24,0.15),Vector3(1.4,0.42,0.1),Color("#8da99d"),false,true)
	_label(self,"CREW DIRECTORY",DESK+Vector3(0,1.78,0.37),0.005)
	_label(self,"IDENTITY PORTRAITS / NOT LIVE PRESENCE",Vector3(0,3.6,46.78),0.007).rotation.y = PI
	_label(self,"CENTRAL ATRIUM",Vector3(0,3.2,27.22),0.006)
	portraits = Node3D.new()
	add_child(portraits)

func show_roster(entries: Array) -> void:
	for item in portraits.get_children():
		portraits.remove_child(item)
		item.queue_free()
	for i in entries.size():
		var entry: Dictionary = entries[i]
		var side := -1 if i < 8 else 1
		var avatar := Node3D.new()
		avatar.set_meta("identity_id",entry.id)
		avatar.position = Vector3(side*6.4,0.56,31.8+(i%8)*1.86)
		avatar.rotation.y = -side*PI/2.0
		portraits.add_child(avatar)
		# A stable original palette from the identity, not role or work status.
		var hue := int(entry.id.substr(0,4).hex_to_int()) % PALETTE.size()
		var jacket := Color(PALETTE[hue])
		_box(Vector3(0,0.90,0),Vector3(0.54,0.64,0.30),jacket,false,false,avatar)
		_box(Vector3(0,1.39,0),Vector3(0.43,0.43,0.40),Color("#b5b4a5"),false,false,avatar)
		_box(Vector3(0,1.43,0.21),Vector3(0.31,0.12,0.035),Color("#435556"),false,false,avatar)
		for s in [-1,1]:
			_box(Vector3(s*0.38,0.90,0),Vector3(0.16,0.63,0.20),jacket.darkened(0.16),false,false,avatar)
			_box(Vector3(s*0.15,0.28,0),Vector3(0.23,0.56,0.25),Color("#3b4545"),false,false,avatar)
		var nameplate := _label(avatar,entry.name,Vector3(0,1.95,0.24),0.004)
		nameplate.width = 340
		nameplate.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART

func _label(parent: Node3D, words: String, at: Vector3, pixels: float) -> Label3D:
	var label := Label3D.new()
	label.text = words
	label.font_size = 44
	label.pixel_size = pixels
	label.modulate = Color("#dee5cf")
	label.outline_size = 5
	label.position = at
	parent.add_child(label)
	return label

func _box(at: Vector3, size: Vector3, tint: Color, solid: bool = false, unlit: bool = false, parent: Node3D = self) -> void:
	var mesh := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = size
	mesh.mesh = box
	var mat := StandardMaterial3D.new()
	mat.albedo_color = tint
	if unlit: mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mesh.material_override = mat
	if solid:
		var body := StaticBody3D.new()
		body.position = at
		var collision := CollisionShape3D.new()
		collision.shape = BoxShape3D.new()
		collision.shape.size = size
		body.add_child(mesh)
		body.add_child(collision)
		parent.add_child(body)
	else:
		mesh.position = at
		parent.add_child(mesh)
