extends SceneTree
const Station=preload("res://Main.tscn")
const Inventory=preload("res://src/local_ai_inventory.gd")
# Fixture overrides only OS-native window proof and egress; no actual sockets
# or daemon. The real Core/Station, dialog buttons, epoch and decoder run.
class Fixture extends Inventory:
	var requests:Array[int]=[]
	func _native_ready(dialog:ConfirmationDialog)->bool:
		return dialog.visible and dialog.get_cancel_button().has_focus()
	func _confirm_ready(dialog:ConfirmationDialog)->bool:
		return dialog.visible and dialog.get_ok_button().has_focus()
	func _start_http(ticket:int)->void:
		if _phase=="reading" and ticket==_epoch and _current(): requests.append(ticket)
var failures:=PackedStringArray()
func need(ok:bool,why:String)->void:
	if not ok: failures.append(why)
func _initialize()->void: _run.call_deferred()
func button(app:Node,caption:String)->Button:
	for item:Node in app.features.get_children():
		if item is Button and item.text==caption: return item
	failures.append("Missing action: "+caption)
	return null
func output(app:Node)->Label:
	for item:Node in app.features.get_children():
		if item is Label and item.accessibility_name=="Local AI catalog results": return item
	failures.append("Missing result")
	return null
func open_page(app:Node)->void:
	app._select("nexus")
	button(app,"Comfort and display").pressed.emit()
	button(app,"Local AI · hardware-fit review").pressed.emit()
	button(app,"Review installed local model metadata…").pressed.emit()
func approve(fixture:Fixture)->ConfirmationDialog:
	var d:=fixture._dialog
	d.get_ok_button().grab_focus()
	d.get_ok_button().pressed.emit()
	return d
func key(dialog:ConfirmationDialog,code:Key)->void:
	for down:bool in [true,false]:
		var ev:=InputEventKey.new()
		ev.keycode=code
		ev.physical_keycode=code
		ev.pressed=down
		dialog.push_input(ev,true)
func complete(fixture:Fixture,ticket:int,body:PackedByteArray,code:int=200,headers:PackedStringArray=PackedStringArray())->void:
	fixture._complete(HTTPRequest.RESULT_SUCCESS,code,headers,body,ticket)
func _run()->void:
	var configured:=Inventory.configured_request()
	need(Inventory.ENDPOINT=="http://127.0.0.1:11434/api/tags" and Inventory.HEADERS==["Accept: application/json","Accept-Encoding: identity"] and configured.max_redirects==0 and not configured.accept_gzip and configured.timeout==3.5 and configured.body_size_limit==196608,"Incorrect fixed request config")
	configured.free()
	var app:=Station.instantiate()
	root.add_child(app)
	current_scene=app
	await process_frame
	var core:Node=app.core
	var original:Node=core.local_ai_inventory
	open_page(app)
	need(not original.active(),"Page opened a request")
	button(app,"Review one local inventory read").pressed.emit()
	need(not original.active() and output(app).text.contains("native Cancel-default approval dialog is unavailable"),"Headless native platform did not fail closed")
	# Swap Core's service only within this headless source fixture; production
	# code has no user-accessible transport or native proof toggle.
	core.remove_child(original)
	original.queue_free()
	var fixture:=Fixture.new()
	core.local_ai_inventory=fixture
	core.add_child(fixture)
	open_page(app)
	var profile_before:Dictionary=app.profile.state.duplicate(true)
	var path_before:=FileAccess.get_file_as_bytes(app.profile.path) if FileAccess.file_exists(app.profile.path) else PackedByteArray()
	var scan:=button(app,"Review one local inventory read")
	need(fixture.requests.is_empty() and output(app).text.begins_with("Not checked"),"Opening triggered egress")
	scan.pressed.emit()
	need(fixture.active() and fixture._dialog.get_cancel_button().has_focus() and fixture.requests.is_empty(),"Cancel-default approval missing")
	key(fixture._dialog,KEY_ENTER)
	need(not fixture.active() and fixture.requests.is_empty(),"Default Enter approved")
	scan.pressed.emit()
	var old:=approve(fixture)
	need(fixture.requests.size()==1 and fixture.reading(),"Approved action did not send once")
	old.confirmed.emit()
	need(fixture.requests.size()==1,"Replayed dialog approved")
	var ticket:int=fixture.requests.back()
	var body:PackedByteArray=('{"models":[{"name":"model:1","model":"model:1","digest":"'+'a'.repeat(64)+'","size":1048576,"details":{"format":"gguf"},"private":"secret"}]}').to_utf8_buffer()
	complete(fixture,ticket,body)
	need(not fixture.active() and output(app).text.contains("model:1 · 1048576 disk bytes") and not output(app).text.contains('a'.repeat(64)) and not output(app).text.contains("secret"),"Safe catalog projection failed")
	complete(fixture,ticket,'{"models":[]}'.to_utf8_buffer())
	need(output(app).text.contains("model:1"),"Late completion overwrote result")
	scan.pressed.emit()
	approve(fixture)
	complete(fixture,fixture.requests.back(),'{"models":[],"models":[]}'.to_utf8_buffer())
	need(output(app).text.contains("Invalid or ambiguous"),"Ambiguous raw bytes accepted")
	scan.pressed.emit()
	approve(fixture)
	complete(fixture,fixture.requests.back(),body,302)
	need(output(app).text.contains("unavailable"),"Redirect accepted")
	scan.pressed.emit()
	approve(fixture)
	complete(fixture,fixture.requests.back(),body,200,PackedStringArray(["Content-Encoding: gzip"]))
	need(output(app).text.contains("Encoded"),"Compressed response accepted")
	scan.pressed.emit()
	var stale:=fixture._dialog
	button(app,"Back to local hardware review").pressed.emit()
	need(not fixture.active(),"Leaving approval stayed active")
	stale.confirmed.emit()
	need(fixture.requests.size()==4,"Detached prompt sent")
	open_page(app)
	scan=button(app,"Review one local inventory read")
	scan.pressed.emit()
	approve(fixture)
	var delayed:int=fixture.requests.back()
	var old_output:=output(app)
	button(app,"Back to local hardware review").pressed.emit()
	complete(fixture,delayed,body)
	need(not fixture.active() and not old_output.text.contains("model:1"),"Detached response retained")
	open_page(app)
	scan=button(app,"Review one local inventory read")
	scan.pressed.emit()
	fixture._expires=Time.get_ticks_msec()-1
	approve(fixture)
	need(not fixture.active() and fixture.requests.size()==5,"Expired approval sent")
	scan.pressed.emit()
	approve(fixture)
	fixture._expires=Time.get_ticks_msec()-1
	complete(fixture,fixture.requests.back(),body)
	need(not fixture.active() and output(app).text.contains("expired"),"Expired completion retained")
	scan.pressed.emit()
	var old_scene:=current_scene
	current_scene=null
	approve(fixture)
	need(not fixture.active() and fixture.requests.size()==6,"Replaced owner sent")
	current_scene=old_scene
	# Simulate a changed logical traveler scope in the isolated fixture.
	scan.pressed.emit()
	var original_world:String=app.multiverse.ledger.visitors.you.world
	app.multiverse.ledger.visitors.you.world="somnia"
	approve(fixture)
	need(not fixture.active() and fixture.requests.size()==6,"Changed world approved an old request")
	app.multiverse.ledger.visitors.you.world=original_world
	open_page(app)
	scan=button(app,"Review one local inventory read")
	scan.pressed.emit()
	approve(fixture)
	var old_world_ticket:int=fixture.requests.back()
	app.multiverse.ledger.visitors.you.world="somnia"
	complete(fixture,old_world_ticket,body)
	need(not fixture.active() and not output(app).text.contains("model:1"),"World change accepted old response")
	app.multiverse.ledger.visitors.you.world=original_world
	open_page(app)
	scan=button(app,"Review one local inventory read")
	need(app.profile.state==profile_before and (FileAccess.get_file_as_bytes(app.profile.path) if FileAccess.file_exists(app.profile.path) else PackedByteArray())==path_before,"Inventory mutated profile")
	scan.pressed.emit()
	approve(fixture)
	# Read-only pause still revokes transient request before persistence fails.
	app.profile.read_only=true
	need(core.pause_dispatch(true).has("error") and not fixture.active(),"Failed pause left transient inventory running")
	app.profile.read_only=false
	scan.pressed.emit()
	approve(fixture)
	var pause_result:Dictionary=core.pause_dispatch(true)
	need(pause_result.get("ok",false) and not fixture.active(),"Pause did not synchronously cancel")
	complete(fixture,fixture.requests.back(),body)
	need(not output(app).text.contains("model:1"),"Paused response appeared")
	core.pause_dispatch(false)
	scan.pressed.emit()
	approve(fixture)
	app.queue_free()
	await process_frame
	await process_frame
	need(not fixture.active(),"Scene exit retained request")
	if failures.is_empty():
		print("LOCAL_AI_INVENTORY_OK")
		quit()
	else:
		for why in failures: printerr(why)
		quit(1)
