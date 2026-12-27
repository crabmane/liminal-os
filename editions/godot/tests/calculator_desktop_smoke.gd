extends SceneTree
const Station = preload("res://Main.tscn")
const Calculator = preload("res://src/calculator.gd")
const CAPTION := "Calculator · local arithmetic"

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() != 2 or args[0] != "--calculator-fixtures":
		quit(2)
		return
	var fixtures: Variant = JSON.parse_string(FileAccess.get_file_as_string(args[1]))
	if not fixtures is Array or fixtures.is_empty():
		quit(2)
		return
	var count := 0
	var results := []
	for expected: Dictionary in fixtures:
		var actual := Calculator.calculate(expected.input)
		if actual.ok != expected.ok or (not actual.ok and actual.error != expected.error):
			printerr("Calculator oracle mismatch case ",count,": ",actual," expected ",expected)
			quit(1)
			return
		results.append(actual)
		count += 1
	print("CALCULATOR_ORACLE:",JSON.stringify(results,"",true,true))
	var station: Node = Station.instantiate()
	root.add_child(station)
	await process_frame
	var ok := await _desktop(station)
	if ok: print("CALCULATOR_DESKTOP_OK:",count)
	else: printerr("Calculator desktop rehearsal failed at ",station.title.text," · ",station.status.text)
	quit(0 if ok else 1)

func _key(station: Node, code: Key, unicode: int = 0, ctrl:bool=false) -> void:
	for down: bool in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.unicode = unicode
		event.ctrl_pressed=ctrl
		event.pressed = down
		station.get_viewport().push_input(event)

func _button(station: Node, caption: String) -> Button:
	for child: Node in station.features.get_children():
		if child is Button and child.text == caption: return child
	return null

func _press(station: Node, caption: String) -> bool:
	var target := _button(station,caption)
	if target == null:
		printerr("failure check 52")
		return false
	for i: int in 100:
		if station.get_viewport().gui_get_focus_owner() == target:
			_key(station,KEY_ENTER)
			return true
		_key(station,KEY_TAB)
	return false

func _desktop(station: Node) -> bool:
	if station.selected != "nexus":
		printerr("initial Nexus district")
		return false
	# Default Nexus district direct menu: normal focus moves by Tab and Enter.
	station.directory.grab_focus()
	var old_entry := _button(station,CAPTION)
	if not _press(station,CAPTION):
		printerr("Nexus keyboard launch")
		return false
	var old_back := _button(station,"Back to district")
	var source: LineEdit = station.calculator_source
	var result: Label = station.calculator_result
	if source == null or source.accessibility_name != "Arithmetic expression" or not source.has_focus() or station.title.text != CAPTION:
		printerr("accessible focused expression")
		return false
	old_entry.pressed.emit()
	if station.calculator_source != source: return false
	# Real text key events, actual LineEdit submit by Enter.
	for code: Key in [KEY_2,KEY_PLUS,KEY_3]:
		_key(station,code,43 if code == KEY_PLUS else int(code))
	if source.text != "2+3":
		printerr("Expression typed: ",source.text)
		return false
	_key(station,KEY_ENTER)
	if not result.text.begins_with("Result: ") or float(result.text.substr(8)) != 5:
		printerr("keyboard submit answer")
		return false
	await process_frame
	if not result.text.begins_with("Result: ") or float(result.text.substr(8)) != 5:
		printerr("Deferred text notification erased the fresh Enter result.")
		return false
	_key(station,KEY_4,52)
	await process_frame
	if result.text != "No calculation yet.":
		printerr("edited result cleared: ",source.text," | ",result.text," | focus ",source.has_focus()," | editing ",source.is_editing())
		return false
	source.text = "1/0"
	_key(station,KEY_ENTER)
	if result.text != "Error: Cannot divide by zero.":
		printerr("divide by zero")
		return false
	if not _press(station,"Clear") or source.text != "" or result.text != "No calculation yet." or not source.has_focus():
		printerr("clear and focus")
		return false
	source.text = "(2+3)*4"
	if not _press(station,"Calculate") or float(result.text.substr(8)) != 20:
		printerr("Calculate button")
		return false
	# A 257-character pasted/typed prefix must be refused rather than calculated.
	source.text = "1" + " ".repeat(300)
	if not _press(station,"Calculate") or result.text != "Error: Use at most 256 characters.":
		printerr("overlong expression rejected")
		return false
	source.text = "91+1"
	if not _press(station,"Calculate") or float(result.text.substr(8)) != 92:
		printerr("second Calculate")
		return false
	# F6 revokes the old controls and scrubs their content before next frame.
	_key(station,KEY_F6)
	if station.title.text != "Multiverse World Directory" or station.calculator_source != null or source.text != "" or result.text != "No calculation yet.":
		printerr("F6 synchronous scrub")
		return false
	old_back.pressed.emit()
	if station.title.text != "Multiverse World Directory": return false
	source.text_submitted.emit("91+1")
	if result.text != "No calculation yet.":
		printerr("stale submit refused")
		return false
	if not _press(station,CAPTION):
		printerr("F6 calculator launch")
		return false
	if station.calculator_source.text != "" or station.calculator_result.text != "No calculation yet.":
		printerr("empty reopen")
		return false
	if not _press(station,"Exact decimal SUM scratchpad"):
		printerr("Decimal SUM not keyboard reachable")
		return false
	var sum:Control=station.decimal_sum_panel
	if sum==null or not sum.source.has_focus() or sum.result.text!=sum.EMPTY: return false
	# Actual TextEdit keys enter separate selected values; not arithmetic formulas.
	for code:Key in [KEY_0,KEY_PERIOD,KEY_1,KEY_ENTER,KEY_0,KEY_PERIOD,KEY_2]:
		_key(station,code,0 if code==KEY_ENTER else int(code))
	if sum.source.text!="0.1\n0.2": return false
	_key(station,KEY_BACKSPACE)
	if sum.source.text!="0.1\n0.": return false
	_key(station,KEY_2,50)
	_key(station,KEY_TAB)
	if not sum.sum_button.has_focus(): return false
	_key(station,KEY_ENTER)
	if sum.result.text!="SUM: 0.3": return false
	await process_frame
	if sum.result.text!="SUM: 0.3": return false
	sum.source.reset()
	for ch:String in "999999999.999999\n".repeat(29)+"999999999.999999": sum.source.push_character(ch)
	sum.sum_button.pressed.emit()
	if sum.result.text!="SUM: 29999999999.99997": return false
	sum.source.reset()
	for ch:String in "1\n".repeat(30)+"1": sum.source.push_character(ch)
	sum.sum_button.pressed.emit()
	if sum.result.text!="Error: Use at most 30 values.": return false
	# Raw engine normalization cannot turn a lone CR into a new draft.
	sum.source.reset()
	sum.source.text="1\r2"
	sum.sum_button.pressed.emit()
	if not sum.result.text.contains("Input refused") or not sum.source.text.is_empty(): return false
	sum.clear_button.pressed.emit()
	sum.source.insert_text_at_caret("1\r2")
	sum.sum_button.pressed.emit()
	if not sum.result.text.contains("Input refused") or not sum.source.text.is_empty(): return false
	sum.clear_button.pressed.emit()
	sum.source.text="1\r\n2"
	sum.sum_button.pressed.emit()
	if not sum.result.text.contains("Input refused") or not sum.source.text.is_empty(): return false
	sum.clear_button.pressed.emit()
	_key(station,KEY_1,49)
	_key(station,KEY_A,13)
	_key(station,KEY_2,50)
	sum.sum_button.pressed.emit()
	if not sum.result.text.contains("Input refused") or not sum.source.text.is_empty(): return false
	sum.clear_button.pressed.emit()
	_key(station,KEY_V,0,true)
	if not sum.result.text.contains("Input refused"): return false
	sum.clear_button.pressed.emit()
	sum.source._handle_unicode_input(49,0)
	if not sum.result.text.contains("Input refused"): return false
	sum.clear_button.pressed.emit()
	sum.source._drop_data(Vector2.ZERO,"1\r2")
	if not sum.result.text.contains("Input refused"): return false
	sum.clear_button.pressed.emit()
	sum.source.push_character("1")
	sum.source.paste() # virtual refusal, no clipboard read
	sum.sum_button.pressed.emit()
	if not sum.result.text.contains("Input refused") or not sum.source.text.is_empty(): return false
	sum.clear_button.pressed.emit()
	sum.source.paste_primary_clipboard()
	if not sum.result.text.contains("Input refused"): return false
	sum.clear_button.pressed.emit()
	if sum.source._can_drop_data(Vector2.ZERO,"1\r2") or sum.source.editable or sum.source.context_menu_enabled or sum.source.middle_mouse_paste_enabled or sum.source.drag_and_drop_selection_enabled: return false
	sum.source.push_character("1")
	sum.source.push_character("\r")
	sum.source.push_character("2")
	sum.sum_button.pressed.emit()
	if not sum.result.text.contains("Input refused") or not sum.source.text.is_empty(): return false
	sum.clear_button.pressed.emit()
	# A formula-looking typed character also invalidates the entire draft.
	sum.source.push_character("=")
	sum.sum_button.pressed.emit()
	if not sum.result.text.contains("Input refused"): return false
	sum.clear_button.pressed.emit()
	for ch:String in "1".repeat(9999): sum.source.push_character(ch)
	sum.sum_button.pressed.emit()
	if not sum.result.text.contains("Input refused") or not sum.source.text.is_empty(): return false
	sum.clear_button.pressed.emit()
	if sum.result.text!=sum.EMPTY or not sum.source.has_focus(): return false
	for ch:String in "1\n2": sum.source.push_character(ch)
	sum.sum_button.pressed.emit()
	if sum.result.text!="SUM: 3": return false
	var old_source:TextEdit=sum.source
	var old_output:Label=sum.result
	var old_sum:Button=sum.sum_button
	_key(station,KEY_F6)
	if station.decimal_sum_panel!=null or not old_source.text.is_empty() or old_source.has_undo() or old_output.text!=sum.EMPTY: return false
	old_sum.pressed.emit()
	if old_output.text!=sum.EMPTY: return false
	if not _press(station,CAPTION) or not _press(station,"Exact decimal SUM scratchpad"): return false
	sum=station.decimal_sum_panel
	if sum.source.text!="" or sum.result.text!=sum.EMPTY: return false
	sum.back_button.pressed.emit()
	if station.calculator_source.text!="" or station.calculator_result.text!="No calculation yet.": return false
	if not _press(station,"Back to World Directory") or station.title.text != "Multiverse World Directory":
		printerr("return to world directory")
		return false
	await process_frame
	return station.calculator_source == null and station.calculator_result == null
