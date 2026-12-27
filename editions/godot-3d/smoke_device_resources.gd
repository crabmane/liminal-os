extends SceneTree
const Resources=preload("res://device_resources.gd")
var failures:=PackedStringArray()

func _initialize() -> void:
	_test.call_deferred()

func need(ok: bool,message: String) -> void:
	if not ok: failures.append(message)

func key(code: Key) -> void:
	for down: bool in [true,false]:
		var event:=InputEventKey.new()
		event.keycode=code
		event.physical_keycode=code
		event.pressed=down
		root.push_input(event,true)

func compact(c: Control) -> bool:
	return c.is_visible_in_tree() and root.get_visible_rect().encloses(c.get_global_rect())

func _test() -> void:
	for bad: Variant in [null,-1,0,true,8.0,"8",1048577]:
		need(Resources.project(bad,{},false,100).logical_cpus==null,"Invalid CPU value accepted.")
	var missing:=Resources.project(-1,{"physical":-1,"free":-1,"available":-1,"stack":987},true,0)
	need(missing.values()==[null,null,null,null,null],"Unknown counters became zero or identity data.")
	var strange:=Resources.project(8,{"physical":100,"free":101,"available":200},false,999)
	need(strange.logical_cpus==8 and strange.physical_bytes==100 and strange.free_physical_bytes==null and strange.available_with_swap_bytes==200 and strange.engine_static_bytes==null,"Independent scopes or invalid free/debug were inferred.")
	var exact:=Resources.project(64,{"physical":9223372036854775807,"free":0,"available":9223372036854775807},true,1)
	need(exact.free_physical_bytes==0 and Resources.describe(exact).contains("9223372036854775807 bytes"),"Exact integer byte count lost.")
	for bad: Variant in [true,"1",1.0,-1]:
		var row:=Resources.project(1,{"physical":bad,"free":0,"available":bad},true,bad)
		need(row.physical_bytes==null and row.free_physical_bytes==null and row.available_with_swap_bytes==null and row.engine_static_bytes==null,"Malformed resource value accepted.")
	root.size=Vector2i(960,600)
	var scene:Node=load("res://archive.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	await physics_frame
	var origin:Vector3=scene.walker.position
	var panel:Control=scene.device_resources_panel
	need(not panel.is_open() and panel.last_sample.is_empty(),"Resources automatically measured at launch.")
	scene._open_directory()
	# Conventional CORE remains at its original focus index.
	for i:int in 4:key(KEY_TAB)
	need(root.gui_get_focus_owner() is Button and root.gui_get_focus_owner().text=="Inspect CORE report","Old CORE route moved.")
	key(KEY_ENTER)
	need(scene.snapshot_panel.visible and scene.snapshot_choose.has_focus(),"Old CORE chooser missing.")
	for i:int in 5:key(KEY_TAB)
	need(scene.snapshot_device.has_focus(),"New resource route keyboard unreachable.")
	need(compact(scene.snapshot_device) and compact(scene.snapshot_close),"CORE new button not compact.")
	key(KEY_ENTER)
	need(panel.is_open() and panel.measure_button.has_focus() and panel.last_sample.is_empty() and scene.walker.position==origin and not scene.snapshot_panel.visible,"Conventional device view opens measured or moved.")
	for size:Vector2i in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		await process_frame
		await process_frame
		need(compact(panel) and compact(panel.measure_button) and compact(panel.close_button) and compact(panel.result),"Device controls clipped at "+str(size))
	# Actual native counters only after keyboard press; no fake test provider.
	key(KEY_ENTER)
	var actual:Dictionary=panel.last_sample.duplicate()
	var stamp:String=panel.measured_at
	var shown:String=panel.result.text
	var os_memory:=OS.get_memory_info()
	need(actual.keys()==["logical_cpus","physical_bytes","free_physical_bytes","available_with_swap_bytes","engine_static_bytes"],"Unexpected exposed fields.")
	need(actual.logical_cpus==OS.get_processor_count() and actual.logical_cpus>0,"Actual available logical CPU count not measured.")
	need(actual.physical_bytes==os_memory.get("physical") and actual.physical_bytes>0,"Actual usable physical memory count not measured.")
	need(actual.free_physical_bytes==null or (actual.free_physical_bytes>=0 and actual.free_physical_bytes<=actual.physical_bytes),"Invalid free physical bytes.")
	need(actual.available_with_swap_bytes==null or actual.available_with_swap_bytes>=0,"Invalid swap-inclusive count.")
	need((not OS.is_debug_build() and actual.engine_static_bytes==null) or (OS.is_debug_build() and (actual.engine_static_bytes==null or actual.engine_static_bytes>0)),"Debug-only allocation misrepresented.")
	need(shown.contains(Resources.describe(actual)) and shown.contains(stamp) and shown.contains("not live monitoring"),"Actual snapshot not displayed.")
	await create_timer(.2).timeout
	need(panel.last_sample==actual and panel.measured_at==stamp and panel.result.text==shown,"Reading changed without explicit measure.")
	need(compact(panel.result) and compact(panel.close_button),"Measured portrait result overflow.")
	root.size=Vector2i(960,600)
	await process_frame
	need(compact(panel.result) and compact(panel.close_button),"Measured landscape result overflow.")
	var old_measure:Button=panel.measure_button
	var old_output:Label=panel.result
	key(KEY_TAB)
	need(panel.close_button.has_focus(),"Close keyboard unreachable.")
	key(KEY_ENTER)
	need(scene.snapshot_panel.visible and scene.snapshot_device.has_focus() and not panel.is_open() and panel.last_sample.is_empty() and panel.measured_at.is_empty() and old_output.text.begins_with("Not measured"),"Back did not scrub and restore old CORE route.")
	# Reopen before deferred removal; stale detached signal must not sample.
	key(KEY_ENTER)
	need(panel.is_open() and panel.last_sample.is_empty(),"Reopen measured without click.")
	old_measure.pressed.emit()
	need(panel.last_sample.is_empty(),"Stale detached control read resources.")
	key(KEY_ESCAPE)
	need(not panel.is_open() and scene.directory_button.has_focus() and panel.last_sample.is_empty(),"Escape did not clear and restore HUD.")
	# Physical route at the existing Technology registered approach.
	scene._open_city_map()
	scene._travel_city_kiosk("technology.core")
	await physics_frame
	need(scene.active_room=="technology" and scene.city.interact_at(scene.walker.position)==scene.city.TECHNOLOGY_SERVICE,"Physical Technology approach unavailable.")
	var kiosk:Vector3=scene.walker.position
	key(KEY_F)
	need(scene.snapshot_panel.visible and scene.snapshot_choose.has_focus() and scene.observer_request==null,"Physical kiosk no longer opens CORE.")
	for i:int in 5:key(KEY_TAB)
	need(scene.snapshot_device.has_focus(),"Physical resources route unreachable.")
	key(KEY_ENTER)
	need(panel.is_open() and panel.last_sample.is_empty() and scene.walker.position==kiosk and scene.observer_request==null,"Physical resource panel moved or read.")
	key(KEY_ENTER)
	need(panel.last_sample.logical_cpus==actual.logical_cpus and panel.last_sample.physical_bytes==actual.physical_bytes,"Physical measurement differed in stable counters.")
	key(KEY_ESCAPE)
	need(not panel.is_open() and panel.last_sample.is_empty() and scene.walker.position==kiosk and scene.observer_request==null,"Physical exit moved or retained snapshot.")
	# Independent physical wall console is not a signed route or a new
	# hardware detector. No automatic reads, no new collision bodies.
	var terminal:Node3D=scene.city.get_node("TechnologyAnnex/LocalDeviceTerminal")
	need(terminal.get_child_count()==5 and terminal.get_children().all(func(n):return n is MeshInstance3D or n is Label3D) and terminal.get_children().filter(func(n):return n is Label3D).size()==2,"Terminal not three passive original meshes and two grouped signs.")
	need(scene.location_label.text.contains("press R"),"Wall console has no HUD keyboard instruction.")
	key(KEY_R)
	need(not panel.is_open(),"Old CORE kiosk accidentally opens device terminal.")
	scene.walker.position=Vector3(-38,.9,114.5)
	scene.walker.rotation.y=-PI/2
	await physics_frame
	key(KEY_R)
	need(not panel.is_open(),"Wrong facing accepted.")
	scene.walker.rotation.y=PI/2
	await physics_frame
	need(scene._physical_device_available(),"Wall console facing point not usable.")
	var physical:Vector3=scene.walker.position
	var modified:=InputEventKey.new()
	modified.keycode=KEY_R
	modified.physical_keycode=KEY_R
	modified.pressed=true
	modified.ctrl_pressed=true
	root.push_input(modified,true)
	need(not panel.is_open(),"Modified R opened terminal.")
	scene._open_directory()
	key(KEY_R)
	scene._open_physical_device()
	need(not panel.is_open(),"Visible modal allowed physical terminal.")
	scene._close_directory()
	var foreign:=Camera3D.new()
	root.add_child(foreign)
	foreign.make_current()
	key(KEY_R)
	scene._open_physical_device()
	need(not panel.is_open() and root.get_camera_3d()==foreign,"Foreign camera lost ownership.")
	scene.first_person_camera.make_current()
	foreign.queue_free()
	key(KEY_R)
	need(panel.is_open() and panel.last_sample.is_empty() and panel.measure_button.has_focus() and panel.close_button.text=="Back to Technology annex" and scene.walker.position.distance_to(physical)<.02,"Physical console did not open unmeasured.")
	var stale_physical_close:Button=panel.close_button
	var stale_physical_measure:Button=panel.measure_button
	key(KEY_ENTER)
	need(panel.last_sample.logical_cpus==actual.logical_cpus and panel.last_sample.physical_bytes==actual.physical_bytes,"Direct physical explicit measurement invalid.")
	key(KEY_TAB)
	key(KEY_ENTER)
	need(not panel.is_open() and panel.last_sample.is_empty() and not scene.snapshot_panel.visible and scene.directory_button.has_focus() and scene.observer_request==null and scene.walker.position.distance_to(physical)<.02,"Physical Back did not scrub/return visitor.")
	terminal.hide()
	key(KEY_R)
	scene._open_physical_device()
	need(not panel.is_open() and terminal.get_children().all(func(n):return not n.is_visible_in_tree()),"Hidden wall console or detached stale sign retained.")
	terminal.show()
	var expected:Transform3D=terminal.transform
	terminal.position.x+=.4
	key(KEY_R)
	scene._open_physical_device()
	need(not panel.is_open(),"Relocated terminal accepted old coordinates.")
	terminal.transform=expected
	terminal.rotation.y=.1
	key(KEY_R)
	need(not panel.is_open(),"Rotated terminal accepted.")
	terminal.transform=expected
	var held:Node3D=terminal
	held.name="DetachedTerminal"
	key(KEY_R)
	need(not panel.is_open(),"Missing physical terminal accepted.")
	var substitute:=Node3D.new()
	substitute.name="LocalDeviceTerminal"
	substitute.position=held.position
	held.get_parent().add_child(substitute)
	key(KEY_R)
	need(not panel.is_open(),"Unowned same-name substitute accepted.")
	held.get_parent().remove_child(substitute)
	substitute.queue_free()
	held.name="LocalDeviceTerminal"
	var saved_registry:Dictionary=scene.city.registry
	scene.city.registry={}
	key(KEY_R)
	need(not panel.is_open(),"Invalid registry enabled direct console.")
	scene.city.registry=saved_registry
	# Existing CORE route must still return to CORE after direct Back.
	scene._open_snapshot()
	scene._open_device_resources()
	need(panel.close_button.text=="Back to CORE report" and panel.last_sample.is_empty(),"Conventional return mode contaminated.")
	# Retained physical buttons cannot measure or close a later CORE panel.
	stale_physical_measure.pressed.emit()
	stale_physical_close.pressed.emit()
	need(panel.is_open() and panel.last_sample.is_empty() and panel.close_button.text=="Back to CORE report","Retained physical callbacks changed later CORE panel.")
	key(KEY_TAB)
	key(KEY_ENTER)
	need(scene.snapshot_panel.visible and scene.snapshot_device.has_focus(),"Conventional Back broken after direct physical use.")
	for problem:String in failures:printerr(problem)
	if failures.is_empty(): print("GODOT_3D_LOCAL_DEVICE_RESOURCES_OK")
	quit(0 if failures.is_empty() else 1)
