extends Node3D
## A separate camera keeps the visitor and any notebook draft in place.
signal leave
const Weather = preload("res://road_weather.gd")
var weather := Weather.new()
var camera := Camera3D.new()
var sky := Environment.new()
var sun := DirectionalLight3D.new()
var pavement := ShaderMaterial.new()
var drops := CPUParticles3D.new()
var report := Label.new()
var controls := VBoxContainer.new()
var toggle := Button.new()
var lat := LineEdit.new()
var lon := LineEdit.new()
var last_second := -1
var batches := {}
var still := false
var touring := false
var tour_time := 0.0
var saved_pose := Transform3D.IDENTITY
var dashboard := CanvasLayer.new()
var original_msaa := Viewport.MSAA_DISABLED
var original_scale := 1.0
var quality := OptionButton.new()
var luminaires: Array[OmniLight3D] = []
var rng := RandomNumberGenerator.new()

func _ready() -> void:
	original_msaa = get_viewport().msaa_3d
	original_scale = get_viewport().scaling_3d_scale
	camera.environment = sky
	camera.far = 140
	camera.fov = 65
	camera.position = Vector3(0.45,1.52,10.8)
	camera.rotation_degrees.y = -2
	add_child(camera)
	camera.make_current()
	sky.background_mode = Environment.BG_COLOR
	sky.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	sky.fog_enabled = true
	sky.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	sky.tonemap_exposure = .94
	sky.glow_enabled = true
	sky.glow_intensity = .52
	sky.glow_bloom = .07
	rng.seed = 704
	sun.rotation_degrees = Vector3(-40,-36,0)
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 48
	add_child(sun)
	_street()
	_bake()
	_interface()
	add_child(weather)
	weather.changed.connect(_apply)
	weather.stop()

# Batch repeated architecture by finish, including the sagging power lines.
func _box(at: Vector3, size: Vector3, color: String, tilt := 0.0) -> void:
	if not batches.has(color): batches[color] = []
	batches[color].append(Transform3D(Basis(Vector3.RIGHT,tilt).scaled_local(size),at))

func _bake() -> void:
	for key: String in batches:
		var mat := StandardMaterial3D.new()
		mat.albedo_color = Color(key.trim_prefix("+"))
		mat.roughness = 0.76
		if key.begins_with("+"):
			mat.emission_enabled = true
			mat.emission = mat.albedo_color
			mat.emission_energy_multiplier = 3
		var cube := BoxMesh.new()
		cube.size = Vector3.ONE
		if key.begins_with("+"):
			cube.material = mat
		else:
			var surface := ShaderMaterial.new()
			surface.shader = preload("res://weathered.gdshader")
			surface.set_shader_parameter("finish",mat.albedo_color)
			cube.material = surface
		var batch := MultiMesh.new()
		batch.transform_format = MultiMesh.TRANSFORM_3D
		batch.mesh = cube
		batch.instance_count = batches[key].size()
		for i in batch.instance_count: batch.set_instance_transform(i,batches[key][i])
		var part := MultiMeshInstance3D.new()
		part.multimesh = batch
		add_child(part)
	batches.clear()

func _lamp(at: Vector3, tint: String, radius: float, energy: float) -> void:
	var lamp := OmniLight3D.new()
	lamp.light_color = Color(tint)
	lamp.position = at
	lamp.light_energy = energy
	lamp.omni_range = radius
	lamp.set_meta("power",energy)
	luminaires.append(lamp)
	add_child(lamp)

func _street() -> void:
	var road := MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(120,250)
	road.mesh = plane
	pavement.shader = preload("res://asphalt.gdshader")
	road.material_override = pavement
	add_child(road)
	for side in [-1,1]:
		_box(Vector3(side*8,0.055,-22),Vector3(5,0.11,110),"69635e")
		for i in 48:
			_box(Vector3(side*5.45,0.07,20-i*2),Vector3(0.24,0.14,1.98),"898380")
		for i in 8:
			var z := 17.0 - i*14
			_box(Vector3(side*6,4,z),Vector3(.18,8,.18),"473a33")
			_box(Vector3(side*6,7.4,z),Vector3(2.6,.15,.15),"403633")
			for wire in [-1,0,1]:
				var x := float(side*6+wire)
				_box(Vector3(x,7.56,z),Vector3(.1,.3,.1),"202328")
				for j in 14:
					var a := 7.67 - sin(j*PI/14)*.64
					var b := 7.67 - sin((j+1)*PI/14)*.64
					_box(Vector3(x,(a+b)/2,z-j-.5),Vector3(.022,.022,1.03),"201e20",atan(b-a))
			if side == -1:
				for k in 6:
					_box(Vector3(-8.6,1.97,z-k*2+1),Vector3(.5,4,.19),"484340")
					_box(Vector3(-8.9,3.9,z-k*2),Vector3(.6,.35,2.04),"796a56")
					for slat in 15:
						_box(Vector3(-8.87,.32+slat*.22,z-k*2),Vector3(.12,.024,1.8),"1d2224")
				if i in [1,2,4,6]:
					_branch(Vector3(-6.62,0,z-3.1),Vector3(.12,3.6,.17),.16,5)
				_box(Vector3(-8.47,4.28,z-6),Vector3(1,.35,13.98),"343533")
				_box(Vector3(-14,3,z-6),Vector3(10,5+i%4,13.95),"524f4d")
				for k in 6:
					_box(Vector3(-8.98,2,z-k*2),Vector3(.1,3,1.8),"323537")
				_box(Vector3(-4.6,5,z),Vector3(3,.07,.07),"312d2a")
				_box(Vector3(-3.2,4.88,z),Vector3(.6,.12,.4),"+ffc683")
				if i < 5: _lamp(Vector3(-3.2,4.65,z),"ffca8c",11,4)
	for i in 110:
		var side := 1 if i%2 else -1
		var z := rng.randf_range(-45,12)
		for blade in 6:
			_box(Vector3(side*rng.randf_range(5.2,5.5),.078,z+rng.randf_range(-.13,.13)),Vector3(.014,rng.randf_range(.08,.31),.016),"665740",rng.randf_range(-.86,.86))
	for i in 18: _bay(11.0-i*5)
	# The weathered blade sign faces traffic. Its letters are original system type.
	_box(Vector3(5.4,3.65,1),Vector3(1.45,5.7,.36),"392827")
	for side in [-1,1]:
		_box(Vector3(5.4+side*.68,3.65,1.2),Vector3(.045,5.65,.04),"97573e")
	for i in 2:
		_box(Vector3(5.4, .82+i*5.66,1.2),Vector3(1.44,.075,.06),"6d5143")
		_box(Vector3(5.4+i*.38-.19,.43,1),Vector3(.11,.86,.11),"453b39")
	_box(Vector3(5.4,6.78,1),Vector3(1.52,.41,.26),"212626")
	var label := Label3D.new()
	label.text = "M O T O R   C O U R T"
	label.font_size = 38
	label.pixel_size = .0035
	label.outline_size = 0
	label.position = Vector3(5.4,6.78,1.15)
	label.modulate = Color("e6cba6")
	add_child(label)
	for i in 5:
		var letter := Label3D.new()
		letter.text = "MOTEL"[i]
		letter.font_size = 110
		letter.outline_size = 5
		letter.outline_modulate = Color("72392d")
		letter.pixel_size = .0098
		letter.modulate = Color("ff9971") if i != 3 else Color("582d28")
		letter.position = Vector3(5.4,5.7-i*1.03,1.22)
		add_child(letter)
	_lamp(Vector3(5.32,2.5,1.6),"ff5836",8,3)
	for z in [-23, -57]:
		_box(Vector3(0,5,z),Vector3(12,.044,.05),"29272a")
		_box(Vector3(0,4.46,z),Vector3(.44,1.16,.36),"282628")
		_box(Vector3(0,4.8,z+.2),Vector3(.24,.24,.06),"+ff3921")
		_lamp(Vector3(0,4.8,z+.36),"ff2818",10,6)
	_truck()
	drops.amount = 1800
	drops.lifetime = 1.8
	drops.preprocess = 1.8
	drops.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	drops.emission_box_extents = Vector3(7,.15,13)
	drops.local_coords = false
	drops.mesh = BoxMesh.new()
	drops.color = Color(.8,.86,.92,.55)
	add_child(drops)

func _bay(z: float) -> void:
	_box(Vector3(12,3.1,z),Vector3(6,6.2,5),"a0907e")
	_box(Vector3(7.1,3.2,z+2.45),Vector3(.15,6.4,.15),"453a34")
	for level in 2:
		var y := level*3.0+.14
		_box(Vector3(8,y+2.96,z),Vector3(2.5,.22,5),"80756a")
		_box(Vector3(8.97,y+1.1,z-1.44),Vector3(.12,2.2,1.18),"35484a")
		_box(Vector3(8.85,y+1,z-1.04),Vector3(.1,.09,.08),"be945e")
		_box(Vector3(8.91,y+1.52,z+.76),Vector3(.2,1.5,2.15),"282729")
		var lit := int(z+level)%3 == 0
		for i in 10:
			_box(Vector3(8.79,y+.91+i*.137,z+.76),Vector3(.05,.12,1.95),"+b57843" if lit else "494b49")
		_box(Vector3(8.77,y+2.42,z-1.46),Vector3(.18,.18,.46),"+ffd794")
		if level == 0 and z > -21: _lamp(Vector3(8.46,y+2.31,z-1.46),"ffb576",5,2.7)
		else:
			_box(Vector3(7.1,y+1,z),Vector3(.05,.07,5),"3e3c39")
			for i in 20: _box(Vector3(7.1,y+.5,z-2.5+i*.25),Vector3(.025,1,.025),"393635")

func _truck() -> void:
	var p := Vector3(-4.08,0,1.15)
	_box(p+Vector3(0,1.1,2.37),Vector3(.33,.06,.02),"171718")
	_box(p+Vector3(0,.68,2.38),Vector3(.43,.18,.04),"aea489")
	_box(p+Vector3(0,.72,2.4),Vector3(.32,.04,.02),"333330")
	for i in 6:
		_box(p+Vector3(-.74+i*.29,1.06,1.36),Vector3(.025,.06,1.8),"36332d")
	for side in [-1,1]:
		_box(p+Vector3(.94*side,.74,0),Vector3(.11,.16,4.7),"5f675b")
		_box(p+Vector3(.97*side,1,-.94),Vector3(.09,.055,.25),"242527")
		_box(p+Vector3(1.05*side,1.29,-1),Vector3(.28,.19,.14),"333435")
		_box(p+Vector3(.78*side,.68,2.38),Vector3(.19,.065,.03),"ba9674")
		_box(p+Vector3(.84*side,1.48,.38),Vector3(.09,.43,.07),"56554d")
	_box(p+Vector3(0,1.48,.38),Vector3(.05,.41,.075),"4f564a")
	_box(p+Vector3(0,.72,0),Vector3(1.92,.65,4.7),"48524d")
	_box(p+Vector3(0,1.35,-.41),Vector3(1.81,.63,1.6),"212629")
	_box(p+Vector3(0,1.7,-.41),Vector3(1.91,.1,1.69),"65685c")
	for s in [-1,1]:
		for z in [-1.6,1.5]:
			for radius in [.23,.13]:
				var hub := MeshInstance3D.new()
				var rim := CylinderMesh.new()
				rim.height = .07
				rim.top_radius = radius
				rim.bottom_radius = radius
				var steel := StandardMaterial3D.new()
				steel.albedo_color = Color("6f665d" if radius > .2 else "333230")
				rim.material = steel
				hub.mesh = rim
				hub.rotation.z = PI/2
				hub.position = p+Vector3(s*(1.1-radius*.16),.42,z)
				add_child(hub)
		_box(p+Vector3(s*.9,1.17,1.42),Vector3(.12,.32,1.83),"48524d")
		_box(p+Vector3(s*.78,.8,2.36),Vector3(.19,.33,.05),"982f23")
		for z in [-1.6,1.5]:
			var tire := MeshInstance3D.new()
			var cylinder := CylinderMesh.new()
			cylinder.height = .36
			cylinder.top_radius = .415
			cylinder.bottom_radius = .415
			var rubber := StandardMaterial3D.new()
			rubber.albedo_color = Color("1f2021")
			cylinder.material = rubber
			tire.mesh = cylinder
			tire.rotation.z = PI/2
			tire.position = p+Vector3(s*.89,.42,z)
			add_child(tire)
		for z in [-1.14,.31]:
			_box(p+Vector3(s*.89,1.34,z),Vector3(.09,.68,.09),"595c50")
	_box(p+Vector3(0,1.16,2.28),Vector3(1.86,.3,.14),"46504c")
	_box(p+Vector3(0,.51,2.38),Vector3(2,.13,.2),"8b8980")

func _interface() -> void:
	var layer := dashboard
	add_child(layer)
	var dock := PanelContainer.new()
	dock.position = Vector2(16,16)
	layer.add_child(dock)
	var stack := VBoxContainer.new()
	dock.add_child(stack)
	var row := HBoxContainer.new()
	stack.add_child(row)
	for item: Array in [["Weather",_toggle_controls],["Still",_motion],["Tour",_tour],["Return to mall",_exit]]:
		var button := Button.new()
		button.text = item[0]
		button.pressed.connect(item[1])
		if item[0] == "Still": button.toggle_mode = true
		row.add_child(button)
	for mode in ["Eco","Balanced","High","Cinematic"]: quality.add_item(mode)
	quality.select(1)
	quality.item_selected.connect(_quality)
	row.add_child(quality)
	_quality(1)
	stack.add_child(report)
	stack.add_child(controls)
	var notice := Label.new()
	notice.text = "Non-commercial · sends coordinates rounded to 0.1° to Open-Meteo every 15 min.\nOnly for this visit. No GPS or saved location. Data © Open-Meteo · CC BY 4.0"
	controls.add_child(notice)
	var fields := HBoxContainer.new()
	controls.add_child(fields)
	lat.placeholder_text = "Latitude"
	lon.placeholder_text = "Longitude"
	for entry in [lat,lon]:
		entry.custom_minimum_size.x = 140
		entry.max_length = 12
		fields.add_child(entry)
	toggle.text = "Use live weather"
	toggle.pressed.connect(_connect_weather)
	fields.add_child(toggle)
	controls.hide()
	var help := Label.new()
	help.text = "MOTOR COURT   /   WASD walk   ·   Q / E turn   ·   Esc return   ·   Any key ends tour"
	help.add_theme_constant_override("outline_size",5)
	layer.add_child(help)
	help.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT)
	help.offset_left = 18
	help.offset_top = -42

func _quality(index: int) -> void:
	var viewport := get_viewport()
	viewport.msaa_3d = [Viewport.MSAA_DISABLED,Viewport.MSAA_DISABLED,Viewport.MSAA_2X,Viewport.MSAA_4X][index]
	viewport.scaling_3d_scale = .72 if index == 0 else 1.0
	sun.shadow_enabled = index > 0
	sky.glow_enabled = index > 0
	for lamp in luminaires:
		lamp.visible = index > 0 or lamp.position.z > -10.0

func _motion() -> void:
	still = not still
	drops.visible = not still
	drops.speed_scale = 0 if still else 1

func _toggle_controls() -> void:
	controls.visible = not controls.visible
	if controls.visible: lat.grab_focus()

func _connect_weather() -> void:
	if weather.endpoint.is_empty(): weather.start(lat.text.strip_edges(),lon.text.strip_edges())
	else:
		weather.stop()
		lat.clear()
		lon.clear()
	var enabled := not weather.endpoint.is_empty()
	toggle.text = "Disconnect" if enabled else "Use live weather"
	lat.editable = not enabled
	lon.editable = not enabled

func _exit() -> void:
	weather.stop()
	get_viewport().msaa_3d = original_msaa
	get_viewport().scaling_3d_scale = original_scale
	leave.emit()

func _input(event: InputEvent) -> void:
	if touring and ((event is InputEventKey and event.pressed and not event.echo) or (event is InputEventMouseButton and event.pressed)):
		get_viewport().set_input_as_handled()
		_tour()
		return
	if event is InputEventKey and event.pressed and event.keycode == KEY_ESCAPE:
		get_viewport().set_input_as_handled()
		if quality.get_popup().visible: quality.get_popup().hide()
		elif controls.visible: _toggle_controls()
		else: _exit()

func _process(delta: float) -> void:
	var now := int(Time.get_unix_time_from_system())
	if last_second != now:
		last_second = now
		_light(weather.last, now)
	if controls.visible or quality.get_popup().visible: return
	if touring:
		tour_time += delta*.09
		camera.position = Vector3(1.25*sin(tour_time),1.47+.19*cos(tour_time),-10+21*cos(tour_time))
		camera.rotation = Vector3(.025,-.19-.31*sin(tour_time),0)
		drops.position = camera.position + Vector3(0,4,-4)
		return
	camera.rotate_y(delta*1.32*(float(Input.is_physical_key_pressed(KEY_Q))-float(Input.is_physical_key_pressed(KEY_E))))
	var axis := Vector3(float(Input.is_physical_key_pressed(KEY_D))-float(Input.is_physical_key_pressed(KEY_A)),0,float(Input.is_physical_key_pressed(KEY_S))-float(Input.is_physical_key_pressed(KEY_W)))
	camera.position += camera.basis * axis.normalized() * delta * 3.3
	camera.position.x = clampf(camera.position.x,-2.7,4)
	camera.position.z = clampf(camera.position.z,-37,12)
	drops.position = camera.position + Vector3(0,4,-4)

func _light(c: Dictionary, now: int) -> void:
	var hour := float(Time.get_time_dict_from_system().hour)
	var day := float(c.get("is_day",1 if hour >= 6 and hour < 20 else 0))
	if c.has("rise"):
		day = smoothstep(c.rise-1800,c.rise+1800,now)*(1.0-smoothstep(c.set_at-1800,c.set_at+1800,now))
	var clouds := float(c.get("cloud_cover",92))*.01
	var fog: bool = int(c.get("weather_code",45)) in [45,48]
	sky.background_color = Color("202939").lerp(Color("7190a8").lerp(Color("aaa29c"),clouds),day)
	sky.ambient_light_color = Color("8692b3").lerp(Color("e2e6eb"),day)
	sky.ambient_light_energy = .32 + .20*day
	sky.fog_light_color = sky.background_color.darkened(.12)
	sky.fog_height = global_position.y+.5
	sky.fog_height_density = 0.09
	sky.fog_sky_affect = .53
	for lamp in luminaires:
		lamp.light_energy = float(lamp.get_meta("power")) * (1.0 - day*.6)
	sky.fog_density = .037 if fog else .005 + clouds*.008 + minf(.012,c.get("precipitation",0)*.008)
	sun.light_energy = day*(.92-clouds*.79)
	sun.light_color = Color("ffdcb4")

func _apply(c: Dictionary, caption: String) -> void:
	var code := int(c.get("weather_code",63))
	var snow := code in [71,73,75,77,85,86]
	var wet: bool = code >= 51 or c.get("precipitation",0) > 0
	report.text = caption
	_light(c,int(Time.get_unix_time_from_system()))
	pavement.set_shader_parameter("wet",.85 if wet else 0.0)
	pavement.set_shader_parameter("snow",.95 if snow else 0.0)
	drops.emitting = wet
	drops.amount = clampi(int(600+float(c.get("precipitation",2))*750),600,3600)
	drops.mesh.size = Vector3(.032,.032,.032) if snow else Vector3(.009,.135,.009)
	var angle := deg_to_rad(float(c.get("wind_direction_10m",270)))
	var speed := minf(6,float(c.get("wind_speed_10m",8))*.1)
	drops.gravity = Vector3(-sin(angle)*speed,-4 if snow else -20,cos(angle)*speed)

func _branch(base: Vector3, vec: Vector3, width: float, depth: int) -> void:
	var end := base+vec
	var tilt := Basis(Quaternion(Vector3.UP,vec.normalized()))
	if not batches.has("302c29"): batches["302c29"] = []
	batches["302c29"].append(Transform3D(tilt.scaled_local(Vector3(width,vec.length()+width,width)),base+vec*.5))
	if depth > 0:
		for i in 3:
			var arm := vec.normalized()+Vector3(rng.randf_range(-.81,.81),.11,rng.randf_range(-.93,.93))
			_branch(end,arm.normalized()*vec.length()*rng.randf_range(.5,.75),width*.61,depth-1)

func _tour() -> void:
	touring = not touring
	if touring:
		saved_pose = camera.transform
		tour_time = 0
		controls.hide()
		dashboard.hide()
	else:
		dashboard.show()
		camera.transform = saved_pose
