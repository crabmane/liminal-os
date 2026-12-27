extends SceneTree
const Inventory=preload("res://local_ai_inventory.gd")
class Fixture extends Inventory:
	var outgoing:=0
	func _native_ready(dialog:ConfirmationDialog)->bool:
		return dialog.visible and dialog.get_cancel_button().has_focus()
	func _confirm_ready(dialog:ConfirmationDialog)->bool:
		return dialog.visible and dialog.get_ok_button().has_focus()
	func _request_http(_http_request:HTTPRequest)->Error:
		outgoing+=1 # unconditional count, including any unexpectedly stale node
		return OK
var failures:=PackedStringArray()
func _initialize()->void: _run.call_deferred()
func need(ok:bool,why:String)->void:
	if not ok: failures.append(why)
func key(code:Key)->void:
	for down:bool in [true,false]:
		var ev:=InputEventKey.new()
		ev.keycode=code
		ev.physical_keycode=code
		ev.pressed=down
		root.push_input(ev,true)
func approve(fixture:Fixture)->void:
	var d:=fixture._dialog
	d.get_ok_button().grab_focus()
	d.get_ok_button().pressed.emit()
func enter_from_directory(scene:Node)->void:
	scene.local_ai_entry.grab_focus()
	key(KEY_ENTER)
	scene.local_ai_review_panel.inventory_button.grab_focus()
	key(KEY_ENTER)
func complete(fixture:Fixture,body:PackedByteArray,ticket:int,code:int=200)->void:
	fixture._complete(HTTPRequest.RESULT_SUCCESS,code,PackedStringArray(),body,ticket)
func _run()->void:
	root.size=Vector2i(960,600)
	var scene:Node=load("res://archive.tscn").instantiate()
	root.add_child(scene)
	current_scene=scene
	await physics_frame
	await process_frame
	var inventory:Node=scene.local_ai_inventory
	var panel:Control=scene.local_ai_catalog_panel
	need(not inventory.active() and not panel.is_open(),"Inventory opened on launch")
	scene._open_directory()
	# Same tool is reachable from the real conventional keyboard directory.
	for i:int in 32:key(KEY_TAB)
	need(scene.local_ai_entry.has_focus(),"Directory shortcut moved")
	key(KEY_ENTER)
	key(KEY_TAB)
	key(KEY_TAB)
	need(scene.local_ai_review_panel.inventory_button.has_focus(),"Inventory keyboard control missing")
	key(KEY_ENTER)
	need(panel.is_open() and panel.scan_button.has_focus() and not inventory.active(),"Inventory opened request")
	key(KEY_ENTER)
	need(not inventory.active() and panel.result.text.contains("native Cancel-default approval dialog is unavailable"),"Headless shipping service failed to refuse")
	key(KEY_ESCAPE)
	need(not panel.is_open() and scene.local_ai_entry.has_focus(),"Escape did not restore directory")
	scene.remove_child(inventory)
	inventory.queue_free()
	var fixture:=Fixture.new()
	scene.local_ai_inventory=fixture
	scene.add_child(fixture)
	# Physical Atrium directory kiosk opens exactly the same conventional path.
	scene._visit("atrium")
	scene.walker.position=scene.Atrium.DIRECTORY+Vector3(0,.9,1.1)
	await physics_frame
	scene._update_room()
	var origin:Vector3=scene.walker.position
	key(KEY_F)
	need(scene.directory_panel.visible,"Physical kiosk did not open directory")
	enter_from_directory(scene)
	need(panel.is_open() and panel.result.text.begins_with("Not checked") and not fixture.active(),"Physical route auto-requested")
	for size:Vector2i in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		await process_frame
		await process_frame
		need(root.get_visible_rect().encloses(panel.scan_button.get_global_rect()),"Scan button clipped")
	key(KEY_ENTER)
	var dialog:ConfirmationDialog=fixture._dialog
	need(dialog.get_cancel_button().has_focus() and fixture.outgoing==0,"Native approval default changed")
	# Cancel the same actual embedded dialog button in this headless fixture.
	dialog.get_cancel_button().pressed.emit()
	need(not fixture.active() and fixture.outgoing==0,"Cancel sent request")
	panel.scan_button.pressed.emit()
	approve(fixture)
	need(fixture.outgoing==1 and fixture.reading(),"Fresh approval did not reach intercepted socket")
	var body:PackedByteArray=('{"models":[{"name":"model:1","model":"model:1","digest":"'+'a'.repeat(64)+'","size":1048576,"details":{"format":"gguf"},"private":"secret"},{"name":"unknown:1","model":"unknown:1","digest":"'+ 'b'.repeat(64) +'","details":{"format":"gguf"}}]}').to_utf8_buffer()
	var ticket:int=fixture._epoch
	complete(fixture,body,ticket)
	need(not fixture.active() and panel.result.text.contains("model:1 · 1048576 disk bytes") and not panel.result.text.contains("secret") and not panel.result.text.contains('a'.repeat(64)),"Projection leaked or omitted metadata")
	var fit:Control=panel.fit
	for size:Vector2i in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		fit.choice.grab_focus()
		await process_frame
		await process_frame
		need(root.get_visible_rect().encloses(fit.choice.get_global_rect()),"Selected model control clipped")
	need(fit.choice.item_count==3 and fit.choice.selected==0 and fit.review_button.disabled and fit.result.text==fit.EMPTY,"Catalog preselected or measured")
	var measure:Callable=fit._measure
	var counter:Dictionary={"reads":0}
	fit._measure=func()->Dictionary:
		counter.reads+=1
		return measure.call()
	fit.review_button.pressed.emit()
	need(counter.reads==0,"Unselected review read device")
	fit.choice.select(1)
	fit.choice.item_selected.emit(1)
	need(counter.reads==0,"Selection measured on its own")
	fit.review_button.pressed.emit()
	need(counter.reads==1 and fit.result.text.contains("Daemon-reported model metadata (not verified): model:1") and fit.result.text.contains("514 MiB – 1026 MiB") and fit.result.text.contains("GPU, VRAM and acceleration: unknown"),"Explicit actual fit result missing")
	fit.choice.select(2)
	fit.choice.item_selected.emit(2)
	need(fit.result.text==fit.EMPTY and counter.reads==1,"Selection left stale result")
	fit.review_button.pressed.emit()
	need(fit.result.text.contains("unknown:1") and fit.result.text.contains("Estimated fit in this snapshot: unknown"),"Unknown size became known")
	fit.choice.select(1)
	fit.choice.item_selected.emit(1)
	fit._measure=func()->Dictionary:
		var host:Dictionary=measure.call()
		fit.choice.select(2)
		fit.choice.item_selected.emit(2)
		fit.choice.select(1)
		fit.choice.item_selected.emit(1)
		return host
	fit.review_button.pressed.emit()
	need(fit.result.text==fit.EMPTY,"A-B-A stale result")
	fit._measure=measure
	fit.choice.select(1)
	fit.choice.item_selected.emit(1)
	fit.review_button.pressed.emit()
	need(fixture.outgoing==1 and fit.result.text.contains("model:1"),"Fit refetched or not displayed")

	scene.active_room="archive"
	await process_frame
	await process_frame
	need(panel.scan_button.disabled and not panel.result.text.contains("model:1") and fit.result.text==fit.EMPTY and fit.choice.disabled,"Completed catalog or fit survived world change")
	scene.active_room="atrium"
	panel.scan_button.pressed.emit()
	need(fixture.outgoing==1 and not fixture.active(),"World A-B-A restored consent")
	key(KEY_ESCAPE)
	enter_from_directory(scene)
	panel.scan_button.pressed.emit()
	approve(fixture)
	complete(fixture,body,fixture._epoch)
	var old_identity:Dictionary=scene.signed_in.duplicate(true)
	scene.signed_in={"id":"fixture","name":"Fixture identity"}
	await process_frame
	await process_frame
	need(panel.scan_button.disabled and not panel.result.text.contains("model:1"),"Completed result survived identity change")
	scene.signed_in=old_identity
	key(KEY_ESCAPE)
	enter_from_directory(scene)
	panel.scan_button.pressed.emit()
	approve(fixture)
	var delayed:int=fixture._epoch
	var old_label:Label=panel.result
	key(KEY_ESCAPE)
	complete(fixture,body,delayed)
	need(not fixture.active() and not old_label.text.contains("model:1") and scene.local_ai_entry.has_focus(),"Late response or focus escaped detached panel")
	enter_from_directory(scene)
	panel.scan_button.pressed.emit()
	var expired:int=fixture._epoch
	fixture._expires=Time.get_ticks_msec()-1
	approve(fixture)
	need(not fixture.active() and fixture.outgoing==3,"Expired approval sent")
	panel.scan_button.pressed.emit()
	approve(fixture)
	complete(fixture,'{"models":[],"models":[]}'.to_utf8_buffer(),fixture._epoch)
	need(panel.result.text.contains("Invalid or ambiguous"),"Malformed response accepted")
	panel.scan_button.pressed.emit()
	approve(fixture)
	complete(fixture,body,fixture._epoch,302)
	need(panel.result.text.contains("unavailable"),"Redirect accepted")
	var count:int=fixture.outgoing
	var revoke_attach:=func(child:Node):
		if child is HTTPRequest: fixture.cancel()
	fixture.child_entered_tree.connect(revoke_attach,CONNECT_ONE_SHOT)
	panel.scan_button.pressed.emit()
	approve(fixture)
	need(fixture.outgoing==count and not fixture.active(),"Revocation on HTTP attachment reached egress")
	panel.scan_button.pressed.emit()
	approve(fixture)
	need(fixture.outgoing==count+1 and fixture.reading(),"Fresh approved request did not reach interceptor")
	need(scene.walker.position==origin and scene.observer_request==null,"Inventory moved visitor or contacted observer")
	scene.queue_free()
	await process_frame
	await process_frame
	# Scene owns service; freeing both cancels without any persistent state.
	need(not is_instance_valid(fixture),"Detached scene retained inventory service")
	if failures.is_empty():
		print("GODOT_3D_LOCAL_AI_INVENTORY_OK")
		quit()
	else:
		for why in failures: printerr(why)
		quit(1)
