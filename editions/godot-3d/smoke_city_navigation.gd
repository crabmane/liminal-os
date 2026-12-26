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
	need(scene.city_map_panel.visible and scene.city_map_panel.get_global_rect().end.y <= root.get_visible_rect().end.y,"Map panel outside viewport: "+str(scene.city_map_panel.get_global_rect()))

func _test() -> void:
	root.size = Vector2i(960,600)
	var scene = (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	await physics_frame
	var city = scene.city
	var args:=OS.get_cmdline_user_args()
	if "search-invalid" in args:
		await _search_invalid(scene)
		_finish()
		return
	if "search" in args or "search-reopen" in args:
		await _search_tests(scene,"search-reopen" in args)
		_finish()
		return
	if city.registry.is_empty():
		need(false,"Missing registry.")
		_finish()
		return
	var kit: Node3D = city.get_node_or_null("CityKit")
	need(kit != null and kit.get_child_count() == 4, "Actual original city geometry missing from playable scene.")
	var initial: Vector3 = scene.walker.position
	await _show_map(scene)
	need(not scene.city_map.visitor_in_city and scene.city_map_text.text.contains("outside city map"),"Archive incorrectly plotted in city.")
	need(scene.city_map.visitor_position == initial and scene.city_map.buildings == city.registry.buildings.filter(func(b): return b.district == "central"),"Map snapshot does not match actual pose and registry.")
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
		if building.district == "central": need(destination.accessibility_name.begins_with("Travel to "), "Accessible travel action lacks verb.")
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
			"archive", "notebook": need(scene.panel.visible,"Local notebook F route missing.")
			"core", "core-observer": need(scene.snapshot_panel.visible and scene.observer_request == null,"CORE F route performed unrequested work.")
			"asset-catalogue": need(scene.retail_panel.is_open() and not scene.main_hud.visible, "Retail F route failed.")
			"reflection-journal": need(scene.curtain_panel.is_open() and not scene.main_hud.visible, "Curtain F route failed.")
			"broadcast-status": need(scene.broadcast_panel.is_open() and scene.broadcast_panel._peer == null and not scene.main_hud.visible,"Broadcast F route failed or initiated a read.")
			"visitor-transfer": need(scene.transit_panel.is_open() and not scene.main_hud.visible, "Transit F route failed.")
			"operations-report": need(scene.operations_panel.is_open() and not scene.main_hud.visible, "Enterprise F route failed.")
			"evidence-review": need(scene.research_panel.is_open() and not scene.main_hud.visible, "Research F route failed.")
			"crew", "crew-workplace": need(scene.roster_panel.visible and scene.roster.is_empty(),"Crew F route invented presence.")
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
	# Actual walking to both physical stops; F opens the same map without
	# teleporting, and requires a user-selected fixed destination.
	need(city.get_node("FixedTransferStops").get_child_count() == 2,"Two physical transfer signs missing.")
	key(KEY_F)
	need(not scene.city_map_panel.visible,"F away from transfer stop opened the map.")
	for i in 20:
		await physics_frame
		scene._move(Vector3.RIGHT)
	for i in 60:
		await physics_frame
		scene._move(Vector3.BACK)
	need(city.near_transfer_stop(scene.walker.position),"Walking could not reach Central transfer.")
	need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(2.5,0.9,83)),Vector3.ZERO,null,0.001,true),"Transfer sign is not solid.")
	var central_stop: Vector3 = scene.walker.position
	key(KEY_F)
	await process_frame
	need(scene.city_map_panel.visible and scene.walker.position == central_stop and scene.city_map_text.text.contains("Fixed transfer"),"Physical Central F did not open explicit destination choice.")
	need(scene.city_map_panel.get_global_rect().end.y <= root.get_visible_rect().end.y,"Physical transfer map extends beyond viewport.")
	for i in 6: key(KEY_TAB)
	scene._solid(city.COURTYARD_START,Vector3(0.8,1.6,0.8),Color.WHITE)
	var transfer_block: Node = scene.get_child(scene.get_child_count()-1)
	await physics_frame
	key(KEY_ENTER)
	need(scene.walker.position == central_stop and scene.city_map_panel.visible,"Physical transfer accepted blocked courtyard.")
	transfer_block.queue_free()
	await process_frame
	await physics_frame
	await physics_frame
	key(KEY_ENTER)
	need(scene.walker.position == city.COURTYARD_START and scene.active_room == "courtyard","Physical transfer to courtyard failed.")
	for i in 20:
		await physics_frame
		scene._move(Vector3.RIGHT)
	for i in 20:
		await physics_frame
		scene._move(Vector3.BACK)
	var courtyard_stop: Vector3 = scene.walker.position
	need(city.near_transfer_stop(courtyard_stop),"Walking could not reach courtyard transfer.")
	key(KEY_F)
	await process_frame
	need(scene.city_map_panel.visible and scene.walker.position == courtyard_stop and not scene.city_map.visitor_in_city,"Courtyard F did not open map without moving.")
	for i in 4: key(KEY_TAB)
	scene._solid(city.START,Vector3(0.8,1.6,0.8),Color.WHITE)
	transfer_block = scene.get_child(scene.get_child_count()-1)
	await physics_frame
	key(KEY_ENTER)
	need(scene.walker.position == courtyard_stop and scene.city_map_panel.visible,"Physical transfer accepted blocked Central arrival.")
	transfer_block.queue_free()
	await process_frame
	await physics_frame
	await physics_frame
	key(KEY_ENTER)
	need(scene.walker.position == city.START and scene.active_room == "city" and scene.directory_button.has_focus(),"Physical transfer return failed.")
	need(not FileAccess.file_exists("user://"+city.SAVE) and not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD),"Navigation wrote profile.")
	_finish()

func type_query(value: String) -> void:
	for i in value.length():
		for pressed in [true,false]:
			var event:=InputEventKey.new()
			event.unicode=value.unicode_at(i)
			event.pressed=pressed
			root.push_input(event,true)

func search_for(scene: Node,value: String) -> void:
	var field: LineEdit=scene.city_search.query
	field.grab_focus()
	field.clear()
	type_query(value)
	need(field.text==value.substr(0,81),"Actual keyboard query changed.")
	await process_frame
	await process_frame

func _show_search(scene: Node) -> void:
	await _show_map(scene)
	# All original forward focus indices precede the appended search button.
	for i in 16: key(KEY_TAB)
	need(root.gui_get_focus_owner()==scene.city_search_entry,"Search button not in appended map ring.")
	key(KEY_ENTER)
	await process_frame
	need(scene.city_search.visible and scene.city_search.query.has_focus() and scene.city_map_panel.visible,"Search subpage did not open/focus.")
	need(not scene.city_map.visible and scene.city_search.matches_list.item_count==15,"Search offered wrong initial destinations.")

func _search_invalid(scene: Node) -> void:
	need(scene.city.registry.is_empty(),"Malformed pinned registry accepted.")
	scene._open_city_map()
	var at: Vector3=scene.walker.position
	need(scene.city_search_entry.disabled and scene._city_search_rows().is_empty(),"Invalid registry offered searchable destinations.")
	scene._open_city_search()
	scene._travel_city_search("central.archive")
	scene._travel_city_search("arrival")
	need(not scene.city_search.visible and scene.walker.position==at and scene.city_map_panel.visible,"Tampered registry search routed a visitor.")
	key(KEY_ESCAPE)
	need(scene.directory_panel.visible and scene.city_map_entry.has_focus(),"Old map return lost on malformed registry.")

func _search_tests(scene: Node,reopen: bool) -> void:
	var city=scene.city
	need(city.saved_seed==731,"Existing saved cosmetic fixture missing.")
	var before: Dictionary={}
	for path: String in ["user://"+city.SAVE,scene.NOTE]:
		before[path]=FileAccess.get_file_as_bytes(path)
		need(not before[path].is_empty(),"Actual saved fixture missing.")
	await _show_search(scene)
	var search: Control=scene.city_search
	if reopen:
		need(search.query.text.is_empty() and search.matches_list.item_count==15,"Search query retained across process restart.")
		key(KEY_ESCAPE)
		need(scene.city_search_entry.has_focus() and not search.visible and scene.city_map.visible,"Search Escape failed on restart.")
	else:
		for size in [Vector2i(960,600),Vector2i(600,960)]:
			root.size=size
			await process_frame
			await process_frame
			for control: Control in [search.query,search.matches_list,search.detail,search.travel,search.back]:
				need(root.get_visible_rect().encloses(control.get_global_rect()),"Compact search control clipped: "+str(size)+" "+str(control.get_global_rect()))
		root.size=Vector2i(960,600)
		var not_moved: Vector3=scene.walker.position
		search.matches_list.grab_focus()
		key(KEY_DOWN)
		await process_frame
		await process_frame
		need(search.matches_list.get_selected_items()==PackedInt32Array([1]) and search.detail.text.contains("CORE observation") and scene.walker.position==not_moved,"Arrow-key result choice moved visitor or failed: "+str(search.matches_list.get_selected_items())+" "+search.detail.text)
		for i in 13: key(KEY_DOWN)
		await process_frame
		need(search.matches_list.get_selected_items()==PackedInt32Array([14]) and search.matches_list.get_v_scroll_bar().value>0 and search.detail.text.contains("Courtyard exploration only") and scene.walker.position==not_moved,"Keyboard selection did not scroll final result into view.")
		key(KEY_UP)
		need(search.matches_list.get_selected_items()==PackedInt32Array([13]) and search.detail.text.contains("City Central arrival"),"Up arrow did not restore previous selection.")
		# Literal words match district/name/service/ID and shown coordinate;
		# no planned districts, path strings, arbitrary coordinates, or regex.
		for value: String in ["creative","residential","central.shell","../secret","*","99999","x".repeat(81),"a b c d e f g h i"]:
			await search_for(scene,value)
			need(search.matches_list.item_count==0 and search.travel.disabled,"Invalid or unmatched query offered travel.")
			var start: Vector3=scene.walker.position
			search.travel.pressed.emit()
			need(scene.walker.position==start,"Disabled search moved visitor.")
		await search_for(scene,"CORE -34")
		need(search.matches_list.item_count==1 and search.detail.text.contains("Technology CORE observer"),"Literal case-insensitive multiword/coordinate search failed.")
		var original: Vector3=scene.walker.position
		key(KEY_ENTER)
		need(search.matches_list.has_focus() and scene.walker.position==original,"Query Enter traveled automatically.")
		key(KEY_ENTER)
		need(scene.walker.position==original,"Activating a result traveled without explicit button.")
		search.travel.grab_focus()
		# Programmatic text replacement may not emit LineEdit change. No stale
		# selection may travel, even before another UI frame.
		search.query.text="memory.notebook"
		key(KEY_ENTER)
		need(scene.walker.position==original and search.detail.text.contains("Search changed"),"A stale rendered query traveled.")
		await search_for(scene,"technology.core")
		key(KEY_TAB)
		need(search.matches_list.has_focus(),"Results not keyboard reachable.")
		key(KEY_TAB)
		need(search.travel.has_focus(),"Explicit Travel not keyboard reachable.")
		var destination: Vector3=city.kiosks[city.TECHNOLOGY_SERVICE]+Vector3(0,.9,1)
		scene._solid(destination,Vector3(.8,1.6,.8),Color.WHITE)
		var obstacle: Node=scene.get_child(scene.get_child_count()-1)
		await physics_frame
		key(KEY_ENTER)
		need(scene.walker.position==original and search.visible and search.detail.text.contains("obstructed"),"Search bypassed existing approach collision gate.")
		obstacle.queue_free()
		await process_frame
		await physics_frame
		await physics_frame
		key(KEY_ENTER)
		need(scene.walker.position.is_equal_approx(destination) and not scene.city_map_panel.visible and scene.directory_button.has_focus(),"Clear searched Technology approach failed.")
		# Verify every real registered destination, including prior Central
		# routes and all annexes, through the same explicit search selector.
		for row: Dictionary in scene._city_search_rows():
			await _show_search(scene)
			await search_for(scene,row.id)
			need(search.matches_list.item_count==1 and search.detail.text.contains(row.label),"Exact ID did not select "+row.id)
			for size in [Vector2i(960,600),Vector2i(600,960)]:
				root.size=size
				await process_frame
				await process_frame
				for control: Control in [search.query,search.matches_list,search.detail,search.travel,search.back]:
					need(root.get_visible_rect().encloses(control.get_global_rect()),"Selected destination clipped: "+row.id+" "+str(size))
			root.size=Vector2i(960,600)
			var expected: Vector3=city.START if row.id=="arrival" else city.COURTYARD_START
			if row.id not in ["arrival","courtyard"]:
				for b: Dictionary in city.registry.buildings:
					if b.id==row.id: expected=city.kiosks[b.service]+Vector3(0,.9,1)
			search.travel.grab_focus()
			key(KEY_ENTER)
			need(scene.walker.position.is_equal_approx(expected) and not search.visible and not scene.city_map_panel.visible,"Search destination failed: "+row.id)
		await _show_search(scene)
		await search_for(scene,"central")
		need(search.matches_list.item_count>=4 and search._visible_rows[0].id=="central.archive","Central group not ordered by registry.")
		var old: LineEdit=search.query
		key(KEY_ESCAPE)
		need(old.text.is_empty() and old.get_parent()==null and search.query.text.is_empty() and not search.visible and scene.city_map.visible and scene.city_search_entry.has_focus(),"Escape did not scrub query and restore original map focus.")
		key(KEY_ESCAPE)
		need(scene.directory_panel.visible and scene.city_map_entry.has_focus(),"Second Escape did not restore original directory.")
		# Explicit Back also clears query; no typed input or travel is persisted.
		key(KEY_ENTER)
		await process_frame
		scene.city_search_entry.grab_focus()
		key(KEY_ENTER)
		await search_for(scene,"research")
		search.back.grab_focus()
		key(KEY_ENTER)
		need(not search.visible and search.query.text.is_empty() and scene.city_search_entry.has_focus(),"Back did not clear search and restore focus.")
	for path: String in before:
		need(FileAccess.get_file_as_bytes(path)==before[path],"Search altered prior saved profile.")
	need(city.saved_seed==731 and not FileAccess.file_exists(scene.Traveler.CARD),"Search changed saved layout/identity.")
	need(scene.observer_request==null and scene.crew_live_request==null and not scene.update_checker.waiting,"Search triggered unrelated request.")

func _finish() -> void:
	for error in errors: printerr(error)
	if errors.is_empty(): print("GODOT_3D_CITY_NAVIGATION_OK")
	quit(0 if errors.is_empty() else 1)
