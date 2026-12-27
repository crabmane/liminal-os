extends SceneTree
## Cross-edition parser and actual Archive/Atrium directory and input route.
const Calculator = preload("res://calculator.gd")
var errors := PackedStringArray()

func _initialize() -> void:
	_run.call_deferred()

func need(ok: bool, message: String) -> void:
	if not ok: errors.append(message)

func key(code: Key, character: int = 0, shift := false, modifier: Key = KEY_NONE) -> void:
	for down: bool in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.physical_keycode = code
		event.unicode = character
		event.shift_pressed = shift or modifier == KEY_SHIFT
		event.alt_pressed = modifier == KEY_ALT
		event.ctrl_pressed = modifier == KEY_CTRL
		event.meta_pressed = modifier == KEY_META
		event.pressed = down
		root.push_input(event,true)

func _reach(target: Control) -> bool:
	for i: int in 80:
		if root.gui_get_focus_owner() == target: return true
		key(KEY_TAB)
	return false

func _compact(control: Control) -> bool:
	var rect := control.get_global_rect()
	var viewport := root.get_visible_rect()
	return rect.position.x >= 0 and rect.position.y >= 0 and rect.end.x <= viewport.end.x and rect.end.y <= viewport.end.y

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() != 2 or args[0] != "--calculator-fixtures":
		quit(2)
		return
	var fixtures: Variant = JSON.parse_string(FileAccess.get_file_as_string(args[1]))
	if not fixtures is Array or fixtures.is_empty():
		quit(2)
		return
	var results := []
	for expected: Dictionary in fixtures:
		var actual := Calculator.calculate(expected.input)
		if actual.ok != expected.ok or (not actual.ok and actual.error != expected.error):
			printerr("Calculator oracle mismatch case ",results.size(),": ",actual," expected ",expected)
			quit(1)
			return
		results.append(actual)
	print("CALCULATOR_ORACLE:",JSON.stringify(results,"",true,true))
	root.size = Vector2i(960,600)
	var scene := (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	await physics_frame
	var initial: Vector3 = scene.walker.position
	var panel: Control = scene.calculator_panel
	need(scene.archive_button.has_focus() and not panel.is_open(),"Old Archive startup/focus changed.")
	# Conventional directory from the initial Archive, no trip.
	need(_reach(scene.directory_button),"Mall directory not keyboard reachable.")
	key(KEY_ENTER)
	await process_frame
	need(scene.directory_panel.visible and _compact(scene.directory_panel),"Directory not visible/bounded.")
	need(_reach(scene.calculator_entry),"Calculator directory entry unreachable.")
	key(KEY_ENTER)
	await process_frame
	need(panel.is_open() and panel.source.has_focus() and panel.source.accessibility_name=="Arithmetic expression","Calculator not open/focused.")
	need(scene.walker.position==initial and scene.active_room=="archive" and not scene.main_hud.visible,"Opening Calculator moved visitor or left controls visible.")
	need(_compact(panel) and _compact(panel.source) and _compact(panel.close_button),"Landscape Calculator overflows.")
	var field: LineEdit = panel.source
	var output: Label = panel.result
	var old_run: Button = panel.calculate_button
	var old_back: Button = panel.close_button
	for code: Key in [KEY_2,KEY_PLUS,KEY_3]: key(code,43 if code==KEY_PLUS else int(code))
	need(field.text=="2+3","Actual text keys did not type expression.")
	key(KEY_ENTER)
	need(output.text.begins_with("Result: ") and float(output.text.substr(8))==5,"Enter did not calculate.")
	await process_frame
	need(output.text.begins_with("Result: ") and float(output.text.substr(8))==5,"Deferred text signal erased fresh committed answer.")
	key(KEY_4,52)
	await process_frame
	need(output.text=="No calculation yet.","Edit did not invalidate answer.")
	field.text="1/0"
	key(KEY_ENTER)
	need(output.text=="Error: Cannot divide by zero.","Division by zero misreported.")
	need(_reach(panel.clear_button),"Clear not reachable by keyboard.")
	key(KEY_ENTER)
	need(field.text=="" and output.text=="No calculation yet." and field.has_focus(),"Clear failed or focus not returned.")
	field.text="(2+3)*4"
	need(_reach(panel.calculate_button),"Calculate not reachable.")
	key(KEY_ENTER)
	need(float(output.text.substr(8))==20,"Calculate action failed.")
	field.text="1"+" ".repeat(300)
	key(KEY_ENTER)
	need(output.text=="Error: Use at most 256 characters.","Overlong expression truncated into an answer.")
	field.text="91+1"
	key(KEY_ENTER)
	need(float(output.text.substr(8))==92,"Second Calculate failed.")
	key(KEY_ESCAPE)
	need(scene.directory_panel.visible and scene.calculator_entry.has_focus() and not panel.is_open(),"Escape did not restore directory exact focus.")
	need(field.text=="" and output.text=="No calculation yet.","Closed field or output not scrubbed.")
	key(KEY_ENTER)
	need(panel.is_open() and panel.source.text=="" and panel.result.text=="No calculation yet.","Reopen retained history or expression.")
	old_run.pressed.emit()
	old_back.pressed.emit()
	field.text_submitted.emit("91+1")
	need(panel.is_open() and panel.source.text=="" and panel.result.text=="No calculation yet.","Detached callbacks affected reopened calculator.")
	root.size=Vector2i(600,960)
	await process_frame
	need(_compact(panel) and _compact(panel.source) and _compact(panel.close_button),"Portrait Calculator overflows.")
	need(_reach(panel.sum_entry),"Exact SUM scratchpad not keyboard reachable.")
	key(KEY_ENTER)
	await process_frame
	var scratch:Control=panel.sum_panel
	need(scratch!=null and scratch.source.has_focus() and scratch.result.text==scratch.EMPTY,"Decimal SUM not open/focused.")
	need(_compact(panel) and _compact(scratch.source) and _compact(scratch.back_button),"Compact SUM panel overflows.")
	for code:Key in [KEY_0,KEY_PERIOD,KEY_1,KEY_ENTER,KEY_0,KEY_PERIOD,KEY_2]:
		key(code,0 if code==KEY_ENTER else int(code))
	need(scratch.source.text=="0.1\n0.2","Actual keyboard did not enter selected values.")
	key(KEY_BACKSPACE)
	need(scratch.source.text=="0.1\n0.","Backspace did not edit authoritative draft.")
	key(KEY_2,50)
	key(KEY_TAB)
	need(scratch.sum_button.has_focus(),"SUM not keyboard reachable.")
	key(KEY_ENTER)
	need(scratch.result.text=="SUM: 0.3","Exact decimal total incorrect.")
	await process_frame
	need(scratch.result.text=="SUM: 0.3","Deferred edit erased total.")
	scratch.source.reset()
	for ch:String in "1\n".repeat(30)+"1": scratch.source.push_character(ch)
	scratch.sum_button.pressed.emit()
	need(scratch.result.text=="Error: Use at most 30 values.","31st value accepted.")
	scratch.source.reset()
	scratch.source.text="1\r2"
	scratch.sum_button.pressed.emit()
	need(scratch.result.text.contains("Input refused") and scratch.source.text.is_empty(),"Lone CR normalized into a calculated value.")
	scratch.clear_button.pressed.emit()
	scratch.source.insert_text_at_caret("1\r2")
	scratch.sum_button.pressed.emit()
	need(scratch.result.text.contains("Input refused") and scratch.source.text.is_empty(),"Programmatic caret insertion bypassed authoritative draft.")
	scratch.clear_button.pressed.emit()
	scratch.source.text="1\r\n2"
	scratch.sum_button.pressed.emit()
	need(scratch.result.text.contains("Input refused") and scratch.source.text.is_empty(),"Programmatic CRLF bypassed authoritative draft.")
	scratch.clear_button.pressed.emit()
	key(KEY_1,49)
	key(KEY_A,13)
	key(KEY_2,50)
	scratch.sum_button.pressed.emit()
	need(scratch.result.text.contains("Input refused") and scratch.source.text.is_empty(),"Raw CR key joined values.")
	scratch.clear_button.pressed.emit()
	key(KEY_V,0,false,KEY_CTRL)
	need(scratch.result.text.contains("Input refused"),"Ctrl+V not refused.")
	scratch.clear_button.pressed.emit()
	key(KEY_INSERT,0,true)
	need(scratch.result.text.contains("Input refused"),"Shift+Insert not refused.")
	scratch.clear_button.pressed.emit()
	scratch.source._handle_unicode_input(49,0)
	need(scratch.result.text.contains("Input refused"),"Alternate Unicode insertion not refused.")
	scratch.clear_button.pressed.emit()
	scratch.source._drop_data(Vector2.ZERO,"1\r2")
	need(scratch.result.text.contains("Input refused"),"Drop callback not refused.")
	scratch.clear_button.pressed.emit()
	scratch.source.push_character("1")
	scratch.source.paste()
	scratch.sum_button.pressed.emit()
	need(scratch.result.text.contains("Input refused") and scratch.source.text.is_empty(),"Native paste not refused.")
	scratch.clear_button.pressed.emit()
	scratch.source.paste_primary_clipboard()
	need(scratch.result.text.contains("Input refused"),"Primary clipboard not refused.")
	scratch.clear_button.pressed.emit()
	need(not scratch.source._can_drop_data(Vector2.ZERO,"1\r2") and not scratch.source.editable and not scratch.source.context_menu_enabled and not scratch.source.middle_mouse_paste_enabled and not scratch.source.drag_and_drop_selection_enabled,"Unsafe native edit/drop path enabled.")
	scratch.source.push_character("=")
	scratch.sum_button.pressed.emit()
	need(scratch.result.text.contains("Input refused"),"Formula character not refused.")
	scratch.clear_button.pressed.emit()
	for ch:String in "1".repeat(9999): scratch.source.push_character(ch)
	scratch.sum_button.pressed.emit()
	need(scratch.result.text.contains("Input refused") and scratch.source.text.is_empty(),"Oversize typed draft not refused.")
	scratch.clear_button.pressed.emit()
	for ch:String in "-0.000001\n-0.000002": scratch.source.push_character(ch)
	scratch.sum_button.pressed.emit()
	need(scratch.result.text=="SUM: -0.000003","Signed exact total missing.")
	var stale_sum:Button=scratch.sum_button
	var stale_source:TextEdit=scratch.source
	var stale_output:Label=scratch.result
	scratch.back_button.pressed.emit()
	need(panel.sum_panel==null and stale_source.text=="" and not stale_source.has_undo() and stale_output.text==scratch.EMPTY and panel.source.has_focus(),"Back did not scrub and restore calculator.")
	stale_sum.pressed.emit()
	need(stale_output.text==scratch.EMPTY,"Stale sum callback changed result.")
	need(_reach(panel.close_button),"Back not keyboard reachable.")
	key(KEY_ENTER)
	await process_frame
	need(scene.directory_panel.visible and scene.calculator_entry.has_focus() and _compact(scene.directory_panel),"Back did not return compact directory and exact focus.")
	# Existing physical Central Atrium kiosk, actual safe directory travel,
	# then physics movement around the existing basin to the kiosk approach.
	root.size=Vector2i(960,600)
	need(_reach(scene.directory_panel.get_child(2).get_child(0)),"Atrium route unreachable.")
	key(KEY_ENTER)
	need(scene.active_room=="atrium" and not scene.directory_panel.visible,"Atrium travel failed.")
	# Walk the actual collision-safe right-hand aisle around the basin.
	for i: int in 74:
		await physics_frame
		scene._move(Vector3.RIGHT)
	for i: int in 270:
		await physics_frame
		scene._move(Vector3.FORWARD)
	need(scene.walker.position.distance_to(scene.Atrium.DIRECTORY)<2.1,"Walking could not reach the physical directory kiosk.")
	var kiosk_at: Vector3=scene.walker.position
	key(KEY_F)
	need(scene.directory_panel.visible,"Physical Atrium kiosk could not open directory.")
	need(_reach(scene.calculator_entry),"Physical directory lost Calculator.")
	key(KEY_ENTER)
	need(panel.is_open() and panel.source.has_focus() and scene.walker.position==kiosk_at,"Physical route failed or moved visitor.")
	key(KEY_ESCAPE)
	need(scene.directory_panel.visible and scene.calculator_entry.has_focus(),"Physical route Back focus lost.")
	key(KEY_ESCAPE)
	need(scene.directory_button.has_focus() and scene.walker.position==kiosk_at,"Directory Escape moved visitor or lost focus.")
	# Direct console shortcut leaves the original F action intact. This is
	# the same walked approach and existing arithmetic panel, not teleport.
	need(scene.atrium.can_use_calculator(kiosk_at,-scene.walker.global_transform.basis.z),"Walked calculator approach is not recognized.")
	for modifier: Key in [KEY_CTRL,KEY_ALT,KEY_SHIFT,KEY_META]:
		key(KEY_C,0,false,modifier)
		need(not panel.is_open() and scene.walker.position==kiosk_at,"Modified C opened calculator or moved visitor.")
	key(KEY_C)
	await process_frame
	need(panel.is_open() and panel.source.has_focus() and scene.walker.position==kiosk_at,"Direct console calculator failed or moved visitor.")
	panel.source.text="(8+2)/5"
	key(KEY_ENTER)
	need(panel.result.text.begins_with("Result: ") and float(panel.result.text.substr(8))==2,"Direct calculator did not use real parser.")
	need(_reach(panel.sum_entry),"Physical direct calculator lost exact SUM.")
	key(KEY_ENTER)
	await process_frame
	scratch=panel.sum_panel
	need(scratch.source.has_focus() and scratch.source.text=="" and scratch.result.text==scratch.EMPTY and scene.walker.position==kiosk_at,"Physical exact SUM retained draft or moved visitor.")
	for ch:String in "999999999.999999\n".repeat(29)+"999999999.999999": scratch.source.push_character(ch)
	scratch.sum_button.pressed.emit()
	need(scratch.result.text=="SUM: 29999999999.99997","Maximum exact sum incorrect.")
	var physical_draft:TextEdit=scratch.source
	key(KEY_ESCAPE)
	need(physical_draft.text=="" and not physical_draft.has_undo(),"Physical Escape retained draft.")
	need(not panel.is_open() and not scene.directory_panel.visible and scene.directory_button.has_focus(),"Direct Escape did not restore normal focus.")
	key(KEY_C)
	need(panel.is_open() and panel.source.text=="" and panel.result.text=="No calculation yet.","Direct reopen retained results.")
	key(KEY_ESCAPE)
	# C while directory open must not replace the directory.
	key(KEY_F)
	key(KEY_C)
	need(scene.directory_panel.visible and not panel.is_open(),"Calculator shortcut replaced open directory.")
	key(KEY_ESCAPE)
	# Native viewport camera ownership, modal and compact direct route.
	var unrelated_camera:=Camera3D.new()
	scene.add_child(unrelated_camera)
	unrelated_camera.make_current()
	key(KEY_C)
	need(not panel.is_open(),"Foreign camera opened calculator.")
	scene.first_person_camera.make_current()
	unrelated_camera.free()
	root.size=Vector2i(600,960)
	await process_frame
	key(KEY_C)
	await process_frame
	need(panel.is_open() and _compact(panel) and _compact(panel.source) and _compact(panel.close_button),"Direct portrait calculator unavailable or overflowing.")
	key(KEY_ESCAPE)
	root.size=Vector2i(960,600)
	# A visitor facing away, or in the wrong position, cannot use the console.
	var original_heading: Vector3=scene.walker.rotation
	scene.walker.rotation.y += PI
	key(KEY_C)
	need(not panel.is_open(),"Calculator opened facing away.")
	scene.walker.rotation=original_heading
	need(not scene.atrium.can_use_calculator(scene.Atrium.DIRECTORY+Vector3(0,.9,-1),Vector3.FORWARD),"Rear approach accepted.")
	need(not scene.atrium.can_use_calculator(scene.Atrium.DIRECTORY+Vector3(0,.9,3),Vector3.FORWARD),"Distant approach accepted.")
	# Hidden directory button cannot open a new panel from a stale signal.
	scene.calculator_entry.pressed.emit()
	need(not panel.is_open() and scene.main_hud.visible,"Hidden directory entry reopened calculator.")
	# New scene starts with no result, profile fixture checked by wrapper.
	root.remove_child(scene)
	scene.queue_free()
	await process_frame
	var reopened: Node=(load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(reopened)
	await physics_frame
	key(KEY_C)
	need(not reopened.calculator_panel.is_open() and reopened.active_room=="archive","Scene restart or wrong-room shortcut opened calculator.")
	for error: String in errors: printerr(error)
	if errors.is_empty(): print("GODOT_3D_CALCULATOR_OK:",results.size())
	quit(0 if errors.is_empty() else 1)
