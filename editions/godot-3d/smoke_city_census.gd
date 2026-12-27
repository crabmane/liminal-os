extends SceneTree
const Report = preload("res://civilization_report.gd")
var failures := PackedStringArray()

func _initialize() -> void:
	call_deferred("_test")

func need(ok: bool,message: String) -> void:
	if not ok: failures.append(message)

func key(code: Key) -> void:
	for pressed in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.physical_keycode = code
		event.pressed = pressed
		root.push_input(event,true)

func _select_and_confirm(scene: Node,path: String) -> void:
	scene.census_choose.grab_focus()
	key(KEY_ENTER)
	await process_frame
	if scene.census_chooser == null:
		need(false,"No real file chooser.")
		return
	scene.census_chooser.file_selected.emit(path)
	await process_frame
	need(scene.census_read.has_focus() and not scene.census_read.disabled,"Confirmation not keyboard reachable.")
	need(scene.census_status.text.contains("selected") and not scene.census_status.text.contains("Active employees"),"Data read before explicit confirmation.")
	key(KEY_ENTER)
	await process_frame
	need(scene.census_path.is_empty() and scene.census_read.disabled,"File path retained after read.")

func _test() -> void:
	root.size = Vector2i(960,600)
	var path := OS.get_cmdline_user_args()[0]
	var scene = (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	await physics_frame
	var expected := {"active":1,"former":1,"departments":1,"assigned":1,"unassigned":0,"office":"former"}
	need(Report.read_selected(path) == expected,"Actual CLI report parser mismatch.")
	for forbidden in ["//server/share/report.json","\\\\server\\share\\report.json","\\\\?\\C:\\report.json"]:
		need(Report.read_selected(forbidden).has("error"),"Accepted network/device path.")
	var args := OS.get_cmdline_user_args()
	if args.size()>1 and not args[1].is_empty():
		need(Report.read_selected(args[1]).has("error"),"Accepted linked census.")
	# Physical approach from the existing map, same route as normal player.
	scene._open_directory()
	for i in 11: key(KEY_TAB)
	key(KEY_ENTER)
	await process_frame
	scene.city_map_buttons["central.crew"].grab_focus()
	key(KEY_ENTER)
	need(scene.active_room == "city" and scene.city.interact_at(scene.walker.position)=="crew","Kiosk approach changed.")
	key(KEY_F)
	need(scene.roster_panel.visible and scene.roster_choose.has_focus(),"Existing physical Crew kiosk route changed.")
	await process_frame
	need(scene.roster_panel.get_global_rect().end.y <= root.get_visible_rect().end.y,"Expanded roster extends viewport.")
	for control in scene.roster_actions.get_children():
		need(control.get_global_rect().end.x <= root.get_visible_rect().end.x and control.get_global_rect().end.y <= root.get_visible_rect().end.y,"Roster control extends viewport.")
	var prior_roster: Array = scene.roster.duplicate(true)
	# Old explicitly configured roster focus sequence is unchanged; the
	# census follows the old Close button.
	for control in [scene.roster_next,scene.roster_clear,scene.roster_live,scene.roster_close,scene.census_entry]:
		key(KEY_TAB)
		need(control.has_focus(),"Roster focus sequence changed: expected %s, got %s" % [control.text,root.gui_get_focus_owner().text])
	key(KEY_ENTER)
	need(scene.census_panel.visible and scene.census_choose.has_focus() and scene.census_read.disabled,"Census does not require selection.")
	if not scene.census_panel.visible:
		_finish()
		return
	await _select_and_confirm(scene,path)
	var lines: String = scene.census_status.text
	for label in ["unsigned, not live","Active employees: 1 · Former: 1","Departments: 1","Assigned active: 1 · Unassigned active: 0","Employee office: former","not proof of working agents"]:
		need(lines.contains(label),"Missing actual counts/provenance: "+label)
	need(scene.roster == prior_roster and scene.roster.is_empty(),"Census created identities.")
	need(scene.observer_request == null and scene.crew_live_request == null and not scene.update_checker.waiting,"Census started network.")
	need(scene.roster_panel.get_global_rect().end.y <= root.get_visible_rect().end.y,"Census UI outside viewport.")
	# Choosing again clears prior report; cancel leaves nothing loaded.
	scene.census_choose.grab_focus()
	key(KEY_ENTER)
	await process_frame
	need(not scene.census_status.text.contains("Active employees"),"Stale counts while choosing.")
	if scene.census_chooser == null:
		need(false,"No chooser on second selection.")
		_finish()
		return
	scene.census_chooser.canceled.emit()
	await process_frame
	need(scene.census_path.is_empty() and scene.census_read.disabled,"Cancel retained path.")
	var obj: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(path))
	var bad_path := path.get_base_dir().path_join("bad-census.json")
	for change: Dictionary in [{"extra":"private"},{"edition":"godot"},{"active":true},{"active":-1},{"assigned":2},{"former":0},{"office":"other"},{"departments":0},{"unassigned":0.5},{"active":1000001}]:
		var invalid := obj.duplicate()
		invalid.merge(change,true)
		var f := FileAccess.open(bad_path,FileAccess.WRITE)
		f.store_string(JSON.stringify(invalid))
		f.close()
		need(Report.read_selected(bad_path).has("error"),"Accepted invalid census: "+str(change))
	var missing := obj.duplicate()
	missing.erase("former")
	for content in [JSON.stringify(missing),"{broken","x".repeat(8193),JSON.stringify(obj).insert(1,'"active":1,'),JSON.stringify(obj).insert(JSON.stringify(obj).length()-1,","),JSON.stringify(obj).replace('"active":1','"active":01'),JSON.stringify(obj).replace('"active":1','"active":1.0'),JSON.stringify(obj).replace('"active":1','"active":1e0'),JSON.stringify(obj).insert(1,"/*comment*/"),JSON.stringify(obj).replace('"active"','"\\u0061ctive"')]:
		var f := FileAccess.open(bad_path,FileAccess.WRITE)
		f.store_string(content)
		f.close()
		need(Report.read_selected(bad_path).has("error"),"Accepted invalid, duplicate or oversized census.")
	var bytes_file := FileAccess.open(bad_path,FileAccess.WRITE)
	bytes_file.store_buffer(PackedByteArray([255]))
	bytes_file.close()
	need(Report.read_selected(bad_path).has("error"),"Accepted invalid UTF-8.")
	await _select_and_confirm(scene,bad_path)
	need(not scene.census_status.text.contains("Active employees"),"Invalid report inferred counts.")
	key(KEY_ESCAPE)
	need(scene.roster_panel.visible and not scene.census_panel.visible and scene.census_entry.has_focus(),"Escape did not return to roster.")
	need(scene.census_path.is_empty() and scene.census_status.text.is_empty(),"Return retained report.")
	key(KEY_ESCAPE)
	need(scene.directory_button.has_focus() and not scene.roster_panel.visible,"Escape did not return to world.")
	# Accessible original directory path still opens the same tool.
	key(KEY_ENTER)
	for i in 6: key(KEY_TAB)
	key(KEY_ENTER)
	need(scene.roster_panel.visible and scene.roster_choose.has_focus(),"Old directory path broken.")
	# Test-only largest accepted roster with wide glyphs. No generated
	# identities are presented in the production client.
	var rows: Array = []
	for i in 16:
		rows.append({"id":"00000000-0000-0000-0000-%012x" % i,"name":"W".repeat(64),"profession":"W".repeat(40)})
	var largest := path.get_base_dir().path_join("max-roster-fixture.json")
	var f := FileAccess.open(largest,FileAccess.WRITE)
	f.store_string(JSON.stringify({"format":"liminal-identity/1","edition":"electron","exportedAt":"2026-12-25T00:00:00.000Z","identities":rows}))
	f.close()
	scene._read_roster(largest)
	await process_frame
	need(scene.roster.size() == 16 and scene.roster_list.item_count == 16,"Maximum accepted fixture not imported.")
	for i in 16:
		scene._inspect_roster(i)
		await process_frame
		var bounds: Rect2 = root.get_visible_rect()
		need(bounds.encloses(scene.roster_panel.get_global_rect()),"Largest roster panel exceeds viewport: "+str(scene.roster_panel.get_global_rect()))
		for button in [scene.roster_choose,scene.roster_next,scene.roster_clear,scene.roster_live,scene.roster_close,scene.census_entry]:
			need(bounds.encloses(button.get_global_rect()),"Largest roster inaccessible control: "+button.text)
		need(scene.roster_status.text.contains(rows[i].id),"Scrolled identity not displayed.")
	# Preserve the largest complete identity text, button labels and explicit
	# focus ring in both compact landscape and portrait windows. No font-size
	# or viewport-fit assertion is weakened to make the roster fit.
	for size in [Vector2i(600,960),Vector2i(960,600)]:
		root.size = size
		await process_frame
		await process_frame
		var bounds: Rect2 = root.get_visible_rect()
		need(bounds.encloses(scene.roster_panel.get_global_rect()),"Largest roster panel outside resized viewport: "+str(size))
		need(bounds.encloses(scene.roster_status.get_global_rect()) and bounds.encloses(scene.roster_list.get_global_rect()),"Full roster description/list outside resized viewport: "+str(size))
		need(scene.roster_status.text.contains(rows[15].name) and scene.roster_status.text.contains(rows[15].profession) and scene.roster_status.text.contains(rows[15].id),"Full selected identity text was changed.")
		scene.roster_choose.grab_focus()
		for button in [scene.roster_next,scene.roster_clear,scene.roster_live,scene.roster_close,scene.census_entry,scene.roster_choose]:
			key(KEY_TAB)
			need(bounds.encloses(button.get_global_rect()) and button.has_focus(),"Largest roster resized control inaccessible: "+button.text+" at "+str(size))
	root.size = Vector2i(960,600)
	scene.census_entry.grab_focus()
	key(KEY_ENTER)
	need(scene.census_panel.visible and scene.census_choose.has_focus(),"Maximum roster census inaccessible.")
	key(KEY_ESCAPE)
	need(scene.census_entry.has_focus() and scene.roster.size()==16,"Census return changed roster.")
	need(not FileAccess.file_exists("user://"+scene.city.SAVE) and not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD),"Census wrote profile.")
	_finish()

func _finish() -> void:
	for failure in failures: printerr(failure)
	if failures.is_empty(): print("GODOT_3D_CITY_CENSUS_OK")
	quit(0 if failures.is_empty() else 1)
