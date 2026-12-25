extends SceneTree
const OperationsPanel = preload("res://operations_panel.gd")

const FIXTURE := {
	"format":"liminal-organization-operations/1","edition":"electron","scope":"selected-original-world",
	"projects":{"total":3,"withUnfinishedTasks":1,"withPendingToolApprovals":1},
	"tasks":{"total":6,"queued":2,"running":0,"approval":1,"waiting":0,"done":2,"failed":0,"cancelled":1},
	"toolApprovals":{"total":5,"pending":1,"approved":1,"denied":1,"used":1,"void":1},
	"workflowApprovals":{"waitingSteps":1}
}

func _initialize() -> void: call_deferred("_run")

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
	var text := JSON.stringify(FIXTURE, "  ", false)
	var valid := OperationsPanel.review(text)
	var checks := [valid.ok, OperationsPanel.review(JSON.stringify(FIXTURE)).ok]
	if valid.ok:
		checks.append(valid.report == FIXTURE and valid.digest == text.sha256_text() and valid.bytes == text.to_utf8_buffer().size())
	for invalid: String in ["", text + ","]:
		checks.append(not OperationsPanel.review(invalid).ok)
	var compact := JSON.stringify(FIXTURE, "", false)
	for invalid: String in [
		compact.replace('"queued":2','"queued":3'),
		compact.replace('"pending":1','"pending":1,"pending":1'),
		compact.replace('"pending":1','"pending":1,"unknown":0'),
		compact.replace('"total":3','"total":0'),
		compact.replace('"withUnfinishedTasks":1','"withUnfinishedTasks":0'),
		compact.replace('"withPendingToolApprovals":1','"withPendingToolApprovals":2'),
		compact.replace('"waitingSteps":1','"waitingSteps":1.0'),
		compact.replace('"waitingSteps":1','"waitingSteps":1000001'),
		compact.replace('"waitingSteps":1','"waitingSteps":01'),
		compact.replace('"waitingSteps":1','"waitingSteps":1,'),
		compact.replace('"edition":"electron"','"edition":"other"'),
		compact + String.chr(8238),
		compact + " ".repeat(8193)
	]:
		checks.append(not OperationsPanel.review(invalid).ok)
	var host := Control.new()
	host.size = Vector2(960, 600)
	root.add_child(host)
	var panel := OperationsPanel.new()
	host.add_child(panel)
	panel.open()
	await process_frame
	checks.append(panel._source.has_focus() and panel.size == host.size)
	panel._source.text = text
	await _key(KEY_TAB)
	var review_button := panel._source.get_parent().get_child(3) as Button
	checks.append(review_button.has_focus())
	review_button.pressed.emit()
	checks.append(panel._results.text.contains("Waiting steps: 1") and panel._results.text.contains(text.sha256_text()) and review_button.has_focus())
	# Before deferred TextEdit change delivery, actual viewport events can
	# return to source, edit, then select old result. Focus invalidates now.
	_tap(KEY_TAB,true)
	checks.append(panel._source.has_focus() and panel._results.text.is_empty())
	_tap(KEY_X,false,false,120)
	_tap(KEY_TAB)
	_tap(KEY_TAB)
	_tap(KEY_A,false,true)
	checks.append(panel._results.has_focus() and panel._source.text.contains("x") and panel._results.text.is_empty() and panel._results.get_selected_text().is_empty() and not panel._results.has_undo())
	host.size = Vector2(600, 960)
	await process_frame
	checks.append(panel.size == host.size and panel.get_combined_minimum_size().x <= 600)
	var dismissed: Array[bool] = []
	panel.close_requested.connect(func() -> void: dismissed.append(true))
	var close_button := panel.get_child(0).get_child(0).get_child(0).get_child(2) as Button
	close_button.pressed.emit()
	checks.append(dismissed.size() == 1 and not panel.is_open())
	panel.open()
	checks.append(panel._source.text.is_empty() and panel._results.text.is_empty() and not panel._source.has_undo() and not panel._results.has_undo())
	if checks.has(false):
		push_error("Operations panel check failed: " + str(checks))
		quit(1)
		return
	print("City operations panel checks passed")
	quit()
