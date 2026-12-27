extends SceneTree
## Actual original Memory notebook prop, exact old collider and F route.
const Catalogue = preload("res://archive_catalogue_asset.gd")
const Assets = preload("res://city_assets.gd")
const City = preload("res://city.gd")
const AT = Vector3(City.MEMORY_START.x,0,City.MEMORY_START.z-1)
var failures := PackedStringArray()

func _initialize() -> void:
	call_deferred("_test")

func need(ok: bool, message: String) -> void:
	if not ok: failures.append(message)

func tamper_fixture(scene: PackedScene) -> bool:
	if not FileAccess.file_exists("res://.catalogue-test-copy") or FileAccess.get_file_as_string("res://.catalogue-test-copy")!="disposable catalogue cache tamper fixture": return false
	var f:=FileAccess.open(Catalogue.PATH,FileAccess.READ_WRITE)
	if f==null or f.get_length()!=Catalogue.EXPECTED.bytes: return false
	f.seek(f.get_length()-1)
	var b:=f.get_8()
	f.seek(f.get_length()-1)
	f.store_8(b^1)
	f.close()
	return Assets.scenes.get(Catalogue.ID)==scene and Catalogue.load_catalogue()==null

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
	need(Assets.ASSETS.size()==4 and Assets.verify_asset(Catalogue.ID).is_empty() and Assets.load_model(Catalogue.ID)==null,"Catalogue exposed in existing city catalog.")
	var args:=OS.get_cmdline_user_args()
	var scene:=Catalogue.load_catalogue()
	if "missing" in args or "invalid" in args:
		need(scene==null and not Assets.scenes.has(Catalogue.ID),"Invalid/missing bytes loaded.")
	else:
		need(scene!=null,"Pinned GLB failed to decode.")
		if scene!=null:
			need(Catalogue.load_catalogue()==scene,"Valid cache not reused.")
			var model:=scene.instantiate() as Node3D
			need(model!=null and Assets._mesh_only(model),"Unexpected script, collision or node.")
			if model!=null:
				model.position=AT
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
						var body:=tri.all(func(p:Vector3): return inside(p,AT+Vector3(0,.65,0),Vector3(.7,.65,.26)))
						var screen:=tri.all(func(p:Vector3): return inside(p,AT+Vector3(0,1.3,.28),Vector3(.6,.24,.03)))
						need(body or screen,"Triangle outside original body or screen.")
				need(total==502 and materials.size()==7,"Unexpected actual triangle/material count.")
				model.free()
			if "cache-tamper" in args: need(tamper_fixture(scene),"Cached same-size tamper not refused.")
	var refused: bool = "missing" in args or "invalid" in args or "cache-tamper" in args
	var host := (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(host)
	await physics_frame
	await physics_frame
	var city: Node3D=host.city
	var kiosk:=city.get_node_or_null("memory_notebook") as Node3D
	need(kiosk!=null and city.kiosks.get(City.MEMORY_SERVICE)==AT and city.kiosks.size()==city.registry.buildings.size(),"Original registry/kiosk changed.")
	if kiosk!=null:
		need(kiosk.position.is_equal_approx(AT) and kiosk.get_meta("building_id","")=="memory.notebook","Wrong actual Memory kiosk.")
		var mounted:=kiosk.get_node_or_null("MemoryCatalogue") as Node3D
		need((mounted!=null)==not refused,"Actual Memory model/fallback selection wrong.")
		need(city.find_children("MemoryCatalogue","Node3D",true,false).size()==(0 if refused else 1),"Model was added elsewhere.")
		if mounted!=null:
			need(mounted.position.is_zero_approx() and mounted.rotation.is_zero_approx()
				and mounted.scale.is_equal_approx(Vector3.ONE) and Assets._mesh_only(mounted)
				and mounted.get_meta("decorative_only",false),"Original prop moved or acquired behavior.")
			var triangles:=0
			var visuals:=mounted.find_children("*","MeshInstance3D",true,false)
			if mounted is MeshInstance3D: visuals.push_back(mounted)
			for visual in visuals:
				var faces: PackedVector3Array=visual.mesh.get_faces()
				triangles+=faces.size()/3
				for i in range(0,faces.size(),3):
					var tri: Array[Vector3]=[visual.global_transform*faces[i],visual.global_transform*faces[i+1],visual.global_transform*faces[i+2]]
					need(tri.all(func(p:Vector3): return inside(p,AT+Vector3(0,.65,0),Vector3(.7,.65,.26)))
						or tri.all(func(p:Vector3): return inside(p,AT+Vector3(0,1.3,.28),Vector3(.6,.24,.03))),"Mounted triangle leaves old boxes.")
			need(triangles==502,"Mounted mesh triangle count changed.")
		var bodies: Array[StaticBody3D]=[]
		var screens: Array[MeshInstance3D]=[]
		for child in kiosk.get_children():
			if child is StaticBody3D and child.position.is_equal_approx(Vector3(0,.65,0)): bodies.append(child)
			if child is MeshInstance3D and child.position.is_equal_approx(Vector3(0,1.3,.28)): screens.append(child)
		need(bodies.size()==1 and screens.size()==(1 if refused else 0),"Original collider or fallback screen count changed.")
		if bodies.size()==1:
			var body:=bodies[0]
			var visual:=body.get_child(0) as MeshInstance3D
			var hit:=body.get_child(1) as CollisionShape3D
			need(body.get_child_count()==2 and visual!=null and visual.visible==refused
				and visual.mesh is BoxMesh and visual.mesh.size.is_equal_approx(Vector3(1.4,1.3,.52))
				and visual.material_override.albedo_color.is_equal_approx(Color("#394b49"))
				and hit!=null and not hit.disabled and hit.shape is BoxShape3D
				and hit.shape.size.is_equal_approx(Vector3(1.4,1.3,.52))
				and hit.position.is_zero_approx(),"Original body or collider changed.")
			var query:=PhysicsRayQueryParameters3D.create(AT+Vector3(0,.8,.95),AT+Vector3(0,.8,0))
			var collision:=body.get_world_3d().direct_space_state.intersect_ray(query)
			need(collision.get("collider")==body and collision.get("position",Vector3.ZERO).is_equal_approx(AT+Vector3(0,.8,.26)),"Real old solid did not block ray.")
		if screens.size()==1:
			var screen:=screens[0]
			need(screen.visible and screen.mesh is BoxMesh and screen.mesh.size.is_equal_approx(Vector3(1.20,.48,.06))
				and screen.material_override.albedo_color.is_equal_approx(Color("#8bb2a4"))
				and screen.material_override.shading_mode==BaseMaterial3D.SHADING_MODE_UNSHADED,"Legacy screen fallback changed.")
		var title: String
		for registry_entry in city.registry.buildings:
			if registry_entry.id=="memory.notebook": title=registry_entry.name.to_upper()
		var signs:=0
		for label in city.get_children():
			if label is Label3D:
				if label.position.is_equal_approx(AT+Vector3(0,1.92,.31)):
					need(label.text==title and is_equal_approx(label.pixel_size,.006),"Original title changed.");signs+=1
				if label.position.is_equal_approx(AT+Vector3(0,1.63,.31)):
					need(label.text=="F · LOCAL NOTE" and is_equal_approx(label.pixel_size,.004),"Original F sign changed.");signs+=1
		need(signs==2,"Original signs absent.")
		# All other registered kiosks retain their legacy two visual boxes and solids.
		for registered in city.registry.buildings:
			if registered.id=="memory.notebook": continue
			var other:=city.get_node_or_null(registered.id.replace(".","_"))
			need(other!=null,"Other kiosk removed.")
			if other!=null:
				var solid_count:=0
				var display_count:=0
				for child in other.get_children():
					if child is StaticBody3D:
						var visual:=child.get_child(0) as MeshInstance3D
						if visual!=null and visual.visible and visual.mesh is BoxMesh and visual.mesh.size.is_equal_approx(Vector3(1.4,1.3,.52)): solid_count+=1
					if child is MeshInstance3D and child.visible and child.mesh is BoxMesh and child.mesh.size.is_equal_approx(Vector3(1.20,.48,.06)): display_count+=1
				need(solid_count==1 and display_count==1,"Unrelated kiosk visuals changed.")
		# Existing accessible shortcut then the actual physical F route to the same notebook.
		var before_note:=FileAccess.get_file_as_string(host.NOTE) if FileAccess.file_exists(host.NOTE) else ""
		var had_note:=FileAccess.file_exists(host.NOTE)
		host._open_directory()
		host._visit_memory()
		need(host.active_room=="memory" and host.walker.position.is_equal_approx(City.MEMORY_START) and not host.panel.visible,"Existing approach failed.")
		key(KEY_F)
		need(host.panel.visible and host.note.has_focus(),"Original physical F notebook failed.")
		host.note.text="Disposable Memory catalogue route draft."
		key(KEY_ESCAPE)
		need(not host.panel.visible,"Notebook close failed.")
		need(FileAccess.file_exists(host.NOTE)==had_note and (not had_note or FileAccess.get_file_as_string(host.NOTE)==before_note),"Decorative route altered stored notebook.")
	for fail in failures: printerr(fail)
	if failures.is_empty(): print("MEMORY_CATALOGUE_GODOT_ASSET_OK")
	quit(0 if failures.is_empty() else 1)
