extends SceneTree
const StatusPanel = preload("res://broadcast_panel.gd")
var errors := PackedStringArray()
const GOOD := '{"version":"liminal-obs-overlay/1","providers":{"twitch":"live","youtube":"unknown","kick":"disconnected"}}'
const TOKEN := "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"

func _initialize() -> void:
	call_deferred("_test")

func need(ok: bool,message: String) -> void:
	if not ok: errors.append(message)

func key(code: Key) -> void:
	for pressed in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.physical_keycode = code
		event.pressed = pressed
		root.push_input(event,true)

func walk(scene: Node, direction: Vector3, steps: int) -> void:
	for i in steps:
		await physics_frame
		scene._move(direction)

func reply(body: String, extra: String = "", code: String = "200 OK") -> PackedByteArray:
	return ("HTTP/1.1 "+code+"\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: "+str(body.length())+"\r\nConnection: close\r\n"+extra+"\r\n"+body).to_ascii_buffer()

func exchange(panel: Control, server: TCPServer, response: PackedByteArray, fragmented: bool=false) -> void:
	var port := server.get_local_port()
	panel.source.grab_focus()
	panel.source.text = "http://127.0.0.1:%d/overlay/" % port + TOKEN
	key(KEY_TAB)
	need(panel.read_button.has_focus(),"Read not reached by Tab.")
	key(KEY_ENTER)
	need(panel._peer != null and panel.source.text.is_empty(),"Manual read did not immediately clear capability.")
	var until := Time.get_ticks_msec()+1500
	while not server.is_connection_available() and Time.get_ticks_msec()<until: await process_frame
	need(server.is_connection_available(),"No actual local socket request.")
	if not server.is_connection_available(): return
	var peer := server.take_connection()
	var request := PackedByteArray()
	while Time.get_ticks_msec()<until:
		peer.poll()
		var count := peer.get_available_bytes()
		if count > 0: request.append_array(peer.get_partial_data(count)[1])
		if request.get_string_from_ascii().ends_with("\r\n\r\n"): break
		await process_frame
	need(request.get_string_from_ascii()=="GET /overlay/"+TOKEN+"/state HTTP/1.1\r\nHost: 127.0.0.1:"+str(port)+"\r\nAccept: application/json\r\nConnection: close\r\n\r\n","Actual exact local GET framing differs.")
	if fragmented:
		peer.put_data(response.slice(0,22))
		await create_timer(0.05).timeout
		peer.put_data(response.slice(22))
	else: peer.put_data(response)
	# Exercise normal server close and no late repaint.
	peer.disconnect_from_host()
	while panel._peer != null and Time.get_ticks_msec()<until: await process_frame
	need(panel._peer==null and panel._send.is_empty() and panel._response.is_empty(),"Read failed to settle and discard transport buffers.")

func _real_overlay_fixture() -> void:
	var panel := StatusPanel.new()
	root.add_child(panel)
	panel.open()
	panel.source.text = OS.get_environment("LIMINAL_SYNTHETIC_OBS_URL")
	key(KEY_TAB)
	key(KEY_ENTER)
	var until := Time.get_ticks_msec()+4000
	while panel._peer != null and Time.get_ticks_msec()<until: await process_frame
	need(panel.status.text.contains("Twitch: Connected") and panel.status.text.contains("YouTube: Unknown") and panel.status.text.contains("Kick: Disconnected"),"Actual OBS source fixture projection not read.")
	need(panel.source.text.is_empty() and panel._peer==null and panel._send.is_empty() and panel._response.is_empty(),"Actual source capability retained by reader.")
	panel.close()

func _test() -> void:
	root.size = Vector2i(960,600)
	if "real-overlay" in OS.get_cmdline_user_args():
		await _real_overlay_fixture()
		_finish()
		return
	var scene = (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	await physics_frame
	var city = scene.city
	var panel = scene.broadcast_panel
	need(not city.registry.is_empty() and city.get_node_or_null("BroadcastAnnex")!=null,"Studio registry or physical hall missing.")
	# Actual walking from City through Transit station into studio.
	scene._open_directory()
	scene._visit("city")
	await walk(scene,Vector3.BACK,350)
	await walk(scene,Vector3.RIGHT,530)
	await walk(scene,Vector3.FORWARD,65)
	await walk(scene,Vector3.LEFT,58)
	await walk(scene,Vector3.FORWARD,425)
	await walk(scene,Vector3.RIGHT,80)
	await walk(scene,Vector3.FORWARD,32)
	need(scene.active_room=="broadcast" and absf(scene.walker.position.y-0.9)<0.01 and city.interact_at(scene.walker.position)==city.BROADCAST_SERVICE,"Actual Broadcast approach failed: "+str(scene.walker.position))
	need(not scene.city_atmosphere.outside() and not scene.city_overview.available(),"Indoor Broadcast showed outdoor mode.")
	for point in [Vector3(20.7,0.9,90.5),Vector3(26.4,0.9,84),Vector3(20,0.9,70),Vector3(28,0.9,70),Vector3(34.4,0.9,69)]:
		need(scene.walker.test_move(Transform3D(Basis.IDENTITY,point),Vector3.ZERO,null,0.001,true),"Required solid boundary absent: "+str(point))
	need(not scene.walker.test_move(Transform3D(Basis.IDENTITY,Vector3(24,0.9,90.5)),Vector3.ZERO,null,0.001,true),"Studio passage obstructed.")
	var initial: Vector3 = scene.walker.position
	key(KEY_F)
	need(panel.is_open() and panel.source.has_focus() and panel._peer==null,"F opened neither explicit reader nor inert initial state.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		await process_frame
		await process_frame
		for control in [panel.source,panel.read_button,panel.cancel_button,panel.close_button,panel.status]:
			need(root.get_visible_rect().encloses(control.get_global_rect()),"Panel clipped: "+str(size))
	root.size=Vector2i(960,600)
	for bad in ["http://localhost:123/overlay/"+TOKEN,"https://127.0.0.1:123/overlay/"+TOKEN,"http://127.0.0.1:0001/overlay/"+TOKEN,"http://127.0.0.1:65536/overlay/"+TOKEN,"http://127.0.0.1:123/overlay/"+TOKEN+"/state","http://127.0.0.1:123/overlay/"+TOKEN+"?x","http://127.0.0.1:123/overlay/"+TOKEN+"\n","http://127.0.0.1:123/overlay/"+TOKEN+"#x"]:
		need(StatusPanel.endpoint(bad).is_empty(),"Wrong URL accepted.")
	need(StatusPanel.endpoint("http://127.0.0.1:65535/overlay/"+TOKEN).port==65535,"Valid exact URL refused.")
	for invalid in [GOOD.replace('"kick":"disconnected"','"twitch":"unknown"'),GOOD.replace('"live"','"broadcasting"'),GOOD+' ',GOOD.replace('"live"','{"value":"live"}'),GOOD.replace('"kick"','"private"')]:
		need(StatusPanel.projection(invalid.to_ascii_buffer()).is_empty(),"Invalid fixed projection accepted.")
	var server := TCPServer.new()
	if server.listen(0,"127.0.0.1") != OK:
		need(false,"Local fixture could not bind.")
		_finish()
		return
	await exchange(panel,server,reply(GOOD),true)
	need(panel.status.text.contains("Twitch: Connected") and panel.status.text.contains("YouTube: Unknown") and panel.status.text.contains("Kick: Disconnected") and not panel.status.text.contains(TOKEN),"Valid exact projection did not display truthful statuses: "+panel.status.text)
	# Editing clears result synchronously; re-read only by explicit action.
	key(KEY_TAB) # close
	key(KEY_TAB) # source
	need(panel.source.has_focus() and not panel.status.text.contains("Connected") and panel._peer==null,"Old result not cleared on re-entry.")
	for response in [reply(GOOD,"Location: http://127.0.0.1:1/\r\n","302 Found"),reply("x".repeat(257)),reply(GOOD,"Content-Length: 1\r\n"),reply(GOOD,"Content-Encoding: gzip\r\n"),reply(GOOD,"Via: 1.1 local-proxy\r\n"),reply(GOOD,"Forwarded: for=127.0.0.1\r\n"),reply(GOOD,"X-Forwarded-Host: bogus\r\n"),reply(GOOD,"Proxy-Authenticate: Basic\r\n"),reply(GOOD,"X-Invalid: x\ny\r\n"),reply(GOOD.replace('"kick":"disconnected"','"twitch":"unknown"')),reply(GOOD,"X-Long: "+"x".repeat(8192)+"\r\n")]:
		await exchange(panel,server,response)
		need(panel.status.text.contains("unavailable") and not panel.status.text.contains("Connected"),"Malformed/redirect/oversize response accepted.")
		need(not server.is_connection_available(),"Unexpected retry or redirect.")
	# Start an actual stalled request then Escape; never repaint delayed response.
	panel.source.grab_focus()
	panel.source.text="http://127.0.0.1:%d/overlay/" % server.get_local_port()+TOKEN
	key(KEY_TAB)
	key(KEY_ENTER)
	var limit := Time.get_ticks_msec()+1000
	while not server.is_connection_available() and Time.get_ticks_msec()<limit: await process_frame
	need(server.is_connection_available(),"Stalled request did not connect.")
	var stalled := server.take_connection()
	key(KEY_ESCAPE)
	need(not panel.is_open() and panel._peer==null and panel.source.text.is_empty() and scene.directory_button.has_focus() and scene.walker.position==initial,"Escape did not cancel and clear physical desk.")
	if stalled!=null:
		stalled.put_data(reply(GOOD))
		stalled.disconnect_from_host()
	await create_timer(0.1).timeout
	need(not panel.status.text.contains("Connected"),"Cancelled request repainted.")
	# Conventional terminal without travel, old route indices unchanged.
	scene._open_directory()
	for i in 26: key(KEY_TAB)
	need(scene.broadcast_entry.has_focus(),"Conventional entry inaccessible.")
	key(KEY_ENTER)
	need(panel.is_open() and panel._peer==null and panel.source.text.is_empty() and scene.walker.position==initial,"Conventional opening changed location or read.")
	await exchange(panel,server,reply(GOOD))
	panel._display_until = Time.get_ticks_msec()-1
	await process_frame
	need(panel.status.text.contains("expired") and not panel.status.text.contains("Connected"),"Displayed status failed expiry.")
	key(KEY_ESCAPE)
	need(scene.broadcast_entry.has_focus() and scene.directory_panel.visible,"Close did not restore exact conventional focus.")
	# Explicit direct Visit shortcut refuses actual obstruction before transfer.
	key(KEY_ESCAPE)
	scene._open_directory()
	for i in 25: key(KEY_TAB)
	need(root.gui_get_focus_owner().text == "Visit Broadcast studio","Visit route focus index changed.")
	scene._solid(city.BROADCAST_START,Vector3(0.8,1.6,0.8),Color.WHITE)
	var block: Node = scene.get_child(scene.get_child_count()-1)
	await physics_frame
	key(KEY_ENTER)
	need(scene.directory_panel.visible and scene.walker.position==initial and scene.directory_room.text.contains("obstructed"),"Direct route bypassed actual obstacle.")
	block.queue_free()
	await process_frame
	await physics_frame
	key(KEY_ENTER)
	need(scene.walker.position==city.BROADCAST_START and not scene.directory_panel.visible,"Direct checked route failed.")
	server.stop()
	need(not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD) and not FileAccess.file_exists("user://"+city.SAVE),"Broadcast wrote persistent profile.")
	_finish()

func _finish() -> void:
	for fail in errors: printerr(fail)
	if errors.is_empty(): print("GODOT_3D_BROADCAST_OK")
	quit(0 if errors.is_empty() else 1)
