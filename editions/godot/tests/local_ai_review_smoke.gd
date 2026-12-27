extends SceneTree
const Station = preload("res://Main.tscn")
const Review = preload("res://src/local_ai_review_math.gd")
const ServerRoom = preload("res://src/server_room.gd")
var failures := PackedStringArray()
func need(ok: bool, why: String) -> void:
	if not ok: failures.append(why)
func _initialize() -> void:
	_run.call_deferred()
func _action(app: Node, copy: String) -> Button:
	for item in app.features.get_children():
		if item is Button and item.text == copy: return item
	failures.append("Missing action: "+copy)
	return null
func _named(app: Node, name: String) -> Control:
	for item in app.features.get_children():
		if item is Control and item.accessibility_name == name: return item
	failures.append("Missing accessible field: "+name)
	return null
func _run() -> void:
	var sample := {"threads":8,"total":32*1073741824,"free":24*1073741824}
	var reviewed := Review.review(sample,"fixture:local","2147483648",false)
	need(reviewed.estimate.budget == {"reserveMB":8192,"budgetMB":16384}, "Wrong budget")
	need(reviewed.estimate.candidates[0].memory == {"weightsMB":2048,"lowerMB":2970,"upperMB":4096}, "Wrong bounds")
	need(Review.report(sample,reviewed).contains("within estimated budget"), "Missing fit")
	need(Review.review(sample,"fixture:local","2147483648",true).estimate.budget == {"reserveMB":13108,"budgetMB":11468},"Game reservation is not applied")
	need(Review.review(sample,"fixture:local","",false).estimate.candidates[0].fit=="unknown","Unknown size gained fit")
	need(Review.review({"total":-1,"free":-1},"fixture:local","1",false).estimate.candidates[0].fit=="unknown","Unknown RAM gained fit")
	need(Review.project_hardware({"total":1048576,"free":1048577}).freeMB==null,"Inconsistent free bytes accepted")
	for invalid: String in ["0","-1","+1","1e9"," 1","01","9007199254740992","18446744073709551615"]:
		need(Review.review(sample,"fixture:local",invalid,false).has("error"),"Invalid bytes accepted: "+invalid)
	need(Review.review(sample,"fixture:local","9007199254740991",false).estimate.candidates[0].fit=="over-budget","Exact max unsafe fit")
	need(Review.review(sample,"fixture:cloud","1",false).has("error"),"Cloud tag accepted")
	var app := Station.instantiate()
	root.add_child(app)
	await process_frame
	var before: Dictionary = app.profile.state.duplicate(true)
	var bytes_before := FileAccess.get_file_as_bytes(app.profile.path) if FileAccess.file_exists(app.profile.path) else PackedByteArray()
	app._select("nexus")
	_action(app,"Comfort and display").pressed.emit()
	_action(app,"Local AI · hardware-fit review").pressed.emit()
	await process_frame
	var output := _named(app,"Local AI advisory results") as Label
	var tag := _named(app,"Optional exact local model tag") as LineEdit
	var size := _named(app,"Optional reported model size in bytes") as LineEdit
	var run := _action(app,"Review this device")
	need(app.get_viewport().gui_get_focus_owner()==run,"Action lacks keyboard focus")
	need(output.text==Review.EMPTY,"Review measured on open")
	run.pressed.emit()
	var host := ServerRoom.host_memory()
	var real := Review.project_hardware(host)
	need(output.text.contains("Total RAM: "+Review._amount(real.totalMB)), "Actual host RAM not presented")
	need(output.text.contains("Host snapshot · "+(str(host.threads) if host.threads > 0 else "unknown")), "Actual processor threads absent")
	need(output.text.contains("No model supplied") and output.text.contains("GPU, VRAM and acceleration: unknown"), "Unknowns missing")
	tag.text="fixture:local"
	tag.text_changed.emit(tag.text)
	size.text="2147483648"
	size.text_changed.emit(size.text)
	need(output.text==Review.EDITED,"Input left stale result")
	run.pressed.emit()
	need(output.text.contains("Manual model metadata (not verified): fixture:local") and output.text.contains("2970 MiB – 4096 MiB"),"Actual user route did not use estimator")
	_action(app,"Reserve more RAM for games").button_pressed=true
	need(output.text==Review.EDITED,"Gaming change left stale result")
	run.pressed.emit()
	need(output.text.contains("Estimated reserve:"),"Gaming review missing")
	_action(app,"Back to comfort settings").pressed.emit()
	need(not output.is_inside_tree(),"Detached report remained mounted")
	var detached_text := output.text
	run.pressed.emit()
	need(output.text==detached_text,"Detached action changed stale report")
	_action(app,"Local AI · hardware-fit review").pressed.emit()
	need((_named(app,"Local AI advisory results") as Label).text==Review.EMPTY and (_named(app,"Optional exact local model tag") as LineEdit).text.is_empty(),"Review survived navigation")
	need(app.profile.state==before and (FileAccess.get_file_as_bytes(app.profile.path) if FileAccess.file_exists(app.profile.path) else PackedByteArray())==bytes_before, "Review changed profile")
	if not failures.is_empty():
		for why in failures: printerr(why)
		quit(1)
	else:
		print("LOCAL_AI_REVIEW_OK")
		quit()
