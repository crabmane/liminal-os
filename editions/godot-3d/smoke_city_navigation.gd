extends SceneTree
var errors := PackedStringArray()

func _initialize() -> void:
	call_deferred("_test")

func need(ok: bool,message: String) -> void:
	if not ok: errors.append(message)

func key(code: Key) -> void:
	for pressed in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.physical_keycode = code
		event.pressed = pressed
		root.push_input(event,true)

func _show_map(scene: Node) -> void:
	scene._open_directory()
	for i in 11: key(KEY_TAB)
	need(root.gui_get_focus_owner() == scene.city_map_entry,"Map shortcut absent or old directory order changed.")
	await process_frame
	need(scene.directory_panel.get_global_rect().end.y <= root.get_visible_rect().end.y,"Directory extends viewport.")
	key(KEY_ENTER)
	await process_frame
	need(scene.city_map_panel.visible and scene.city_map_panel.get_global_rect().end.y <= root.get_visible_rect().end.y,"Map panel outside viewport.")

func _test() -> void:
	root.size = Vector2i(960,600)
	var scene = (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	await physics_frame
	var city = scene.city
	if city.registry.is_empty():
		need(false,"Missing registry.")
		_finish()
		return
	var kit: Node3D = city.get_node_or_null("CityKit")
	need(kit != null and kit.get_child_count() == 4, "Actual original city geometry missing from playable scene.")
	var initial: Vector3 = scene.walker.position
	await _show_map(scene)
	need(not scene.city_map.visitor_in_city and scene.city_map_text.text.contains("outside city map"),"Archive incorrectly plotted in city.")
	need(scene.city_map.visitor_position == initial and scene.city_map.buildings == city.registry.buildings,"Map snapshot does not match actual pose and registry.")
	need(scene.city_map.map_point(-18,47).x < scene.city_map.map_point(18,87).x and scene.city_map.map_point(-18,47).y < scene.city_map.map_point(18,87).y,"Schematic axes differ from text.")
	scene._travel_city_kiosk("enterprise")
	scene._travel_city_kiosk("central.shell")
	need(scene.walker.position == initial and scene.city_map_panel.visible,"Map accepted planned/arbitrary route.")
	key(KEY_ESCAPE)
	need(scene.directory_panel.visible and scene.city_map_entry.has_focus(),"Escape did not restore map directory focus.")
	key(KEY_ENTER)
	await process_frame
	# All buttons reachable through the actual configured keyboard ring.
	for i in 4: key(KEY_TAB)
	need(root.gui_get_focus_owner().text.begins_with("Travel to City Central arrival"),"Arrival not keyboard navigable.")
	key(KEY_ENTER)
	need(scene.active_room == "city" and scene.walker.position == city.START and scene.directory_button.has_focus(),"Arrival shortcut failed.")
	# Move and turn the actual character; the next map must observe its pose.
	scene.walker.rotate_y(0.6)
	for i in 20:
		await physics_frame
		scene._move(Vector3.FORWARD)
	await _show_map(scene)
	need(scene.city_map.visitor_in_city and scene.city_map.visitor_position.is_equal_approx(scene.walker.position),"Map does not observe moved character.")
	need(scene.city_map.visitor_forward.is_equal_approx(-scene.walker.basis.z.normalized()),"Map facing does not match current character.")
	need(scene.city_map_text.text.contains("X %.1f m · Z %.1f m" % [scene.walker.position.x,scene.walker.position.z]),"Text coordinate equivalent missing.")
	for building in city.registry.buildings:
		var expected: Vector3 = city.kiosks[building.service]+Vector3(0,0.9,1.0)
		var destination: Button = scene.city_map_buttons[building.id]
		destination.grab_focus()
		var pos: Vector3 = scene.walker.position
		# Make one real collision obstacle at the destination, then prove the
		# same button travels only after that obstacle is removed.
		scene._solid(expected,Vector3(0.8,1.6,0.8),Color.WHITE)
		var block: Node = scene.get_child(scene.get_child_count()-1)
		await physics_frame
		key(KEY_ENTER)
		need(scene.walker.position == pos and scene.city_map_panel.visible,"Obstructed approach accepted: "+building.id)
		block.queue_free()
		await process_frame
		await physics_frame
		await physics_frame
		key(KEY_ENTER)
		need(scene.walker.position.is_equal_approx(expected) and not scene.city_map_panel.visible and scene.directory_button.has_focus(),"Registered approach failed: "+building.id)
		need(city.interact_at(scene.walker.position)==building.service,"Approach is not physically interactive.")
		# Actual F route must open previous tool without automatic network.
		key(KEY_F)
		match building.service:
			"archive": need(scene.panel.visible,"Archive F route missing.")
			"core": need(scene.snapshot_panel.visible and scene.observer_request == null,"CORE F route performed unrequested work.")
			"crew": need(scene.roster_panel.visible and scene.roster.is_empty(),"Crew F route invented presence.")
			"update": need(scene.update_panel.visible and not scene.update_checker.waiting,"Update F route started network.")
		key(KEY_ESCAPE)
		if scene.directory_panel.visible: key(KEY_ESCAPE)
		await _show_map(scene)
	# The new courtyard shortcut shares the collision gate, and must also refuse
	# an actual occupied target before allowing the safe exploration-only trip.
	for i in 6: key(KEY_TAB)
	need(root.gui_get_focus_owner().text == "Courtyard (exploration)","Courtyard route is not keyboard accessible.")
	var old: Vector3 = scene.walker.position
	scene._solid(city.COURTYARD_START,Vector3(0.8,1.6,0.8),Color.WHITE)
	var obstacle: Node = scene.get_child(scene.get_child_count()-1)
	await physics_frame
	key(KEY_ENTER)
	need(scene.walker.position == old and scene.city_map_panel.visible,"Occupied courtyard shortcut was accepted.")
	obstacle.queue_free()
	await process_frame
	await physics_frame
	await physics_frame
	key(KEY_ENTER)
	need(scene.walker.position == city.COURTYARD_START and scene.active_room == "courtyard","Clear courtyard shortcut failed.")
	await _show_map(scene)
	need(not scene.city_map.visitor_in_city,"Courtyard plotted on Central map.")
	for i in 4: key(KEY_TAB)
	key(KEY_ENTER)
	need(scene.walker.position == city.START and scene.active_room == "city","Central arrival return failed.")
	need(not FileAccess.file_exists("user://"+city.SAVE) and not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD),"Navigation wrote profile.")
	_finish()

func _finish() -> void:
	for error in errors: printerr(error)
	if errors.is_empty(): print("GODOT_3D_CITY_NAVIGATION_OK")
	quit(0 if errors.is_empty() else 1)
