extends Node3D
## Original, static geometry for a small mall concourse. No runtime, profile or
## external assets belong to this scene. Meter-scale coordinates match Archive 01.
const START := Vector3(0,0.9,24.0)
const DIRECTORY := Vector3(3.7,0,9.4)
const OBSERVATION := Vector3(-3.7,0,9.4)
const RADIO := Vector3(-7.55,.555,20)
const LoungeRadio = preload("res://lounge_radio_asset.gd")
const THRESHOLD := 5.0
const DirectoryConsole = preload("res://calculator_asset.gd")
const Surfaces = preload("res://atrium_surfaces.gd")
const TerrazzoPack = preload("res://atrium_terrazzo_pack.gd")
const Architecture = preload("res://atrium_architecture.gd")
# Set by the host from the same validated City registry before entering tree.
var retail_open := false
var curtain_open := false
# Optional original warm accent light beneath two existing strips. No
# light resources are allocated until explicitly enabled by the host.
const LIGHT_POINTS := [Vector3(0,4.48,11.8),Vector3(0,4.48,20.4)]
const LIGHT_RANGE := 6.2
const LIGHT_ANGLE := 45.0
const LIGHT_TINT := Color("#e8cba6")
var _accent_lights: Node3D
var _surface_targets: Dictionary = {}
var _surface_materials: Dictionary = {}
var _bevel_targets: Dictionary = {}
var _bevel_meshes: Dictionary = {}
var _surface_active := false
var _terrazzo_texels := 0

func _ready() -> void:
	# One continuous floor from the Archive doorway, inside solid perimeter walls.
	_block(Vector3(0,-0.15,16),Vector3(18,0.3,22),Color("#6b716c"),"terrazzo")
	for side in [-1,1]:
		_block(Vector3(side*5.2,2.5,27),Vector3(7.6,5,0.3),Color("#5e675e"),"plaster")
	_block(Vector3(0,4.0,27),Vector3(2.8,2.0,0.3),Color("#5e675e"),"plaster")
	for side in [-1,1]:
		if (side == 1 and retail_open) or (side == -1 and curtain_open):
			# Third east bay at Z=22 is a real opening only in the pinned city.
			_block(Vector3(side*9,2.5,12.5),Vector3(0.3,5,15),Color("#69736b"),"plaster")
			_block(Vector3(side*9,2.5,25.5),Vector3(0.3,5,3),Color("#69736b"),"plaster")
		else:
			_block(Vector3(side*9,2.5,16),Vector3(0.3,5,22),Color("#69736b"),"plaster")
		_block(Vector3(side*7,2.5,5),Vector3(4,5,0.3),Color("#748079"),"plaster")
		# Recessed-looking shopfronts, with closed shutters and warm sign bands.
		for i in range(3):
			var z := 9.0 + i*6.5
			var open_bay: bool = i == 2 and ((side == 1 and retail_open) or (side == -1 and curtain_open))
			if not open_bay:
				_block(Vector3(side*8.73,1.6,z),Vector3(0.20,3.1,4.3),Color("#354448"),"metal")
				for slat in range(7):
					_mesh(Vector3(side*8.57,0.45+slat*0.38,z),Vector3(0.06,0.035,4.1),Color("#637574"),false,"metal")
			_mesh(Vector3(side*8.60,3.36,z),Vector3(0.22,0.40,4.3),Color("#bea984"),true)
			if open_bay: _sign("RETAIL CATALOGUE" if side == 1 else "CURTAIN ARCHIVE",Vector3(side*8.48,3.36,z),0.004,-side*PI/2)
			_block(Vector3(side*6.0,2.45,z-2.7),Vector3(0.52,4.9,0.52),Color("#b1afa1"),"plaster","pillar")
			_mesh(Vector3(side*6.0,0.2,z-2.7),Vector3(0.69,0.4,0.69),Color("#4b625d"),false,"terrazzo","plinth")
			_mesh(Vector3(side*6.0,4.72,z-2.7),Vector3(0.72,0.35,0.72),Color("#4b625d"),false,"terrazzo","capital")
		# Geometric terrazzo borders, no per-tile collision bodies.
		_mesh(Vector3(side*4.9,0.006,16),Vector3(0.22,0.012,21.5),Color("#a7a794"))
		_mesh(Vector3(side*5.2,0.008,16),Vector3(0.12,0.014,21.5),Color("#354c46"))
		for i in range(10):
			_mesh(Vector3(side*6.0,0.008,6.0+i*2),Vector3(1.8,0.014,0.025),Color("#454c47"))
	_block(Vector3(0,4.0,5),Vector3(10,2,0.3),Color("#748079"),"plaster")
	# Ceiling and softly luminous strips: no costly dynamic shadows or flashing effects.
	_mesh(Vector3(0,5.03,16),Vector3(18,0.15,22),Color("#414947"),false,"plaster")
	for i in range(5):
		var z := 7.5+i*4.3
		_mesh(Vector3(0,4.90,z),Vector3(7.8,0.08,0.12),Color("#b6b7a2"))
		_mesh(Vector3(0,4.78,z),Vector3(3.2,0.12,0.28),Color("#d8d5b4"),true)
	# Tiled still-water basin, with solid boundaries and a dry, wide route around it.
	_block(Vector3(0,0.30,15),Vector3(4.6,0.60,3.4),Color("#8a9c91"),"terrazzo","basin")
	_mesh(Vector3(0,0.614,15),Vector3(4.05,0.024,2.85),Color("#3e6c6c"),true,"water")
	for i in range(5):
		_mesh(Vector3(-1.65+i*0.82,0.63,15),Vector3(0.018,0.009,2.78),Color("#659b90"))
	_mesh(Vector3(0,0.65,15),Vector3(0.45,0.12,0.45),Color("#bcc0a9"))
	# Seating and the real directory kiosk; one passive radio on the west end.
	for side in [-1,1]:
		_block(Vector3(side*6.8,0.24,20),Vector3(2.2,0.48,0.64),Color("#706856"))
		_mesh(Vector3(side*6.8,0.52,20),Vector3(2.2,0.07,0.64),Color("#af9b77"),false,"","bench")
	# The radio rests within the existing bench top. It never adds collision
	# or creates an audio player. Invalid/missing art leaves the bench intact.
	var radio_scene := LoungeRadio.load_radio()
	var radio: Node3D = radio_scene.instantiate() as Node3D if radio_scene != null else null
	if radio != null:
		radio.name = "LoungeRadio"
		radio.position = RADIO
		radio.set_meta("decorative_only",true)
		add_child(radio)
	var directory_body := _block(DIRECTORY+Vector3(0,0.65,0),Vector3(0.78,1.3,0.45),Color("#3a4a49"))
	# Keep the exact original solid and route. Replace only its visual and
	# the shallow display after a fresh pin check and passive scene decode.
	var console_scene := DirectoryConsole.load_console()
	var console: Node3D = console_scene.instantiate() as Node3D if console_scene != null else null
	if console != null:
		console.name = "DirectoryCalculatorConsole"
		console.position = DIRECTORY
		console.set_meta("decorative_only",true)
		add_child(console)
		(directory_body.get_child(0) as MeshInstance3D).hide()
	else:
		_mesh(DIRECTORY+Vector3(0,1.25,0.24),Vector3(0.67,0.42,0.05),Color("#93b7aa"),true)
	_sign("DIRECTORY", DIRECTORY+Vector3(0,1.76,0.26),0.005)
	_sign("F DIRECTORY · C CALCULATOR", DIRECTORY+Vector3(0,2.02,0.26),0.003)
	# A separate physical observation desk exposes the read-only CORE import.
	_block(OBSERVATION+Vector3(0,0.55,0),Vector3(1.25,1.1,0.55),Color("#414f4c"))
	_mesh(OBSERVATION+Vector3(0,1.13,0.28),Vector3(1.05,0.54,0.05),Color("#6f9480"),true)
	_sign("CORE", OBSERVATION+Vector3(0,1.77,0.30),0.006)
	_sign("OFFLINE REPORT", OBSERVATION+Vector3(0,1.53,0.31),0.004)
	_sign("LIMINAL OS  /  CENTRAL ATRIUM",Vector3(0,3.7,5.20),0.009)
	_sign("ARCHIVE 01",Vector3(0,2.75,5.19),0.006)
	_sign("CREW QUARTERS",Vector3(0,3.55,26.79),0.007,PI)
	# Door casing marks the physical passage without obstructing it.
	for side in [-1,1]:
		_mesh(Vector3(side*1.36,1.35,5.2),Vector3(0.20,2.7,0.16),Color("#aeab91"))
	_mesh(Vector3(0,2.68,5.2),Vector3(2.9,0.18,0.16),Color("#aeab91"))

## Bounded optional light-only scene decoration. The host owns the
## session preference and view eligibility. Original geometry, colliders,
## materials, and environment are untouched.
func apply_accent_lighting(mode: Variant,active: bool) -> bool:
	if not mode is int or mode<0 or mode>2: return false
	if mode==0:
		if is_instance_valid(_accent_lights):
			_accent_lights.hide()
			remove_child(_accent_lights)
			_accent_lights.queue_free()
		_accent_lights=null
		return true
	if not active:
		if is_instance_valid(_accent_lights):
			_accent_lights.hide()
			for light: SpotLight3D in _accent_lights.get_children():
				if light.shadow_enabled: light.shadow_enabled=false
		return true
	if not is_instance_valid(_accent_lights):
		_accent_lights=Node3D.new()
		_accent_lights.name="AtriumAccentLights"
		_accent_lights.set_meta("decorative_only",true)
		_accent_lights.hide()
		for index in LIGHT_POINTS.size():
			var light:=SpotLight3D.new()
			light.name="CeilingAccent%d"%index
			light.position=LIGHT_POINTS[index]
			light.rotation.x=-PI/2.0
			light.light_color=LIGHT_TINT
			light.light_energy=1.1
			light.light_specular=.35
			light.spot_range=LIGHT_RANGE
			light.spot_angle=LIGHT_ANGLE
			light.spot_attenuation=1.0
			light.spot_angle_attenuation=1.5
			light.shadow_enabled=false
			light.shadow_opacity=.75
			_accent_lights.add_child(light)
		add_child(_accent_lights)
	for light: SpotLight3D in _accent_lights.get_children():
		if light.shadow_enabled!=(mode==2): light.shadow_enabled=mode==2
	_accent_lights.show()
	return true

## Only our exact registered materials and render meshes may be replaced
## or restored. Both plans are constructed before touching the live scene.
## Shared resources are allocated once per bounded explicit detail session.
func _restore_surfaces() -> void:
	if not _surface_active: return
	for target: MeshInstance3D in _surface_materials:
		if is_instance_valid(target) and target.material_override==_surface_materials[target]:
			target.material_override=_surface_targets[target].original
	for target: MeshInstance3D in _bevel_meshes:
		if is_instance_valid(target) and target.mesh==_bevel_meshes[target]:
			target.mesh=_bevel_targets[target].original
	_surface_active=false

func apply_surface_detail(enabled: Variant,active: bool) -> bool:
	if not enabled is bool: return false
	if not enabled or not Surfaces.available():
		_restore_surfaces()
		_surface_materials.clear()
		_bevel_meshes.clear()
		_terrazzo_texels=0
		return not enabled
	if not active:
		_restore_surfaces()
		return true
	if _surface_active: return true
	# A retained verified 512 plan may resume only after the fixed raw
	# pins still match. No disk poll while active or while suspended.
	if _terrazzo_texels==TerrazzoPack.SIZE and not TerrazzoPack.pins_current():
		_surface_materials.clear()
		_bevel_meshes.clear()
		_terrazzo_texels=0
	if _surface_targets.is_empty() or _surface_targets.size()>100 or _bevel_targets.size()!=21: return false
	for target: MeshInstance3D in _surface_targets:
		if not is_instance_valid(target) or target.material_override!=_surface_targets[target].original: return false
	for target: MeshInstance3D in _bevel_targets:
		if not is_instance_valid(target) or target.mesh!=_bevel_targets[target].original: return false
	if _surface_materials.is_empty() and _bevel_meshes.is_empty():
		var mesh_by_kind: Dictionary = {}
		var bevel_plans: Dictionary = {}
		for target: MeshInstance3D in _bevel_targets:
			var kind: String=_bevel_targets[target].kind
			if not mesh_by_kind.has(kind):
				var detailed:=Architecture.rounded_box(kind)
				if detailed==null: return false
				mesh_by_kind[kind]=detailed
			bevel_plans[target]=mesh_by_kind[kind]
		if mesh_by_kind.size()!=5: return false
		var textures_by_kind: Dictionary = {}
		var finished_by_color: Dictionary = {}
		var plans: Dictionary = {}
		var terrazzo_texels:=0
		for target: MeshInstance3D in _surface_targets:
			var spec: Dictionary = _surface_targets[target]
			var kind: String = spec.kind
			var original: StandardMaterial3D = spec.original
			if not textures_by_kind.has(kind):
				var textures:=TerrazzoPack.textures() if kind=="terrazzo" else Surfaces.textures(kind)
				# Preserve the already working original procedural high-detail
				# material if the optional higher-resolution family is absent.
				if kind=="terrazzo" and textures.is_empty(): textures=Surfaces.textures(kind)
				if textures.is_empty(): return false
				if kind=="terrazzo": terrazzo_texels=textures.albedo.get_width()
				textures_by_kind[kind]=textures
			var color_key := kind+":"+original.albedo_color.to_html()
			if not finished_by_color.has(color_key):
				var material := Surfaces.finish(original,kind,textures_by_kind[kind])
				if material==null: return false
				finished_by_color[color_key]=material
			plans[target]=finished_by_color[color_key]
		if terrazzo_texels not in [Surfaces.SIZE,TerrazzoPack.SIZE]: return false
		_surface_materials=plans
		_bevel_meshes=bevel_plans
		_terrazzo_texels=terrazzo_texels
	if _surface_materials.size()!=_surface_targets.size() or _bevel_meshes.size()!=_bevel_targets.size(): return false
	for target: MeshInstance3D in _surface_materials:
		target.material_override=_surface_materials[target]
	for target: MeshInstance3D in _bevel_meshes:
		target.mesh=_bevel_meshes[target]
	_surface_active=true
	return true

func _sign(words: String, at: Vector3, pixels: float, yaw: float = 0.0) -> void:
	var label := Label3D.new()
	label.text = words
	label.font_size = 56
	label.pixel_size = pixels
	label.modulate = Color("#dee5cf")
	label.outline_size = 6
	label.position = at
	label.rotation.y = yaw
	add_child(label)

func _mesh(at: Vector3, dimensions: Vector3, tint: Color, unlit: bool = false, finish: String = "", bevel: String = "") -> MeshInstance3D:
	var visual := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = dimensions
	visual.mesh = box
	var material := StandardMaterial3D.new()
	material.albedo_color = tint
	if unlit: material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	visual.material_override = material
	if Surfaces.KINDS.has(finish): _surface_targets[visual]={"kind":finish,"original":material}
	if Architecture.TYPES.has(bevel) and Architecture.dimensions(bevel)==dimensions:
		_bevel_targets[visual]={"kind":bevel,"original":box}
	visual.position = at
	add_child(visual)
	return visual

func _block(at: Vector3, dimensions: Vector3, tint: Color, finish: String = "", bevel: String = "") -> StaticBody3D:
	var body := StaticBody3D.new()
	body.position = at
	var visual := _mesh(Vector3.ZERO,dimensions,tint,false,finish,bevel)
	remove_child(visual)
	body.add_child(visual)
	var hit := CollisionShape3D.new()
	hit.shape = BoxShape3D.new()
	hit.shape.size = dimensions
	body.add_child(hit)
	add_child(body)
	return body

## Physical F is offered only to a real visitor on the visible front side,
## close to the actual mounted prop and looking toward it. Not a teleport,
## volume trigger or playback command. The bench collider remains separate.
func can_use_radio(visitor: Vector3, heading: Vector3) -> bool:
	var prop := get_node_or_null("LoungeRadio") as Node3D
	if prop == null or not prop.is_visible_in_tree() or not visitor.is_finite() or not heading.is_finite(): return false
	var delta := visitor-prop.global_position
	if delta.y < -.1 or delta.y > 1.4 or delta.z < .36: return false
	var toward := Vector3(-delta.x,0,-delta.z)
	var forward := Vector3(heading.x,0,heading.z)
	return toward.length_squared() <= 1.6*1.6 and toward.length_squared() > .001 and forward.length_squared() > .001 and forward.normalized().dot(toward.normalized()) >= .7

## The original directory console also provides a local calculator. Its fixed
## signed console and collider exist even when the optional visual is invalid.
## A dedicated key preserves the established physical F directory route.
func can_use_calculator(visitor: Vector3, heading: Vector3) -> bool:
	if not visitor.is_finite() or not heading.is_finite(): return false
	var delta := visitor-to_global(DIRECTORY)
	if delta.y < .55 or delta.y > 1.25 or delta.z < .40 or absf(delta.x) > .85: return false
	var toward := Vector3(-delta.x,0,-delta.z)
	var forward := Vector3(heading.x,0,heading.z)
	return toward.length_squared() <= 1.6*1.6 and forward.length_squared() > .001 and forward.normalized().dot(toward.normalized()) >= .7
