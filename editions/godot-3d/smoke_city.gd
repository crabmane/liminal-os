extends SceneTree
## Exercise the actual entry scene, directory, collision and persistence.
var failures := PackedStringArray()

func _initialize() -> void:
	call_deferred("_test")

func _need(ok: bool, message: String) -> void:
	if not ok: failures.append(message)

func _key(code: Key) -> void:
	for pressed in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.physical_keycode = code
		event.pressed = pressed
		root.push_input(event,true)

func _enter_city_seed_text(scene: Node, input: String) -> void:
	for pressed in [true,false]:
		var select := InputEventKey.new()
		select.keycode = KEY_A
		select.physical_keycode = KEY_A
		select.ctrl_pressed = true
		select.pressed = pressed
		root.push_input(select,true)
	if input.is_empty(): _key(KEY_BACKSPACE)
	for i in input.length():
		for pressed in [true,false]:
			var event := InputEventKey.new()
			event.unicode = input.unicode_at(i)
			event.pressed = pressed
			root.push_input(event,true)
	_need(scene.city_seed.text == input.substr(0,5),"Actual key entry lost seed: "+input)

func _type_city_seed(scene: Node, input: String, preview: bool = true) -> void:
	scene.city_seed.grab_focus()
	_enter_city_seed_text(scene,input)
	# No yielding between Tab and Enter. This reproduced the SpinBox bug.
	_key(KEY_TAB)
	_need(root.gui_get_focus_owner().text == "Preview layout seed","Preview control missing for typed seed.")
	if preview: _key(KEY_ENTER)

func _walk(scene: Node, direction: Vector3, ticks: int) -> void:
	for i in ticks:
		await physics_frame
		scene._move(direction)

func _tints(city: Node) -> Array:
	return city.facade_materials.map(func(m): return m.albedo_color)

func _generated(city: Node) -> Array:
	return city.generated_blocks.map(func(b): return [b.name,b.position,(b.get_child(0).mesh as BoxMesh).size,(b.get_child(1).shape as BoxShape3D).size])

func _props(city: Node) -> Array:
	var kit: Node = city.get_node("CityKit")
	return ["StreetEast","StreetWest","OfficeBackdrop","HotelBackdrop"].map(func(id): return kit.get_node(id).visible)

func _test() -> void:
	root.size = Vector2i(960,600)
	var scene = (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	await physics_frame
	var city = scene.city
	var args := OS.get_cmdline_user_args()
	var save: String = "user://" + city.SAVE
	_need(scene.active_room == "archive" and scene.archive_button.has_focus(),"Archive startup/focus changed.")
	_need(city.registry.get("districts",[]).size() == 12 and city.kiosks.size() == 13,"Expected twelve registered districts and thirteen real kiosks.")
	if city.registry.is_empty():
		_finish()
		return
	_need(city.registry.districts.filter(func(d): return d.status == "playable-source").map(func(d): return d.id) == ["central","enterprise","agent","research","memory","technology","commercial","entertainment","transit","forgotten"],"An unbuilt district was presented as available.")
	if args.has("migrate"):
		var previous := FileAccess.get_file_as_string(save)
		_need(city.seed == 231 and city.decor == "original" and _props(city) == [true,true,true,true],"Old seed did not migrate in memory with original modules.")
		_need(previous == '{"seed":231,"version":1}',"Legacy bytes changed on load.")
		_need(city.preview_decor("quiet-plaza") and _props(city) == [false,false,true,true],"Old profile prop preview failed.")
		_need(FileAccess.get_file_as_string(save) == previous,"Preview migrated old bytes without save.")
		_need(city.save_layout() and city.decode_layout(FileAccess.get_file_as_string(save)) == {"seed":231,"decor":"quiet-plaza"},"Explicit old profile migration failed.")
		_finish()
		return
	if args.has("migrated"):
		_need(city.seed == 231 and city.decor == "quiet-plaza" and _props(city) == [false,false,true,true],"Migrated layout did not survive restart.")
		_finish()
		return
	if args.has("reopen"):
		_need(city.seed == 231 and city.saved_seed == 231 and city.state_message.contains("loaded"),"Saved cosmetic seed did not survive restart.")
		for i in city.generated_blocks.size():
			_need(city.generated_blocks[i].position.y == float(6+(231*17+i*7+3)%8)*0.5,"Generated geometry did not survive restart.")
		_need(city.decor == "minimal" and city.saved_decor == "minimal" and _props(city) == [false,false,false,false],"Saved modular layout did not survive restart.")
		var restored := _tints(city)
		city.preview_layout(232)
		_need(_tints(city) != restored,"Seed does not change the facade palette.")
		city.preview_layout(231)
		_need(_tints(city) == restored,"Same seed does not reproduce the palette.")
		_need(FileAccess.get_file_as_string(scene.NOTE) == "City continuity fixture.","Notebook changed after restart.")
		_finish()
		return
	if args.has("malformed") or args.has("refused"):
		_need(city.seed == city.DEFAULT_SEED and not city.save_layout(),"Unsafe layout should be preserved and refused.")
		if args.has("malformed"): _need(FileAccess.get_file_as_string(save) == "{invalid","Malformed layout was overwritten.")
		_finish()
		return
	_need(not FileAccess.file_exists(save),"Opening scenes wrote layout data without explicit save.")
	_need(city.seed == city.DEFAULT_SEED,"Default seed differs.")
	# Do not overwrite a newly appearing same-seed file or a pending file.
	var inserted := FileAccess.open(save,FileAccess.WRITE)
	inserted.store_string(JSON.stringify({"version":1,"seed":city.DEFAULT_SEED}))
	inserted.close()
	_need(not city.save_layout(),"Newly appeared same-seed state was not refused.")
	DirAccess.remove_absolute(save)
	var pending_path := save + ".tmp"
	inserted = FileAccess.open(pending_path,FileAccess.WRITE)
	inserted.store_string("existing pending fixture")
	inserted.close()
	_need(not city.save_layout() and FileAccess.get_file_as_string(pending_path) == "existing pending fixture","Pending layout file was overwritten.")
	DirAccess.remove_absolute(pending_path)
	_need(city.decode_seed('{"version":1,"seed":4,"seed":5}') == -1 and city.decode_seed('{"version":1,"seed":1.4}') == -1 and city.decode_seed('{"version":1,"seed":10000}') == -1 and city.decode_seed('{"version":1,"seed":4,"task":"run"}') == -1,"Invalid spatial state accepted.")
	var registry: Dictionary = city.registry.duplicate(true)
	registry.buildings[0].service = "shell"
	_need(city.decode_registry(JSON.stringify(registry)).is_empty(),"Arbitrary operational service accepted.")
	# A shape-valid permutation of the four exact service coordinates is not canonical.
	registry = city.registry.duplicate(true)
	var old_x = registry.buildings[0].x
	var old_z = registry.buildings[0].z
	registry.buildings[0].x = registry.buildings[1].x
	registry.buildings[0].z = registry.buildings[1].z
	registry.buildings[1].x = old_x
	registry.buildings[1].z = old_z
	_need(city.decode_registry(JSON.stringify(registry)).is_empty(),"Tampered canonical kiosk coordinates accepted.")
	_need(city.decode_registry(FileAccess.get_file_as_string(city.REGISTRY)) == city.registry,"Canonical registry pin refused reviewed bytes.")
	_key(KEY_ENTER)
	scene.note.text = "City continuity fixture."
	_key(KEY_TAB)
	_key(KEY_ENTER)
	scene.note.text += " Unsaved draft."
	_key(KEY_ESCAPE)
	_key(KEY_TAB)
	_key(KEY_TAB)
	_key(KEY_ENTER)
	# Keep all previous directory shortcuts in the same keyboard order.
	for label in ["Visit Central Atrium","Return to Archive 01","Open notebook here","Open traveler card here","Inspect CORE report","Visit Crew Quarters"]:
		_need(root.gui_get_focus_owner().text == label,"Existing keyboard shortcut order changed: "+label)
		if label != "Visit Crew Quarters": _key(KEY_TAB)
	_key(KEY_ENTER)
	_need(scene.active_room == "quarters","Crew shortcut failed.")
	# Walk out through the new physical entrance behind Crew Quarters.
	await _walk(scene,Vector3.BACK,120)
	_need(scene.active_room == "city" and scene.walker.position.z > 47.5,"Crew-to-city passage blocked.")
	await _walk(scene,Vector3.FORWARD,120)
	_need(scene.active_room == "quarters" and scene.walker.position.z < 47,"Physical return passage blocked.")
	# Use the newly appended fast travel action without shifting old stops.
	_key(KEY_ENTER)
	for i in 9: _key(KEY_TAB)
	_need(root.gui_get_focus_owner().text == "Visit City Central","City shortcut missing or inaccessible.")
	_key(KEY_ENTER)
	_need(scene.active_room == "city" and scene.walker.position.is_equal_approx(city.START),"City arrival failed.")
	# Solid far boundary and floor still stop the walker away from the new passage.
	scene.walker.position.x = 4.5
	await _walk(scene,Vector3.BACK,220)
	_need(scene.walker.position.z < 86.9 and scene.walker.position.z > 85.8,"Walker did not meet city boundary collision.")
	_need(abs(scene.walker.position.y-0.9) < 0.01,"City route fell through floor.")
	# Walk through the actual opening into the bounded generated neighborhood, then return.
	scene.walker.position = Vector3(0,0.9,86)
	await _walk(scene,Vector3.BACK,480)
	_need(scene.active_room == "courtyard" and scene.walker.position.z > 109,"Physical courtyard passage blocked.")
	_need(not scene.city_overview.available() and city.interact_at(scene.walker.position).is_empty(),"Courtyard implied authority or Central overhead coverage.")
	await _walk(scene,Vector3.BACK,400)
	_need(scene.walker.position.z > 126 and scene.walker.position.z < 128,"Courtyard outer wall failed.")
	await _walk(scene,Vector3.FORWARD,850)
	_need(scene.active_room == "city" and scene.walker.position.z < 87,"Physical return passage blocked.")
	var generation := _generated(city)
	_need(generation.size() == 4 and city.preview_layout(43) and _generated(city) != generation,"Seed did not vary actual generated geometry.")
	_need(city.preview_layout(city.DEFAULT_SEED) and _generated(city) == generation,"Generation not reproducible.")
	# Accessible map route and return, with no persisted writes.
	scene._open_city_map()
	for i in 6: _key(KEY_TAB)
	_need(root.gui_get_focus_owner().text == "Courtyard (exploration)","Courtyard shortcut missing from keyboard order.")
	_key(KEY_ENTER)
	_need(scene.active_room == "courtyard" and scene.walker.position == city.COURTYARD_START,"Courtyard shortcut failed.")
	scene._open_city_map()
	_need(not scene.city_map.visitor_in_city and scene.city_map_text.text.contains("outside city map"),"Courtyard incorrectly plotted on Central map.")
	for i in 4: _key(KEY_TAB)
	_key(KEY_ENTER)
	_need(scene.active_room == "city" and scene.walker.position == city.START,"Return shortcut failed.")
	# Verify physical kiosk input routes to actual tools, not new placeholder panels.
	for service in city.ROUTES:
		scene.walker.position = city.kiosks[service] + Vector3(0,0.9,1.1)
		await physics_frame
		scene._update_room()
		_key(KEY_F)
		match service:
			"archive":
				_need(scene.panel.visible and scene.note.text == "City continuity fixture. Unsaved draft.","City Archive kiosk lost the actual draft.")
			"core":
				_need(scene.snapshot_panel.visible and scene.observer_request == null,"City CORE kiosk started a request automatically.")
			"crew":
				_need(scene.roster_panel.visible and scene.roster.is_empty(),"City Crew kiosk invented presence.")
			"update":
				_need(scene.update_panel.visible and not scene.update_checker.waiting,"City update kiosk initiated a request without consent.")
		_key(KEY_ESCAPE)
		if scene.directory_panel.visible: _key(KEY_ESCAPE)
	_need(FileAccess.get_file_as_string(scene.NOTE) == "City continuity fixture.","City tools rewrote the saved notebook.")
	_need(not FileAccess.file_exists(scene.Traveler.CARD),"City tools created a traveler card.")
	_need(not FileAccess.file_exists(save),"City visit or kiosk wrote layout.")
	# Actual directory panel then explicit preview/save controls.
	scene._open_directory()
	for i in 10: _key(KEY_TAB)
	await process_frame
	_need(scene.directory_panel.get_global_rect().end.y <= root.get_visible_rect().end.y,"Longer directory extends beyond viewport: %s vs %s" % [scene.directory_panel.get_global_rect(),root.get_visible_rect()])
	_need(root.gui_get_focus_owner().text == "City district directory and layout","City layout directory missing.")
	_key(KEY_ENTER)
	await process_frame
	_need(scene.city_panel.visible and scene.city_seed.has_focus(),"Layout editor was not keyboard accessible.")
	_need(scene.city_panel.get_global_rect().end.y <= root.get_visible_rect().end.y,"City layout editor extends beyond viewport.")
	var first := _tints(city)
	_type_city_seed(scene,"231")
	var second := _tints(city)
	_need(first != second and city.seed == 231 and not FileAccess.file_exists(save),"Seed preview did not stay session-only.")
	_type_city_seed(scene,str(city.DEFAULT_SEED))
	_need(_tints(city) == first,"Same seed did not reproduce the facade palette.")
	scene.city_seed.grab_focus()
	for boundary in ["0","9999"]:
		# Repeated direct Enter must leave focused field editable, no re-grab.
		_enter_city_seed_text(scene,boundary)
		_key(KEY_ENTER)
		_need(scene.city_seed.has_focus(),"Repeated Enter lost seed focus.")
		_need(city.seed == boundary.to_int() and not FileAccess.file_exists(save),"Valid seed boundary refused or persisted: "+boundary)
	_type_city_seed(scene,"231")
	_need(_tints(city) == second,"Typed seed did not reproduce the previous facade palette.")
	_type_city_seed(scene,"232",false)
	for i in 3: _key(KEY_TAB)
	_need(scene.city_save.has_focus(),"Save not reachable from unpreviewed seed.")
	_key(KEY_ENTER)
	_need(scene.city_status.text.contains("Save refused") and city.seed == 231 and not FileAccess.file_exists(save),"Unpreviewed valid seed saved stale preview.")
	for invalid in ["","-1","10000","99999999","12x","1.2","1+2"," 231"]:
		_type_city_seed(scene,invalid)
		_need(scene.city_status.text.contains("Invalid seed") and city.seed == 231 and _tints(city) == second,"Invalid seed changed preview: "+invalid)
		for i in 3: _key(KEY_TAB)
		_key(KEY_ENTER)
		_need(scene.city_status.text.contains("Save refused") and not FileAccess.file_exists(save),"Invalid typed seed persisted stale layout.")
	_type_city_seed(scene,"231")
	# Actual compact layout remains focusable after long invalid/refusal status.
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size = size
		await process_frame
		await process_frame
		_need(root.get_visible_rect().encloses(scene.city_panel.get_global_rect()),"Layout panel clipped at "+str(size))
		_need(root.get_visible_rect().encloses(scene.city_seed.get_global_rect()) and root.get_visible_rect().encloses(scene.city_save.get_global_rect()),"Layout seed or save clipped at "+str(size))
	root.size = Vector2i(960,600)
	_key(KEY_TAB)
	_need(scene.city_decor.has_focus(),"Decor choice not reachable.")
	# A selection is not a preview; explicit keyboard activation applies.
	scene.city_decor.select(3)
	_need(_props(city) == [true,true,true,true],"Selection changed geometry without preview.")
	_key(KEY_TAB)
	_need(scene.city_decor_preview.has_focus(),"Preview props not keyboard reachable.")
	_key(KEY_ENTER)
	_need(city.decor == "minimal" and _props(city) == [false,false,false,false] and not FileAccess.file_exists(save),"Decor preview did not change actual modules or wrote disk.")
	_need(city.preview_decor("quiet-plaza") and _props(city) == [false,false,true,true],"Quiet plaza variant wrong.")
	_need(city.preview_decor("open-skyline") and _props(city) == [true,true,false,false],"Open skyline variant wrong.")
	_need(city.preview_decor("original") and _props(city) == [true,true,true,true],"Original prop restore failed.")
	_need(not city.preview_decor("../../asset") and city.decor == "original","Unknown decoration or path accepted.")
	city.preview_decor("minimal")
	_key(KEY_TAB)
	_need(scene.city_save.has_focus(),"Save layout control not reachable.")
	_key(KEY_ENTER)
	_need(city.decode_layout(FileAccess.get_file_as_string(save)) == {"seed":231,"decor":"minimal"} and FileAccess.get_file_as_string(save).contains('"version":2'),"Explicit v2 layout save was not persisted.")
	await process_frame
	_need(scene.city_panel.get_global_rect().end.y <= root.size.y and scene.city_panel.get_global_rect().end.x <= root.size.x and scene.city_save.get_global_rect().end.y <= root.size.y,"Layout controls clipped after preview/save.")
	# Fixed registry and collision routes remain identical with minimal props.
	for service in city.ROUTES:
		var approach: Vector3 = city.kiosks[service] + Vector3(0,0.9,1.1)
		_need(city.interact_at(approach) == service and not scene.walker.test_move(Transform3D(Basis.IDENTITY,approach),Vector3.ZERO,null,0.001,true),"Decor change blocked a functional approach.")
	# A conflicting valid file or deletion must not be silently rewritten.
	var original := FileAccess.get_file_as_string(save)
	var conflict := FileAccess.open(save,FileAccess.WRITE)
	conflict.store_string(JSON.stringify({"version":2,"seed":231,"decor":"original"}))
	conflict.close()
	scene.city_save.grab_focus()
	_key(KEY_ENTER)
	_need(scene.city_status.text.contains("Save refused") and city.decode_layout(FileAccess.get_file_as_string(save)) == {"seed":231,"decor":"original"},"Same-seed different decoration was overwritten by UI.")
	conflict = FileAccess.open(save,FileAccess.WRITE)
	conflict.store_string(JSON.stringify({"version":1,"seed":232}))
	conflict.close()
	_need(not city.save_layout() and city.decode_seed(FileAccess.get_file_as_string(save)) == 232,"Stale valid layout overwritten.")
	DirAccess.remove_absolute(save)
	_need(not city.save_layout() and not FileAccess.file_exists(save),"Deleted layout was silently recreated.")
	conflict = FileAccess.open(save,FileAccess.WRITE)
	conflict.store_string(original)
	conflict.close()
	_key(KEY_ESCAPE)
	_need(scene.directory_panel.visible and scene.city_entry.has_focus(),"Escape did not return to directory.")
	_key(KEY_ESCAPE)
	_need(not scene.directory_panel.visible and scene.directory_button.has_focus(),"Directory did not close.")
	_key(KEY_ENTER)
	_key(KEY_TAB)
	_key(KEY_ENTER)
	_need(scene.active_room == "archive" and scene.walker.position.is_equal_approx(scene.ARCHIVE_START),"Return to Archive failed.")
	_need(FileAccess.get_file_as_string(scene.NOTE) == "City continuity fixture.","Saved notebook changed.")
	_finish()

func _finish() -> void:
	for failure: String in failures: printerr(failure)
	if failures.is_empty(): print("GODOT_3D_CITY_OK")
	quit(0 if failures.is_empty() else 1)
