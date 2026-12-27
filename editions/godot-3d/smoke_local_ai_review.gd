extends SceneTree
const Review=preload("res://local_ai_review_math.gd")
const Resources=preload("res://device_resources.gd")
var failures:=PackedStringArray()
func _initialize()->void: _test.call_deferred()
func need(ok:bool,why:String)->void:
	if not ok: failures.append(why)
func key(code:Key)->void:
	for down:bool in [true,false]:
		var event:=InputEventKey.new()
		event.keycode=code
		event.physical_keycode=code
		event.pressed=down
		root.push_input(event,true)
func compact(c:Control)->bool: return c.is_visible_in_tree() and root.get_visible_rect().encloses(c.get_global_rect())
func _test()->void:
	var sample:Dictionary={"threads":8,"total":32*1073741824,"free":24*1073741824}
	var reviewed:=Review.review(sample,"fixture:local","2147483648",false)
	need(reviewed.estimate.budget=={"reserveMB":8192,"budgetMB":16384},"Budget mismatch")
	need(reviewed.estimate.candidates[0].memory=={"weightsMB":2048,"lowerMB":2970,"upperMB":4096},"Bounds mismatch")
	need(Review.review(sample,"fixture:local","",false).estimate.candidates[0].fit=="unknown","Missing size became known")
	need(Review.review({"total":null,"free":null},"fixture:local","1",false).estimate.candidates[0].fit=="unknown","Missing host became known")
	for bad:String in ["0","-1","01","1e9"," 1","9007199254740992"]:
		need(Review.review(sample,"fixture:local",bad,false).has("error"),"Invalid size accepted: "+bad)
	need(Review.review(sample,"fixture:cloud","1",false).has("error"),"Cloud tag accepted")
	root.size=Vector2i(960,600)
	var scene:Node=load("res://archive.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	await physics_frame
	var origin:Vector3=scene.walker.position
	var panel:Control=scene.local_ai_review_panel
	need(not panel.is_open() and panel.result==null,"Review opened/measured on launch")
	scene._open_directory()
	for size:Vector2i in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		await process_frame
		await process_frame
		need(compact(scene.local_ai_entry),"Direct shortcut clipped "+str(size))
	root.size=Vector2i(960,600)
	await process_frame
	# Existing preceding 32 stops retain their positions; new shortcut is appended.
	for i:int in 32:key(KEY_TAB)
	need(scene.local_ai_entry.has_focus(),"Directory keyboard action unreachable")
	key(KEY_ENTER)
	need(panel.is_open() and panel.review_button.has_focus() and panel.result.text==Review.EMPTY,"Opening review measured or lost focus")
	need(scene.walker.position==origin and scene.observer_request==null,"Review moved traveler or started observer")
	key(KEY_ENTER)
	var actual:=Resources.measure_host()
	var host:Dictionary={"threads":actual.logical_cpus,"total":actual.physical_bytes,"free":actual.free_physical_bytes}
	var machine:=Review.project_hardware(host)
	need(panel.result.text.contains("Total RAM: "+Review._amount(machine.totalMB)),"Actual host memory missing")
	need(panel.result.text.contains("Host snapshot · "+(str(actual.logical_cpus) if actual.logical_cpus!=null else "unknown")),"Actual host threads missing")
	need(panel.result.text.contains("GPU, VRAM and acceleration: unknown") and panel.result.text.contains("No model supplied"),"Unavailable fields misrepresented")
	var unchanged:String=panel.result.text
	await create_timer(.1).timeout
	need(panel.result.text==unchanged,"Background measurement changed result")
	panel.model_tag.text="fixture:local"
	panel.model_tag.text_changed.emit(panel.model_tag.text)
	panel.model_bytes.text="2147483648"
	panel.model_bytes.text_changed.emit(panel.model_bytes.text)
	need(panel.result.text==Review.EDITED,"Stale review after edit")
	key(KEY_ENTER)
	need(panel.result.text.contains("Manual model metadata (not verified): fixture:local") and panel.result.text.contains("2970 MiB – 4096 MiB"),"Real panel did not run estimator")
	panel.gaming.button_pressed=true
	need(panel.result.text==Review.EDITED,"Game change did not clear result")
	key(KEY_ENTER)
	need(panel.result.text.contains("Estimated reserve:"),"Game estimate unavailable")
	for size:Vector2i in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		await process_frame
		await process_frame
		need(compact(panel.review_button),"Review control clipped "+str(size))
		panel.close_button.grab_focus()
		await process_frame
		await process_frame
		need(compact(panel.close_button),"Back control clipped "+str(size))
		panel.review_button.grab_focus()
		await process_frame
	var old_tag:LineEdit=panel.model_tag
	var old_bytes:LineEdit=panel.model_bytes
	var old_output:Label=panel.result
	var old_review:Button=panel.review_button
	key(KEY_ESCAPE)
	need(not panel.is_open() and scene.directory_panel.visible and scene.local_ai_entry.has_focus(),"Escape did not restore conventional focus")
	need(old_tag.text.is_empty() and old_bytes.text.is_empty() and not old_tag.has_undo() and not old_bytes.has_undo() and old_output.text==Review.EMPTY,"Detached input/output retained")
	key(KEY_ENTER)
	need(panel.is_open() and panel.result.text==Review.EMPTY and panel.model_tag.text.is_empty(),"Reopen retained or remeasured")
	old_review.pressed.emit()
	need(panel.result.text==Review.EMPTY and old_output.text==Review.EMPTY,"Stale button measured")
	panel.close_button.grab_focus()
	key(KEY_ENTER)
	need(not panel.is_open() and scene.local_ai_entry.has_focus() and scene.walker.position==origin and scene.observer_request==null,"Back failed or changed runtime")
	if not failures.is_empty():
		for why in failures: printerr(why)
		quit(1)
	else:
		print("GODOT_3D_LOCAL_AI_REVIEW_OK")
		quit()
