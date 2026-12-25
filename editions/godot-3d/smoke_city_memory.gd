extends SceneTree
## Exercise collision and existing Archive/CORE/Crew tools in three indoor annexes.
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
		need(city.registry.is_empty() and city.kiosks.is_empty() and city.get_node_or_null("MemoryAnnex") == null and city.get_node_or_null("TechnologyAnnex") == null and city.get_node_or_null("AgentAnnex") == null,"Tampered registry exposed annex or kiosk.")
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(10,0.9,118)),Vector3.ZERO,null,0.001,true),"Tampered registry reopened east courtyard wall.")
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(-10,0.9,118)),Vector3.ZERO,null,0.001,true),"Tampered registry reopened west courtyard wall.")
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(-4,0.9,128)),Vector3.ZERO,null,0.001,true),"Tampered registry reopened northern courtyard wall.")
		scene._open_directory()
		var route: Button = scene.city_map_entry.get_parent().get_child(1)
		need(route.disabled and route.text == "Visit Memory notebook annex","Invalid registry enabled direct annex route.")
		var annex_row: Node = scene.directory_panel.get_child(scene.directory_panel.get_child_count()-1)
		var technology: Button = annex_row.get_child(0)
		var agent: Button = annex_row.get_child(1)
		need(agent.disabled and agent.text == "Visit Agent crew annex","Invalid registry enabled direct Agent route.")
		need(technology.disabled and technology.text == "Visit Technology CORE annex","Invalid registry enabled direct Technology route.")
		var original: Vector3 = scene.walker.position
		scene._visit_memory()
		scene._visit_technology()
		scene._visit_agent()
		need(scene.walker.position == original and not scene.panel.visible,"Direct call bypassed missing registry.")
		scene._open_city_layout()
		need(scene.city_panel.get_child(2).text.contains("annex closed") and not scene.city_panel.get_child(2).text.contains("built"),"Invalid layout advertised an unavailable annex.")
		scene._open_city_map()
		scene._travel_city_kiosk("memory.notebook")
		scene._travel_city_kiosk("technology.core")
		scene._travel_city_kiosk("agent.crew")
		need(not scene.city_map_buttons.has("memory.notebook") and not scene.city_map_buttons.has("technology.core") and not scene.city_map_buttons.has("agent.crew") and scene.walker.position == original and scene.city_map_text.text.contains("annex closed") and not scene.city_map_text.text.contains("north of courtyard"),"Map allowed or advertised invalid annex shortcut.")
		_finish()
		return
	if city.registry.is_empty():
		need(false,"Canonical v4 registry unavailable.")
		_finish()
		return
	if "reopen" in OS.get_cmdline_user_args():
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
	for at in [Vector3(-4,0.9,152),Vector3(-10.4,0.9,150),Vector3(-4,0.9,158),Vector3(-6,0.9,135)]:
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

func _finish() -> void:
	for failure in failures: printerr(failure)
	if failures.is_empty(): print("GODOT_3D_CITY_MEMORY_OK")
	quit(0 if failures.is_empty() else 1)
