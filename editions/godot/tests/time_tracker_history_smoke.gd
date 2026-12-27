extends SceneTree
const Station = preload("res://Main.tscn")
const Review = preload("res://src/time_tracker_review.gd")
const CAPTION := "Review Time Tracker history"
var failures := PackedStringArray()

func _initialize() -> void:
	_run.call_deferred()

func need(ok: bool, message: String) -> void:
	if not ok: failures.append(message)

func key(station: Node, code: Key) -> void:
	for down: bool in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.pressed = down
		station.get_viewport().push_input(event)

func button(station: Node, caption: String) -> Button:
	for child: Node in station.features.get_children():
		if child is Button and child.text == caption: return child
	return null

func press(station: Node, caption: String) -> bool:
	var target := button(station,caption)
	if target == null: return false
	for i: int in 120:
		if station.get_viewport().gui_get_focus_owner()==target:
			key(station,KEY_ENTER)
			return true
		key(station,KEY_TAB)
	return false

func _run() -> void:
	var args:=OS.get_cmdline_user_args()
	if args.size()!=2 or args[0] not in ["review","reopen"]: quit(2);return
	var corpus: Array=JSON.parse_string(FileAccess.get_file_as_string(args[1]))
	var results := []
	for row: Dictionary in corpus:
		var report:=Review.review(row.text)
		need(report.ok==row.valid,"Oracle case mismatch "+str(results.size()))
		if report.ok:
			need(report.total==int(row.total) and report.stopped==int(row.stopped) and report.interrupted==int(row.interrupted) and report.recordedWallMs==int(row.recordedWallMs),"Historical numeric projection mismatch")
			need(Review.duration_summary(report)==row.summary and Review.format_review(report).contains(row.summary),"Exact shared duration display mismatch.")
			results.append(report)
		else: results.append({"ok":false})
	print("TIME_TRACKER_ORACLE:",JSON.stringify(results))
	var station: Node=Station.instantiate()
	root.add_child(station)
	await process_frame
	station.directory.grab_focus()
	var old_entry:=button(station,CAPTION)
	need(press(station,CAPTION),"Nexus direct history route unavailable.")
	var source: TextEdit=station.time_tracker_source
	var output: Label=station.time_tracker_result
	var old_review:=button(station,"Review historical counts")
	var old_back:=button(station,"Back to district")
	need(source.has_focus() and source.text.is_empty() and output.text=="No historical counts reviewed.","Opening history did not begin empty/focused.")
	old_entry.pressed.emit()
	need(station.time_tracker_source==source,"Detached entry navigated.")
	if args[0]=="review":
		source.text=corpus[1].text
		need(press(station,"Review historical counts"),"Review not keyboard reachable.")
		await process_frame
		need(output.text.contains(corpus[1].summary) and output.text.contains("Interrupted (duration unknown): 1") and output.text.contains("NOT live or authenticated"),"Historical review incorrect.")
		for index: int in [0,5,6]:
			source.grab_focus()
			source.text=corpus[index].text
			need(press(station,"Review historical counts"),"Edge duration Review unavailable.")
			await process_frame
			need(output.text.contains(corpus[index].summary),"Mounted edge duration differs.")
		# A new focus/edited input invalidates the previous display.
		source.grab_focus()
		need(output.text=="No historical counts reviewed.","Focus did not clear old result.")
		source.text=corpus.filter(func(row): return not row.valid)[0].text
		need(press(station,"Review historical counts"),"Invalid review not reachable.")
		await process_frame
		need(output.text.begins_with("Not reviewed"),"Hostile pasted report accepted or previous result persisted.")
		source.text=corpus[1].text
		await process_frame
		need(press(station,"Review historical counts"),"Valid re-review unavailable.")
		key(station,KEY_F6)
		need(station.time_tracker_source==null and source.text.is_empty() and not source.has_undo() and output.text=="No historical counts reviewed.","F6 did not immediately scrub old history.")
		old_review.pressed.emit()
		old_back.pressed.emit()
		need(station.title.text=="Multiverse World Directory" and output.text=="No historical counts reviewed.","Detached review/Back changed newer route.")
		need(press(station,CAPTION),"World Directory history route unavailable.")
		source=station.time_tracker_source
		output=station.time_tracker_result
		need(source.text.is_empty() and output.text=="No historical counts reviewed.","Reopen retained history.")
		source.insert_text_at_caret("x".repeat(300))
		await process_frame
		need(source.text.is_empty() and output.text.contains("256 bytes"),"Oversize pasted report not cleared.")
		need(press(station,"Review historical counts"),"Oversize review unavailable.")
		need(output.text.begins_with("Not reviewed"),"Oversize accepted.")
		need(press(station,"Clear pasted history"),"Clear unavailable.")
		need(source.text.is_empty() and output.text=="No historical counts reviewed." and source.has_focus(),"Clear did not scrub/focus.")
		# Batched editing and Review before deferred text_changed cannot retain
		# a giant source or its undo buffer, or show prior data as reviewed.
		source.insert_text_at_caret("x".repeat(300))
		need(press(station,"Review historical counts"),"Immediate oversize Review unavailable.")
		need(source.text.is_empty() and not source.has_undo() and station.time_tracker_reviewed.is_empty() and output.text.begins_with("Not reviewed"),"Immediate oversize Review retained source or accepted it.")
		need(press(station,"Clear pasted history"),"Second Clear unavailable.")
		need(press(station,"Back to World Directory"),"Back to directory unavailable.")
		need(station.title.text=="Multiverse World Directory" and station.time_tracker_source==null,"Back did not close history.")
	for failure: String in failures: printerr(failure)
	if failures.is_empty(): print("TIME_TRACKER_HISTORY_OK:",args[0],":",results.size())
	quit(0 if failures.is_empty() else 1)
