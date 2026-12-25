extends SceneTree
## Exercise collision and existing Archive/CORE/Crew, local Evidence and Operations Review in five indoor annexes.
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
		need(city.registry.is_empty() and city.kiosks.is_empty() and city.get_node_or_null("MemoryAnnex") == null and city.get_node_or_null("TechnologyAnnex") == null and city.get_node_or_null("AgentAnnex") == null and city.get_node_or_null("ResearchAnnex") == null and city.get_node_or_null("EnterpriseAnnex") == null,"Tampered registry exposed annex or kiosk.")
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(10,0.9,118)),Vector3.ZERO,null,0.001,true),"Tampered registry reopened east courtyard wall.")
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(-10,0.9,118)),Vector3.ZERO,null,0.001,true),"Tampered registry reopened west courtyard wall.")
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(-4,0.9,128)),Vector3.ZERO,null,0.001,true),"Tampered registry reopened northern courtyard wall.")
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(6,0.9,128)),Vector3.ZERO,null,0.001,true),"Tampered registry reopened research courtyard wall.")
		scene._open_directory()
		var route: Button = scene.city_map_entry.get_parent().get_child(1)
		need(route.disabled and route.text == "Visit Memory notebook annex","Invalid registry enabled direct annex route.")
		var annex_row: Node = scene.directory_panel.get_child(scene.directory_panel.get_child_count()-3)
		var technology: Button = annex_row.get_child(0)
		var agent: Button = annex_row.get_child(1)
		need(agent.disabled and agent.text == "Visit Agent crew annex","Invalid registry enabled direct Agent route.")
		need(technology.disabled and technology.text == "Visit Technology CORE annex","Invalid registry enabled direct Technology route.")
		var research_row: Node = scene.directory_panel.get_child(scene.directory_panel.get_child_count()-2)
		var enterprise_row: Node = scene.directory_panel.get_child(scene.directory_panel.get_child_count()-1)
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
		need(scene.walker.position == original and not scene.panel.visible,"Direct call bypassed missing registry.")
		scene._open_city_layout()
		need(scene.city_panel.get_child(2).text.contains("annex closed") and not scene.city_panel.get_child(2).text.contains("built"),"Invalid layout advertised an unavailable annex.")
		scene._open_city_map()
		scene._travel_city_kiosk("memory.notebook")
		scene._travel_city_kiosk("technology.core")
		scene._travel_city_kiosk("agent.crew")
		scene._travel_city_kiosk("research.evidence")
		scene._travel_city_kiosk("enterprise.operations")
		need(not scene.city_map_buttons.has("memory.notebook") and not scene.city_map_buttons.has("technology.core") and not scene.city_map_buttons.has("agent.crew") and not scene.city_map_buttons.has("research.evidence") and not scene.city_map_buttons.has("enterprise.operations") and not scene.research_panel.is_open() and not scene.operations_panel.is_open() and scene.walker.position == original and scene.city_map_text.text.contains("annex closed") and not scene.city_map_text.text.contains("Agent/Research north"),"Map allowed or advertised invalid annex shortcut.")
		_finish()
		return
	if city.registry.is_empty():
		need(false,"Canonical v6 registry unavailable.")
		_finish()
		return
	if "enterprise" in OS.get_cmdline_user_args():
		await _enterprise(scene,OS.get_cmdline_user_args()[1],OS.get_cmdline_user_args()[2])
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
	root.size = Vector2i(960,600)
	key(KEY_ESCAPE)
	need(not review.is_open() and scene.main_hud.visible and scene.directory_button.has_focus() and review._source.text.is_empty() and review._query.text.is_empty() and review._results.text.is_empty() and not review._source.has_undo() and not review._query.has_undo() and not review._results.has_undo(),"Escape retained review contents, undo or focus/movement.")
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
	var close_button: Button = review.get_child(0).get_child(0).get_child(0).get_child(2)
	close_button.grab_focus()
	key(KEY_ENTER)
	need(not review.is_open() and review._source.text.is_empty() and not review._source.has_undo() and not review._query.has_undo() and not review._results.has_undo() and scene.main_hud.visible and scene.directory_panel.visible and scene.research_entry.has_focus(),"Close button did not wipe or return conventional focus.")
	key(KEY_ESCAPE)
	need(scene.observer_request == null and scene.crew_live_request == null and not scene.update_checker.waiting,"Research opened unrequested network.")
	need(not FileAccess.file_exists("user://"+city.SAVE) and not FileAccess.file_exists(scene.Traveler.CARD) and FileAccess.get_file_as_string(scene.NOTE) == "Memory annex continuity.","Research route changed unrelated data.")

func _enterprise(scene: Node, first: String, second: String) -> void:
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

func _finish() -> void:
	for failure in failures: printerr(failure)
	if failures.is_empty(): print("GODOT_3D_CITY_MEMORY_OK")
	quit(0 if failures.is_empty() else 1)
