extends SceneTree
var errors := PackedStringArray()

func _initialize() -> void:
	call_deferred("_test")

func need(ok: bool,message: String) -> void:
	if not ok: errors.append(message)

func key(code: Key,shift := false) -> void:
	for pressed in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.physical_keycode = code
		event.shift_pressed = shift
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
	if "marker-guide" in args or "marker-guide-raised" in args:
		await _marker_tests(scene,"marker-guide-raised" in args)
		_finish()
		return
	if "all-sites" in args:
		await _all_sites_tests(scene)
		_finish()
		return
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

func _all_sites_tests(scene: Node) -> void:
	var city=scene.city
	var initial: Transform3D=scene.walker.global_transform
	await _show_map(scene)
	for i in 17: key(KEY_TAB)
	need(scene.city_map_scope.has_focus(),"All-sites toggle did not append to original keyboard order.")
	key(KEY_ENTER)
	await process_frame
	need(scene.city_map.full_extent and scene.city_map_scope.has_focus() and scene.city_map.sites.size()==15 and not scene.city_map.visitor_in_city,"Full map did not show 15 fixed sites without plotting Archive.")
	need(scene.city_map_scope.accessibility_name=="Return to Central City map" and scene.city_map_text.text.contains("15 sites"),"Full map text equivalent missing.")
	var seen: Dictionary={}
	for site: Dictionary in scene.city_map.sites:
		need(not seen.has(site.id) and site.at==scene._city_destination(site.id),"Site is not unique exact signed approach: "+site.id)
		seen[site.id]=true
		var point: Vector2=scene.city_map.map_point(site.at.x,site.at.z)
		need(Rect2(Vector2.ZERO,scene.city_map.size).has_point(point),"Site plotted outside map: "+site.id)
	need(scene.walker.global_transform==initial,"Showing full map moved walker.")
	for dimensions: Vector2i in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=dimensions
		await process_frame
		for building in city.registry.buildings:
			var action: Button=scene.city_map_buttons[building.id]
			action.grab_focus()
			await process_frame
			need(scene.city_map.highlighted==building.id and scene.city_map_text.text.contains("focused:") and scene.city_map_text.text.contains(str(building.name)),"Focus highlight or accessible equivalent missing: "+building.id)
			need(root.get_visible_rect().encloses(scene.city_map_panel.get_global_rect()),"Full map overflow at "+str(dimensions)+" "+str(scene.city_map_panel.get_global_rect()))
	# Search still owns its own focus and returns to the same expanded map.
	scene.city_search_entry.grab_focus()
	key(KEY_ENTER)
	await process_frame
	need(scene.city_search.visible and not scene.city_map.visible and scene.city_search.query.has_focus(),"Search lost focus from all-sites map.")
	scene.city_map_scope.pressed.emit()
	scene._toggle_city_map_scope()
	need(scene.city_map.full_extent,"Retained hidden toggle changed map while search was open.")
	key(KEY_ESCAPE)
	await process_frame
	need(scene.city_search_entry.has_focus() and scene.city_map.full_extent,"Search Back lost map extent or focus.")
	scene.city_map_scope.grab_focus()
	key(KEY_ENTER)
	await process_frame
	need(not scene.city_map.full_extent and scene.city_map.sites.is_empty(),"Central map reset failed.")
	key(KEY_ESCAPE)
	need(not scene.city_map.full_extent and scene.city_map.sites.is_empty() and scene.city_map_entry.has_focus(),"Close failed to restore original directory focus.")
	# Fixed approaches still use the same collision gate; map view does not travel.
	for id in ["arrival","courtyard","memory.notebook","technology.core","agent.crew","research.evidence","enterprise.operations","commercial.assets","forgotten.reflection","transit.station","entertainment.broadcast"]:
		var at: Vector3=scene._city_destination(id)
		scene._visit_city_approach(at)
		await physics_frame
		scene._open_city_map()
		scene.city_map_scope.grab_focus()
		key(KEY_ENTER)
		await process_frame
		need(scene.city_map.visitor_in_city and scene.city_map.visitor_position.is_equal_approx(at) and scene.city_map_text.text.contains("facing X%+.1f/Z%+.1f"%[scene.city_map.visitor_forward.x,scene.city_map.visitor_forward.z]),"Visitor absent from actual built site: "+id)
		key(KEY_ESCAPE)
		key(KEY_ESCAPE)
	# Upper landing reports actual vertical coordinate, but does not invent a new site.
	scene._visit_city_approach(city.LIFT_UPPER)
	scene._open_city_map()
	scene.city_map_scope.grab_focus()
	key(KEY_ENTER)
	need(scene.city_map.visitor_in_city and scene.city_map_text.text.contains("Y 5.2 m") and scene.city_map.sites.size()==15,"Upper landing lost actual height or invented destination.")
	key(KEY_ESCAPE)
	key(KEY_ESCAPE)
	# A foreign camera isn't a visitor view. The map remains read-only.
	var foreign:=Camera3D.new()
	scene.add_child(foreign)
	foreign.make_current()
	scene._open_city_map()
	scene.city_map_scope.grab_focus()
	key(KEY_ENTER)
	need(scene.city_map.full_extent and not scene.city_map.visitor_in_city and foreign.is_current(),"Full map plotted foreign camera or stole ownership.")
	key(KEY_ESCAPE)
	key(KEY_ESCAPE)
	scene.first_person_camera.make_current()
	foreign.queue_free()
	# The generated session areas remain real but not part of the fixed City schematic.
	scene._visit_city_approach(city.CURTAIN_START)
	key(KEY_F)
	need(scene.curtain_panel.is_open(),"Could not open physical Curtain to test map scope.")
	scene._dream_enter(42)
	for i in 5: await physics_frame
	need(scene.dream.running and scene.active_room=="dream","Actual dream entry failed.")
	scene._open_directory()
	scene.city_map_entry.grab_focus()
	key(KEY_ENTER)
	scene.city_map_scope.grab_focus()
	key(KEY_ENTER)
	need(scene.city_map.full_extent and not scene.city_map.visitor_in_city and scene.dream.running,"Generated dream was plotted or interrupted by full map.")
	key(KEY_ESCAPE)
	key(KEY_ESCAPE)
	key(KEY_ESCAPE)
	await physics_frame
	need(not scene.dream.running,"Dream ordinary exit failed after full map.")
	scene._open_directory()
	scene.expedition_entry.grab_focus()
	key(KEY_ENTER)
	for i in 5: await physics_frame
	need(scene.expedition.running and scene.active_room=="expedition","Actual Retail expedition entry failed.")
	scene._open_directory()
	scene.city_map_entry.grab_focus()
	key(KEY_ENTER)
	scene.city_map_scope.grab_focus()
	key(KEY_ENTER)
	need(scene.city_map.full_extent and not scene.city_map.visitor_in_city and scene.expedition.running,"Generated Retail was plotted or interrupted by full map.")
	key(KEY_ESCAPE)
	key(KEY_ESCAPE)
	scene._open_directory()
	scene.expedition_entry.grab_focus()
	key(KEY_ENTER)
	await physics_frame
	need(not scene.expedition.running,"Retail ordinary return failed after full map.")
	# Retained hidden mode control cannot open/alter a map during flight.
	scene._visit_city_approach(scene.ARCHIVE_START)
	scene._open_directory()
	scene.freight_entry.grab_focus()
	key(KEY_ENTER)
	await process_frame
	need(scene.freight!=null and not scene.city_map.is_visible_in_tree(),"Actual flight failed or map remained visible.")
	scene.city_map_scope.pressed.emit()
	scene._toggle_city_map_scope()
	need(scene.freight!=null and not scene.city_map.full_extent and scene.city_map.sites.is_empty(),"Stale map toggle changed flight state.")
	key(KEY_ESCAPE)
	await process_frame
	need(scene.freight==null and not scene.directory_panel.visible and scene.directory_button.has_focus(),"Flight did not return to ordinary directory after stale map toggle.")
	need(not FileAccess.file_exists("user://"+city.SAVE) and not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD),"All-sites map wrote profile.")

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
	need(scene.city_search_entry.disabled and scene.city_map_scope.disabled and scene._city_search_rows().is_empty(),"Invalid registry offered searchable destinations.")
	scene.city_map_scope.pressed.emit()
	scene._toggle_city_map_scope()
	need(not scene.city_map.full_extent and scene.city_map.sites.is_empty(),"Invalid registry activated all-sites map.")
	scene._open_city_search()
	scene._travel_city_search("central.archive")
	scene._travel_city_search("arrival")
	scene._guide_city_search("arrival")
	need(scene._guide_id.is_empty() and not scene.guide_controls.visible,"Tampered registry enabled destination guide.")
	scene.city_search.marker_guide.pressed.emit()
	scene._guide_city_search("arrival",true)
	scene.city_search.raised_guide.pressed.emit()
	scene._guide_city_search("arrival",true,true)
	need(not scene._guide_marker_raised,"Tampered registry enabled raised guide.")
	need(scene._guide_id.is_empty() and not scene._guide_marker_wanted and scene._guide_marker==null,"Tampered registry enabled marker guide.")
	need(not scene.city_search.visible and scene.walker.position==at and scene.city_map_panel.visible,"Tampered registry search routed a visitor.")
	key(KEY_ESCAPE)
	need(scene.directory_panel.visible and scene.city_map_entry.has_focus(),"Old map return lost on malformed registry.")

func _marker_tests(scene: Node,raised_lifecycle: bool) -> void:
	var city=scene.city
	var original: Transform3D=scene.walker.global_transform
	var original_registry: Dictionary=city.registry.duplicate(true)
	need(not scene._guide_marker_wanted and scene._guide_marker==null and scene.get_node_or_null("GuideTargetRing")==null,"Default allocated target ring.")
	await _show_search(scene)
	var search: Control=scene.city_search
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		await process_frame
		await process_frame
		for item: Control in [search.query,search.matches_list,search.detail,search.guide,search.marker_guide,search.raised_guide,search.back,search.travel]:
			need(root.get_visible_rect().encloses(item.get_global_rect()),"Target search control clipped "+str(size)+": "+str(item.get_global_rect()))
	await search_for(scene,"creative")
	need(search.marker_guide.disabled and search.raised_guide.disabled,"Unmatched destination enabled marker action.")
	search.marker_guide.pressed.emit()
	search.raised_guide.pressed.emit()
	need(scene._guide_marker==null and scene.walker.global_transform==original,"Unmatched marker moved visitor or allocated ring.")
	await search_for(scene,"central.archive")
	search.guide.grab_focus()
	key(KEY_TAB)
	need(search.marker_guide.has_focus() and search.marker_guide.accessibility_name.contains("without moving"),"Marker keyboard/accessibility route missing.")
	search.query.text="central.core"
	key(KEY_ENTER)
	need(scene._guide_marker==null and search.visible and search.detail.text.contains("Search changed"),"Stale query installed marker.")
	await search_for(scene,"central.archive")
	search.marker_guide.grab_focus()
	key(KEY_TAB)
	need(search.raised_guide.has_focus() and search.raised_guide.accessibility_name.contains("without moving"),"Raised marker keyboard/accessibility route missing.")
	search.query.text="central.core"
	key(KEY_ENTER)
	need(scene._guide_marker==null and search.visible and search.detail.text.contains("Search changed"),"Stale search installed raised marker.")
	var ids: Array[String]=[]
	for building: Dictionary in city.registry.buildings: ids.append(building.id)
	ids.append_array(["arrival","courtyard"])
	var first: MeshInstance3D
	for id in ids:
		if not search.visible: await _show_search(scene)
		await search_for(scene,id)
		var at: Vector3=scene._city_destination(id)
		var blocked: bool=scene.walker.test_move(Transform3D(Basis.IDENTITY,at),Vector3.ZERO,null,.001,true)
		var pose: Transform3D=scene.walker.global_transform
		var velocity: Vector3=scene.walker.velocity
		search.marker_guide.grab_focus()
		key(KEY_ENTER)
		await process_frame
		var ring: MeshInstance3D=scene._guide_marker
		need(ring!=null and ring.is_visible_in_tree() and scene._guide_marker_wanted and scene._guide_id==id,"Marker not installed: "+id)
		if ring==null: continue
		need(ring.global_position.is_equal_approx(at-Vector3(0,.876,0)) and ring.get_child_count()==0 and ring.get_meta("decorative_only",false),"Marker not exact passive floor approach: "+id)
		need(scene.walker.global_transform==pose and scene.walker.velocity==velocity and scene.walker.test_move(Transform3D(Basis.IDENTITY,at),Vector3.ZERO,null,.001,true)==blocked,"Marker changed visitor or collision: "+id)
		need(scene.guide_label.text.contains("target ring, not a route") and scene.directory_button.has_focus(),"Marker guide not clearly labeled/focused.")
		need(scene.get_node_or_null("GuideTargetRing")==ring,"Marker node is not singular.")
		if first==null:
			first=ring
			var material:=ring.material_override as StandardMaterial3D
			need(material!=null and material.shading_mode==BaseMaterial3D.SHADING_MODE_UNSHADED and material.vertex_color_use_as_albedo and not material.no_depth_test and material.transparency==BaseMaterial3D.TRANSPARENCY_DISABLED and ring.cast_shadow==GeometryInstance3D.SHADOW_CASTING_SETTING_OFF,"Marker material is not passive normal-depth opaque.")
			var points: PackedVector3Array=ring.mesh.get_faces()
			need(points.size()==432,"Marker triangle cap changed.")
			var min_radius:=INF
			var max_radius:=0.0
			var max_height:=0.0
			for point in points:
				min_radius=minf(min_radius,Vector2(point.x,point.z).length())
				max_radius=maxf(max_radius,Vector2(point.x,point.z).length())
				max_height=maxf(max_height,absf(point.y))
			print("RING_MEASURE ",min_radius," ",max_radius," ",max_height)
			# Godot's returned mesh positions are quantized; observed
			# 0.3999396..0.6200334 m. Allow only 0.1 mm around bounds.
			need(max_height<.00001 and min_radius>=.3999 and max_radius<=.6201,"Marker vertex escaped fixed floor ring.")
			var colors: PackedColorArray=ring.mesh.surface_get_arrays(0)[Mesh.ARRAY_COLOR]
			need(colors.size()==432 and colors.has(Color("#ffe0a1")) and colors.has(Color("#263b38")),"Marker lacks original two-tone vertex pattern.")
		else:
			need(ring==first,"Replacing destination rebuilt or retained extra ring.")
		search.marker_guide.pressed.emit()
		need(scene._guide_id==id and scene._guide_marker==ring,"Retained hidden search callback changed marker.")
	# Same exact signed destinations; the optional raised marker replaces
	# instead of stacking and never changes the original collision outcomes.
	var original_faces: PackedVector3Array=first.mesh.get_faces()
	var raised_mesh: MeshInstance3D
	for id in ids:
		await _show_search(scene)
		await search_for(scene,id)
		var at: Vector3=scene._city_destination(id)
		var pose: Transform3D=scene.walker.global_transform
		var velocity: Vector3=scene.walker.velocity
		var blocked: bool=scene.walker.test_move(Transform3D(Basis.IDENTITY,at),Vector3.ZERO,null,.001,true)
		search.raised_guide.grab_focus()
		key(KEY_ENTER)
		await process_frame
		var ring: MeshInstance3D=scene._guide_marker
		need(ring!=null and ring.is_visible_in_tree() and scene._guide_marker_raised and scene._guide_id==id and not is_instance_valid(first),"Raised marker did not replace old ring: "+id)
		if ring==null: continue
		need(ring.global_position.is_equal_approx(at-Vector3(0,.876,0)) and ring.get_child_count()==0 and ring.get_meta("decorative_only",false) and scene.get_node_or_null("GuideTargetRing")==ring,"Raised marker is not one passive exact approach mesh.")
		need(scene.walker.global_transform==pose and scene.walker.velocity==velocity and scene.walker.test_move(Transform3D(Basis.IDENTITY,at),Vector3.ZERO,null,.001,true)==blocked,"Raised marker changed visitor or collision.")
		need(scene.guide_label.text.contains("raised marker, not a route") and scene.directory_button.has_focus(),"Raised marker not clearly labeled/focused.")
		if raised_mesh==null:
			raised_mesh=ring
			var material:=ring.material_override as StandardMaterial3D
			need(material!=null and material.shading_mode==BaseMaterial3D.SHADING_MODE_UNSHADED and material.vertex_color_use_as_albedo and not material.no_depth_test and material.transparency==BaseMaterial3D.TRANSPARENCY_DISABLED and material.cull_mode==BaseMaterial3D.CULL_DISABLED and ring.cast_shadow==GeometryInstance3D.SHADOW_CASTING_SETTING_OFF,"Raised marker material is not passive normal-depth opaque.")
			var points: PackedVector3Array=ring.mesh.get_faces()
			need(points.size()==528 and points.slice(0,432)==original_faces,"Raised marker changed the 144-triangle ground ring or exceeded the 176-triangle cap.")
			var bounds: AABB=ring.mesh.get_aabb()
			need(absf(bounds.position.x+.62)<.0001 and absf(bounds.position.z+.62)<.0001 and absf(bounds.position.y)<.0001 and absf(bounds.end.x-.62)<.0001 and absf(bounds.end.z-.62)<.0001 and absf(bounds.end.y-1.2)<.0001,"Raised marker AABB exceeds fixed shape.")
			var raised_vertices:=0
			for point in points:
				if point.y<.00001: continue
				raised_vertices+=1
				need(point.y>=.0399 and point.y<=1.2001 and absf(point.x)<=.1801 and absf(point.z)<=.1801 and (absf(point.x)<.0001 or absf(point.z)<.0001),"Raised point escaped the two fixed planes.")
			need(raised_vertices==96,"Raised vertex count changed.")
			var colors: PackedColorArray=ring.mesh.surface_get_arrays(0)[Mesh.ARRAY_COLOR]
			need(colors.size()==528 and colors.slice(432).has(Color("#ffe0a1")) and colors.slice(432).has(Color("#263b38")),"Raised mesh lacks two-tone shape.")
		else: need(ring==raised_mesh,"Raised destination replacement rebuilt or stacked a mesh.")
		search.raised_guide.pressed.emit()
		need(scene._guide_id==id and scene._guide_marker==ring,"Retained hidden raised callback changed marker.")
	# Switch back to the unmodified floor-ring style, then text-only.
	await _show_search(scene)
	await search_for(scene,"central.archive")
	search.marker_guide.grab_focus()
	key(KEY_ENTER)
	await process_frame
	first=scene._guide_marker
	need(first!=null and not scene._guide_marker_raised and not is_instance_valid(raised_mesh) and first.mesh.get_faces()==original_faces,"Reset to original ring did not replace the raised mesh exactly.")
	# Existing text-only action replaces the guide and releases the optional mesh.
	await _show_search(scene)
	await search_for(scene,"central.archive")
	search.guide.grab_focus()
	key(KEY_ENTER)
	await process_frame
	need(scene._guide_id=="central.archive" and not scene._guide_marker_wanted and scene._guide_marker==null and scene.get_node_or_null("GuideTargetRing")==null,"Text-only guide failed to remove target ring.")
	need(not is_instance_valid(first),"Old ring retained after text-only guide replacement.")
	# Re-pin and use original physical approach/keyboard F; opening any modal
	# hides the ring immediately before further process frames.
	await _show_search(scene)
	await search_for(scene,"central.archive")
	var lifecycle_button: Button=search.raised_guide if raised_lifecycle else search.marker_guide
	lifecycle_button.grab_focus()
	key(KEY_ENTER)
	await process_frame
	need(scene._guide_marker_raised==raised_lifecycle,"Lifecycle marker did not use requested style.")
	var active_ring: MeshInstance3D=scene._guide_marker
	var target: Vector3=scene._city_destination("central.archive")
	scene._visit_city_approach(target)
	await physics_frame
	await process_frame
	key(KEY_F)
	need(scene.panel.visible and not active_ring.is_visible_in_tree(),"Physical tool did not immediately hide target ring.")
	key(KEY_ESCAPE)
	await process_frame
	need(active_ring.is_visible_in_tree(),"Physical tool return did not restore ring.")
	scene.overview_button.grab_focus()
	key(KEY_ENTER)
	need(scene.city_overview.active() and not active_ring.is_visible_in_tree(),"Overview retained target ring.")
	key(KEY_ESCAPE)
	await process_frame
	need(active_ring.is_visible_in_tree(),"Overview return did not restore ring.")
	var foreign:=Camera3D.new()
	scene.add_child(foreign)
	foreign.make_current()
	scene._update_city_guide(.01)
	need(not active_ring.is_visible_in_tree() and foreign.is_current(),"Foreign camera retained ring or lost camera ownership.")
	scene.first_person_camera.make_current()
	scene._update_city_guide(.01)
	need(active_ring.is_visible_in_tree(),"First-person return failed to restore ring below throttle.")
	foreign.queue_free()
	# Obstructed destination retains original collision refusal; the visual
	# ring does not confer a clear route, automatic movement or authority.
	scene._open_city_map()
	var at: Vector3=scene._city_destination("central.core")
	scene._solid(at,Vector3(.8,1.6,.8),Color.WHITE)
	var block: Node=scene.get_child(scene.get_child_count()-1)
	await physics_frame
	var old: Vector3=scene.walker.position
	scene.city_map_buttons["central.core"].grab_focus()
	key(KEY_ENTER)
	need(scene.walker.position==old and scene.city_map_panel.visible and not active_ring.is_visible_in_tree(),"Ring bypassed obstructed destination or modal hide.")
	block.queue_free()
	await process_frame
	await physics_frame
	key(KEY_ESCAPE)
	key(KEY_ESCAPE)
	# Actual optional generated scenes and Roofline flight suspend only the
	# marker, not the selected fixed target.
	scene._visit_city_approach(city.CURTAIN_START)
	key(KEY_F)
	scene._dream_enter(42)
	for i in 5: await physics_frame
	scene._update_city_guide(.01)
	need(scene.dream.running and not active_ring.is_visible_in_tree() and scene._guide_marker_wanted,"Dream did not suspend target ring.")
	key(KEY_ESCAPE)
	await process_frame
	scene._update_city_guide(.01)
	need(not scene.dream.running and active_ring.is_visible_in_tree(),"Dream return lost target ring: "+str([scene.dream.running,scene.active_room,scene.guide_controls.visible,scene._guide_id,scene.directory_panel.visible]))
	scene._open_directory()
	scene.expedition_entry.grab_focus()
	key(KEY_ENTER)
	for i in 5: await physics_frame
	scene._update_city_guide(.01)
	need(scene.expedition.running and not active_ring.is_visible_in_tree(),"Retail expedition retained target ring.")
	scene._open_directory()
	scene.expedition_entry.grab_focus()
	key(KEY_ENTER)
	await process_frame
	scene._update_city_guide(.01)
	need(not scene.expedition.running and active_ring.is_visible_in_tree(),"Retail return lost target ring: "+str([scene.expedition.running,scene.active_room,scene.guide_controls.visible,scene._guide_id,scene.directory_panel.visible]))
	scene._visit("archive")
	scene._open_directory()
	scene.freight_entry.grab_focus()
	key(KEY_ENTER)
	await process_frame
	need(scene.freight!=null and not active_ring.is_visible_in_tree(),"Flight retained target ring or failed to start.")
	search.marker_guide.pressed.emit()
	search.raised_guide.pressed.emit()
	need(scene.freight!=null and scene._guide_marker==active_ring and not active_ring.is_visible_in_tree(),"Retained marker control affected flight.")
	key(KEY_ESCAPE)
	await process_frame
	need(scene.freight==null and active_ring.is_visible_in_tree(),"Flight return lost target guide.")
	# Existing Clear still returns to the old focus successor and releases
	# the mesh without changing a profile or any operational request.
	scene.directory_button.grab_focus()
	key(KEY_TAB)
	need(scene.guide_clear.has_focus(),"Marker guide changed Clear keyboard index.")
	key(KEY_ENTER)
	await process_frame
	need(scene.directory_button.has_focus() and scene._guide_id.is_empty() and not scene._guide_marker_raised and scene._guide_marker==null and not is_instance_valid(active_ring),"Clear did not release ring/guide or restore focus.")
	need(not FileAccess.file_exists("user://"+city.SAVE) and not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD) and city.registry==original_registry and scene.observer_request==null and scene.crew_live_request==null and not scene.update_checker.waiting,"Marker changed profile/registry or started operational request.")
	scene.queue_free()
	await process_frame
	await process_frame
	var reopened=load("res://archive.tscn").instantiate()
	root.add_child(reopened)
	await process_frame
	need(reopened._guide_id.is_empty() and not reopened._guide_marker_wanted and not reopened._guide_marker_raised and reopened._guide_marker==null,"Marker persisted across scene restart.")

func _pin_guide(scene: Node) -> void:
	await _show_search(scene)
	await search_for(scene,"central.archive")
	scene.city_search.guide.grab_focus()
	key(KEY_ENTER)
	await process_frame
	need(scene._guide_id=="central.archive" and scene.guide_controls.visible,"Guide pin failed.")

func _guide_focus_probe(scene: Node,successor: Control,context: String) -> void:
	await process_frame
	await process_frame
	need(scene.guide_controls.visible,"Guide absent in "+context)
	scene.directory_button.grab_focus()
	key(KEY_TAB)
	need(scene.guide_clear.has_focus(),"Clear is not forward keyboard reachable in "+context)
	key(KEY_TAB)
	need(successor.has_focus(),"Guide interrupted original forward ring in "+context)
	key(KEY_TAB,true)
	need(scene.guide_clear.has_focus(),"Clear is not reverse keyboard reachable in "+context)
	key(KEY_TAB,true)
	need(scene.directory_button.has_focus(),"Guide interrupted reverse ring in "+context)

func _clear_guide_probe(scene: Node,successor: Control,context: String) -> void:
	await _guide_focus_probe(scene,successor,context)
	key(KEY_TAB)
	key(KEY_ENTER)
	need(scene._guide_id.is_empty() and not scene.guide_controls.visible and scene.directory_button.has_focus(),"Clear failed in "+context)
	await process_frame
	key(KEY_TAB)
	need(successor.has_focus(),"Clear did not restore old forward ring in "+context)
	key(KEY_TAB,true)
	need(scene.directory_button.has_focus(),"Clear did not restore old reverse ring in "+context)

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
		need(search.query.text.is_empty() and search.matches_list.item_count==15 and scene._guide_id.is_empty() and not scene.guide_controls.visible,"Search/guide retained across process restart.")
		key(KEY_ESCAPE)
		need(scene.city_search_entry.has_focus() and not search.visible and scene.city_map.visible,"Search Escape failed on restart.")
	else:
		for size in [Vector2i(960,600),Vector2i(600,960)]:
			root.size=size
			await process_frame
			await process_frame
			for control: Control in [search.query,search.matches_list,search.detail,search.travel,search.back,search.guide]:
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
			need(search.matches_list.item_count==0 and search.travel.disabled and search.guide.disabled,"Invalid or unmatched query offered travel/guide.")
			var start: Vector3=scene.walker.position
			search.travel.pressed.emit()
			search.guide.pressed.emit()
			need(scene.walker.position==start and scene._guide_id.is_empty(),"Disabled search moved visitor or set guide.")
		# Explicit guide is a separate keyboard action, not travel. Operate
		# on the actual current search and unchanged visitor pose.
		await search_for(scene,"central.archive")
		search.back.grab_focus()
		key(KEY_TAB)
		need(search.guide.has_focus(),"Guide not keyboard reachable through search ring.")
		search.query.text="central.core"
		key(KEY_ENTER)
		need(scene._guide_id.is_empty() and search.visible and search.detail.text.contains("Search changed"),"Stale rendered selection pinned a guide.")
		await search_for(scene,"central.archive")
		var before_guide: Transform3D=scene.walker.global_transform
		search.guide.grab_focus()
		key(KEY_ENTER)
		await process_frame
		need(scene._guide_id=="central.archive" and scene.walker.global_transform==before_guide and scene.guide_controls.visible and not search.visible and not scene.city_map_panel.visible,"Guide did not open without travel.")
		need(scene.guide_label.text.contains("Straight line only") and scene.guide_label.text.contains("Archive"),"Guide not clearly labeled.")
		need(not scene._guide_marker_wanted and scene._guide_marker==null,"Original text-only Guide allocated a marker.")
		var old_guide_label: String=scene.guide_label.text
		# Actual physical movement in the original archive (no teleport).
		for i in 30:
			await physics_frame
			scene._move(Vector3.FORWARD)
		scene._update_city_guide(1.0)
		need(scene.guide_label.text!=old_guide_label,"Guide did not update after actual walk.")
		old_guide_label=scene.guide_label.text
		scene.walker.rotate_y(PI)
		scene._update_city_guide(1.0)
		need(scene.guide_label.text!=old_guide_label,"Guide did not update after facing change.")
		scene.walker.rotate_y(-PI)
		# Known relative directions using the actual selected signed approach.
		var bearing_delta: Vector3=scene._city_destination("central.archive")-scene.walker.position
		var saved_rotation: Vector3=scene.walker.rotation
		scene.walker.rotation.y=atan2(-bearing_delta.x,-bearing_delta.z)
		scene._update_city_guide(1.0)
		need(scene.guide_label.text.contains("· ahead ·"),"Known ahead bearing wrong.")
		scene.walker.rotate_y(PI/2)
		scene._update_city_guide(1.0)
		need(scene.guide_label.text.contains("· right ·"),"Known right bearing wrong.")
		scene.walker.rotate_y(PI)
		scene._update_city_guide(1.0)
		need(scene.guide_label.text.contains("· left ·"),"Known left bearing wrong.")
		scene.walker.rotation=saved_rotation
		var other_camera:=Camera3D.new()
		scene.add_child(other_camera)
		other_camera.make_current()
		scene._update_city_guide(.01)
		need(scene.guide_label.text.begins_with("Guide paused") and scene._guide_elapsed==0.0,"Foreign camera showed stale live guide below throttle.")
		scene.first_person_camera.make_current()
		other_camera.free()
		scene._update_city_guide(.01)
		need(scene.guide_label.text.contains("Straight line only"),"First-person guide did not resume.")
		for size in [Vector2i(960,600),Vector2i(600,960)]:
			root.size=size
			await process_frame
			await process_frame
			for control: Control in [scene.guide_label,scene.guide_clear]:
				need(root.get_visible_rect().encloses(control.get_global_rect()),"Guide HUD clipped: "+str(size))
		root.size=Vector2i(960,600)
		# Search signal retained after closure cannot replace target.
		search.guide.pressed.emit()
		scene._guide_city_search("courtyard")
		need(scene._guide_id=="central.archive","Hidden search changed guide.")
		await _show_search(scene)
		await process_frame
		need(not scene.guide_controls.visible,"Guide visible during modal search.")
		scene.guide_clear.pressed.emit()
		need(scene._guide_id=="central.archive","Hidden Clear discarded guide.")
		key(KEY_ESCAPE)
		key(KEY_ESCAPE)
		key(KEY_ESCAPE)
		await process_frame
		need(scene.guide_controls.visible,"Guide did not resume after return to ordinary view.")
		# Actual physical visits with live/paused guide. Existing ambience
		# and story focus rings must admit Clear in both directions and
		# restore their original neighbors after explicit Clear.
		scene._open_directory()
		scene._visit_curtain()
		await process_frame
		need(scene.active_room=="curtain","Curtain visit failed.")
		await _clear_guide_probe(scene,scene.ambience_toggle,"Curtain ambience")
		await _pin_guide(scene)
		# Enter an actual generated dream through its existing physical tool.
		key(KEY_F)
		need(scene.curtain_panel.is_open(),"Curtain F failed before generated dream guide probe.")
		scene.curtain_panel.dream_seed.text="42"
		scene.curtain_panel.dream_button.grab_focus()
		key(KEY_ENTER)
		for i in 4: await physics_frame
		await process_frame
		need(scene.dream.running and scene.active_room=="dream","Actual generated dream failed.")
		scene._update_city_guide(.01)
		need(scene.guide_label.text.begins_with("Guide paused") and scene._guide_elapsed==0.0,"Actual dream showed stale live guide below throttle.")
		await _guide_focus_probe(scene,scene.archive_button,"generated dream")
		key(KEY_ESCAPE)
		await process_frame
		scene._update_city_guide(.01)
		need(not scene.dream.running and scene.guide_label.text.contains("Straight line only"),"Guide failed to resume after actual dream return.")
		scene._open_directory()
		scene._visit_retail()
		await process_frame
		need(scene.active_room=="retail","Retail visit failed.")
		await _clear_guide_probe(scene,scene.ambience_toggle,"Retail ambience")
		await _pin_guide(scene)
		scene._open_directory()
		scene.expedition_entry.grab_focus()
		key(KEY_ENTER)
		for i in 4: await physics_frame
		await process_frame
		need(scene.expedition.running and scene.active_room=="expedition","Actual generated Retail expedition failed.")
		scene._update_city_guide(.01)
		need(scene.guide_label.text.begins_with("Guide paused") and scene._guide_elapsed==0.0,"Expedition showed stale live guide below throttle.")
		await _guide_focus_probe(scene,scene.story_toggle,"expedition default")
		scene.story_toggle.grab_focus()
		key(KEY_ENTER)
		await process_frame
		need(scene.expedition.story.enabled,"Fictional story toggle failed.")
		await _clear_guide_probe(scene,scene.story_toggle,"expedition story")
		# Keep original story controls available; return normally, then
		# pin again and exercise the original general HUD Clear test.
		scene._open_directory()
		scene.expedition_entry.grab_focus()
		key(KEY_ENTER)
		await process_frame
		need(not scene.expedition.running and scene.active_room=="retail","Expedition return failed.")
		await _pin_guide(scene)
		scene._open_directory()
		scene._visit("city")
		await process_frame
		need(scene.active_room=="city" and scene.overview_button.visible,"City overview HUD unavailable.")
		await _guide_focus_probe(scene,scene.overview_button,"City camera controls")
		scene.overview_button.grab_focus()
		key(KEY_ENTER)
		await process_frame
		need(scene.city_overview.active() and not scene.guide_controls.visible and scene.guide_label.text.is_empty(),"Overview showed stale guide.")
		key(KEY_ESCAPE)
		await process_frame
		await _clear_guide_probe(scene,scene.overview_button,"City camera controls after overview")
		await _pin_guide(scene)
		scene._open_directory()
		scene._visit_transit()
		await process_frame
		need(scene.active_room=="transit" and scene.lift_button.is_visible_in_tree(),"Station lift HUD unavailable.")
		await _clear_guide_probe(scene,scene.lift_button,"Station lift controls")
		await _pin_guide(scene)
		var clear_reached:=false
		for i in 40:
			if scene.guide_clear.has_focus():
				clear_reached=true
				break
			key(KEY_TAB)
		need(clear_reached,"Clear guide not reachable by keyboard.")
		key(KEY_ENTER)
		need(scene._guide_id.is_empty() and not scene.guide_controls.visible and scene.directory_button.has_focus(),"Guide clear failed or lost focus.")
		await _show_search(scene)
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
				for control: Control in [search.query,search.matches_list,search.detail,search.travel,search.back,search.guide]:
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
		# Leave a guide active when this process exits, then reopen using the
		# same profile and verify absence in the separate restart rehearsal.
		key(KEY_ENTER)
		await search_for(scene,"courtyard")
		var exit_pose: Transform3D=scene.walker.global_transform
		search.guide.grab_focus()
		key(KEY_ENTER)
		await process_frame
		need(scene._guide_id=="courtyard" and scene.guide_controls.visible and exit_pose==scene.walker.global_transform,"Active exit guide missing or moved visitor.")
	for path: String in before:
		need(FileAccess.get_file_as_bytes(path)==before[path],"Search altered prior saved profile.")
	need(city.saved_seed==731 and not FileAccess.file_exists(scene.Traveler.CARD),"Search changed saved layout/identity.")
	need(scene.observer_request==null and scene.crew_live_request==null and not scene.update_checker.waiting,"Search triggered unrelated request.")

func _finish() -> void:
	for error in errors: printerr(error)
	if errors.is_empty(): print("GODOT_3D_CITY_NAVIGATION_OK")
	quit(0 if errors.is_empty() else 1)
