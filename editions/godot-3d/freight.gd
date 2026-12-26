extends Node3D
## Roofline Express. All cargo and elapsed time are recreational, local to this visit.
## The entire flight volume is above the lower skyline and inside the perimeter towers.
signal leave
const PADS := [Vector3(0,0,24), Vector3(-23,0,-8), Vector3(19,0,-23), Vector3(24,0,13)]
const NAMES := ["Mall", "Print works", "Hotel", "Cold store"]
const LIMIT := 33.0
const RADIUS := 4.2
const TOUCHDOWN := 0.65
const CRUISE := 7.0
var body := Node3D.new()
var chase := Camera3D.new()
var readout := Label.new()
var guidance := Label.new()
var marker := Node3D.new()
var radar := Control.new()
var dot := ColorRect.new()
var lights: Array[ColorRect] = []
var velocity := Vector3.ZERO
var stop := 1
var elapsed := 0.0
var airborne := false
var assisted := false
var finished := false
var paused := false
var cargo: MeshInstance3D

func _ready() -> void:
	var sky := Environment.new()
	sky.background_mode = Environment.BG_COLOR
	sky.background_color = Color("#776b67")
	sky.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	sky.ambient_light_color = Color("#d5e1df")
	sky.ambient_light_energy = 0.72
	sky.fog_enabled = true
	sky.fog_density = 0.012
	sky.fog_light_color = Color("#948887")
	chase.environment = sky
	chase.fov = 59
	chase.far = 160
	add_child(chase)
	chase.make_current()
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-38,-40,0)
	sun.light_color = Color("#ffd3a6")
	sun.light_energy = 1.2
	add_child(sun)
	_skyline()
	_build_ship()
	_dashboard()
	reset()

func _block(parent: Node3D, at: Vector3, size: Vector3, tint: String, lit := false) -> MeshInstance3D:
	var item := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	var material := StandardMaterial3D.new()
	mesh.size = size
	material.albedo_color = Color(tint)
	if lit: material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mesh.material = material
	item.mesh = mesh
	item.position = at
	parent.add_child(item)
	return item

func _skyline() -> void:
	_block(self, Vector3(0,-22,0),Vector3(190,1,190),"#27303b")
	for x in range(-5,6):
		for z in range(-5,6):
			var perimeter := absi(x) >= 4 or absi(z) >= 4
			var top := float(posmod(x*13+z*7+x*z, 10))-14.0
			if perimeter: top = float(posmod(x*17-z*11, 23))+2.0
			var roof := Vector3(x*13,top,z*13)
			_block(self,roof-Vector3(0,(22+top)/2,0),Vector3(10,22+top,9),"#4c565b" if x%2 else "#5e5d5a")
			_block(self,roof,Vector3(10.4,0.32,9.4),"#827b72")
			for floor_id in range(1,4):
				_block(self,roof+Vector3(0,-floor_id*2,4.51),Vector3(8,0.48,0.08),"#e8cb93" if (x+z+floor_id)%4 == 0 else "#28343b",true)
	for i in PADS.size():
		var pad: Vector3 = PADS[i]
		_block(self,pad+Vector3.DOWN*11.1,Vector3(11.8,22,11.8),"#494b4b")
		_block(self,pad+Vector3.DOWN*0.1,Vector3(12,0.2,12),"#697977")
		for side in [-1,1]:
			_block(self,pad+Vector3(5*side,0.02,0),Vector3(0.18,0.04,10),"#ece3c7",true)
			_block(self,pad+Vector3(0,0.02,5*side),Vector3(10,0.04,0.18),"#ece3c7",true)
			_block(self,pad+Vector3(1.3*side,0.02,0),Vector3(0.44,0.04,4.2),"#dec67f",true)
		_block(self,pad+Vector3.UP*0.02,Vector3(2.6,0.04,0.44),"#dec67f",true)
		var nameplate := Label3D.new()
		nameplate.position = pad+Vector3(0,1.3,-5)
		nameplate.font_size = 52
		nameplate.pixel_size = 0.018
		nameplate.outline_size = 10
		nameplate.text = NAMES[i].to_upper()
		add_child(nameplate)
	add_child(marker)
	for side in [-1,1]:
		for corner in [-1,1]:
			_block(marker,Vector3(side*5,1.35,corner*5),Vector3(0.14,2.7,0.14),"#ffca69",true)

func _build_ship() -> void:
	add_child(body)
	_block(body,Vector3.ZERO,Vector3(1.7,0.65,3.1),"#d2cab2")
	_block(body,Vector3(0,0.4,-0.6),Vector3(1.35,0.55,1.45),"#253948")
	cargo = _block(body,Vector3(0,0.56,0.85),Vector3(1.35,0.6,1.05),"#c37f3e")
	for side in [-1,1]:
		_block(body,Vector3(side*1.22,0,0),Vector3(0.86,0.3,1.6),"#847c68")
		_block(body,Vector3(side*1.65,0,0),Vector3(0.55,0.7,2.15),"#34424a")
		_block(body,Vector3(side*1.65,0,1.1),Vector3(0.36,0.3,0.08),"#b1f2df",true)
		_block(body,Vector3(side*0.65,-0.46,0),Vector3(0.2,0.32,2),"#202a31")

func _dashboard() -> void:
	var layer := CanvasLayer.new()
	layer.layer = 3
	add_child(layer)
	var hud := PanelContainer.new()
	hud.position = Vector2(14,14)
	layer.add_child(hud)
	var layout := VBoxContainer.new()
	hud.add_child(layout)
	layout.add_child(readout)
	layout.add_child(guidance)
	var controls := Label.new()
	controls.text = "Space lift · WASD steer · Shift descend · P pilot assist\nR restart · Tab pause · Esc exit to mall"
	layout.add_child(controls)
	layer.add_child(radar)
	radar.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	radar.offset_left = -172
	radar.offset_top = 14
	radar.offset_right = -20
	radar.offset_bottom = 166
	var bg := ColorRect.new()
	bg.color = Color("#0a1b24df")
	bg.size = Vector2(152,152)
	radar.add_child(bg)
	for pad: Vector3 in PADS:
		var light := ColorRect.new()
		light.size = Vector2(18,18)
		light.position = Vector2(67,67)+Vector2(pad.x,pad.z)*2.0
		lights.append(light)
		radar.add_child(light)
	dot.size = Vector2(8,8)
	dot.color = Color("#dbfff5")
	radar.add_child(dot)

func reset() -> void:
	body.position = PADS[0]+Vector3.UP*TOUCHDOWN
	velocity = Vector3.ZERO
	stop = 1
	elapsed = 0
	airborne = false
	assisted = false
	paused = false
	finished = false
	_refresh()

func _input(event: InputEvent) -> void:
	if not event is InputEventKey or not event.pressed or event.echo: return
	if get_viewport().get_camera_3d() != chase and event.keycode != KEY_ESCAPE: return
	match event.keycode:
		KEY_ESCAPE: leave.emit()
		KEY_R: reset()
		KEY_TAB: paused = not paused
		KEY_P:
			if not paused and not finished: assisted = not assisted
		_: return
	get_viewport().set_input_as_handled()
	_refresh()

func _physics_process(delta: float) -> void:
	if paused or finished or get_viewport().get_camera_3d() != chase: return
	var manual := Vector3(
		float(Input.is_physical_key_pressed(KEY_D))-float(Input.is_physical_key_pressed(KEY_A)),
		float(Input.is_physical_key_pressed(KEY_SPACE))-float(Input.is_key_pressed(KEY_SHIFT)),
		float(Input.is_physical_key_pressed(KEY_S))-float(Input.is_physical_key_pressed(KEY_W)))
	if manual != Vector3.ZERO: assisted = false
	fly(manual,delta)

func fly(axis: Vector3, delta: float) -> void:
	if finished or paused or get_viewport().get_camera_3d() != chase: return
	var target: Vector3 = PADS[stop%PADS.size()]
	var offset := target-body.position
	offset.y = 0
	var desired := axis.limit_length()*Vector3(12,6,12)
	if assisted:
		var altitude := TOUCHDOWN-0.3 if offset.length()<1.4 else CRUISE
		desired = (offset*1.5).limit_length(10)
		desired.y = clampf((altitude-body.position.y)*2,-4,4)
	if not airborne:
		if desired.y <= 0: return
		airborne = true
	elapsed += delta
	velocity = velocity.move_toward(desired,22*delta)
	var next := body.position + velocity*delta
	next.x = clampf(next.x,-LIMIT,LIMIT)
	next.z = clampf(next.z,-LIMIT,LIMIT)
	next.y = clampf(next.y,TOUCHDOWN,16)
	# Hover support prevents landing off the marked rooftops.
	if next.y <= TOUCHDOWN:
		if Vector2(next.x-target.x,next.z-target.z).length() <= RADIUS and velocity.slide(Vector3.UP).length() < 2:
			velocity = Vector3.ZERO
			airborne = false
			assisted = false
			stop += 1
			finished = stop > PADS.size()
		else:
			velocity.y = maxf(velocity.y,0)
	body.position = next
	_refresh()

func _refresh() -> void:
	var idx := stop % PADS.size()
	var target: Vector3 = PADS[idx]
	marker.position = target
	marker.visible = not finished
	cargo.visible = stop < PADS.size()
	body.rotation = Vector3(velocity.z*0.012,0,-velocity.x*0.019)
	chase.position = body.position+Vector3(0,7.5,10.8)
	chase.look_at(global_position+body.position+Vector3(0,0,-3),Vector3.UP)
	for i in lights.size():
		lights[i].color = Color("#ffbf56") if i == idx and not finished else Color("#637576")
	dot.position = Vector2(72,72)+Vector2(body.position.x,body.position.z)*2
	var gap := Vector2(target.x-body.position.x,target.z-body.position.z)
	readout.text = "ROOFLINE EXPRESS   /   SIMULATION      %d / 4     %.1f s" % [stop-1,elapsed]
	guidance.text = "%s  %s · %.1f m away · height %.1f m\nLand slowly on amber. White is your shuttle." % [
		"ASSIST" if assisted else "MANUAL",NAMES[idx],gap.length(),body.position.y-TOUCHDOWN]
	if finished: guidance.text = "Route complete. R to fly again."
	elif paused: guidance.text = "Paused. Tab to resume."
