extends SceneTree
## Actual source route/state prerequisite only. Never measures native cadence.
func _initialize() -> void:
	call_deferred("_test")

func require(ok: bool, label: String) -> bool:
	if not ok: printerr("NATIVE_GRAPHICS_PREREQUISITE_FAILED ",label)
	return ok

func _test() -> void:
	var path:=OS.get_cmdline_user_args()[0]
	var proof: GDScript=load(path)
	var scene: Node=load("res://archive.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	if not require(proof.enter_atrium(scene),"route"):
		quit(1)
		return
	await process_frame
	await physics_frame
	await process_frame
	if not require(proof.quality_state(scene,false),"original"):
		quit(1)
		return
	var pose: Transform3D=scene.first_person_camera.global_transform
	root.gui_disable_input=true
	scene.set_process_input(false)
	scene.atrium_surface_toggle.pressed.emit()
	await process_frame
	if not require(proof.quality_state(scene,true) and scene.first_person_camera.global_transform.is_equal_approx(pose),"high512"):
		quit(1)
		return
	var old: Vector3=scene.walker.position
	scene.walker.position.x+=0.25
	if not require(not proof.quality_state(scene,true),"pose-movement-refused"):
		quit(1)
		return
	scene.walker.position=old
	var old_texels: int=scene.atrium._terrazzo_texels
	scene.atrium._terrazzo_texels=256
	if not require(not proof.quality_state(scene,true),"256-fallback-refused"):
		quit(1)
		return
	scene.atrium._terrazzo_texels=old_texels
	scene.atrium_surface_toggle.pressed.emit()
	await process_frame
	if not require(proof.quality_state(scene,false),"restore"):
		quit(1)
		return
	print("NATIVE_GRAPHICS_PREREQUISITE_OK (headless route only)")
	quit(0)
