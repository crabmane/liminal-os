extends SceneTree
## Actual pinned asset, Atrium mount, original collider and tool route.
const Console = preload("res://calculator_asset.gd")
const Assets = preload("res://city_assets.gd")
const Atrium = preload("res://atrium.gd")
var failures := PackedStringArray()

func _initialize() -> void:
	call_deferred("_test")

func need(ok: bool, message: String) -> void:
	if not ok: failures.append(message)

func tamper_fixture(scene: PackedScene) -> bool:
	if not FileAccess.file_exists("res://.calculator-test-copy") or FileAccess.get_file_as_string("res://.calculator-test-copy")!="disposable calculator cache tamper fixture": return false
	var f:=FileAccess.open(Console.PATH,FileAccess.READ_WRITE)
	if f==null or f.get_length()!=Console.EXPECTED.bytes: return false
	f.seek(f.get_length()-1)
	var b:=f.get_8()
	f.seek(f.get_length()-1)
	f.store_8(b^1)
	f.close()
	return Assets.scenes.get(Console.ID)==scene and Console.load_console()==null

func key(code: Key) -> void:
	for pressed in [true,false]:
		var e:=InputEventKey.new()
		e.keycode=code
		e.physical_keycode=code
		e.pressed=pressed
		root.push_input(e,true)

func inside(p: Vector3,center: Vector3,half: Vector3) -> bool:
	var delta: Vector3=(p-center).abs()
	return delta.x<=half.x+.0001 and delta.y<=half.y+.0001 and delta.z<=half.z+.0001

func _test() -> void:
	need(Assets.ASSETS.size()==4 and Assets.verify_asset(Console.ID).is_empty() and Assets.load_model(Console.ID)==null,"Calculator exposed in existing city catalog.")
	var args:=OS.get_cmdline_user_args()
	var scene:=Console.load_console()
	if "missing" in args or "invalid" in args:
		need(scene==null and not Assets.scenes.has(Console.ID),"Invalid/missing bytes loaded.")
	else:
		need(scene!=null,"Pinned GLB failed to decode.")
		if scene!=null:
			need(Console.load_console()==scene,"Valid cache not reused.")
			var model:=scene.instantiate() as Node3D
			need(model!=null and Assets._mesh_only(model),"Unexpected script, collision or node.")
			if model!=null:
				model.position=Atrium.DIRECTORY
				root.add_child(model)
				var visuals:=model.find_children("*","MeshInstance3D",true,false)
				if model is MeshInstance3D: visuals.push_back(model)
				var total:=0
				var materials:={}
				for visual in visuals:
					var mesh:=visual.mesh as Mesh
					for i in mesh.get_surface_count():
						var material:=mesh.surface_get_material(i) as StandardMaterial3D
						need(material!=null and not material.emission_enabled and material.albedo_texture==null,"Unapproved material.")
						if material!=null: materials[material.resource_name]=true
					var faces:=mesh.get_faces()
					total+=faces.size()/3
					for i in range(0,faces.size(),3):
						var tri: Array[Vector3]=[visual.global_transform*faces[i],visual.global_transform*faces[i+1],visual.global_transform*faces[i+2]]
						var body:=tri.all(func(p:Vector3): return inside(p,Atrium.DIRECTORY+Vector3(0,.65,0),Vector3(.39,.65,.225)))
						var screen:=tri.all(func(p:Vector3): return inside(p,Atrium.DIRECTORY+Vector3(0,1.25,.24),Vector3(.335,.21,.025)))
						need(body or screen,"Triangle outside original body or screen.")
				need(total==526 and materials.size()==9,"Unexpected actual triangle/material count.")
				model.free()
			if "cache-tamper" in args: need(tamper_fixture(scene),"Cached same-size tamper not refused.")
	var refused: bool = "missing" in args or "invalid" in args or "cache-tamper" in args
	var host := (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(host)
	await physics_frame
	await physics_frame
	var atrium: Node3D
	for child in host.get_children():
		if child.get_script()==Atrium: atrium=child;break
	need(atrium!=null,"Actual Atrium not found.")
	if atrium!=null:
		var mounted:=atrium.get_node_or_null("DirectoryCalculatorConsole") as Node3D
		need((mounted!=null)==not refused,"Actual Atrium model/fallback selection wrong.")
		if mounted!=null:
			need(mounted.position.is_equal_approx(Atrium.DIRECTORY) and mounted.rotation.is_zero_approx()
				and mounted.scale.is_equal_approx(Vector3.ONE) and Assets._mesh_only(mounted)
				and mounted.get_meta("decorative_only",false),"Original prop moved or acquired behavior.")
			var mesh_count:=0
			var visuals:=mounted.find_children("*","MeshInstance3D",true,false)
			if mounted is MeshInstance3D: visuals.push_back(mounted)
			for visual in visuals: mesh_count+=visual.mesh.get_faces().size()/3
			need(mesh_count==526,"Actual mounted prop does not contain original triangles.")
		var bodies: Array[StaticBody3D]=[]
		var screens: Array[MeshInstance3D]=[]
		var signs: Array[Label3D]=[]
		for child in atrium.get_children():
			if child is StaticBody3D and child.position.is_equal_approx(Atrium.DIRECTORY+Vector3(0,.65,0)): bodies.append(child)
			if child is MeshInstance3D and child.position.is_equal_approx(Atrium.DIRECTORY+Vector3(0,1.25,.24)): screens.append(child)
			if child is Label3D and child.text=="DIRECTORY": signs.append(child)
		need(bodies.size()==1 and signs.size()==1 and screens.size()==(1 if refused else 0),"Original body/sign/fallback screen count changed.")
		if signs.size()==1:
			need(signs[0].position.is_equal_approx(Atrium.DIRECTORY+Vector3(0,1.76,.26)) and is_equal_approx(signs[0].pixel_size,.005),"Original directory sign changed.")
		if bodies.size()==1:
			var body:=bodies[0]
			var visual:=body.get_child(0) as MeshInstance3D
			var hit:=body.get_child(1) as CollisionShape3D
			need(body.get_child_count()==2 and visual!=null and visual.visible==refused
				and visual.mesh is BoxMesh and visual.mesh.size.is_equal_approx(Vector3(.78,1.3,.45))
				and visual.material_override.albedo_color.is_equal_approx(Color("#3a4a49"))
				and hit!=null and not hit.disabled and hit.shape is BoxShape3D
				and hit.shape.size.is_equal_approx(Vector3(.78,1.3,.45))
				and hit.position.is_zero_approx(),"Original body or collider changed.")
			var query:=PhysicsRayQueryParameters3D.create(Atrium.DIRECTORY+Vector3(0,.8,1),Atrium.DIRECTORY+Vector3(0,.8,0))
			var collision:=body.get_world_3d().direct_space_state.intersect_ray(query)
			need(collision.get("collider")==body and collision.get("position",Vector3.ZERO).is_equal_approx(Atrium.DIRECTORY+Vector3(0,.8,.225)),"Real original solid did not block front ray.")
		if screens.size()==1:
			var screen:=screens[0]
			need(screen.visible and screen.mesh is BoxMesh and screen.mesh.size.is_equal_approx(Vector3(.67,.42,.05))
				and screen.material_override.albedo_color.is_equal_approx(Color("#93b7aa"))
				and screen.material_override.shading_mode==BaseMaterial3D.SHADING_MODE_UNSHADED,"Legacy screen fallback changed.")
		# Existing actual F directory and menu action. No new output or stored state.
		host.walker.position=Atrium.DIRECTORY+Vector3(0,.9,1.1)
		await physics_frame
		host._update_room()
		key(KEY_F)
		need(host.directory_panel.visible and host.active_room=="atrium","Original physical directory route failed.")
		host.calculator_entry.grab_focus()
		key(KEY_ENTER)
		need(host.calculator_panel.is_open() and host.calculator_panel.source.has_focus(),"Calculator menu lost original focus/action.")
		host.calculator_panel.source.text="6*7"
		key(KEY_ENTER)
		need(host.calculator_panel.result.text.begins_with("Result: ") and float(host.calculator_panel.result.text.substr(8))==42,"Real calculator no longer works from directory.")
		key(KEY_ESCAPE)
		need(not host.calculator_panel.is_open() and host.directory_panel.visible and host.calculator_entry.has_focus(),"Calculator close/focus changed.")
		key(KEY_ESCAPE)
		# Fixed signed console remains usable with either validated art or
		# original fallback shell. F semantics unchanged.
		host.walker.rotation.y=0.0
		key(KEY_C)
		need(host.calculator_panel.is_open() and host.calculator_panel.source.has_focus(),"Direct calculator failed on mounted or fallback console.")
		if host.calculator_panel.is_open():
			host.calculator_panel.source.text="3+4"
			key(KEY_ENTER)
			need(host.calculator_panel.result.text.begins_with("Result: ") and float(host.calculator_panel.result.text.substr(8))==7,"Direct physical calculation failed.")
		key(KEY_ESCAPE)
		need(not host.calculator_panel.is_open() and not host.directory_panel.visible and host.directory_button.has_focus(),"Direct close did not restore focus.")
		need(not host.directory_panel.visible and host.directory_button.has_focus(),"Directory close/focus changed.")
		need(not FileAccess.file_exists(host.NOTE),"Decorative route saved notes.")
	for fail in failures: printerr(fail)
	if failures.is_empty(): print("ATRIUM_CALCULATOR_GODOT_ASSET_OK")
	quit(0 if failures.is_empty() else 1)
