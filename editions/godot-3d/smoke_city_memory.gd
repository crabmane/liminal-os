extends SceneTree
## Exercise collision and existing Archive/CORE/Crew, local Evidence/Operations Review, and bounded Retail catalogue.
var failures := PackedStringArray()

func _initialize() -> void:
	call_deferred("_test")

func need(ok: bool, message: String) -> void:
	if not ok: failures.append(message)

func key(code: Key) -> void:
	for pressed in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.physical_keycode = code
		event.pressed = pressed
		root.push_input(event,true)

func _enter_retail_seed_text(catalogue, input: String) -> void:
	for pressed in [true,false]:
		var select := InputEventKey.new()
		select.keycode = KEY_A
		select.physical_keycode = KEY_A
		select.ctrl_pressed = true
		select.pressed = pressed
		root.push_input(select,true)
	if input.is_empty(): key(KEY_BACKSPACE)
	for i in input.length():
		for pressed in [true,false]:
			var event := InputEventKey.new()
			event.unicode = input.unicode_at(i)
			event.pressed = pressed
			root.push_input(event,true)
	need(catalogue._seed.text == input.substr(0,5),"Real key events did not enter exact seed: "+input)

func type_seed(catalogue, input: String, preview: bool = true) -> void:
	catalogue._seed.grab_focus()
	_enter_retail_seed_text(catalogue,input)
	key(KEY_TAB)
	need(catalogue._preview.has_focus(),"Typed seed did not Tab to Preview.")
	if preview: key(KEY_ENTER)

func walk(scene: Node, direction: Vector3, ticks: int) -> void:
	for i in ticks:
		await physics_frame
		scene._move(direction)

func choose_memory(scene: Node) -> void:
	scene._open_directory()
	for i in 12: key(KEY_TAB)
	await process_frame
	need(root.gui_get_focus_owner() is Button and root.gui_get_focus_owner().text == "Visit Memory notebook annex","Direct annex shortcut missing from old directory ring.")
	need(root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Direct directory control clipped.")
	key(KEY_ENTER)
	await physics_frame
	need(scene.active_room == "memory" and scene.walker.position.is_equal_approx(scene.city.MEMORY_START) and scene.directory_button.has_focus(),"Direct Memory approach failed.")

func _test() -> void:
	root.size = Vector2i(960,600)
	var scene = (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	await physics_frame
	var city = scene.city
	if "invalid" in OS.get_cmdline_user_args():
		need(city.registry.is_empty() and city.kiosks.is_empty() and city.get_node_or_null("MemoryAnnex") == null and city.get_node_or_null("TechnologyAnnex") == null and city.get_node_or_null("AgentAnnex") == null and city.get_node_or_null("ResearchAnnex") == null and city.get_node_or_null("EnterpriseAnnex") == null and city.get_node_or_null("RetailAnnex") == null and city.get_node_or_null("CurtainAnnex") == null and city.get_node_or_null("TransitAnnex") == null and city.get_node_or_null("BroadcastAnnex") == null,"Tampered registry exposed annex or kiosk.")
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(10,0.9,118)),Vector3.ZERO,null,0.001,true),"Tampered registry reopened east courtyard wall.")
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(-10,0.9,118)),Vector3.ZERO,null,0.001,true),"Tampered registry reopened west courtyard wall.")
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(-4,0.9,128)),Vector3.ZERO,null,0.001,true),"Tampered registry reopened northern courtyard wall.")
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(6,0.9,128)),Vector3.ZERO,null,0.001,true),"Tampered registry reopened research courtyard wall.")
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(9,0.9,22)),Vector3.ZERO,null,0.001,true),"Tampered registry reopened Atrium retail bay.")
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(-9,0.9,22)),Vector3.ZERO,null,0.001,true),"Tampered registry reopened Curtain bay.")
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(3,0.9,97.5)),Vector3.ZERO,null,0.001,true),"Tampered registry reopened Transit bay.")
		scene._open_directory()
		var route: Button = scene.city_map_entry.get_parent().get_child(1)
		need(route.disabled and route.text == "Visit Memory notebook annex","Invalid registry enabled direct annex route.")
		var annex_row: Node = scene.directory_panel.get_child(scene.directory_panel.get_child_count()-5)
		var technology: Button = annex_row.get_child(0)
		var agent: Button = annex_row.get_child(1)
		need(agent.disabled and agent.text == "Visit Agent crew annex","Invalid registry enabled direct Agent route.")
		need(technology.disabled and technology.text == "Visit Technology CORE annex","Invalid registry enabled direct Technology route.")
		var research_row: Node = scene.directory_panel.get_child(scene.directory_panel.get_child_count()-4)
		var enterprise_row: Node = scene.directory_panel.get_child(scene.directory_panel.get_child_count()-3)
		var retail_row: Node = scene.directory_panel.get_child(scene.directory_panel.get_child_count()-2)
		need(scene.curtain_entry.disabled and scene.curtain_entry.get_parent().get_child(0).disabled,"Tampered registry enabled Curtain route.")
		need(retail_row.get_child(0).disabled and retail_row.get_child(1).disabled,"Tampered registry offered Retail access.")
		need(enterprise_row.get_child(0).disabled and enterprise_row.get_child(1).disabled,"Tampered registry offered Enterprise access.")
		need(research_row.get_child(0).disabled and research_row.get_child(1).disabled,"Tampered registry offered Research access.")
		var original: Vector3 = scene.walker.position
		scene._visit_memory()
		scene._visit_technology()
		scene._visit_agent()
		scene._visit_research()
		scene._open_research()
		scene._visit_enterprise()
		scene._open_operations()
		scene._visit_retail()
		scene._open_retail()
		need(city.saved_layout_share().is_empty() and city.preview_shared_layout('{"decor":"original","retail":"original","seed":1,"version":3}',scene.walker).has("error"),"Tampered registry exposed saved share or import preview.")
		scene._visit_curtain()
		scene._open_curtain()
		scene._visit_transit()
		scene._open_transit()
		need(not scene.lift_controls.visible and not scene._use_station_lift() and scene.walker.position == original,"Invalid registry exposed station lift.")
		scene._expedition_action()
		need(scene.expedition_entry.disabled and not scene.expedition.prepared and scene.expedition.get_child_count()==0,"Tampered registry exposed expedition.")
		scene._visit_broadcast()
		scene._open_broadcast()
		need(scene.broadcast_entry.disabled and scene.broadcast_visit_entry.disabled and not scene.broadcast_panel.is_open(),"Tampered registry enabled Broadcast route.")
		need(scene.transit_entry.disabled and scene.city_entry.get_parent().get_child(1).disabled,"Tampered registry enabled Transit route.")
		need(scene.walker.position == original and not scene.panel.visible,"Direct call bypassed missing registry.")
		scene._open_city_layout()
		need(scene.city_panel.get_child(2).text.contains("annex closed") and not scene.city_panel.get_child(2).text.contains("built"),"Invalid layout advertised an unavailable annex.")
		scene._open_city_map()
		scene._travel_city_kiosk("memory.notebook")
		scene._travel_city_kiosk("technology.core")
		scene._travel_city_kiosk("agent.crew")
		scene._travel_city_kiosk("research.evidence")
		scene._travel_city_kiosk("enterprise.operations")
		scene._travel_city_kiosk("commercial.assets")
		scene._travel_city_kiosk("forgotten.reflection")
		scene._travel_city_kiosk("transit.station")
		scene._travel_city_kiosk("entertainment.broadcast")
		need(not scene.city_map_buttons.has("entertainment.broadcast") and not scene.city_map_buttons.has("transit.station") and not scene.transit_panel.is_open() and not scene.city_map_buttons.has("forgotten.reflection") and not scene.curtain_panel.is_open() and not scene.city_map_buttons.has("memory.notebook") and not scene.city_map_buttons.has("technology.core") and not scene.city_map_buttons.has("agent.crew") and not scene.city_map_buttons.has("research.evidence") and not scene.city_map_buttons.has("enterprise.operations") and not scene.city_map_buttons.has("commercial.assets") and not scene.retail_panel.is_open() and not scene.research_panel.is_open() and not scene.operations_panel.is_open() and scene.walker.position == original and scene.city_map_text.text.contains("annex closed") and not scene.city_map_text.text.contains("Agent/Research north"),"Map allowed or advertised invalid annex shortcut.")
		_finish()
		return
	if city.registry.is_empty():
		need(false,"Canonical v10 registry unavailable.")
		_finish()
		return
	if "work-consoles" in OS.get_cmdline_user_args():
		await _work_consoles(scene,OS.get_cmdline_user_args()[1])
		_finish()
		return
	if "memory-shelves" in OS.get_cmdline_user_args() or "memory-shelves-reopen" in OS.get_cmdline_user_args():
		await _memory_shelves(scene,"memory-shelves-reopen" in OS.get_cmdline_user_args())
		_finish()
		return
	if "transit" in OS.get_cmdline_user_args():
		await _transit(scene)
		_finish()
		return
	if "curtain" in OS.get_cmdline_user_args():
		await _curtain(scene)
		_finish()
		return
	if "curtain-reopen" in OS.get_cmdline_user_args():
		await _curtain_reopen(scene)
		_finish()
		return
	if "curtain-invalid" in OS.get_cmdline_user_args():
		await _curtain_invalid(scene,OS.get_cmdline_user_args()[1])
		_finish()
		return
	if "retail-custom-boundary" in OS.get_cmdline_user_args():
		await _retail_custom_boundary(scene)
		_finish()
		return
	if "retail-custom-original" in OS.get_cmdline_user_args():
		await _retail_custom_original(scene)
		_finish()
		return
	if "retail-custom-original-reopen" in OS.get_cmdline_user_args():
		await _retail_custom_original_reopen(scene)
		_finish()
		return
	if "retail-custom-invalid" in OS.get_cmdline_user_args():
		await _retail_custom_invalid(scene)
		_finish()
		return
	if "retail-custom" in OS.get_cmdline_user_args():
		await _retail_custom(scene)
		_finish()
		return
	if "retail-custom-reopen" in OS.get_cmdline_user_args():
		await _retail_custom_reopen(scene)
		_finish()
		return
	if "retail" in OS.get_cmdline_user_args():
		await _retail(scene)
		_finish()
		return
	if "retail-reopen" in OS.get_cmdline_user_args():
		await _retail_reopen(scene)
		_finish()
		return
	if "retail-tampered-asset" in OS.get_cmdline_user_args() or "retail-geometry-cache-tamper" in OS.get_cmdline_user_args() or "retail-geometry-missing" in OS.get_cmdline_user_args():
		await _retail_tampered_asset(scene,"retail-geometry-cache-tamper" in OS.get_cmdline_user_args())
		_finish()
		return
	if "enterprise" in OS.get_cmdline_user_args():
		await _enterprise(scene,OS.get_cmdline_user_args()[1],OS.get_cmdline_user_args()[2],OS.get_cmdline_user_args()[3],OS.get_cmdline_user_args()[4])
		_finish()
		return
	if "research" in OS.get_cmdline_user_args():
		await _research(scene)
		_finish()
		return
	if "reopen" in OS.get_cmdline_user_args():
		need(scene.operations_panel._source.text.is_empty() and scene.operations_panel._results.text.is_empty(),"Historical operations review survived process restart.")
		await choose_memory(scene)
		key(KEY_F)
		need(scene.panel.visible and scene.note.has_focus() and scene.note.text == "Memory annex continuity.","Real existing notebook did not reopen with saved bytes.")
		key(KEY_ESCAPE)
		need(scene.archive_button.has_focus() and scene.active_room == "memory","Notebook Escape changed location or focus.")
		need(not FileAccess.file_exists("user://"+city.SAVE) and not FileAccess.file_exists(scene.Traveler.CARD),"Annex read wrote unrelated profile data.")
		_finish()
		return
	need(city.get_node_or_null("MemoryAnnex") != null,"Annex actual geometry missing.")
	# Enter courtyard from its checked map shortcut; walk east through the
	# side passage (central north boundary and old transfer signs stay intact).
	scene._open_city_map()
	scene._travel_city_kiosk("courtyard")
	await walk(scene,Vector3.BACK,140)
	await walk(scene,Vector3.RIGHT,680)
	need(scene.active_room == "memory" and scene.walker.position.x > 30.0 and absf(scene.walker.position.y-0.9)<0.01,"Could not actually walk from courtyard to annex across continuous floor.")
	need(not scene.city_overview.available() and not scene.city_atmosphere.outside(),"Indoor annex falsely covered by outdoor lighting or Central overview.")
	need(city.interact_at(scene.walker.position) == city.MEMORY_SERVICE,"Walked desk approach is not interactive.")
	# Real solid kiosk, shelf and outer wall; no clipped shortcut.
	for at in [Vector3(34,0.9,118),Vector3(32,0.9,124.7),Vector3(40,0.9,118),Vector3(17,0.9,120)]:
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,at),Vector3.ZERO,null,0.001,true),"Annex collision missing at "+str(at))
	key(KEY_F)
	need(scene.panel.visible and scene.note.has_focus() and scene.note.text.is_empty(),"Physical F did not reach real Archive notebook.")
	scene.note.text = "Memory annex continuity."
	key(KEY_TAB)
	need(root.gui_get_focus_owner().text == "Save note locally","Real notebook save inaccessible.")
	key(KEY_ENTER)
	need(FileAccess.get_file_as_string(scene.NOTE) == "Memory annex continuity.","Explicit save did not persist original notebook file.")
	scene.note.text += " Draft"
	key(KEY_ESCAPE)
	# Walk back into courtyard rather than teleporting.
	await walk(scene,Vector3.LEFT,500)
	need(scene.active_room == "courtyard" and scene.walker.position.x < 10.0 and absf(scene.walker.position.y-0.9)<0.01,"Physical annex return blocked.")
	# Both compact landscape and portrait keep the original route ring
	# visible and preserve keyboard return. No travel as a side-effect.
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size = size
		scene._open_directory()
		await process_frame
		await process_frame
		need(root.get_visible_rect().encloses(scene.directory_panel.get_global_rect()),"Directory panel clipped at "+str(size)+" "+str(scene.directory_panel.get_global_rect()))
		for i in 12: key(KEY_TAB)
		need(root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Focused annex shortcut clipped at "+str(size))
		key(KEY_TAB)
		need(root.gui_get_focus_owner() is Button and root.gui_get_focus_owner().text == "Visit Technology CORE annex" and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Technology directory shortcut missing or clipped at "+str(size))
		key(KEY_TAB)
		need(root.gui_get_focus_owner() is Button and root.gui_get_focus_owner().text == "Visit Agent crew annex" and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Agent directory shortcut missing or clipped at "+str(size))
		key(KEY_TAB)
		need(root.gui_get_focus_owner() is Button and root.gui_get_focus_owner().text == "Visit Research annex" and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Research directory shortcut missing or clipped at "+str(size))
		key(KEY_TAB)
		need(root.gui_get_focus_owner() == scene.research_entry and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Direct Research panel shortcut missing or clipped at "+str(size))
		key(KEY_TAB)
		need(root.gui_get_focus_owner() is Button and root.gui_get_focus_owner().text == "Visit Enterprise annex" and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Enterprise directory shortcut missing or clipped at "+str(size))
		key(KEY_TAB)
		need(root.gui_get_focus_owner() == scene.operations_entry and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Direct operations shortcut missing or clipped at "+str(size))
		key(KEY_TAB)
		need(root.gui_get_focus_owner() is Button and root.gui_get_focus_owner().text == "Visit retail sample aisle" and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Retail directory shortcut missing or clipped at "+str(size))
		key(KEY_TAB)
		need(root.gui_get_focus_owner() == scene.retail_entry and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Direct catalogue shortcut missing or clipped at "+str(size))
		key(KEY_TAB)
		need(root.gui_get_focus_owner().text == "Visit Curtain Archive" and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Curtain route clipped at "+str(size))
		key(KEY_TAB)
		need(scene.curtain_entry.has_focus() and root.get_visible_rect().encloses(scene.curtain_entry.get_global_rect()),"Curtain direct entry clipped.")
		key(KEY_TAB)
		need(root.gui_get_focus_owner().text == "Visit Transit station" and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Transit direct route clipped.")
		key(KEY_TAB)
		need(scene.transit_entry.has_focus() and root.get_visible_rect().encloses(scene.transit_entry.get_global_rect()),"Transit desk entry clipped.")
		key(KEY_TAB)
		need(root.gui_get_focus_owner().text == "Visit Broadcast studio" and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Broadcast route clipped.")
		key(KEY_TAB)
		need(scene.broadcast_entry.has_focus() and root.get_visible_rect().encloses(scene.broadcast_entry.get_global_rect()),"Broadcast desk clipped.")
		key(KEY_ESCAPE)
		scene._open_city_map()
		await process_frame
		await process_frame
		need(root.get_visible_rect().encloses(scene.city_map_panel.get_global_rect()),"Map panel clipped at "+str(size)+" "+str(scene.city_map_panel.get_global_rect()))
		for i in 7: key(KEY_TAB)
		need(root.gui_get_focus_owner() == scene.city_map_buttons["memory.notebook"] and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Focused annex map shortcut clipped or wrong at "+str(size))
		key(KEY_TAB)
		need(root.gui_get_focus_owner() == scene.city_map_buttons["technology.core"] and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Technology map shortcut missing or clipped at "+str(size))
		key(KEY_TAB)
		need(root.gui_get_focus_owner() == scene.city_map_buttons["agent.crew"] and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Agent map shortcut missing or clipped at "+str(size))
		key(KEY_TAB)
		need(root.gui_get_focus_owner() == scene.city_map_buttons["research.evidence"] and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Research map shortcut missing or clipped at "+str(size))
		key(KEY_TAB)
		need(root.gui_get_focus_owner() == scene.city_map_buttons["enterprise.operations"] and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Enterprise map shortcut missing or clipped at "+str(size))
		key(KEY_TAB)
		need(root.gui_get_focus_owner() == scene.city_map_buttons["commercial.assets"] and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Retail map shortcut missing or clipped at "+str(size))
		key(KEY_TAB)
		need(root.gui_get_focus_owner() == scene.city_map_buttons["forgotten.reflection"] and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Curtain map route clipped.")
		key(KEY_TAB)
		need(root.gui_get_focus_owner() == scene.city_map_buttons["transit.station"] and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Transit map route clipped.")
		key(KEY_TAB)
		need(root.gui_get_focus_owner() == scene.city_map_buttons["entertainment.broadcast"] and root.get_visible_rect().encloses(root.gui_get_focus_owner().get_global_rect()),"Broadcast map route clipped.")
		key(KEY_ESCAPE)
		need(scene.city_map_entry.has_focus(),"Map Escape did not restore old directory shortcut.")
		key(KEY_ESCAPE)
	root.size = Vector2i(960,600)
	# Conventional shortcut collision refusal, then keyboard activation.
	scene._open_directory()
	for i in 12: key(KEY_TAB)
	var pos: Vector3 = scene.walker.position
	scene._solid(city.MEMORY_START,Vector3(0.8,1.6,0.8),Color.WHITE)
	var obstacle: Node = scene.get_child(scene.get_child_count()-1)
	await physics_frame
	key(KEY_ENTER)
	need(scene.directory_panel.visible and scene.walker.position == pos and scene.directory_room.text.contains("obstructed"),"Direct directory accepted occupied annex approach.")
	obstacle.queue_free()
	await process_frame
	await physics_frame
	await physics_frame
	key(KEY_ENTER)
	need(scene.active_room == "memory" and scene.walker.position == city.MEMORY_START,"Safe directory approach refused.")
	key(KEY_F)
	need(scene.note.text == "Memory annex continuity. Draft","Previously unsaved local draft was lost.")
	key(KEY_ESCAPE)
	need(scene.archive_button.has_focus(),"Notebook close focus changed.")
	scene._open_city_map()
	await process_frame
	need(scene.city_map_panel.visible and not scene.city_map.visitor_in_city and scene.city_map_text.text.contains("Memory District") and scene.city_map_text.text.contains("outside city map"),"Annex misrepresented on Central schematic.")
	need(root.get_visible_rect().encloses(scene.city_map_panel.get_global_rect()),"Map panel clipped.")
	for i in 7: key(KEY_TAB)
	need(root.gui_get_focus_owner() == scene.city_map_buttons["memory.notebook"],"Annex map ring shifted old indices or missing.")
	key(KEY_ESCAPE)
	need(scene.city_map_entry.has_focus(),"Map Escape did not restore directory focus.")
	key(KEY_ESCAPE)
	scene._open_city_map()
	for i in 4: key(KEY_TAB)
	key(KEY_ENTER)
	need(scene.active_room == "city" and scene.walker.position == city.START,"Original Central return broken.")
	# The old Central/Archive routes still share the exact same local draft.
	scene._open_city_map()
	key(KEY_ENTER)
	key(KEY_F)
	need(scene.active_room == "city" and scene.note.text == "Memory annex continuity. Draft","Central kiosk no longer accesses existing notebook.")
	key(KEY_ESCAPE)
	need(not FileAccess.file_exists("user://"+city.SAVE) and not FileAccess.file_exists(scene.Traveler.CARD),"Annex navigation saved unrelated state.")
	need(scene.observer_request == null and scene.crew_live_request == null and not scene.update_checker.waiting,"Annex began unrequested network.")
	need(FileAccess.get_file_as_string(scene.NOTE) == "Memory annex continuity.","Closing draft unexpectedly saved it.")
	# Separate western indoor room and physical route to existing CORE.
	scene._open_city_map()
	scene._travel_city_kiosk("courtyard")
	await walk(scene,Vector3.BACK,140)
	await walk(scene,Vector3.LEFT,680)
	need(scene.active_room == "technology" and scene.walker.position.x < -30.0 and absf(scene.walker.position.y-0.9)<0.01,"Could not actually walk west through the continuous Technology floor.")
	need(not scene.city_overview.available() and not scene.city_atmosphere.outside(),"Technology annex falsely outdoors.")
	need(city.interact_at(scene.walker.position) == city.TECHNOLOGY_SERVICE,"Walked CORE kiosk not interactive.")
	for at in [Vector3(-34,0.9,118),Vector3(-32,0.9,124.6),Vector3(-40,0.9,118),Vector3(-17,0.9,120)]:
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,at),Vector3.ZERO,null,0.001,true),"Technology collision missing at "+str(at))
	key(KEY_F)
	need(scene.snapshot_panel.visible and scene.snapshot_choose.has_focus() and scene.snapshot_status.text.contains("No automatic requests") and scene.observer_request == null,"Physical CORE F began a request or failed to open existing panel.")
	key(KEY_ESCAPE)
	need(scene.directory_button.has_focus() and scene.observer_token.text.is_empty() and scene.snapshot_status.text.is_empty(),"CORE close leaked observer state.")
	await walk(scene,Vector3.RIGHT,500)
	need(scene.active_room == "courtyard" and scene.walker.position.x > -10.0,"Technology physical return blocked.")
	scene._open_directory()
	for i in 13: key(KEY_TAB)
	var obstructed_pos: Vector3 = scene.walker.position
	scene._solid(city.TECHNOLOGY_START,Vector3(0.8,1.6,0.8),Color.WHITE)
	var block: Node = scene.get_child(scene.get_child_count()-1)
	await physics_frame
	key(KEY_ENTER)
	need(scene.directory_panel.visible and scene.walker.position == obstructed_pos and scene.directory_room.text.contains("obstructed"),"Technology shortcut accepted obstructed approach.")
	block.queue_free()
	await process_frame
	await physics_frame
	await physics_frame
	key(KEY_ENTER)
	need(scene.active_room == "technology" and scene.walker.position == city.TECHNOLOGY_START,"Technology safe directory approach refused.")
	scene._open_city_map()
	need(scene.city_map_text.text.contains("Technology District") and not scene.city_map.visitor_in_city,"Technology annex misrepresented in map.")
	for i in 8: key(KEY_TAB)
	key(KEY_ENTER)
	need(scene.walker.position == city.TECHNOLOGY_START and scene.active_room == "technology","Technology map approach failed.")
	need(scene.observer_request == null and scene.crew_live_request == null and not scene.update_checker.waiting,"Technology annex route requested network.")
	need(not FileAccess.file_exists("user://"+city.SAVE) and FileAccess.get_file_as_string(scene.NOTE) == "Memory annex continuity.","Technology route changed local notes or layout.")
	# Northern bay at X=-4 preserves original X=0 wall and existing
	# side corridors; actual movement crosses the new continuous floor.
	scene._open_city_map()
	scene._travel_city_kiosk("courtyard")
	await walk(scene,Vector3.BACK,280)
	await walk(scene,Vector3.LEFT,80)
	await walk(scene,Vector3.BACK,510)
	need(scene.active_room == "agent" and scene.walker.position.z > 149.0 and absf(scene.walker.position.y-0.9)<0.01,"Could not walk through northern Agent passage: "+str(scene.walker.position))
	need(not scene.city_overview.available() and not scene.city_atmosphere.outside(),"Agent annex falsely outdoors.")
	need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(0,0.9,128)),Vector3.ZERO,null,0.001,true),"Original center wall removed.")
	for at in [Vector3(-4,0.9,152),Vector3(-10.4,0.9,150),Vector3(-4,0.9,158),Vector3(-6,0.9,135),Vector3(4,0.9,150)]:
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,at),Vector3.ZERO,null,0.001,true),"Agent collision missing at "+str(at))
	need(city.interact_at(scene.walker.position) == city.AGENT_SERVICE,"Walked Agent desk not interactive.")
	key(KEY_F)
	need(scene.roster_panel.visible and scene.roster_choose.has_focus() and scene.roster.is_empty() and scene.crew_live_request == null and city.agent_observation_sign.text.contains("NO OBSERVATION"),"Physical Agent F invented crew or started request.")
	key(KEY_ESCAPE)
	need(scene.directory_button.has_focus() and scene.crew_live_token.text.is_empty(),"Crew close leaked observation state.")
	await walk(scene,Vector3.FORWARD,500)
	need(scene.active_room == "courtyard" and scene.walker.position.z < 128,"Agent physical return blocked: "+str(scene.walker.position))
	scene._open_directory()
	for i in 14: key(KEY_TAB)
	var agent_pos: Vector3 = scene.walker.position
	scene._solid(city.AGENT_START,Vector3(0.8,1.6,0.8),Color.WHITE)
	var agent_block: Node = scene.get_child(scene.get_child_count()-1)
	await physics_frame
	key(KEY_ENTER)
	need(scene.directory_panel.visible and scene.walker.position == agent_pos and scene.directory_room.text.contains("obstructed"),"Agent shortcut accepted obstructed approach.")
	agent_block.queue_free()
	await process_frame
	await physics_frame
	await physics_frame
	key(KEY_ENTER)
	need(scene.active_room == "agent" and scene.walker.position == city.AGENT_START,"Agent safe directory approach refused.")
	scene._open_city_map()
	need(scene.city_map_text.text.contains("Agent District") and not scene.city_map.visitor_in_city,"Agent annex misrepresented in map.")
	for i in 9: key(KEY_TAB)
	key(KEY_ENTER)
	need(scene.walker.position == city.AGENT_START and scene.active_room == "agent","Agent map approach failed.")
	need(scene.observer_request == null and scene.crew_live_request == null and not scene.update_checker.waiting,"Agent annex route requested network.")
	need(not FileAccess.file_exists("user://"+city.SAVE) and not FileAccess.file_exists(scene.Traveler.CARD) and FileAccess.get_file_as_string(scene.NOTE) == "Memory annex continuity.","Agent route changed unrelated data.")
	_finish()

func _research(scene: Node) -> void:
	var city = scene.city
	need(city.get_node_or_null("ResearchAnnex") != null,"Research actual geometry missing.")
	# Both annexes are always built together. Check the shared partition
	# has exactly one solid body, not two coincident render/collision slabs.
	var shared_count := 0
	for annex in [city.get_node("AgentAnnex"),city.get_node("ResearchAnnex")]:
		for body in annex.get_children():
			if body is StaticBody3D and body.position == Vector3(4,2.1,150):
				shared_count += 1
				var collision := body.get_child(1) as CollisionShape3D
				need(collision != null and collision.shape is BoxShape3D and collision.shape.size == Vector3(0.4,4.2,16),"Shared hall wall changed shape.")
	need(shared_count == 1,"Expected exactly one solid Agent/Research partition, found "+str(shared_count))
	# Actual continuous corridor beside, not overlapping, older Agent bay.
	scene._open_city_map()
	scene._travel_city_kiosk("courtyard")
	await walk(scene,Vector3.BACK,310)
	await walk(scene,Vector3.RIGHT,120)
	await walk(scene,Vector3.BACK,390)
	await walk(scene,Vector3.RIGHT,80)
	await walk(scene,Vector3.BACK,120)
	need(scene.active_room == "research" and scene.walker.position.z > 149.0 and absf(scene.walker.position.y-0.9)<0.01,"Physical Research corridor blocked: "+str(scene.walker.position))
	need(not scene.city_overview.available() and not scene.city_atmosphere.outside(),"Research annex falsely outdoors.")
	for at in [Vector3(10,0.9,152),Vector3(14.2,0.9,146.5),Vector3(10,0.9,158),Vector3(4,0.9,135),Vector3(4,0.9,150)]:
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,at),Vector3.ZERO,null,0.001,true),"Research collision missing at "+str(at))
	need(city.interact_at(scene.walker.position) == city.RESEARCH_SERVICE,"Walked Research desk not interactive.")
	var review = scene.research_panel
	key(KEY_F)
	need(review.is_open() and review._source.has_focus() and not scene.main_hud.visible and review._source.text.is_empty(),"Physical F failed to open empty focused review.")
	var pos: Vector3 = scene.walker.position
	scene._move(Vector3.FORWARD)
	need(scene.walker.position == pos,"Review did not lock movement.")
	review._source.insert_text_at_caret("Unverified source\nKEY [7]\nkey 7")
	need(review._source.has_undo(),"Research source fixture lacked undo state before close.")
	key(KEY_TAB)
	need(review._query.has_focus(),"Review query inaccessible by keyboard.")
	review._query.insert_text_at_caret("[7]")
	key(KEY_ENTER)
	need(review._results.text.contains("Line 2: KEY [7]") and not review._results.text.contains("Line 3:") and review._results.text.contains(review._source.text.sha256_text()),"Physical panel did not compute literal line/hash.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size = size
		await process_frame
		await process_frame
		var close_control: Button = review.get_child(0).get_child(0).get_child(0).get_child(2)
		var clear_control: Button = review.get_child(0).get_child(0).get_child(0).get_child(1)
		var find_control: Button = review._query.get_parent().get_child(1)
		for control in [review._source,review._query,review._results,close_control,clear_control,find_control]:
			need(root.get_visible_rect().encloses(control.get_global_rect()),"Research control clipped at "+str(size))
	# Actual physical Research route exposes only the explicit declared claim tool.
	review._claim_entry.grab_focus()
	key(KEY_ENTER)
	need(review._claims.visible and review._claim_a.has_focus(),"Research claim entry did not open.")
	var a := "claim: stock|today|items|12"
	var b := "claim: stock|today|items|13"
	review._claim_a.replace_source(a)
	key(KEY_TAB)
	review._claim_b.replace_source(b)
	key(KEY_TAB)
	key(KEY_ENTER)
	need(review._claim_result.text.contains("Conflicting supplied claims") and review._claim_result.text.contains(a.sha256_text()),"Declared values were not actually compared.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size = size
		await process_frame
		await process_frame
		for control in [review._claim_a,review._claim_b,review._claim_compare,review._claim_back,review._claim_close,review._claim_result]:
			need(root.get_visible_rect().encloses(control.get_global_rect()),"Claim control clipped at "+str(size))
	root.size = Vector2i(960,600)
	key(KEY_ESCAPE)
	need(not review.is_open() and scene.main_hud.visible and scene.directory_button.has_focus() and review._source.text.is_empty() and review._query.text.is_empty() and review._results.text.is_empty() and not review._source.has_undo() and not review._query.has_undo() and not review._results.has_undo() and review._claim_a.text.is_empty() and review._claim_b.text.is_empty() and review._claim_result.text.is_empty() and not review._claim_a.has_undo(),"Escape retained review contents, undo or focus/movement.")
	# Reopen actual physical Research and run the distinct private screening.
	key(KEY_F)
	need(review.is_open() and review._source.has_focus(),"Physical screening reopen failed.")
	var packet := "topic: Evidence coverage\ninclude: trial\nexclude: withdrawn\nstudy: A\nTrial results\nstudy: B\nTrial withdrawn\nstudy: C\nTrial results"
	review._source.insert_text_at_caret("Old private draft")
	review._screening_entry.grab_focus()
	key(KEY_ENTER)
	var screening = review._screening
	need(screening.is_visible_in_tree() and screening.source.has_focus() and review._source.text.is_empty() and not review._source.has_undo(),"Physical screening did not clear hidden literal draft.")
	screening.source.replace_source(packet)
	screening.screen.grab_focus()
	key(KEY_ENTER)
	need(screening.result.text.contains("3 supplied / 2 unique normalized bodies") and screening.result.text.contains("[C] included · duplicate of [A]") and screening.result.text.contains("[B] ambiguous") and screening.result.text.contains("[A:1:1] | Trial results") and screening.result.text.contains("Trial results".sha256_text()),"Physical screening failed actual coverage/duplicates/citations.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size = size
		await process_frame
		await process_frame
		for control in [screening.source,screening.paste,screening.screen,screening.result,screening.clear_button,screening.back,screening.dismiss]:
			need(root.get_visible_rect().encloses(control.get_global_rect()),"Screening control clipped at "+str(size))
	root.size = Vector2i(960,600)
	key(KEY_ESCAPE)
	need(not review.is_open() and scene.main_hud.visible and screening.source.draft().is_empty() and screening.source.text.is_empty() and screening.result.text.is_empty() and not screening.source.has_undo() and not screening.result.has_undo(),"Physical Escape retained screening packet/output or blocked movement.")
	screening.screen.pressed.emit()
	need(screening.result.text.is_empty(),"Detached screening ran after physical Escape.")
	# Actual physical return from south of terminal via unobstructed left aisle.
	await walk(scene,Vector3.FORWARD,120)
	await walk(scene,Vector3.LEFT,80)
	await walk(scene,Vector3.FORWARD,390)
	need(scene.active_room == "courtyard" and scene.walker.position.z < 128,"Research physical return blocked: "+str(scene.walker.position))
	scene._open_directory()
	for i in 15: key(KEY_TAB)
	var before: Vector3 = scene.walker.position
	scene._solid(city.RESEARCH_START,Vector3(0.8,1.6,0.8),Color.WHITE)
	var block: Node = scene.get_child(scene.get_child_count()-1)
	await physics_frame
	key(KEY_ENTER)
	need(scene.directory_panel.visible and scene.walker.position == before and scene.directory_room.text.contains("obstructed"),"Research shortcut accepted obstructed approach.")
	block.queue_free()
	await process_frame
	await physics_frame
	await physics_frame
	key(KEY_ENTER)
	need(scene.active_room == "research" and scene.walker.position == city.RESEARCH_START,"Clear direct shortcut failed.")
	scene._open_city_map()
	need(scene.city_map_text.text.contains("Research District") and not scene.city_map.visitor_in_city,"Research annex misrepresented on Central map.")
	for i in 10: key(KEY_TAB)
	key(KEY_ENTER)
	need(scene.walker.position == city.RESEARCH_START and scene.active_room == "research","Research map approach failed.")
	# Direct conventional panel from Archive without travel.
	scene._open_directory()
	scene._visit("archive")
	var archive_pos: Vector3 = scene.walker.position
	scene._open_directory()
	for i in 16: key(KEY_TAB)
	need(root.gui_get_focus_owner() == scene.research_entry,"Conventional Research action inaccessible.")
	key(KEY_ENTER)
	need(review.is_open() and scene.walker.position == archive_pos and review._source.text.is_empty(),"Conventional Research panel moved visitor or retained prior text.")
	review._source.insert_text_at_caret("Another draft")
	need(review._source.has_undo(),"Conventional review fixture lacked undo state.")
	review._claim_entry.grab_focus()
	key(KEY_ENTER)
	need(review._claim_a.has_focus() and review._claim_a.text.is_empty() and review._claim_b.text.is_empty() and review._claim_result.text.is_empty(),"Conventional claim route retained previous comparison.")
	review._claim_a.replace_source("claim: stock|today|items|12.00")
	key(KEY_TAB)
	review._claim_b.replace_source("claim: stock|today|items|+12")
	key(KEY_TAB)
	key(KEY_ENTER)
	need(review._claim_result.text.contains("Equal declared values") and scene.walker.position==archive_pos,"Conventional declared claim comparison moved visitor or disagreed.")
	review._claim_back.grab_focus()
	key(KEY_ENTER)
	need(review._board.visible and review._source.text=="Another draft" and review._claim_result.text.is_empty(),"Returning from claim review did not preserve existing draft and clear claim results.")
	review._screening_entry.grab_focus()
	key(KEY_ENTER)
	need(screening.is_visible_in_tree() and screening.source.has_focus() and screening.source.draft().is_empty() and screening.result.text.is_empty() and review._source.text.is_empty(),"Conventional screening reopened private prior text.")
	screening.source.replace_source(packet)
	screening.screen.grab_focus()
	key(KEY_ENTER)
	need(screening.result.text.contains("[B] ambiguous") and scene.walker.position==archive_pos,"Conventional screening failed or moved visitor.")
	screening.back.grab_focus()
	key(KEY_ENTER)
	need(review._board.visible and screening.source.draft().is_empty() and screening.result.text.is_empty() and review._screening_entry.has_focus(),"Screening Back retained contents or lost route focus.")


	var close_button: Button = review.get_child(0).get_child(0).get_child(0).get_child(2)
	close_button.grab_focus()
	key(KEY_ENTER)
	need(not review.is_open() and review._source.text.is_empty() and not review._source.has_undo() and not review._query.has_undo() and not review._results.has_undo() and scene.main_hud.visible and scene.directory_panel.visible and scene.research_entry.has_focus(),"Close button did not wipe or return conventional focus.")
	key(KEY_ESCAPE)
	need(scene.observer_request == null and scene.crew_live_request == null and not scene.update_checker.waiting,"Research opened unrequested network.")
	need(not FileAccess.file_exists("user://"+city.SAVE) and not FileAccess.file_exists(scene.Traveler.CARD) and FileAccess.get_file_as_string(scene.NOTE) == "Memory annex continuity.","Research route changed unrelated data.")

func _enterprise(scene: Node, first: String, second: String, scoped: String, assigned: String) -> void:
	var city = scene.city
	need(city.get_node_or_null("EnterpriseAnnex") != null,"Enterprise actual geometry missing.")
	# Only the actual mandatory Research east bay opens into Enterprise.
	scene._open_city_map()
	scene._travel_city_kiosk("research.evidence")
	# Walk around the existing Research desk, then east down its new bay.
	await walk(scene,Vector3.RIGHT,40)
	await walk(scene,Vector3.FORWARD,60)
	await walk(scene,Vector3.RIGHT,570)
	need(scene.active_room == "enterprise" and scene.walker.position.x > 38.0 and absf(scene.walker.position.y-0.9)<0.01,"Physical Enterprise corridor blocked: "+str(scene.walker.position))
	need(not scene.city_overview.available() and not scene.city_atmosphere.outside(),"Enterprise annex falsely outdoors.")
	for at in [Vector3(40,0.9,150),Vector3(43,0.9,155.8),Vector3(46,0.9,150),Vector3(23,0.9,152),Vector3(16,0.9,145),Vector3(16,0.9,155)]:
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,at),Vector3.ZERO,null,0.001,true),"Enterprise collision missing at "+str(at))
	need(not scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(16,0.9,150)),Vector3.ZERO,null,0.001,true),"Enterprise doorway obstructed.")
	need(city.interact_at(scene.walker.position) == city.ENTERPRISE_SERVICE,"Walked Enterprise desk not interactive.")
	var review = scene.operations_panel
	key(KEY_F)
	need(review.is_open() and review._source.has_focus() and not scene.main_hud.visible and review._source.text.is_empty(),"Physical F failed to open empty operations review.")
	var pos: Vector3 = scene.walker.position
	scene._move(Vector3.LEFT)
	need(scene.walker.position == pos,"Operations review did not lock movement.")
	# Real selected-organization aggregate produced by the existing local MCP
	# in this test's isolated synthetic profile; no retrieval by the UI.
	review._source.insert_text_at_caret(first)
	need(review._source.has_undo(),"Operations source fixture lacked undo state.")
	key(KEY_TAB)
	need(root.gui_get_focus_owner() is Button and root.gui_get_focus_owner().text == "Review snapshot","Operations review action inaccessible by keyboard.")
	key(KEY_ENTER)
	var results: String = review._results.text
	need(results.contains(first.sha256_text()) and results.contains("queued: 3") and results.contains("Waiting steps: 1") and results.contains("PROJECTS\nTotal: 2") and results.contains("unverified historical snapshot") and results.contains("NOT live or authenticated"),"Actual first selected-scope counts not rendered or mislabelled.")
	review._source.insert_text_at_caret("x")
	# TextEdit emits text_changed on the next frame; verify the actual UI
	# clears stale counts before accepting another explicit review.
	await process_frame
	need(review._results.text.is_empty(),"Editing pasted report retained prior result.")
	review._source.clear()
	review._source.insert_text_at_caret(first)
	await process_frame
	key(KEY_ENTER)
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size = size
		await process_frame
		await process_frame
		var close_control: Button = review.get_child(0).get_child(0).get_child(0).get_child(2)
		var clear_control: Button = review.get_child(0).get_child(0).get_child(0).get_child(1)
		var find_control: Button = review._source.get_parent().get_child(3)
		for control in [review._source,review._results,close_control,clear_control,find_control]:
			need(root.get_visible_rect().encloses(control.get_global_rect()),"Operations control clipped at "+str(size))
	# Actual Electron scoped SQLite assignments from the exact UI exporter.
	review._source.grab_focus()
	review._source.clear()
	review._source.insert_text_at_caret(scoped)
	await process_frame
	key(KEY_TAB)
	key(KEY_ENTER)
	var workforce: String = review._results.text
	need(workforce.contains(scoped.sha256_text()) and workforce.contains("Roster entries: 3") and workforce.contains("one project; one current department; selected roster") and workforce.contains("no-scoped-work: 1") and workforce.contains("blocked: 1") and workforce.contains("active: 1") and workforce.contains("Schedule and actual available hours: unknown") and workforce.contains("NOT live or authenticated") and not workforce.contains("PRIVATE"),"Actual scoped workforce export misrepresented.")
	for invalid in [scoped.replace('"roster":3','"roster":4'),scoped.replace('"projectFiltered":1','"projectFiltered":2'),scoped.replace('"departmentFiltered":1','"departmentFiltered":1,"unassignedOnly":1'),scoped.replace('"employeeFiltered":0','"employeeFiltered":1'),scoped.replace('"running":1','"running":0'),scoped.replace('"queued":1','"queued":01'),scoped.replace('"roster":3','"roster":3,"name":"PRIVATE"'),scoped.replace('"roster":3','"roster":3.0'),scoped+" ".repeat(1025),scoped+","]:
		need(not review.review(invalid).ok,"Malformed workforce report accepted.")
	var wrong: Dictionary = JSON.parse_string(scoped)
	wrong.categories["no-scoped-work"]=0
	wrong.categories.unknown=1
	need(not review.review(JSON.stringify(wrong)).ok,"Project-filtered unknown category accepted.")
	wrong=JSON.parse_string(scoped)
	wrong.categories.active=0
	wrong.categories["no-scoped-work"]+=1
	need(not review.review(JSON.stringify(wrong)).ok,"Positive running without active/unavailable accepted.")
	wrong=JSON.parse_string(scoped)
	wrong.categories.active=0
	wrong.categories.blocked=0
	wrong.categories["no-scoped-work"]=3
	wrong.tasks.running=0
	wrong.tasks.queued=0
	wrong.tasks.total=1
	need(not review.review(JSON.stringify(wrong)).ok,"Approval without blocked/active/unavailable accepted.")
	wrong.tasks.approval=0
	wrong.tasks.queued=1
	need(not review.review(JSON.stringify(wrong)).ok,"Queued work without any assigned open-work category accepted.")
	review._source.grab_focus()
	need(review._results.text.is_empty(),"Workforce review retained old result on source focus.")
	root.size = Vector2i(960,600)
	key(KEY_ESCAPE)
	need(not review.is_open() and scene.main_hud.visible and scene.directory_button.has_focus() and review._source.text.is_empty() and review._results.text.is_empty() and not review._source.has_undo() and not review._results.has_undo(),"Escape retained operations counts, undo or focus.")
	# Actual physical return through the existing Research east bay.
	await walk(scene,Vector3.LEFT,490)
	need(scene.active_room == "research" and scene.walker.position.x < 16.0,"Enterprise physical return blocked: "+str(scene.walker.position))
	scene._open_directory()
	for i in 17: key(KEY_TAB)
	var before: Vector3 = scene.walker.position
	scene._solid(city.ENTERPRISE_START,Vector3(0.8,1.6,0.8),Color.WHITE)
	var block: Node = scene.get_child(scene.get_child_count()-1)
	await physics_frame
	key(KEY_ENTER)
	need(scene.directory_panel.visible and scene.walker.position == before and scene.directory_room.text.contains("obstructed"),"Enterprise shortcut accepted obstructed approach.")
	block.queue_free()
	await process_frame
	await physics_frame
	await physics_frame
	key(KEY_ENTER)
	need(scene.active_room == "enterprise" and scene.walker.position == city.ENTERPRISE_START,"Clear Enterprise shortcut failed.")
	scene._open_city_map()
	need(scene.city_map_text.text.contains("Enterprise District") and not scene.city_map.visitor_in_city,"Enterprise annex misrepresented on Central map.")
	for i in 11: key(KEY_TAB)
	key(KEY_ENTER)
	need(scene.walker.position == city.ENTERPRISE_START and scene.active_room == "enterprise","Enterprise map approach failed.")
	# Conventional review from Archive, then a separate reported scope.
	scene._open_directory()
	scene._visit("archive")
	var archive_pos: Vector3 = scene.walker.position
	scene._open_directory()
	for i in 18: key(KEY_TAB)
	need(root.gui_get_focus_owner() == scene.operations_entry,"Conventional operations action inaccessible.")
	key(KEY_ENTER)
	need(review.is_open() and scene.walker.position == archive_pos and review._source.text.is_empty(),"Conventional operations moved visitor or retained prior report.")
	review._source.insert_text_at_caret(second)
	key(KEY_TAB)
	key(KEY_ENTER)
	need(review._results.text.contains(second.sha256_text()) and review._results.text.contains("queued: 1") and review._results.text.contains("Waiting steps: 0") and not review._results.text.contains("queued: 3"),"Second actual scope report did not replace first.")
	# Conventional employee-filtered report, without identity.
	review._source.grab_focus()
	review._source.clear()
	review._source.insert_text_at_caret(assigned)
	await process_frame
	key(KEY_TAB)
	key(KEY_ENTER)
	need(review._results.text.contains(assigned.sha256_text()) and review._results.text.contains("Roster entries: 1") and review._results.text.contains("all projects; all departments; one assigned employee") and review._results.text.contains("queued: 2") and not review._results.text.contains(scoped.sha256_text()),"Assigned workforce report did not replace prior scope.")
	var close_button: Button = review.get_child(0).get_child(0).get_child(0).get_child(2)
	close_button.grab_focus()
	key(KEY_ENTER)
	need(not review.is_open() and review._source.text.is_empty() and not review._source.has_undo() and not review._results.has_undo() and scene.main_hud.visible and scene.directory_panel.visible and scene.operations_entry.has_focus(),"Close did not wipe or restore conventional focus.")
	# Shared modal leaves the existing unrelated Research route and focus intact.
	scene.research_entry.grab_focus()
	key(KEY_ENTER)
	need(scene.research_panel.is_open() and not review.is_open() and not scene.main_hud.visible,"Operations close interfered with local Research modal.")
	key(KEY_ESCAPE)
	need(scene.research_entry.has_focus() and scene.directory_panel.visible and scene.main_hud.visible,"Research modal return lost shared focus.")
	key(KEY_ESCAPE)
	need(scene.observer_request == null and scene.crew_live_request == null and not scene.update_checker.waiting,"Enterprise opened unrequested network.")
	need(not FileAccess.file_exists("user://"+city.SAVE) and not FileAccess.file_exists(scene.Traveler.CARD) and FileAccess.get_file_as_string(scene.NOTE) == "Memory annex continuity.","Enterprise route changed unrelated data.")

func _retail_signature(city: Node) -> Array:
	var result := []
	for shelf in city.retail_shelves:
		result.append([shelf.get_parent().name,shelf.get_parent().position,shelf.material_override.albedo_color])
	return result

func _retail(scene: Node) -> void:
	var city = scene.city
	var catalogue = scene.retail_panel
	var assets = catalogue.Assets
	need(city.get_node_or_null("RetailAnnex") != null and city.retail_shelves.size() == 6,"Retail geometry not present.")
	need(assets.verify_asset("../outside").is_empty() and assets.verify_asset("missing").is_empty(),"Unknown asset ID accepted.")
	var old_cache: Dictionary = assets.scenes.duplicate()
	# Physical path from the original mall, through the formerly closed
	# third east shutter, around fixed shelving, to the catalogue desk.
	scene._open_directory()
	scene._visit("atrium")
	await walk(scene,Vector3.FORWARD,40)
	await walk(scene,Vector3.RIGHT,730)
	need(scene.active_room == "retail" and scene.walker.position.x > 34.0 and absf(scene.walker.position.y-0.9)<0.01,"Could not walk from Atrium to retail desk: "+str(scene.walker.position))
	need(not scene.city_overview.available() and not scene.city_atmosphere.outside(),"Retail annex falsely outdoors.")
	for at in [Vector3(36,0.9,22),Vector3(27,0.9,16.2),Vector3(43,0.9,22),Vector3(16,0.9,20),Vector3(9,0.9,16)]:
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,at),Vector3.ZERO,null,0.001,true),"Retail or old mall collision missing at "+str(at))
	need(not scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(9,0.9,22)),Vector3.ZERO,null,0.001,true),"Retail bay obstructed.")
	need(city.interact_at(scene.walker.position) == city.RETAIL_SERVICE,"Walked catalogue desk not interactive.")
	key(KEY_F)
	need(catalogue.is_open() and catalogue._choice.has_focus() and not scene.main_hud.visible and catalogue._report.text.is_empty(),"Physical F failed or catalogue autoverified assets.")
	var pos: Vector3 = scene.walker.position
	scene._move(Vector3.LEFT)
	need(scene.walker.position == pos,"Retail catalogue did not lock movement.")
	key(KEY_TAB)
	need(catalogue._verify.has_focus(),"Catalogue explicit verification inaccessible.")
	key(KEY_ENTER)
	for i in catalogue._choice.item_count:
		catalogue._choice.select(i)
		catalogue._verify.grab_focus()
		key(KEY_ENTER)
		var id: String = catalogue._choice.get_item_text(i)
		need(catalogue._report.text.contains(id) and catalogue._report.text.contains(str(assets.ASSETS[id].bytes)) and catalogue._report.text.contains(assets.ASSETS[id].sha),"Actual bundled asset bytes not verified: "+id)
	need(assets.scenes==old_cache,"Catalogue hash-only verification changed model cache or scene.")
	var expected_triangles:=[3552,1848,516,324]
	var expected_sizes:=[Vector3(12,27.7,10.975),Vector3(11.8,13.87,10.63),Vector3(5.7,5.53,7.575),Vector3(4,5.115,8)]
	var children_before: int=scene.get_child_count()
	var models_before:=get_node_count()
	for index in catalogue._choice.item_count:
		catalogue._choice.select(index)
		catalogue._choice.item_selected.emit(index)
		need(catalogue._report.text.is_empty(),"Changed selection retained old geometry.")
		catalogue._verify.grab_focus()
		key(KEY_TAB)
		need(catalogue._inspect.has_focus(),"Geometry keyboard action unavailable.")
		key(KEY_ENTER)
		var id: String=catalogue._choice.get_item_text(index)
		var actual: Dictionary=assets.inspect_asset_geometry(id)
		need(not actual.is_empty() and actual.get("triangles",-1)==expected_triangles[index] and actual.bounds.size.distance_to(expected_sizes[index])<.02,"Actual geometry oracle mismatch: "+id)
		if not actual.is_empty():
			need(catalogue._report.text.contains(id) and catalogue._report.text.contains("Triangle count: %d"%expected_triangles[index]) and catalogue._report.text.contains("Mesh instances: %d"%actual.meshes) and catalogue._report.text.contains("Surfaces: %d"%actual.surfaces) and catalogue._report.text.contains("%.3f / %.3f / %.3f"%[actual.bounds.size.x,actual.bounds.size.y,actual.bounds.size.z]) and catalogue._report.text.contains("Asset-local AABB size (metres)"),"Actual geometry report missing checked facts: "+id)
		need(assets.scenes==old_cache and scene.get_child_count()==children_before and get_node_count()==models_before and scene.walker.position==pos and not FileAccess.file_exists("user://"+city.SAVE),"Geometry inspection inserted scene/cache or changed visitor/profile.")
	# Hide the catalogue via existing subviews and reject retained geometry action.
	catalogue._document_button.grab_focus()
	key(KEY_ENTER)
	need(catalogue.document_is_open() and catalogue._report.text.is_empty(),"Document subview retained a geometry result.")
	catalogue._inspect.pressed.emit()
	need(catalogue._report.text.is_empty(),"Hidden geometry action decoded/repainted report.")
	key(KEY_ESCAPE)
	catalogue._share_button.grab_focus()
	key(KEY_ENTER)
	need(catalogue.share_is_open() and catalogue._report.text.is_empty(),"Share subview retained geometry.")
	catalogue._inspect.pressed.emit()
	need(catalogue._report.text.is_empty(),"Hidden share geometry action repainted report.")
	key(KEY_ESCAPE)
	catalogue._inspect.grab_focus()
	key(KEY_ENTER)
	need(catalogue._report.text.contains("Triangle count: 324"),"Geometry did not explicitly reopen after subview.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size = size
		await process_frame
		await process_frame
		for control in [catalogue._choice,catalogue._verify,catalogue._inspect,catalogue._report,catalogue._seed,catalogue._preview,catalogue._save,catalogue._close_button,catalogue._status]:
			need(root.get_visible_rect().encloses(control.get_global_rect()),"Retail catalogue clipped at "+str(size))
	root.size = Vector2i(960,600)
	var original := _retail_signature(city)
	type_seed(catalogue,"777")
	var seeded := _retail_signature(city)
	need(city.seed == 777 and seeded != original and not FileAccess.file_exists("user://"+city.SAVE),"Seed preview failed or wrote before Save.")
	for i in seeded.size():
		need(seeded[i][0] == original[i][0] and seeded[i][1] == original[i][1],"Seed changed stable aisle footprint/ID.")
	type_seed(catalogue,str(city.DEFAULT_SEED))
	need(_retail_signature(city) == original,"Same seed did not reproduce prior shelves.")
	type_seed(catalogue,"777")
	need(_retail_signature(city) == seeded,"Preview seed not reproducible.")
	catalogue._seed.grab_focus()
	for boundary in ["0","9999"]:
		# Continue editing in the same focused field after direct Enter.
		_enter_retail_seed_text(catalogue,boundary)
		key(KEY_ENTER)
		need(catalogue._seed.has_focus(),"Repeated Enter lost Retail seed focus.")
		need(city.seed == boundary.to_int(),"Valid bounded seed refused: "+boundary)
	type_seed(catalogue,"777")
	type_seed(catalogue,"778",false)
	key(KEY_TAB)
	key(KEY_ENTER)
	need(catalogue._status.text.contains("Save refused") and city.seed == 777 and not FileAccess.file_exists("user://"+city.SAVE),"Unpreviewed valid seed saved stale preview.")
	for invalid in ["","-1","10000","999999999","12a","1.2","1+2"]:
		type_seed(catalogue,invalid)
		need(catalogue._status.text.contains("Invalid seed") and city.seed == 777 and _retail_signature(city) == seeded,"Invalid user seed changed preview: "+invalid)
		key(KEY_TAB)
		need(catalogue._save.has_focus(),"Save not reachable after invalid seed.")
		key(KEY_ENTER)
		need(catalogue._status.text.contains("Save refused") and not FileAccess.file_exists("user://"+city.SAVE),"Invalid entered seed saved prior preview.")
	type_seed(catalogue,"777")
	key(KEY_TAB)
	key(KEY_ENTER)
	need(catalogue._status.text.contains("Saved cosmetic preview") and city.saved_seed == 777 and FileAccess.file_exists("user://"+city.SAVE),"Explicit layout save failed.")
	key(KEY_ESCAPE)
	need(not catalogue.is_open() and catalogue._report.text.is_empty() and scene.main_hud.visible and scene.directory_button.has_focus(),"Catalogue close retained result or lost focus.")
	catalogue._inspect.pressed.emit()
	need(catalogue._report.text.is_empty(),"Detached geometry action repainted report.")
	await walk(scene,Vector3.LEFT,550)
	need(scene.active_room == "atrium" and scene.walker.position.x < 9.0,"Retail physical return blocked: "+str(scene.walker.position))
	scene._open_directory()
	for i in 19: key(KEY_TAB)
	var before: Vector3 = scene.walker.position
	scene._solid(city.RETAIL_START,Vector3(0.8,1.6,0.8),Color.WHITE)
	var obstacle: Node = scene.get_child(scene.get_child_count()-1)
	await physics_frame
	key(KEY_ENTER)
	need(scene.directory_panel.visible and scene.walker.position == before and scene.directory_room.text.contains("obstructed"),"Retail shortcut accepted occupied approach.")
	obstacle.queue_free()
	await process_frame
	await physics_frame
	await physics_frame
	key(KEY_ENTER)
	need(scene.active_room == "retail" and scene.walker.position == city.RETAIL_START,"Clear retail shortcut refused.")
	scene._open_city_map()
	need(scene.city_map_text.text.contains("Retail") and not scene.city_map.visitor_in_city,"Retail plotted on Central-only map.")
	for i in 12: key(KEY_TAB)
	key(KEY_ENTER)
	need(scene.walker.position == city.RETAIL_START and scene.active_room == "retail","Retail map approach failed.")
	# Conventional catalogue from Archive without travel or implicit verification.
	scene._open_directory()
	scene._visit("archive")
	var archive_pos: Vector3 = scene.walker.position
	scene._open_directory()
	for i in 20: key(KEY_TAB)
	need(root.gui_get_focus_owner() == scene.retail_entry,"Conventional catalogue action inaccessible.")
	key(KEY_ENTER)
	need(catalogue.is_open() and scene.walker.position == archive_pos and catalogue._report.text.is_empty() and catalogue._seed.text == "777","Conventional retail moved visitor or retained prior result.")
	var saved_layout: PackedByteArray=FileAccess.get_file_as_bytes("user://"+city.SAVE)
	catalogue._inspect.grab_focus()
	key(KEY_ENTER)
	need(catalogue._report.text.contains("Triangle count: 3552") and FileAccess.get_file_as_bytes("user://"+city.SAVE)==saved_layout and scene.walker.position==archive_pos,"Conventional geometry changed layout or visitor.")
	catalogue._close_button.grab_focus()
	key(KEY_ENTER)
	need(not catalogue.is_open() and scene.directory_panel.visible and scene.retail_entry.has_focus(),"Catalogue Close lost exact conventional focus.")
	key(KEY_ESCAPE)
	need(scene.observer_request == null and scene.crew_live_request == null and not scene.update_checker.waiting,"Retail requested unrelated network.")
	need(not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD),"Retail wrote unrelated profile.")

func _room_collision(scene: Node, mode: String) -> void:
	var city=scene.city
	for preset in city.retail_furniture:
		var entry: Dictionary=city.retail_furniture[preset]
		need(entry.group.visible==(preset==mode),"Wrong visible Retail furniture set.")
		for body in entry.bodies:
			need(body.collision_layer==(1 if preset==mode else 0),"Wrong furniture collision layer.")
			var point: Vector3=Vector3(body.global_position.x,0.9,body.global_position.z)
			need(scene.walker.test_move(Transform3D(Basis.IDENTITY,point),Vector3.ZERO,null,0.001,true)==(preset==mode),"Actual furniture collision differs from preset.")
	for i in range(9*2,35*2):
		var point := Vector3(float(i)*0.5,0.9,22)
		need(not scene.walker.test_move(Transform3D(Basis.IDENTITY,point),Vector3.ZERO,null,0.001,true),"Furniture blocked centerline at "+str(point))
	for point in [Vector3(34,0.9,23),Vector3(35,0.9,23),city.RETAIL_START]:
		need(not scene.walker.test_move(Transform3D(Basis.IDENTITY,point),Vector3.ZERO,null,0.001,true),"Furniture blocked existing desk approach.")

func _retail_custom(scene: Node) -> void:
	var city=scene.city
	var catalogue=scene.retail_panel
	var save: String="user://"+city.SAVE
	need(city.retail_layout=="original" and not FileAccess.file_exists(save),"Unexpected nondefault furniture or preexisting layout.")
	need(not city.preview_retail_layout("../asset",scene.walker.global_position) and not city.preview_retail_layout("display-counters",Vector3.INF),"Arbitrary preset or nonfinite visitor accepted.")
	await physics_frame
	_room_collision(scene,"original")
	scene._open_directory()
	scene._visit("atrium")
	await walk(scene,Vector3.FORWARD,40)
	await walk(scene,Vector3.RIGHT,730)
	key(KEY_F)
	need(catalogue.is_open() and scene.active_room=="retail" and city.retail_preview_ready(scene.walker),"Physical F contact with fixed catalogue did not allow safe Original rollback.")
	need(not city._retail_rollback.clear,"Physical fixture did not exercise actual fixed kiosk contact.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		await process_frame
		await process_frame
		for control in [catalogue._choice,catalogue._report,catalogue._seed,catalogue._save,catalogue._room_choice,catalogue._room_preview,catalogue._room_cancel,catalogue._close_button,catalogue._status]:
			need(root.get_visible_rect().encloses(control.get_global_rect()),"Retail furniture control clipped: "+str(size))
	root.size=Vector2i(960,600)
	catalogue._room_choice.grab_focus()
	key(KEY_ENTER)
	key(KEY_DOWN)
	key(KEY_ENTER)
	need(catalogue._room_choice.selected==1 and city.retail_layout=="original","Keyboard selection changed room without preview.")
	catalogue._save.grab_focus()
	key(KEY_ENTER)
	need(catalogue._status.text.contains("Save refused") and not FileAccess.file_exists(save),"Unpreviewed furniture selection saved.")
	catalogue._room_choice.grab_focus()
	key(KEY_TAB)
	need(catalogue._room_preview.has_focus(),"Room Preview not keyboard reachable.")
	key(KEY_ENTER)
	await physics_frame
	await physics_frame
	need(city.retail_layout=="display-counters" and not FileAccess.file_exists(save),"Room preview failed or wrote disk.")
	_room_collision(scene,"display-counters")
	key(KEY_TAB)
	need(catalogue._room_cancel.has_focus(),"Room Cancel not keyboard accessible.")
	key(KEY_ENTER)
	await physics_frame
	await physics_frame
	need(city.retail_layout=="original" and catalogue._room_choice.selected==0 and not FileAccess.file_exists(save),"Cancel did not restore room.")
	_room_collision(scene,"original")
	# Close discards unsaved furniture; original seed/profile behavior unchanged.
	catalogue._room_choice.select(2)
	catalogue._room_preview.grab_focus()
	key(KEY_ENTER)
	await physics_frame
	await physics_frame
	_room_collision(scene,"quiet-seating")
	key(KEY_ESCAPE)
	await physics_frame
	await physics_frame
	need(city.retail_layout=="original" and not catalogue.is_open(),"Close did not cancel room preview.")
	_room_collision(scene,"original")
	# Move the actual visitor into a future counter footprint while original
	# furniture is absent. Conventional preview must refuse, without movement.
	scene._visit_city_approach(Vector3(30,0.9,19))
	var before: Vector3=scene.walker.position
	scene._open_directory()
	scene._open_retail()
	catalogue._room_choice.select(1)
	catalogue._room_preview.grab_focus()
	key(KEY_ENTER)
	need(catalogue._status.text.contains("refused") and city.retail_layout=="original" and scene.walker.position==before,"Preview intersected actual visitor.")
	key(KEY_ESCAPE)
	key(KEY_ESCAPE)
	scene._open_directory()
	scene._visit("archive")
	var archive_pos: Vector3=scene.walker.position
	scene._open_directory()
	scene._open_retail()
	catalogue._room_choice.select(2)
	catalogue._room_preview.grab_focus()
	key(KEY_ENTER)
	await physics_frame
	await physics_frame
	need(scene.walker.position==archive_pos and city.retail_layout=="quiet-seating","Conventional preset moved visitor.")
	_room_collision(scene,"quiet-seating")
	catalogue._save.grab_focus()
	key(KEY_ENTER)
	need(city.saved_retail_layout=="quiet-seating" and city.decode_layout(FileAccess.get_file_as_string(save))=={"seed":42,"decor":"original","retail":"quiet-seating"} and FileAccess.get_file_as_string(save).contains('"version":3'),"Explicit v3 furniture save failed.")
	key(KEY_ESCAPE)
	need(scene.retail_entry.has_focus() and city.retail_layout=="quiet-seating","Saved furniture lost or modal return failed.")
	# A nondefault room is also safely reversible when touching the fixed
	# desk distant from every baseline furniture footprint.
	scene._visit_retail()
	await walk(scene,Vector3.FORWARD,20)
	key(KEY_F)
	need(catalogue.is_open() and not city._retail_rollback.clear and city.retail_preview_ready(scene.walker),"Active preset fixed-desk contact unnecessarily blocked safe rollback.")
	catalogue._room_choice.select(1)
	catalogue._room_preview.grab_focus()
	key(KEY_ENTER)
	need(city.retail_layout=="display-counters","Safe new preset refused at distant fixed desk.")
	catalogue._room_cancel.grab_focus()
	key(KEY_ENTER)
	need(city.retail_layout=="quiet-seating","Safe baseline restoration failed at fixed desk contact.")
	key(KEY_ESCAPE)
	need(not catalogue.is_open() and FileAccess.get_file_as_string(save).contains('"retail":"quiet-seating"'),"Desk contact changed persisted room.")
	need(not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD) and scene.observer_request==null and scene.crew_live_request==null and not scene.update_checker.waiting,"Furniture touched unrelated state.")

func _retail_custom_reopen(scene: Node) -> void:
	var city=scene.city
	var catalogue=scene.retail_panel
	var save: String="user://"+city.SAVE
	need(city.retail_layout=="quiet-seating" and city.saved_retail_layout=="quiet-seating","V3 furniture did not reopen.")
	await physics_frame
	await physics_frame
	_room_collision(scene,"quiet-seating")
	scene._open_directory()
	scene._open_retail()
	need(catalogue._room_choice.selected==2 and catalogue._room_baseline=="quiet-seating","Reopened panel lost saved preset.")
	catalogue._room_choice.select(1)
	catalogue._room_preview.grab_focus()
	key(KEY_ENTER)
	await physics_frame
	await physics_frame
	_room_collision(scene,"display-counters")
	var external := '{"decor":"original","retail":"quiet-seating","seed":999,"version":3}'
	var file := FileAccess.open(save,FileAccess.WRITE)
	file.store_string(external)
	file.close()
	catalogue._save.grab_focus()
	key(KEY_ENTER)
	need(catalogue._status.text.contains("Save refused") and FileAccess.get_file_as_string(save)==external,"Stale V3 overwritten.")
	key(KEY_ESCAPE)
	await physics_frame
	await physics_frame
	need(city.retail_layout=="quiet-seating","Failed save/close did not restore prior furniture.")
	_room_collision(scene,"quiet-seating")

func _retail_custom_boundary(scene: Node) -> void:
	var city=scene.city
	var catalogue=scene.retail_panel
	var save: String="user://"+city.SAVE
	var prior:=FileAccess.get_file_as_string(save)
	need(city.retail_layout=="display-counters","Boundary fixture missing active counters.")
	scene._open_directory()
	scene._visit_retail()
	await walk(scene,Vector3.LEFT,86)
	await walk(scene,Vector3.FORWARD,80)
	var origin: Vector3=scene.walker.global_position
	need(origin.x>31.68 and origin.x<=31.75 and absf(origin.z-19)<0.1,"Could not walk to collision-clear counter boundary: "+str(origin))
	need(not scene.walker.test_move(scene.walker.global_transform,Vector3.ZERO,null,0.001,true),"Boundary visitor physically overlaps original counter.")
	scene._open_directory()
	scene._open_retail()
	need(city._retail_rollback.clear and city._retail_rollback.origin==origin,"Actual initial collision-clear snapshot absent.")
	catalogue._room_choice.select(0)
	catalogue._room_preview.grab_focus()
	key(KEY_ENTER)
	await physics_frame
	await physics_frame
	need(city.retail_layout=="original" and not city.preview_retail_layout("display-counters",origin),"Normal new placement margin unexpectedly weakened.")
	catalogue._room_cancel.grab_focus()
	key(KEY_ENTER)
	need(city.retail_layout=="display-counters" and catalogue._status.text.contains("cancelled"),"Ordinary reachable counter boundary blocked Cancel.")
	catalogue._room_choice.select(0)
	catalogue._room_preview.grab_focus()
	key(KEY_ENTER)
	key(KEY_ESCAPE)
	await physics_frame
	await physics_frame
	need(city.retail_layout=="display-counters" and not catalogue.is_open() and scene.walker.global_position==origin and scene.retail_entry.has_focus(),"Escape silently left unsaved furniture at reachable boundary.")
	key(KEY_ENTER)
	catalogue._room_choice.select(0)
	catalogue._room_preview.grab_focus()
	key(KEY_ENTER)
	# Explicitly inject an abnormal movement the real modal prevents. The
	# frozen-origin exception must not permit new overlap or hide rollback.
	scene.walker.global_position=Vector3(30,0.9,19)
	key(KEY_ESCAPE)
	need(catalogue.is_open() and not scene.main_hud.visible and catalogue._status.text.contains("Close refused") and city.retail_layout=="original","Moved visitor bypassed rollback safety or silently hid panel.")
	scene.walker.global_position=origin
	key(KEY_ESCAPE)
	await physics_frame
	await physics_frame
	need(not catalogue.is_open() and city.retail_layout=="display-counters" and scene.walker.global_position==origin and FileAccess.get_file_as_string(save)==prior,"Restored origin did not finish rollback or wrote file.")
	# Walk right up to the actual solid's contact edge. Unlike the preceding
	# boundary position, physics cannot establish a clear rollback baseline.
	key(KEY_ESCAPE)
	await walk(scene,Vector3.LEFT,5)
	var contact: Vector3=scene.walker.global_position
	need(absf(contact.x-31.68)<0.025 and absf(contact.z-19)<0.1 and scene.walker.test_move(scene.walker.global_transform,Vector3.ZERO,null,0.001,true),"Did not reach actual counter contact: "+str(contact))
	scene._open_directory()
	scene._open_retail()
	need(not city.retail_preview_ready(scene.walker) and catalogue._status.text.contains("Move clear of furniture first"),"Contact baseline was treated as safely reversible.")
	# Same already-active choice is harmless. New mode must refuse before
	# removing the solid; Cancel/Escape can always close unchanged.
	catalogue._room_preview.grab_focus()
	key(KEY_ENTER)
	need(city.retail_layout=="display-counters","Same-mode preview at contact changed furniture.")
	catalogue._room_choice.select(0)
	key(KEY_ENTER)
	need(catalogue._status.text.contains("Move clear of furniture first") and city.retail_layout=="display-counters","Contact allowed irreversible furniture preview.")
	catalogue._save.grab_focus()
	key(KEY_ENTER)
	need(catalogue._status.text.contains("Save refused") and FileAccess.get_file_as_string(save)==prior,"Refused contact selection wrote layout.")
	catalogue._room_cancel.grab_focus()
	key(KEY_ENTER)
	need(city.retail_layout=="display-counters" and catalogue._room_choice.selected==1,"Contact Cancel could not return unchanged.")
	catalogue._room_choice.select(0)
	catalogue._room_preview.grab_focus()
	key(KEY_ENTER)
	key(KEY_ESCAPE)
	need(not catalogue.is_open() and scene.retail_entry.has_focus() and city.retail_layout=="display-counters" and scene.walker.global_position==contact and FileAccess.get_file_as_string(save)==prior,"Contact trapped modal or changed layout on Escape.")
	key(KEY_ESCAPE)
	await walk(scene,Vector3.RIGHT,5)
	scene._open_directory()
	scene._open_retail()
	need(city.retail_preview_ready(scene.walker),"Moving clear did not restore ability to preview.")
	catalogue._room_choice.select(0)
	catalogue._room_preview.grab_focus()
	key(KEY_ENTER)
	need(city.retail_layout=="original","Safe preview remained disallowed after moving clear.")
	key(KEY_ESCAPE)
	need(not catalogue.is_open() and city.retail_layout=="display-counters" and FileAccess.get_file_as_string(save)==prior,"Clear visitor rollback failed.")

func _retail_custom_original(scene: Node) -> void:
	var city=scene.city
	var catalogue=scene.retail_panel
	var save: String="user://"+city.SAVE
	need(city.seed==999 and city.retail_layout=="quiet-seating","External V3 state not loaded on explicit restart.")
	scene._open_directory()
	scene._open_retail()
	catalogue._room_choice.select(0)
	catalogue._room_preview.grab_focus()
	key(KEY_ENTER)
	await physics_frame
	await physics_frame
	_room_collision(scene,"original")
	catalogue._save.grab_focus()
	key(KEY_ENTER)
	need(city.saved_retail_layout=="original" and city.saved_seed==999 and FileAccess.get_file_as_string(save)=='{"decor":"original","seed":999,"version":2}',"Explicit Original save failed to retain byte-compatible V2.")
	key(KEY_ESCAPE)

func _retail_custom_original_reopen(scene: Node) -> void:
	need(scene.city.seed==999 and scene.city.retail_layout=="original" and scene.city.saved_retail_layout=="original","Original furniture V2 did not reopen.")
	await physics_frame
	await physics_frame
	_room_collision(scene,"original")

func _retail_custom_invalid(scene: Node) -> void:
	var city=scene.city
	var catalogue=scene.retail_panel
	var save: String="user://"+city.SAVE
	var prior := FileAccess.get_file_as_bytes(save)
	need(city.layout_refused and city.retail_layout=="original","Hostile persisted room not refused.")
	scene._open_directory()
	scene._open_retail()
	catalogue._room_choice.select(1)
	catalogue._room_preview.grab_focus()
	key(KEY_ENTER)
	await physics_frame
	await physics_frame
	_room_collision(scene,"display-counters")
	catalogue._save.grab_focus()
	key(KEY_ENTER)
	need(catalogue._status.text.contains("Save refused") and FileAccess.get_file_as_bytes(save)==prior,"Hostile V3 overwritten by room UI.")
	key(KEY_ESCAPE)
	await physics_frame
	await physics_frame
	_room_collision(scene,"original")

func _retail_reopen(scene: Node) -> void:
	var city = scene.city
	var catalogue = scene.retail_panel
	need(city.seed == 777 and city.saved_seed == 777 and city.had_saved_layout,"Saved shared seed did not reopen.")
	var saved := _retail_signature(city)
	city.preview_layout(city.DEFAULT_SEED)
	need(_retail_signature(city) != saved,"Saved seed palette identical to default unexpectedly.")
	city.preview_layout(777)
	need(_retail_signature(city) == saved,"Restarted retail palette not deterministic.")
	scene._open_directory()
	scene._open_retail()
	need(catalogue.is_open() and catalogue._seed.text == "777" and catalogue._report.text.is_empty(),"Reopened catalogue retained prior asset report or wrong seed.")
	# A concurrent external layout edit is not silently overwritten.
	var changed := '{"decor":"original","seed":999,"version":2}'
	var file := FileAccess.open("user://"+city.SAVE,FileAccess.WRITE)
	file.store_string(changed)
	file.close()
	type_seed(catalogue,"778")
	catalogue._save.grab_focus()
	key(KEY_ENTER)
	need(catalogue._status.text.contains("Save refused") and FileAccess.get_file_as_string("user://"+city.SAVE)==changed,"Catalogue bypassed existing stale-layout refusal.")
	key(KEY_ESCAPE)

func _retail_tampered_asset(scene: Node,cached:=false) -> void:
	var catalogue = scene.retail_panel
	var assets = catalogue.Assets
	if cached:
		# Only a test-only source copy created by the disposable Python driver.
		if FileAccess.get_file_as_string("res://.geometry-test-copy")!="disposable geometry cache tamper fixture":
			need(false,"No disposable geometry copy marker; refusing mutation.")
			return
		var original: PackedScene=assets.load_model("CITY_OfficeTower")
		need(original!=null and assets.scenes.has("CITY_OfficeTower") and not assets.inspect_asset_geometry("CITY_OfficeTower").is_empty(),"Valid cached model unavailable before tamper.")
		var file:=FileAccess.open("res://city_assets/CITY_OfficeTower.glb.raw",FileAccess.READ_WRITE)
		if file==null or file.get_length()!=197684:
			if file!=null: file.close()
			need(false,"Disposable geometry fixture has wrong size.")
			return
		file.seek(file.get_length()-1)
		var previous:=file.get_8()
		file.seek(file.get_length()-1)
		file.store_8(previous^1)
		file.close()
		need(assets.scenes["CITY_OfficeTower"]==original and assets.load_model("CITY_OfficeTower")==original,"Existing cached renderer behavior changed.")
	var prior_cache: Dictionary=assets.scenes.duplicate()
	scene._open_directory()
	scene._open_retail()
	need(catalogue.is_open(),"Tampered asset should not remove non-asset retail functionality.")
	catalogue._choice.select(0)
	catalogue._verify.grab_focus()
	key(KEY_ENTER)
	need(catalogue._report.text.contains("unavailable or mismatched") and not catalogue._report.text.contains("Verified exact"),"Tampered bundled asset reported verified.")
	need(catalogue.Assets.verify_asset("CITY_OfficeTower").is_empty(),"Same-size tampered fixed asset accepted.")
	catalogue._inspect.grab_focus()
	key(KEY_ENTER)
	need(catalogue._report.text.contains("geometry unavailable or mismatched") and catalogue.Assets.inspect_asset_geometry("CITY_OfficeTower").is_empty() and not catalogue._report.text.contains("Triangle count"),"Tampered asset reported geometry.")
	need(not catalogue.Assets.verify_asset("CITY_HotelFacade").is_empty(),"Untouched bundled asset not verified.")
	catalogue._choice.select(1)
	catalogue._choice.item_selected.emit(1)
	catalogue._inspect.grab_focus()
	key(KEY_ENTER)
	need(catalogue._report.text.contains("Triangle count: 1848") and assets.scenes==prior_cache,"Healthy pinned asset unavailable or cache mutated after refusal.")
	key(KEY_ESCAPE)
	need(not FileAccess.file_exists("user://"+scene.city.SAVE),"Tamper inspection wrote layout.")

func _curtain(scene: Node) -> void:
	var city = scene.city
	var journal = scene.curtain_panel
	var path: String = "user://"+journal.JOURNAL
	need(city.get_node_or_null("CurtainAnnex") != null,"Curtain geometry absent.")
	scene._open_directory()
	scene._visit("atrium")
	await walk(scene,Vector3.FORWARD,40)
	await walk(scene,Vector3.LEFT,730)
	need(scene.active_room == "curtain" and scene.walker.position.x < -34.0 and absf(scene.walker.position.y-0.9)<0.01,"Physical walk to Curtain failed: "+str(scene.walker.position))
	need(not scene.city_overview.available() and not scene.city_atmosphere.outside(),"Curtain hall falsely outdoors.")
	for at in [Vector3(-36,0.9,22),Vector3(-43,0.9,22),Vector3(-16,0.9,20),Vector3(-9,0.9,16),Vector3(-31,0.9,27.5)]:
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,at),Vector3.ZERO,null,0.001,true),"Curtain wall or furniture collision absent: "+str(at))
	need(not scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(-9,0.9,22)),Vector3.ZERO,null,0.001,true),"Curtain passage obstructed.")
	key(KEY_F)
	need(journal.is_open() and journal.editor.has_focus() and not scene.main_hud.visible and not FileAccess.file_exists(path),"Physical F or no implicit save failed.")
	var visitor: Vector3 = scene.walker.position
	scene._move(Vector3.RIGHT)
	need(scene.walker.position == visitor,"Reflection did not lock movement.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size = size
		await process_frame
		await process_frame
		for control in [journal.editor,journal.status,journal.save_button,journal.close_button]:
			need(root.get_visible_rect().encloses(control.get_global_rect()),"Reflection control clipped at "+str(size))
	root.size = Vector2i(960,600)
	var message := "Dream of an empty theatre."
	for i in message.length():
		for pressed in [true,false]:
			var event := InputEventKey.new()
			event.unicode = message.unicode_at(i)
			event.pressed = pressed
			root.push_input(event,true)
	need(journal.editor.text == message,"Actual reflection key entry failed.")
	await process_frame
	key(KEY_TAB)
	need(journal.save_button.has_focus(),"Reflection Save missing from focus ring.")
	key(KEY_ENTER)
	need(journal.status.text.contains("Saved local reflection") and FileAccess.get_file_as_string(path) == message,"Explicit journal save failed.")
	journal.editor.text += " draft"
	await process_frame
	key(KEY_ESCAPE)
	need(not journal.is_open() and scene.main_hud.visible and scene.directory_button.has_focus(),"Reflection Escape failed.")
	key(KEY_F)
	need(journal.editor.text == message+" draft" and FileAccess.get_file_as_string(path) == message,"Unsaved reflection not retained locally in session.")
	journal.editor.text = message
	key(KEY_ESCAPE)
	await walk(scene,Vector3.RIGHT,550)
	need(scene.active_room == "atrium" and scene.walker.position.x > -9.0,"Physical return from Curtain blocked.")
	scene._open_directory()
	for i in 21: key(KEY_TAB)
	var before: Vector3 = scene.walker.position
	scene._solid(city.CURTAIN_START,Vector3(0.8,1.6,0.8),Color.WHITE)
	var obstacle: Node = scene.get_child(scene.get_child_count()-1)
	await physics_frame
	key(KEY_ENTER)
	need(scene.directory_panel.visible and scene.walker.position == before and scene.directory_room.text.contains("obstructed"),"Occupied Curtain approach bypassed.")
	obstacle.queue_free()
	await process_frame
	await physics_frame
	await physics_frame
	key(KEY_ENTER)
	need(scene.active_room == "curtain" and scene.walker.position == city.CURTAIN_START,"Clear Curtain direct route refused.")
	scene._open_city_map()
	for i in 13: key(KEY_TAB)
	key(KEY_ENTER)
	need(scene.active_room == "curtain" and scene.walker.position == city.CURTAIN_START,"Curtain map route failed.")
	scene._open_directory()
	scene._visit("archive")
	var archive_pos: Vector3 = scene.walker.position
	scene._open_directory()
	for i in 22: key(KEY_TAB)
	need(scene.curtain_entry.has_focus(),"Conventional reflection entry inaccessible.")
	key(KEY_ENTER)
	need(journal.is_open() and journal.editor.text == message and scene.walker.position == archive_pos,"Conventional reflection altered visitor or text.")
	journal.close_button.grab_focus()
	key(KEY_ENTER)
	need(scene.curtain_entry.has_focus() and scene.directory_panel.visible and not journal.is_open(),"Reflection close lost focus.")
	key(KEY_ESCAPE)
	need(scene.observer_request == null and scene.crew_live_request == null and not scene.update_checker.waiting and not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD) and not FileAccess.file_exists("user://"+city.SAVE),"Reflection added unrelated operational, network or profile change.")

func _curtain_reopen(scene: Node) -> void:
	var journal = scene.curtain_panel
	var path: String = "user://"+journal.JOURNAL
	scene._open_directory()
	scene._open_curtain()
	need(journal.editor.text == "Dream of an empty theatre." and FileAccess.get_file_as_string(path) == journal.editor.text,"Reflection restart failed.")
	journal.editor.text = "Another reflection."
	await process_frame
	var file := FileAccess.open(path,FileAccess.WRITE)
	file.store_string("External edit kept.")
	file.close()
	journal.save_button.grab_focus()
	key(KEY_ENTER)
	need(journal.status.text.contains("Save refused") and journal.editor.text == "Another reflection." and FileAccess.get_file_as_string(path) == "External edit kept.","Stale save changed file or lost draft.")

func _curtain_invalid(scene: Node, kind: String) -> void:
	var journal = scene.curtain_panel
	scene._open_directory()
	scene._open_curtain()
	if kind == "pending":
		need(journal.editor.editable and journal.editor.text.is_empty(),"Pending fixture changed initial journal.")
		journal.editor.text = "Refused reflection"
		await process_frame
		journal.save_button.grab_focus()
		key(KEY_ENTER)
		need(journal.status.text.contains("Save refused") and not FileAccess.file_exists("user://"+journal.JOURNAL),"Pending path accepted.")
	elif kind == "journal-hardlink":
		# Known same-user alias limitation: the fixed path reads the inert
		# fixture, but replacing it must not write through to the alias target.
		need(journal.editor.editable and journal.editor.text == "Outside fixture unchanged.","Hardlink limitation fixture did not read its synthetic existing bytes.")
		journal.editor.text = "Replacement reflection."
		await process_frame
		journal.save_button.grab_focus()
		key(KEY_ENTER)
		need(journal.status.text.contains("Saved local reflection") and FileAccess.get_file_as_string("user://"+journal.JOURNAL) == "Replacement reflection.","Hardlink alias was not replaced with ordinary saved reflection.")
	elif kind == "oversize":
		journal.editor.text = "é".repeat(4097)
		await process_frame
		journal.save_button.grab_focus()
		key(KEY_ENTER)
		need(journal.status.text.contains("Refused") and not FileAccess.file_exists("user://"+journal.JOURNAL),"Oversize journal saved.")
	else:
		need(not journal.editor.editable and journal.save_button.disabled and journal.status.text.contains("Save refused"),"Invalid journal path/content enabled Save.")
		journal._save()
	key(KEY_ESCAPE)

func _wait_transfer(panel: Control) -> void:
	var limit := Time.get_ticks_msec()+5000
	while panel._due != 0 and Time.get_ticks_msec()<limit:
		await process_frame
	need(panel._due == 0,"Timed fictional transfer did not settle.")

func _transit(scene: Node) -> void:
	var city = scene.city
	var desk = scene.transit_panel
	need(city.get_node_or_null("TransitAnnex") != null,"Transit station geometry absent.")
	scene._open_directory()
	scene._visit("city")
	await walk(scene,Vector3.BACK,350)
	await walk(scene,Vector3.RIGHT,480)
	need(scene.active_room == "transit" and scene.walker.position.x > 22 and absf(scene.walker.position.y-0.9)<0.01,"Actual station walk failed: "+str(scene.walker.position))
	need(not scene.city_atmosphere.outside() and not scene.city_overview.available(),"Indoor station showed outdoor mode.")
	for point in [Vector3(3,0.9,92),Vector3(8,0.9,95.5),Vector3(31,0.9,97.5),Vector3(24,0.9,97),Vector3(20,0.9,102.9)]:
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,point),Vector3.ZERO,null,0.001,true),"Station or original passage collision absent: "+str(point))
	need(not scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(3,0.9,97.5)),Vector3.ZERO,null,0.001,true),"Station doorway obstructed.")
	var original: Vector3 = scene.walker.position
	key(KEY_F)
	need(desk.is_open() and desk.route.has_focus() and desk._due==0 and not scene.main_hud.visible,"Physical station F failed or boarded implicitly.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size = size
		await process_frame
		await process_frame
		for control in [desk.route,desk.board_button,desk.close_button,desk.status]:
			need(root.get_visible_rect().encloses(control.get_global_rect()),"Transit control clipped at "+str(size))
	root.size=Vector2i(960,600)
	need(not scene._transit_check("untrusted"),"Unlisted transit accepted.")
	scene._solid(city.START,Vector3(0.8,1.6,0.8),Color.WHITE)
	var block: Node = scene.get_child(scene.get_child_count()-1)
	await physics_frame
	key(KEY_TAB)
	need(desk.board_button.has_focus(),"Board button missing from keyboard ring.")
	key(KEY_ENTER)
	need(desk._due==0 and desk.status.text.contains("Boarding refused") and scene.walker.position==original,"Occupied approach boarded.")
	block.queue_free()
	await process_frame
	await physics_frame
	key(KEY_ENTER)
	need(desk._due>Time.get_ticks_msec() and scene.walker.position==original and desk.close_button.has_focus(),"No actual monotonic waiting state.")
	scene._move(Vector3.LEFT)
	need(scene.walker.position==original,"Movement unlocked during transfer.")
	key(KEY_ESCAPE)
	need(not desk.is_open() and desk._due==0 and scene.walker.position==original and scene.directory_button.has_focus(),"Escape did not cancel actual transfer.")
	await create_timer(3.2).timeout
	need(scene.walker.position==original,"Cancelled transfer arrived later.")
	key(KEY_F)
	key(KEY_TAB)
	key(KEY_ENTER)
	need(desk._due>0,"Second transfer did not board.")
	scene._solid(city.START,Vector3(0.8,1.6,0.8),Color.WHITE)
	block=scene.get_child(scene.get_child_count()-1)
	await physics_frame
	await _wait_transfer(desk)
	need(desk.is_open() and desk.status.text.contains("Arrival refused") and scene.walker.position==original,"Arrival obstruction bypassed.")
	block.queue_free()
	await process_frame
	await physics_frame
	key(KEY_TAB)
	key(KEY_ENTER)
	need(desk._due>0,"Third transfer did not board.")
	await _wait_transfer(desk)
	need(not desk.is_open() and scene.walker.position==city.START and scene.active_room=="city" and scene.directory_button.has_focus(),"Completed timed transfer did not arrive.")
	# Conventional entry can board a return to station without walking.
	scene._open_directory()
	for i in 24: key(KEY_TAB)
	need(scene.transit_entry.has_focus(),"Conventional Transit desk not accessible.")
	key(KEY_ENTER)
	need(desk.is_open() and scene.walker.position==city.START and desk._due==0,"Conventional entry moved visitor or boarded implicitly.")
	key(KEY_ENTER)
	key(KEY_DOWN)
	key(KEY_DOWN)
	key(KEY_ENTER)
	need(desk.route.selected==2 and desk.route.has_focus(),"Actual keyboard route selection failed.")
	key(KEY_TAB)
	key(KEY_ENTER)
	await _wait_transfer(desk)
	need(scene.active_room=="transit" and scene.walker.position==city.TRANSIT_START and not desk.is_open(),"Timed station return failed.")
	scene._open_directory()
	scene._visit("archive")
	var archive_position: Vector3=scene.walker.position
	scene._open_directory()
	for i in 23: key(KEY_TAB)
	need(root.gui_get_focus_owner().text=="Visit Transit station","Instant route missing.")
	scene._solid(city.TRANSIT_START,Vector3(0.8,1.6,0.8),Color.WHITE)
	block=scene.get_child(scene.get_child_count()-1)
	await physics_frame
	key(KEY_ENTER)
	need(scene.directory_panel.visible and scene.walker.position==archive_position and scene.directory_room.text.contains("obstructed"),"Instant transit route bypassed collision.")
	block.queue_free()
	await process_frame
	await physics_frame
	key(KEY_ENTER)
	need(scene.walker.position==city.TRANSIT_START and not scene.directory_panel.visible,"Instant station route failed.")
	scene._open_city_map()
	for i in 14: key(KEY_TAB)
	need(root.gui_get_focus_owner()==scene.city_map_buttons["transit.station"],"Transit map focus missing.")
	key(KEY_ENTER)
	need(scene.walker.position==city.TRANSIT_START and not scene.city_map_panel.visible,"Transit map route failed.")
	# Every remaining fixed destination actually settles on its checked approach.
	var destinations: Array[Vector3] = [city.COURTYARD_START,city.RETAIL_START,city.CURTAIN_START]
	for i in destinations.size():
		scene._open_directory()
		scene._open_transit()
		desk.route.select([1,3,4][i])
		key(KEY_TAB)
		key(KEY_ENTER)
		need(desk._due>0,"Additional fixed route did not board.")
		await _wait_transfer(desk)
		need(scene.walker.position==destinations[i] and not desk.is_open(),"Fixed route did not arrive: "+str(i))
	scene._open_directory()
	scene._open_transit()
	key(KEY_TAB)
	key(KEY_ENTER)
	key(KEY_ENTER)
	need(desk._due==0 and not desk.is_open() and scene.transit_entry.has_focus() and scene.walker.position==city.CURTAIN_START,"Conventional cancel button changed visitor or focus.")
	key(KEY_ESCAPE)
	need(scene.observer_request==null and scene.crew_live_request==null and not scene.update_checker.waiting and not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD) and not FileAccess.file_exists("user://"+city.SAVE),"Transit wrote profile, network or operational state.")
	await _station_lift(scene)

func _refuse_modified_lift_keys(scene: Node) -> void:
	var pose: Transform3D = scene.walker.global_transform
	for modifier: Key in [KEY_CTRL,KEY_ALT,KEY_SHIFT,KEY_META]:
		for pressed in [true,false]:
			var event := InputEventKey.new()
			event.keycode = KEY_F
			event.physical_keycode = KEY_F
			event.pressed = pressed
			event.ctrl_pressed = modifier == KEY_CTRL
			event.alt_pressed = modifier == KEY_ALT
			event.shift_pressed = modifier == KEY_SHIFT
			event.meta_pressed = modifier == KEY_META
			root.push_input(event,true)
		need(scene.walker.global_transform == pose,"Modified F changed station lift pose: "+str(modifier))

func _station_lift(scene: Node) -> void:
	var city = scene.city
	var lift = city.get_node("TransitAnnex/StationLiftLanding")
	need(lift != null and lift.find_children("*","StaticBody3D",true,false).size()==4,"Upper landing needs four actual solid guard walls.")
	need(not scene.lift_controls.visible and not scene._use_station_lift(),"Lift opened outside the station.")
	scene._open_directory()
	scene._visit_transit()
	await process_frame
	await physics_frame
	need(scene.walker.position==city.TRANSIT_START and scene.lift_controls.visible,"Conventional station arrival did not expose lift access.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		await process_frame
		await process_frame
		for control in [scene.lift_button,scene.lift_status]:
			need(root.get_visible_rect().encloses(control.get_global_rect()),"Station lift control clipped: "+str(size))
	root.size=Vector2i(960,600)
	scene._open_directory()
	need(not scene.lift_controls.visible and not scene._use_station_lift() and scene.walker.position==city.TRANSIT_START,"Modal directory allowed stale lift action.")
	scene.lift_button.pressed.emit()
	need(scene.walker.position==city.TRANSIT_START,"Hidden lift signal moved visitor.")
	scene._close_directory()
	await process_frame
	await process_frame
	# Walk from the original registry lower arrival to the actual dock.
	await walk(scene,Vector3.RIGHT,80)
	await walk(scene,Vector3.BACK,70)
	need(city.near_station_lift(scene.walker.position),"Physical lower station dock not reachable: "+str(scene.walker.position))
	var lower_pose: Vector3=scene.walker.position
	scene.walker.rotate_y(0.25)
	var facing: Basis=scene.walker.basis
	_refuse_modified_lift_keys(scene)
	# The collision probe must refuse an occupied upper destination.
	scene._solid(city.LIFT_UPPER,Vector3(0.8,1.6,0.8),Color.WHITE)
	var block: Node=scene.get_child(scene.get_child_count()-1)
	await physics_frame
	key(KEY_F)
	need(scene.walker.position==lower_pose and scene.walker.basis==facing and scene.lift_status.text=="Landing blocked","Blocked upper landing altered pose.")
	block.queue_free()
	await process_frame
	await physics_frame
	key(KEY_F)
	need(scene.walker.position==city.LIFT_UPPER and scene.active_room=="transit_upper" and scene.walker.basis==facing,"Physical F did not arrive on upper landing preserving facing.")
	_refuse_modified_lift_keys(scene)
	need(not scene.city_atmosphere.outside() and not scene.city_overview.available() and not scene.fov_controls.visible,"Lift incorrectly engaged outdoor camera controls.")
	need(not scene.transit_panel.is_open() and scene.transit_panel._due==0,"Local lift boarded the unrelated timed transfer.")
	for point in [Vector3(24,5.2,101.5),Vector3(30,5.2,101.5),Vector3(27,5.2,99),Vector3(27,5.2,104)]:
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,point),Vector3.ZERO,null,0.001,true),"Missing upper guard wall at "+str(point))
	need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(28,4.3,101.5)),Vector3.ZERO,null,0.001,true),"Original station roof collision absent beneath landing.")
	need(scene._city_approach_clear(city.LIFT_UPPER),"Upper dock is physically obstructed by its own asset.")
	# Actual walking on the landing cannot cross the guard wall.
	scene.walker.rotation=Vector3.ZERO
	await walk(scene,Vector3.LEFT,100)
	need(scene.walker.position.x>24 and scene.walker.position.x<26 and absf(scene.walker.position.y-city.LIFT_UPPER.y)<0.01 and scene.active_room=="transit_upper","Upper landing walk escaped guard or failed: "+str(scene.walker.position))
	await walk(scene,Vector3.RIGHT,72)
	need(city.near_station_lift(scene.walker.position),"Upper return dock not reachable by walking.")
	var upper_pose: Vector3=scene.walker.position
	scene._solid(city.LIFT_LOWER,Vector3(0.8,1.6,0.8),Color.WHITE)
	block=scene.get_child(scene.get_child_count()-1)
	await physics_frame
	key(KEY_F)
	need(scene.walker.position==upper_pose and scene.active_room=="transit_upper" and scene.lift_status.text=="Landing blocked","Blocked lower landing moved visitor.")
	block.queue_free()
	await process_frame
	await physics_frame
	key(KEY_F)
	need(scene.walker.position==city.LIFT_LOWER and scene.active_room=="transit","Physical F lower return failed.")
	# The same action is reachable without spatial controls.
	scene.directory_button.grab_focus()
	key(KEY_TAB)
	need(scene.lift_button.has_focus(),"Conventional lift not keyboard reachable.")
	key(KEY_ENTER)
	need(scene.walker.position==city.LIFT_UPPER and scene.active_room=="transit_upper","Conventional lift action did not use identical upper target.")
	key(KEY_ENTER)
	need(scene.walker.position==city.LIFT_LOWER and scene.active_room=="transit","Conventional lift lower return failed.")
	var external := Camera3D.new()
	scene.add_child(external)
	external.make_current()
	var refused: bool = not scene._use_station_lift()
	await process_frame
	await process_frame
	need(root.get_camera_3d()==external and not scene.lift_controls.visible and refused and scene.walker.position==city.LIFT_LOWER,"Foreign camera allowed lift action.")
	scene.first_person_camera.make_current()
	external.queue_free()
	await process_frame
	scene._open_directory()
	scene._visit("archive")
	await process_frame
	need(not scene.lift_controls.visible and scene.walker.position==scene.ARCHIVE_START,"Existing Archive return route changed.")
	need(scene.observer_request==null and scene.crew_live_request==null and not scene.update_checker.waiting and not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD) and not FileAccess.file_exists("user://"+city.SAVE),"Lift wrote profile, network or operational state.")

func _memory_original(city: Node) -> bool:
	if city._memory_shelf_mesh!=null: return false
	for shelf in city._memory_shelf_targets:
		var spec:Dictionary=city._memory_shelf_targets[shelf]
		if shelf.mesh!=spec.mesh or shelf.material_override!=spec.material or shelf.global_transform!=spec.pose: return false
	return true

func _memory_mesh_math(mesh: ArrayMesh) -> void:
	need(mesh!=null and mesh.get_surface_count()==3 and mesh.get_aabb().position.is_equal_approx(Vector3(-1.8,-1,-.4)) and mesh.get_aabb().size.is_equal_approx(Vector3(3.6,2,.8)),"Shared memory shell AABB/material surface count changed.")
	if mesh==null: return
	var count:=0
	var arrays_bytes:=0
	var triangles:=[]
	var counts:Array[int]=[]
	for i in mesh.get_surface_count():
		var material:=mesh.surface_get_material(i) as StandardMaterial3D
		need(material!=null and material.albedo_texture==null and material.normal_texture==null and material.roughness_texture==null and material.roughness>0.0,"Non-original or missing physical material.")
		var arr:=mesh.surface_get_arrays(i)
		var vertices:PackedVector3Array=arr[Mesh.ARRAY_VERTEX]
		var normals:PackedVector3Array=arr[Mesh.ARRAY_NORMAL]
		need(vertices.size()%3==0 and normals.size()==vertices.size() and arr[Mesh.ARRAY_INDEX]==null,"Unexpected vertex/index contract.")
		counts.append(vertices.size()/3)
		arrays_bytes+=(vertices.size()+normals.size())*12
		for j in range(0,vertices.size(),3):
			var a:=vertices[j]
			var b:=vertices[j+1]
			var c:=vertices[j+2]
			var n:=normals[j]
			need(a.is_finite() and b.is_finite() and c.is_finite() and n.is_finite() and is_equal_approx(n.length(),1.0) and n.is_equal_approx(normals[j+1]) and n.is_equal_approx(normals[j+2]) and (b-a).cross(c-a).dot(n)<0.0,"Degenerate, nonfinite or reversed face.")
			for vertex in [a,b,c]: need(absf(vertex.x)<=1.80001 and absf(vertex.y)<=1.00001 and absf(vertex.z)<=.40001,"Shelf vertex escaped original solid bounds.")
			triangles.append([a,b,c])
			count+=1
	need(counts==[224,12,24] and count==260 and arrays_bytes==18720,"Exact bounded furniture mesh budget changed: "+str([counts,count,arrays_bytes]))
	# A ray through the center of each empty cubby on either face hits the
	# recessed central spine, never a decorative opaque front box.
	for side: int in [-1,1]:
		for x:float in [-.9,.9]:
			for y:float in [-.82,-.4,.2,.7]:
				var at:=Vector3(x,y,side)
				var nearest:=INF
				for tri in triangles:
					var hit:Variant=Geometry3D.ray_intersects_triangle(at,Vector3(0,0,-side),tri[0],tri[1],tri[2])
					if hit!=null: nearest=minf(nearest,at.distance_to(hit))
				need(is_equal_approx(nearest,.96),"Shelf cubby is blocked or missing central backing.")
	print("MEMORY_SHELVING_SURFACES ",counts," shared_triangles=",count," six_instances=",count*6," raw_vertex_normal_bytes=",arrays_bytes)

func _memory_shelves(scene: Node,reopen: bool) -> void:
	var city:Node=scene.city
	var hall:Node3D=city.get_node("MemoryAnnex")
	var nodes:=hall.get_child_count()
	var trim:Dictionary={}
	for child in hall.get_children():
		if child is MeshInstance3D and child.mesh is BoxMesh and child.mesh.size.is_equal_approx(Vector3(3.55,.08,.16)):
			trim[child]=[child.mesh,child.material_override,child.transform]
	need(city._memory_shelf_targets.size()==6 and trim.size()==18 and _memory_original(city),"Startup allocated detail or original shelf/trim missing.")
	var old_power:=OS.low_processor_usage_mode
	OS.low_processor_usage_mode=false
	await choose_memory(scene)
	await process_frame
	await process_frame
	need(city._memory_shelf_mesh!=null and city._memory_shelf_sources_ok(true),"Actual Memory visit did not apply exact shared open cabinet.")
	if city._memory_shelf_mesh==null:
		OS.low_processor_usage_mode=old_power
		return
	var mesh:ArrayMesh=city._memory_shelf_mesh
	_memory_mesh_math(mesh)
	for shelf in city._memory_shelf_targets:
		need(shelf.mesh==mesh and shelf.material_override==null and scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(shelf.global_position.x,.9,shelf.global_position.z)),Vector3.ZERO,null,.001,true),"Actual original shelf collision or shared visual owner changed.")
	await process_frame
	need(city._memory_shelf_mesh==mesh and hall.get_child_count()==nodes,"Continuous room entry reallocated mesh or inserted nodes.")
	for child in trim: need(child.mesh==trim[child][0] and child.material_override==trim[child][1] and child.transform==trim[child][2],"Existing front trim changed.")
	# Native low-power and foreign camera return exact prior resource owners.
	OS.low_processor_usage_mode=true
	await process_frame
	await process_frame
	need(_memory_original(city),"Low power did not release normal detail.")
	OS.low_processor_usage_mode=false
	await process_frame
	await process_frame
	need(city._memory_shelf_mesh!=null and city._memory_shelf_mesh!=mesh,"Low power re-entry reused a released shared resource.")
	var foreign:=Camera3D.new()
	root.add_child(foreign)
	foreign.make_current()
	await process_frame
	await process_frame
	need(_memory_original(city) and foreign.is_current(),"Foreign camera inherited shelf detail or lost authority.")
	scene.first_person_camera.make_current()
	foreign.queue_free()
	await process_frame
	await process_frame
	need(city._memory_shelf_mesh!=null,"First-person room did not restore detail.")
	# Existing real local Notebook F opens/saves and suspends decorative resources.
	key(KEY_F)
	need(scene.panel.visible and scene.note.has_focus() and _memory_original(city),"Notebook F did not suspend room mesh or preserve original route.")
	if reopen: need(scene.note.text=="Original shelves, real notebook.","Explicit note did not survive fresh process.")
	else:
		need(scene.note.text.is_empty(),"Unexpected initial note in disposable fixture.")
		scene.note.text="Original shelves, real notebook."
		key(KEY_TAB)
		key(KEY_ENTER)
	need(FileAccess.get_file_as_string(scene.NOTE)=="Original shelves, real notebook.","Actual explicit save missing.")
	key(KEY_ESCAPE)
	await process_frame
	await process_frame
	need(city._memory_shelf_mesh!=null and scene.archive_button.has_focus(),"Notebook close did not restore ordinary scope.")
	# Same existing physical Recovery V; open is read-only, no restore action.
	scene.walker.position=Vector3(37.98,.9,114.55)
	scene.walker.rotation.y=-PI/2
	await physics_frame
	await process_frame
	need(scene._physical_recovery_available(),"Existing physical Recovery approach obstructed.")
	key(KEY_V)
	need(scene.recovery_panel.is_open() and _memory_original(city),"Recovery V did not open or release shelf visuals.")
	key(KEY_ESCAPE)
	await process_frame
	await process_frame
	need(city._memory_shelf_mesh!=null,"Recovery close did not restore ordinary shelf visuals.")
	# Foreign material owner is preserved; all other six visuals restore and
	# repeated eligible frames do not allocate until context changes.
	var target:MeshInstance3D=city._memory_shelf_targets.keys()[0]
	var original:Dictionary=city._memory_shelf_targets[target]
	var own:=StandardMaterial3D.new()
	target.material_override=own
	await process_frame
	await process_frame
	need(city._memory_shelf_mesh==null and target.mesh==original.mesh and target.material_override==own and city._memory_shelves_refused,"Independent visual material owner overwritten or stale allocation retained.")
	target.material_override=original.material
	await process_frame
	need(city._memory_shelf_mesh==null,"Refused context reallocated every frame.")
	scene._open_directory()
	need(_memory_original(city),"Directory modal did not restore original six visual nodes.")
	key(KEY_ESCAPE)
	await process_frame
	await process_frame
	need(city._memory_shelf_mesh!=null,"Qualified explicit room resume did not rebuild.")
	# An unrelated replacement mesh/material is the other owner's property.
	var replacement:=BoxMesh.new()
	replacement.size=Vector3(1,1,1)
	target.mesh=replacement
	target.material_override=own
	await process_frame
	await process_frame
	need(city._memory_shelf_mesh==null and target.mesh==replacement and target.material_override==own,"Independent replacement mesh/material overwritten.")
	for shelf in city._memory_shelf_targets:
		if shelf!=target: need(shelf.mesh==city._memory_shelf_targets[shelf].mesh,"Other original shelf owner not restored.")
	target.mesh=original.mesh
	target.material_override=original.material
	scene._open_directory()
	key(KEY_ESCAPE)
	await process_frame
	await process_frame
	need(city._memory_shelf_mesh!=null,"Repaired source did not rebuild at next safe context.")
	# Release on actual transform/identity conflict, no independent pose writes.
	var anchor_pose:Transform3D=target.transform
	target.position.x+=.02
	await process_frame
	await process_frame
	need(city._memory_shelf_mesh==null and is_equal_approx(target.position.x,anchor_pose.origin.x+.02) and target.mesh==original.mesh,"Foreign transform was overwritten or owned mesh retained: "+str([city._memory_shelf_mesh==null,target.position.x,anchor_pose.origin.x+.02,target.mesh==original.mesh]))
	target.transform=anchor_pose
	scene._open_directory()
	key(KEY_ESCAPE)
	await process_frame
	await process_frame
	need(city._memory_shelf_mesh!=null,"Qualified final room resume missing.")
	scene._open_directory()
	scene._visit("atrium")
	await process_frame
	need(_memory_original(city) and hall.get_child_count()==nodes and scene.active_room=="atrium","Leaving room retained detail or added nodes.")
	need(not FileAccess.file_exists("user://"+city.SAVE) and not FileAccess.file_exists(scene.Traveler.CARD) and not FileAccess.file_exists("user://display-v1.json") and scene.observer_request==null and scene.crew_live_request==null and not scene.update_checker.waiting,"Passive asset modified a profile or invoked unrelated runtime.")
	OS.low_processor_usage_mode=old_power

func _console_original(city:Node,service:String) -> bool:
	for saved in city._work_console_targets[service].visuals:
		if saved.node.mesh!=saved.mesh or saved.node.material_override!=saved.material or saved.node.global_transform!=saved.pose: return false
	return true

func _console_mesh_math(mesh:ArrayMesh,dimensions:Vector3,expected:Array[int],rays:Array) -> int:
	need(mesh!=null and mesh.get_surface_count()==expected.size() and mesh.get_aabb().position.is_equal_approx(-dimensions*.5) and mesh.get_aabb().size.is_equal_approx(dimensions),"Console detailed material/bounds contract missing.")
	if mesh==null: return 0
	var counts:Array[int]=[]
	var triangles:Array=[]
	var bytes:=0
	for i in mesh.get_surface_count():
		var material:=mesh.surface_get_material(i) as StandardMaterial3D
		need(material!=null and not material.emission_enabled and material.albedo_texture==null and material.normal_texture==null and material.roughness_texture==null and material.roughness>0.0,"Console invented screen output or texture.")
		var arr:=mesh.surface_get_arrays(i)
		var vertices:PackedVector3Array=arr[Mesh.ARRAY_VERTEX]
		var normals:PackedVector3Array=arr[Mesh.ARRAY_NORMAL]
		need(vertices.size()%3==0 and normals.size()==vertices.size() and arr[Mesh.ARRAY_INDEX]==null,"Unexpected console vertex contract.")
		counts.append(vertices.size()/3)
		bytes+=(vertices.size()+normals.size())*12
		for j in range(0,vertices.size(),3):
			var a:=vertices[j]
			var b:=vertices[j+1]
			var c:=vertices[j+2]
			var n:=normals[j]
			need(a.is_finite() and b.is_finite() and c.is_finite() and n.is_finite() and is_equal_approx(n.length(),1.0) and n.is_equal_approx(normals[j+1]) and n.is_equal_approx(normals[j+2]) and (b-a).cross(c-a).dot(n)<0.0,"Console invalid winding/normal/degenerate face.")
			for vertex in [a,b,c]:
				var bound:=dimensions*.5+Vector3.ONE*.00001
				need(absf(vertex.x)<=bound.x and absf(vertex.y)<=bound.y and absf(vertex.z)<=bound.z,"Console visual exceeded old bounds.")
			triangles.append([a,b,c])
	need(counts==expected,"Exact console surface/triangle counts changed: "+str(counts))
	for ray in rays:
		var at:Vector3=ray[0]
		var nearest:=INF
		for tri in triangles:
			var hit:Variant=Geometry3D.ray_intersects_triangle(at,Vector3.FORWARD,tri[0],tri[1],tri[2])
			if hit!=null: nearest=minf(nearest,at.distance_to(hit))
		need(is_equal_approx(nearest,ray[1]),"Actual console geometry lost recessed face or frame: "+str(nearest))
	return bytes

func _work_consoles(scene:Node,first:String) -> void:
	var city:Node=scene.city
	var old_power:=OS.low_processor_usage_mode
	OS.low_processor_usage_mode=false
	var services:Array[String]=[city.RESEARCH_SERVICE,city.ENTERPRISE_SERVICE]
	var original_registry:Dictionary=city.registry.duplicate(true)
	var original_kiosks:Dictionary=city.kiosks.duplicate(true)
	var city_nodes:=city.get_child_count()
	var signs:Dictionary={}
	for label in city.get_children():
		if label is Label3D and label.text in ["RESEARCH EVIDENCE DESK","ENTERPRISE OPERATIONS REPORT","F · PASTED TEXT","F · PASTED COUNTS"]: signs[label]=[label.text,label.global_transform]
	var radio:Node3D=city.get_node_or_null("EnterpriseAnnex/EnterpriseLoungeRadio")
	var radio_pose:=radio.global_transform if radio!=null else Transform3D()
	need(city._work_console_targets.size()==2 and city._work_console_meshes.is_empty() and signs.size()==4,"Startup allocated console detail or changed its actual signs.")
	for service in services: need(_console_original(city,service),"Original terminal not present at startup.")
	for service in services:
		var research:bool=service==city.RESEARCH_SERVICE
		var other:String=city.ENTERPRISE_SERVICE if research else city.RESEARCH_SERVICE
		scene._open_directory()
		for _i in (15 if research else 17): key(KEY_TAB)
		key(KEY_ENTER)
		await process_frame
		await process_frame
		need(scene.active_room==("research" if research else "enterprise") and scene.walker.position==(city.RESEARCH_START if research else city.ENTERPRISE_START) and city._work_console_active==service and city._work_console_sources_ok(service,true) and _console_original(city,other),"Actual conventional annex route failed or activated another console.")
		if city._work_console_meshes.size()!=2:
			OS.low_processor_usage_mode=old_power
			return
		var body:ArrayMesh=city._work_console_meshes[0]
		var screen:ArrayMesh=city._work_console_meshes[1]
		var bytes:=_console_mesh_math(body,Vector3(1.4,1.3,.52),[156,12,60],[[Vector3(0,.30,1),.77],[Vector3(.65,.30,1),.74]])
		bytes+=_console_mesh_math(screen,Vector3(1.2,.48,.06),[48,12],[[Vector3(0,0,1),1.002],[Vector3(0,.22,1),.97]])
		need(bytes==20736 and city.get_child_count()==city_nodes,"Exact cabinet/bezel CPU budget or nodes changed.")
		var spec:Dictionary=city._work_console_targets[service]
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,spec.at+Vector3(0,.9,0)),Vector3.ZERO,null,.001,true),"Original registered terminal collision missing.")
		await process_frame
		need(city._work_console_meshes[0]==body and city._work_console_meshes[1]==screen,"Continuous eligible frames reallocated meshes.")
		print("WORK_CONSOLE_GEOMETRY ",service," body=228 display=60 raw_vertex_normal_bytes=",bytes)
		# Actual F operations retain their original focused UI and validation.
		key(KEY_F)
		var review:Control=scene.research_panel if research else scene.operations_panel
		need(review.is_open() and review._source.has_focus() and review._source.text.is_empty() and city._work_console_meshes.is_empty() and _console_original(city,service),"Real F failed or modal retained detail.")
		if research:
			review._source.insert_text_at_caret("Unverified source
KEY [7]
key 7")
			key(KEY_TAB)
			review._query.insert_text_at_caret("[7]")
			key(KEY_ENTER)
			need(review._results.text.contains("Line 2: KEY [7]") and not review._results.text.contains("Line 3:") and review._results.text.contains(review._source.text.sha256_text()),"Actual literal review/hash failed.")
		else:
			review._source.insert_text_at_caret(first)
			key(KEY_TAB)
			key(KEY_ENTER)
			need(review._results.text.contains(first.sha256_text()) and review._results.text.contains("queued: 3") and review._results.text.contains("Waiting steps: 1") and review._results.text.contains("NOT live or authenticated"),"Actual historical counts validation failed.")
			review._source.insert_text_at_caret("x")
			await process_frame
			need(review._results.text.is_empty(),"Edited source retained prior count.")
		key(KEY_ESCAPE)
		await process_frame
		await process_frame
		need(not review.is_open() and review._source.text.is_empty() and review._results.text.is_empty() and not review._source.has_undo() and city._work_console_active==service,"Modal close retained user data or did not restore normal room.")
		OS.low_processor_usage_mode=true
		await process_frame
		await process_frame
		need(city._work_console_meshes.is_empty() and _console_original(city,service),"Low-power retained detailed console.")
		OS.low_processor_usage_mode=false
		await process_frame
		await process_frame
		need(city._work_console_active==service,"Normal supported view did not restore selected existing console.")
		var foreign:=Camera3D.new()
		root.add_child(foreign)
		foreign.make_current()
		await process_frame
		await process_frame
		need(city._work_console_meshes.is_empty() and _console_original(city,service) and foreign.is_current(),"Foreign view inherited detail or lost camera.")
		scene.first_person_camera.make_current()
		foreign.queue_free()
		await process_frame
		await process_frame
		need(city._work_console_active==service,"Ordinary return failed.")
		# Foreign material/mesh owner: release only our exact remaining owner.
		var saved:Dictionary=spec.visuals[1]
		var target:MeshInstance3D=saved.node
		var material:=StandardMaterial3D.new()
		target.material_override=material
		await process_frame
		await process_frame
		need(city._work_console_meshes.is_empty() and city._work_console_refused==service and target.mesh==saved.mesh and target.material_override==material and spec.visuals[0].node.mesh==spec.visuals[0].mesh,"Foreign material ownership not preserved.")
		target.material_override=saved.material
		await process_frame
		need(city._work_console_meshes.is_empty(),"Refused scope repeatedly allocated.")
		scene._open_directory()
		key(KEY_ESCAPE)
		await process_frame
		await process_frame
		need(city._work_console_active==service,"Safe new scope did not retry.")
		var replacement:=BoxMesh.new()
		target.mesh=replacement
		target.material_override=material
		await process_frame
		await process_frame
		need(city._work_console_meshes.is_empty() and target.mesh==replacement and target.material_override==material,"Independent replacement mesh overwritten.")
		target.mesh=saved.mesh
		target.material_override=saved.material
		scene._open_directory()
		key(KEY_ESCAPE)
		await process_frame
		await process_frame
		need(city._work_console_active==service,"Second valid context did not resume.")
		var original_pose:Transform3D=target.transform
		target.position.x+=.02
		await process_frame
		await process_frame
		need(city._work_console_meshes.is_empty() and target.mesh==saved.mesh and is_equal_approx(target.position.x,original_pose.origin.x+.02),"Foreign console pose was overwritten or owned mesh retained.")
		target.transform=original_pose
		scene._open_directory()
		key(KEY_ESCAPE)
		await process_frame
		await process_frame
		need(city._work_console_active==service,"Restored original console pose did not resume.")
		spec.hit.disabled=true
		await process_frame
		await process_frame
		need(city._work_console_meshes.is_empty() and spec.hit.disabled and _console_original(city,service),"Independent collision change overwritten or invalid geometry retained.")
		spec.hit.disabled=false
		scene._open_directory()
		key(KEY_ESCAPE)
		await process_frame
		await process_frame
		need(city._work_console_active==service,"Restored original collider did not permit eligible visual.")
		scene._open_directory()
		need(city._work_console_meshes.is_empty() and _console_original(city,service),"Directory retained refined visual.")
		key(KEY_ESCAPE)
		await process_frame
		await process_frame
	for label in signs: need(label.text==signs[label][0] and label.global_transform==signs[label][1],"Existing kiosk action label changed.")
	if radio!=null: need(city.get_node_or_null("EnterpriseAnnex/EnterpriseLoungeRadio")==radio and radio.global_transform==radio_pose,"Existing functional Enterprise radio changed.")
	scene._open_directory()
	scene._visit("atrium")
	await process_frame
	need(city._work_console_meshes.is_empty() and _console_original(city,services[0]) and _console_original(city,services[1]) and city.registry==original_registry and city.kiosks==original_kiosks and city.get_child_count()==city_nodes,"Console room exit changed original registry/visuals/nodes.")
	need(not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists("user://"+city.SAVE) and not FileAccess.file_exists(scene.Traveler.CARD) and not FileAccess.file_exists("user://display-v1.json") and scene.observer_request==null and scene.crew_live_request==null and not scene.update_checker.waiting,"Passive console changed record or began provider operation.")
	OS.low_processor_usage_mode=old_power

func _finish() -> void:
	for failure in failures: printerr(failure)
	if failures.is_empty(): print("GODOT_3D_CITY_MEMORY_OK")
	quit(0 if failures.is_empty() else 1)
