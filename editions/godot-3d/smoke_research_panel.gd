extends SceneTree
const ResearchPanel = preload("res://research_panel.gd")
const Screening = preload("res://literature_screening.gd")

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
	checks.append(panel._claim_entry == null and panel._screening_entry == null)
	checks.append(await _screening_checks(host))
	checks.append(await _claim_checks(host))
	if checks.has(false):
		push_error("Research panel check failed: " + str(checks))
		quit(1)
		return
	print("City research panel checks passed")
	quit()

func _claim_checks(host: Control) -> bool:
	var prefix := "claim: inventory-count|2026-12-27|items|"
	var a := "First source\n" + prefix + "125.00"
	var b := prefix + "126.0\nDifferent source"
	var actual := ResearchPanel.compare_claims(a,b)
	var checks := [actual.ok and actual.status=="different" and actual.first.line==2 and actual.second.line==1 and actual.first.value=="125" and actual.second.value=="126" and actual.first.digest==a.sha256_text() and actual.second.digest==b.sha256_text()]
	for values: Array in [["125.00","+125","equal"],["-0.000","+0","equal"],["999999999999999999999999.000000000001","999999999999999999999999.000000000002","different"],["-1.000000000001","-1.000000000002","different"]]:
		checks.append(ResearchPanel.compare_claims(prefix+values[0],prefix+values[1]).get("status") == values[2])
	for source: String in ["claim: other|2026-12-27|items|125","claim: inventory-count|2026-12-28|items|125","claim: inventory-count|2026-12-27|kg|125","claim: Inventory-count|2026-12-27|items|125"]:
		checks.append(ResearchPanel.compare_claims(a,source).get("status")=="not-comparable")
	for invalid: String in ["x",prefix+"1\n"+prefix+"1","  "+prefix+"1","Claim: inventory-count|2026-12-27|items|125",prefix+"1.0.0",prefix+"01",prefix+"1e2",prefix+"1".repeat(25),prefix+"0."+"1".repeat(13),prefix+"1\rhidden",prefix+"1"+String.chr(8203),prefix+"1"+String.chr(8238),prefix+"1\n"+"x".repeat(32768),prefix+"1\nclaim: broken",prefix+"1 "] :
		checks.append(not ResearchPanel.compare_claims(a,invalid).ok)
	var panel := ResearchPanel.new()
	panel.allow_claims=true
	host.add_child(panel)
	panel.open()
	await process_frame
	panel._source.text="Private literal source"
	panel._claim_entry.grab_focus()
	_tap(KEY_ENTER)
	checks.append(panel._claims.visible and not panel._board.visible and panel._claim_a.has_focus())
	panel._claim_a.replace_source(a)
	_tap(KEY_TAB)
	checks.append(panel._claim_b.has_focus())
	panel._claim_b.replace_source(b)
	_tap(KEY_TAB)
	_tap(KEY_ENTER)
	checks.append(panel._claim_result.text.contains("Conflicting supplied claims") and panel._claim_result.text.contains(a.sha256_text()) and not panel._claim_result.text.contains("First source"))
	await process_frame
	checks.append(panel._claim_result.text.contains("Conflicting supplied claims"))
	# Same-frame edit immediately invalidates the old view and selection.
	_tap(KEY_TAB,true)
	checks.append(panel._claim_b.has_focus() and panel._claim_result.text.is_empty())
	_tap(KEY_X,false,false,120)
	_tap(KEY_TAB)
	_tap(KEY_TAB)
	_tap(KEY_A,false,true)
	checks.append(panel._claim_result.has_focus() and panel._claim_result.text.is_empty() and panel._claim_result.get_selected_text().is_empty())
	await process_frame
	for size: Vector2 in [Vector2(960,600),Vector2(600,960)]:
		host.size=size
		await process_frame
		checks.append(panel.size==host.size and panel.get_combined_minimum_size().x<=size.x and panel.get_combined_minimum_size().y<=size.y)
	# The engine drops a lone CR from ordinary TextEdit insertion; our raw
	# service must refuse before the display, and direct display tampering fails.
	var raw_bad := "claim: stock|today|items|12\r3"
	var claimed := "claim: stock|today|items|123"
	checks.append(not panel._claim_a.replace_source(raw_bad) and not panel._claim_a.intact() and panel._claim_a.text.is_empty())
	panel._claim_b.replace_source(claimed)
	panel._claim_compare.pressed.emit()
	checks.append(panel._claim_result.text.contains("Source refused") and not panel._claim_result.text.contains("Equal"))
	checks.append(panel._claim_a.replace_source("line\r\n"+claimed) and panel._claim_a.text=="line\n"+claimed and panel._claim_a.intact())
	panel._claim_compare.pressed.emit()
	checks.append(panel._claim_result.text.contains("Equal declared values") and panel._claim_result.text.contains(("line\n"+claimed).sha256_text()))
	panel._claim_a.text=raw_bad
	panel._claim_compare.pressed.emit()
	checks.append(panel._claim_result.text.contains("Source refused"))
	for invalid_source: String in [claimed+String.chr(1),claimed+String.chr(8203),"x".repeat(32769)]:
		checks.append(not panel._claim_a.replace_source(invalid_source) and not panel._claim_a.intact())
	panel._claim_a.replace_source(claimed)
	panel._claim_a._paste(0)
	checks.append(not panel._claim_a.intact() and panel._claim_a.text.is_empty())
	panel._claim_a.replace_source(claimed)
	panel._claim_a._paste_primary_clipboard(0)
	checks.append(not panel._claim_a.intact())
	panel._claim_a.replace_source(claimed)
	panel._claim_a._handle_unicode_input(13,0)
	checks.append(not panel._claim_a.intact())
	checks.append(not panel._claim_a.editable and not panel._claim_a.context_menu_enabled and not panel._claim_a.middle_mouse_paste_enabled and not panel._claim_a.drag_and_drop_selection_enabled and not panel._claim_a._can_drop_data(Vector2.ZERO,raw_bad))
	panel._claim_a.replace_source(claimed)
	panel._claim_b.replace_source(claimed)
	panel._claim_compare.pressed.emit()
	checks.append(panel._claim_result.text.contains("Equal declared values"))
	panel.open()
	checks.append(not panel._claims.visible and panel._claim_a.text.is_empty() and panel._claim_b.text.is_empty() and panel._claim_result.text.is_empty())
	panel._claim_entry.pressed.emit()
	checks.append(panel._claim_a.has_focus() and panel._claim_a.text.is_empty())
	panel._claim_back.grab_focus()
	_tap(KEY_ENTER)
	checks.append(panel._board.visible and not panel._claims.visible and panel._source.text=="Private literal source" and panel._claim_a.text.is_empty() and panel._claim_b.text.is_empty() and panel._claim_result.text.is_empty())
	panel._claim_entry.pressed.emit()
	panel._claim_a.replace_source(a)
	panel._claim_b.replace_source(b)
	panel._claim_close.pressed.emit()
	checks.append(not panel.is_open() and panel._source.text.is_empty() and panel._claim_a.text.is_empty() and not panel._claim_a.has_undo() and not panel._claim_b.has_undo() and not panel._claim_result.has_undo())
	panel.open()
	checks.append(panel._board.visible and not panel._claims.visible and panel._source.has_focus())
	panel._claim_compare.pressed.emit()
	checks.append(panel._claim_result.text.is_empty())
	panel.close()
	if checks.has(false): printerr("Claim checks: ",checks)
	return not checks.has(false)

func _screening_checks(host: Control) -> bool:
	var header := "topic: Review design\ninclude: trial\nexclude: withdrawn\n"
	var body := "Methods: Trial\nTrial results"
	var packet := header + "study: A\n" + body + "\nstudy: B\ntrial and WITHDRAWN\nstudy: C\nwithdrawn\nstudy: D\nNo relevant wording\nstudy: E\n" + body
	var actual := Screening.screen_packet(packet)
	var checks := [actual.ok and actual.total==5 and actual.unique==4 and actual.counts=={"included":1,"excluded":1,"ambiguous":1,"no-match":1},
		actual.rows[0].sha256==body.sha256_text() and actual.rows[0].include.count==2 and actual.rows[0].include.citation=={"line":1,"column":1,"excerpt":"Methods: Trial"},
		actual.rows[1].include.count==1 and actual.rows[1].exclude.count==1 and actual.rows[1].status=="ambiguous",
		actual.rows[2].status=="excluded" and actual.rows[3].status=="no-match",
		actual.rows[4].duplicateOf=="A" and actual.rows[4].sha256==actual.rows[0].sha256 and actual.rows[4].status=="included",
		Screening.screen_packet(packet.replace("\n","\r\n"))==actual,
		Screening.render(actual).contains("[A:1:1] | Methods: Trial") and Screening.render(actual).contains("[E] included · duplicate of [A]") and Screening.render(actual).contains("5 supplied / 4 unique normalized bodies")]
	var optional := Screening.screen_packet("topic: trial\ninclude: trial\nexclude: \nstudy: A\nTRIAL\nstudy: B\nUnrelated")
	checks.append(optional.ok and optional.counts.included==1 and optional.counts["no-match"]==1 and optional.rows[0].exclude.count==0)
	var long_line := "a".repeat(100)+"TRIAL"+"b".repeat(100)
	var excerpt := Screening.screen_packet(header+"study: A\n"+long_line+"\nstudy: B\nother")
	checks.append(excerpt.rows[0].include.citation=={"line":1,"column":61,"excerpt":"a".repeat(40)+"TRIAL"+"b".repeat(40)})
	var exact := header+"study: A\né\nstudy: B\n"
	exact += "x".repeat(32768-exact.to_utf8_buffer().size())
	checks.append(Screening.screen_packet(exact).ok and not Screening.screen_packet(exact+"x").ok)
	var six := header
	for i: int in range(6): six += ("\n" if i else "")+"study: S"+str(i)+"\ntext"+str(i)
	checks.append(Screening.screen_packet(six).ok and not Screening.screen_packet(six+"\nstudy: S6\ntext6").ok)
	for invalid: String in ["",header+"study: A\ntext",header+"study: A\ntext\nstudy: a\nother",header+"study: A\n\nstudy: B\ntext",header+"study: A\ntext\nstudy: B\n",header+"before\nstudy: A\ntext\nstudy: B\ntext",header+"study: A\ntext\nstudy: bad id\nother",packet.replace("exclude: withdrawn","exclude: TRIAL"),packet.replace("topic: Review design","topic: "),packet.replace("include: trial","include: "),packet.replace("include: trial","include: "+"é".repeat(121)),packet+"\rhidden",packet+String.chr(8203),packet+String.chr(1),packet+String.chr(8238),packet+String.chr(65533)]:
		checks.append(not Screening.screen_packet(invalid).ok)
	var panel := ResearchPanel.new()
	panel.allow_claims=true
	panel.allow_screening=true
	host.add_child(panel)
	panel.open()
	await process_frame
	panel._source.insert_text_at_caret("Private previous text")
	panel._screening_entry.grab_focus()
	_tap(KEY_ENTER)
	var tool: Screening = panel._screening
	checks.append(tool.is_visible_in_tree() and not panel._board.visible and tool.source.has_focus() and panel._source.text.is_empty() and not panel._source.has_undo())
	tool.source.replace_source(packet)
	_tap(KEY_TAB)
	checks.append(tool.paste.has_focus())
	_tap(KEY_TAB)
	_tap(KEY_ENTER)
	checks.append(tool.screen.has_focus() and tool.result.text==Screening.render(actual))
	await process_frame
	checks.append(tool.result.text==Screening.render(actual))
	for size: Vector2 in [Vector2(960,600),Vector2(600,960)]:
		host.size=size
		await process_frame
		await process_frame
		for control: Control in [tool.source,tool.paste,tool.screen,tool.result,tool.clear_button,tool.back,tool.dismiss]:
			checks.append(host.get_global_rect().encloses(control.get_global_rect()))
	# Actual same-frame focus/typing clears old results before copying.
	_tap(KEY_TAB,true)
	_tap(KEY_TAB,true)
	checks.append(tool.source.has_focus() and tool.result.text.is_empty())
	_tap(KEY_X,false,false,120)
	_tap(KEY_TAB)
	_tap(KEY_TAB)
	_tap(KEY_TAB)
	_tap(KEY_A,false,true)
	checks.append(tool.result.has_focus() and tool.result.text.is_empty() and tool.result.get_selected_text().is_empty() and not tool.result.has_undo())
	tool.source.replace_source(packet)
	tool.screen.pressed.emit()
	checks.append(tool.result.text==Screening.render(actual))
	tool.source.text=packet+"tampered"
	tool.screen.pressed.emit()
	checks.append(tool.result.text.contains("Packet refused") and not tool.result.text.contains("Coverage:"))
	tool.source.replace_source(packet)
	tool.screen.pressed.emit()
	tool.back.pressed.emit()
	checks.append(panel._board.visible and not tool.visible and tool.source.draft().is_empty() and tool.source.text.is_empty() and tool.result.text.is_empty() and not tool.source.has_undo() and not tool.result.has_undo() and panel._screening_entry.has_focus())
	tool.screen.pressed.emit()
	tool.paste.pressed.emit()
	checks.append(tool.result.text.is_empty() and tool.source.draft().is_empty())
	panel._screening_entry.pressed.emit()
	checks.append(tool.source.has_focus() and tool.source.text.is_empty())
	tool.source.replace_source(packet)
	tool.screen.pressed.emit()
	tool.dismiss.pressed.emit()
	checks.append(not panel.is_open() and tool.source.draft().is_empty() and tool.result.text.is_empty() and not tool.result.has_undo())
	panel.open()
	checks.append(panel._board.visible and not tool.visible and panel._source.has_focus())
	panel._screening_entry.pressed.emit()
	tool.source.replace_source(packet)
	tool.screen.pressed.emit()
	panel.open()
	checks.append(not tool.visible and tool.source.draft().is_empty() and tool.result.text.is_empty())
	panel.close()
	if checks.has(false): printerr("Screening checks: ",checks)
	return not checks.has(false)
