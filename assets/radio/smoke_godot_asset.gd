extends SceneTree
## Temporary standalone probe of original radio geometry, not a production mount.
const Assets=preload("res://city_assets.gd")
const Radio=preload("res://lounge_radio_asset.gd")
const Atrium=preload("res://atrium.gd")
# West end of the existing Atrium bench's top, purely a recommended option.
const AT=Vector3(-7.55,.555,20)
var failures:=PackedStringArray()

func _initialize() -> void:
	call_deferred("_test")

func need(ok:bool,why:String) -> void:
	if not ok: failures.append(why)

func tamper(scene:PackedScene) -> bool:
	if FileAccess.get_file_as_string("res://.radio-test-copy")!="disposable radio cache fixture": return false
	var file:=FileAccess.open(Radio.PATH,FileAccess.READ_WRITE)
	if file==null or file.get_length()!=Radio.EXPECTED.bytes: return false
	file.seek(file.get_length()-1)
	var old:=file.get_8()
	file.seek(file.get_length()-1)
	file.store_8(old^1)
	file.close()
	return Assets.scenes.get(Radio.ID)==scene and Radio.load_radio()==null

func _test() -> void:
	var modes:=OS.get_cmdline_user_args()
	var refused:bool="invalid" in modes or "missing" in modes
	need(Assets.ASSETS.size()==4 and Assets.verify_asset(Radio.ID).is_empty() and Assets.load_model(Radio.ID)==null,"Radio appeared in old Retail catalog.")
	var scene:=Radio.load_radio()
	need((scene==null)==refused,"Radio pin result incorrect.")
	if scene!=null:
		need(Radio.load_radio()==scene,"Valid radio cache not reused.")
		var instance:=scene.instantiate() as Node3D
		need(instance!=null and Assets._mesh_only(instance),"Radio includes non-passive behavior.")
		if instance!=null:
			var room:=Atrium.new()
			root.add_child(room)
			await physics_frame
			var bench: MeshInstance3D
			for child in room.get_children():
				if child is MeshInstance3D and child.position.is_equal_approx(Vector3(-6.8,.52,20)):
					bench=child;break
			need(bench!=null and bench.mesh is BoxMesh and bench.mesh.size.is_equal_approx(Vector3(2.2,.07,.64)),"Existing recommended bench envelope changed.")
			instance.position=AT
			room.add_child(instance)
			var visuals:=instance.find_children("*","MeshInstance3D",true,false)
			if instance is MeshInstance3D: visuals.push_back(instance)
			var mats:={}
			var triangles:=0
			for visual in visuals:
				var mesh:=visual.mesh as Mesh
				for i in mesh.get_surface_count():
					var mat:=mesh.surface_get_material(i) as StandardMaterial3D
					need(mat!=null and not mat.emission_enabled and mat.albedo_texture==null,"Unexpected radio material.")
					if mat!=null: mats[mat.resource_name]=true
				var faces:=mesh.get_faces()
				triangles+=faces.size()/3
				for p in faces:
					var world:Vector3=visual.global_transform*p
					var local:=world-AT
					need(absf(local.x)<=.2601 and absf(local.z)<=.1151 and local.y>=-.0001 and local.y<=.3001,"Radio vertex outside tabletop envelope.")
					need(absf(world.x+6.8)<=1.1001 and absf(world.z-20)<=.3201 and world.y>=.5549,"Radio vertex leaves proposed existing tabletop footprint.")
			need(triangles==682 and mats.size()==8,"Actual triangle or material count changed.")
			room.free()
		if "cache-tamper" in modes:
			need(tamper(scene),"Cached changed radio bytes not refused.")
	for failure in failures: printerr(failure)
	if failures.is_empty(): print("LOUNGE_RADIO_GODOT_ASSET_OK")
	quit(0 if failures.is_empty() else 1)
