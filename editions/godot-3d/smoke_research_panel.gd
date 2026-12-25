extends SceneTree
const ResearchPanel = preload("res://research_panel.gd")

func _initialize() -> void:
	call_deferred("_run")

func _key(code: Key) -> void:
	var event := InputEventKey.new()
	event.keycode = code
	event.pressed = true
	Input.parse_input_event(event)
	await process_frame
	event.pressed = false
	Input.parse_input_event(event)
	await process_frame

func _tap(code: Key, shifted := false, control := false, character := 0) -> void:
	for pressed in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.physical_keycode = code
		event.shift_pressed = shifted
		event.ctrl_pressed = control
		event.unicode = character
		event.pressed = pressed
		root.push_input(event,true)

func _run() -> void:
	var host := Control.new()
	host.size = Vector2(960, 600)
	root.add_child(host)
	var panel := ResearchPanel.new()
	host.add_child(panel)
	panel.open()
	await process_frame
	var opened_with_focus := panel._source.has_focus()
	panel._source.text = "abc"
	var review_button := panel._query.get_parent().get_child(1) as Button
	review_button.pressed.emit()
	var checks := [
		panel.is_open() and opened_with_focus and review_button.has_focus(),
		panel.size == host.size,
		panel._results.text.contains("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"),
		ResearchPanel.review("a\r\nKey [7]\r\nkey 7", "[7]").get("matches") == [{"line":2,"excerpt":"Key [7]"}],
		ResearchPanel.review("zero\nKEY\nkey", "KeY").get("matches", []).size() == 2,
		ResearchPanel.review("x\n".repeat(30), "x").get("more", false),
		not ResearchPanel.review("é".repeat(16385)).get("ok", true),
		not ResearchPanel.review("source", "x\ny").get("ok", true),
		not ResearchPanel.review("source", " ".repeat(241)).get("ok", true),
		not ResearchPanel.review("source", "x" + String.chr(8238)).get("ok", true),
		not ResearchPanel.review("source" + String.chr(129)).get("ok", true),
		not ResearchPanel.review("source\rhidden").get("ok", true),
		not ResearchPanel.review("source" + String.chr(8232)).get("ok", true),
		not ResearchPanel.review("source", String.chr(8207)).get("ok", true),
		not ResearchPanel.review("source" + String.chr(1564)).get("ok", true),
		not ResearchPanel.review("source", String.chr(1564)).get("ok", true),
		not ResearchPanel.review("source" + String.chr(8301)).get("ok", true),
		not ResearchPanel.review("source", String.chr(8303)).get("ok", true),
		not ResearchPanel.review("source" + String.chr(65533)).get("ok", true),
		ResearchPanel.review("x\nx y", "x ").get("matches", []).size() == 1
	]
	panel._source.grab_focus()
	await _key(KEY_TAB)
	checks.append(panel._query.has_focus())
	panel._query.text = "abc"
	await _key(KEY_ENTER)
	checks.append(panel._results.text.contains("Line 1: abc") and review_button.has_focus())
	# Actual same-frame batch: back from review through query to source,
	# type after focus, tab to old result and select all before text_changed.
	_tap(KEY_TAB,true)
	checks.append(panel._query.has_focus() and panel._results.text.is_empty())
	_tap(KEY_TAB,true)
	checks.append(panel._source.has_focus())
	_tap(KEY_X,false,false,120)
	_tap(KEY_TAB)
	_tap(KEY_TAB)
	_tap(KEY_TAB)
	_tap(KEY_A,false,true)
	checks.append(panel._results.has_focus() and panel._source.text.contains("x") and panel._results.text.is_empty() and panel._results.get_selected_text().is_empty() and not panel._results.has_undo())
	await process_frame
	# Restore and explicitly review, then edit the independent query before
	# a deferred source notification or screen-reader selection could run.
	panel._source.grab_focus()
	panel._source.text = "abc"
	await process_frame
	panel._query.grab_focus()
	panel._query.text = "abc"
	await process_frame
	_tap(KEY_ENTER)
	checks.append(review_button.has_focus() and panel._results.text.contains("Line 1: abc"))
	_tap(KEY_TAB,true)
	checks.append(panel._query.has_focus() and panel._results.text.is_empty())
	_tap(KEY_Y,false,false,121)
	_tap(KEY_TAB)
	_tap(KEY_TAB)
	_tap(KEY_A,false,true)
	checks.append(panel._results.has_focus() and panel._query.text.contains("y") and panel._results.text.is_empty() and panel._results.get_selected_text().is_empty() and not panel._results.has_undo())
	host.size = Vector2(600, 960)
	await process_frame
	checks.append(panel.size == host.size and panel.get_combined_minimum_size().x <= 600)
	var dismissed: Array[bool] = []
	panel.close_requested.connect(func() -> void: dismissed.append(true))
	var close_button := panel.get_child(0).get_child(0).get_child(0).get_child(2) as Button
	close_button.pressed.emit()
	checks.append(dismissed.size() == 1)
	panel.open()
	checks.append(panel._source.text.is_empty() and panel._query.text.is_empty() and panel._results.text.is_empty())
	checks.append(not panel._source.has_undo() and not panel._query.has_undo() and not panel._results.has_undo())
	panel.close()
	if checks.has(false):
		push_error("Research panel check failed: " + str(checks))
		quit(1)
		return
	print("City research panel checks passed")
	quit()
