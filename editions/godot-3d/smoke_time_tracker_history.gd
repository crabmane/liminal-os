extends SceneTree
const Review=preload("res://time_tracker_review.gd")
const OperationsPanel=preload("res://operations_panel.gd")
var errors:=PackedStringArray()

func _initialize() -> void:
	_run.call_deferred()

func need(ok: bool,message: String) -> void:
	if not ok: errors.append(message)

func key(code: Key) -> void:
	for down: bool in [true,false]:
		var event:=InputEventKey.new()
		event.keycode=code
		event.physical_keycode=code
		event.pressed=down
		root.push_input(event,true)

func reach(target: Control) -> bool:
	for i: int in 100:
		if root.gui_get_focus_owner()==target: return true
		key(KEY_TAB)
	return false

func compact(control: Control) -> bool:
	var rect:=control.get_global_rect()
	return rect.position.x>=0 and rect.position.y>=0 and rect.end.x<=root.get_visible_rect().end.x and rect.end.y<=root.get_visible_rect().end.y

func find_button(host: Node,caption: String) -> Button:
	if host is Button and host.text==caption: return host
	for child: Node in host.get_children():
		var found:=find_button(child,caption)
		if found!=null: return found
	return null

func _run() -> void:
	var args:=OS.get_cmdline_user_args()
	if args.size()!=2 or args[0] not in ["review","reopen"]:quit(2);return
	var corpus:Array=JSON.parse_string(FileAccess.get_file_as_string(args[1]))
	var records:=[]
	for row:Dictionary in corpus:
		var r:=Review.review(row.text)
		need(r.ok==row.valid,"Oracle case mismatch "+str(records.size()))
		if r.ok:
			need(r.total==int(row.total) and r.stopped==int(row.stopped) and r.interrupted==int(row.interrupted) and r.recordedWallMs==int(row.recordedWallMs),"Historical numeric mismatch.")
			need(Review.duration_summary(r)==row.summary and Review.format_review(r).contains(row.summary),"Exact shared duration display mismatch.")
			records.append(r)
		else:records.append({"ok":false})
	print("TIME_TRACKER_ORACLE:",JSON.stringify(records))
	root.size=Vector2i(960,600)
	var scene:Node=(load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	await physics_frame
	var origin:Vector3=scene.walker.position
	var panel:Control=scene.time_tracker_history
	need(reach(scene.directory_button),"Directory not reachable.")
	key(KEY_ENTER)
	await process_frame
	need(scene.directory_panel.visible and compact(scene.directory_panel),"Initial directory overflow.")
	need(reach(scene.time_tracker_entry),"Conventional history route missing.")
	key(KEY_ENTER)
	await process_frame
	need(panel.is_open() and panel.source.has_focus() and panel.source.text.is_empty() and panel.result.text=="No historical counts reviewed.","History not opened empty/focused.")
	need(scene.walker.position==origin and not scene.main_hud.visible,"Opening history moved visitor or left HUD.")
	need(compact(panel) and compact(panel.source) and compact(panel.close_button),"Landscape history overflow.")
	if args[0]=="review":
		var source:TextEdit=panel.source
		var output:Label=panel.result
		var old_review:Button=panel.review_button
		var old_back:Button=panel.close_button
		source.insert_text_at_caret(corpus[1].text)
		need(reach(panel.review_button),"Manual Review unreachable.")
		key(KEY_ENTER)
		await process_frame
		need(output.text.contains(corpus[1].summary) and output.text.contains("Interrupted (duration unknown): 1") and output.text.contains("NOT live or authenticated"),"Actual historical review missing or deferred edit erased it.")
		for index: int in [5,6]:
			need(reach(source),"Edge duration input unreachable.")
			source.text=corpus[index].text
			need(reach(panel.review_button),"Edge duration Review unreachable.")
			key(KEY_ENTER)
			await process_frame
			need(output.text.contains(corpus[index].summary),"Mounted edge duration differs.")
		need(reach(source),"Input unreachable after Review.")
		need(output.text=="No historical counts reviewed.","Input focus retained old count.")
		source.text=corpus.filter(func(row): return not row.valid)[0].text
		need(reach(panel.review_button),"Hostile Review unreachable.")
		key(KEY_ENTER)
		await process_frame
		need(output.text.begins_with("Not reviewed"),"Hostile input accepted.")
		need(reach(panel.clear_button),"Clear unreachable.")
		key(KEY_ENTER)
		need(source.text.is_empty() and not source.has_undo() and source.has_focus(),"Clear did not scrub source/undo/focus.")
		source.insert_text_at_caret("x".repeat(300))
		need(reach(panel.review_button),"Immediate oversized Review unreachable.")
		key(KEY_ENTER)
		need(source.text.is_empty() and not source.has_undo() and panel._reviewed_digest.is_empty() and output.text.begins_with("Not reviewed"),"Immediate oversize accepted or retained.")
		need(reach(panel.clear_button),"Second Clear unreachable.")
		key(KEY_ENTER)
		source.insert_text_at_caret(corpus[3].text)
		need(reach(panel.review_button),"Maximum aggregate Review unreachable.")
		key(KEY_ENTER)
		await process_frame
		need(output.text.contains(corpus[3].summary),"Maximum aggregate not exact.")
		need(not OperationsPanel.review(corpus[3].text).ok,"Existing operations/workforce receiver accepted the distinct history format.")
		need(compact(panel) and compact(output) and compact(panel.close_button),"Landscape reviewed history overflow.")
		root.size=Vector2i(600,960)
		await process_frame
		need(compact(panel) and compact(output) and compact(panel.close_button),"Portrait reviewed history overflow.")
		root.size=Vector2i(960,600)
		await process_frame
		# Escape closes; old direct/submit controls cannot navigate/repaint a newer panel.
		key(KEY_ESCAPE)
		need(scene.directory_panel.visible and scene.time_tracker_entry.has_focus() and source.text.is_empty() and not source.has_undo() and output.text=="No historical counts reviewed.","Escape did not scrub/restore exact directory focus.")
		key(KEY_ENTER)
		need(panel.is_open() and panel.source.text.is_empty() and panel.result.text=="No historical counts reviewed.","Reopen retained report.")
		old_review.pressed.emit()
		old_back.pressed.emit()
		need(panel.is_open() and panel.source.text.is_empty() and panel.result.text=="No historical counts reviewed.","Stale controls affected reopened history.")
		root.size=Vector2i(600,960)
		await process_frame
		need(compact(panel) and compact(panel.source) and compact(panel.close_button),"Portrait history overflow.")
		need(reach(panel.close_button),"Back unreachable.")
		key(KEY_ENTER)
		await process_frame
		need(scene.directory_panel.visible and scene.time_tracker_entry.has_focus() and compact(scene.directory_panel),"Portrait directory Back failed.")
		root.size=Vector2i(960,600)
		await process_frame
		# Existing registered Enterprise operations kiosk via checked shortcut
		# and actual F physical interaction. History is an explicit separate
		# action; it neither changes registry nor accepts workforce URLs.
		var enterprise:=find_button(scene.directory_panel,"Visit Enterprise annex")
		need(enterprise!=null and reach(enterprise),"Enterprise route unavailable.")
		key(KEY_ENTER)
		await physics_frame
		need(scene.active_room=="enterprise" and scene.city.interact_at(scene.walker.position)=="operations-report","Registered operations kiosk approach failed.")
		var kiosk:Vector3=scene.walker.position
		key(KEY_F)
		need(scene.operations_panel.is_open() and not panel.is_open(),"Physical F did not open existing operations review.")
		scene.operations_panel._source.insert_text_at_caret("Private operations fixture, not transferred.")
		need(reach(scene.operations_panel._history_entry),"Physical operations history action unreachable.")
		key(KEY_ENTER)
		need(panel.is_open() and panel.source.has_focus() and not scene.operations_panel.is_open() and scene.operations_panel._source.text.is_empty() and not scene.operations_panel._source.has_undo(),"Physical explicit transition did not scrub old operations review.")
		need(scene.walker.position==kiosk and panel.source.text.is_empty(),"Physical history moved visitor or carried source.")
		panel.source.insert_text_at_caret(corpus[0].text)
		need(reach(panel.review_button),"Physical history Review unavailable.")
		key(KEY_ENTER)
		await process_frame
		need(panel.result.text.contains(corpus[0].summary),"Empty report fabricated measured duration.")
		key(KEY_ESCAPE)
		need(scene.directory_button.has_focus() and scene.walker.position==kiosk and not panel.is_open(),"Physical history exit moved visitor or lost focus.")
		scene.time_tracker_entry.pressed.emit()
		scene.operations_panel._history_entry.pressed.emit()
		need(not panel.is_open() and scene.main_hud.visible,"Hidden launch controls opened History.")
	if panel.is_open(): key(KEY_ESCAPE)
	if scene.directory_panel.visible: scene._close_directory()
	# Independent Agent Annex original history station. Existing signed
	# Crew route is preserved; station is a passive 7-mesh/2-label object.
	scene._open_city_map()
	scene._travel_city_kiosk("agent.crew")
	await physics_frame
	need(scene.active_room=="agent" and scene.city.interact_at(scene.walker.position)==scene.city.AGENT_SERVICE,"Existing signed crew approach unavailable.")
	key(KEY_H)
	need(not panel.is_open(),"Signed crew kiosk mistakenly opened History.")
	key(KEY_F)
	need(scene.roster_panel.visible,"Old signed crew F route changed.")
	key(KEY_ESCAPE)
	var station:Node3D=scene.city.get_node("AgentAnnex/WorkHistoryStation")
	need(station.get_child_count()==9 and station.get_children().all(func(n):return n is MeshInstance3D or n is Label3D) and station.get_children().filter(func(n):return n is Label3D).size()==2,"Station is not bounded passive geometry and grouped signage.")
	need(scene.location_label.text.contains("press H"),"No visible keyboard instruction.")
	scene.walker.position=Vector3(-6.6,.9,156.02)
	scene.walker.rotation.y=0
	await physics_frame
	key(KEY_H)
	need(not panel.is_open(),"Wrong facing accepted.")
	scene.walker.rotation.y=PI
	await physics_frame
	var physical:Vector3=scene.walker.position
	need(scene._physical_history_available() and scene._city_approach_clear(Vector3(-6.6,.9,156.02)),"History approach is unavailable or obstructed.")
	var modified:=InputEventKey.new()
	modified.keycode=KEY_H
	modified.physical_keycode=KEY_H
	modified.pressed=true
	modified.alt_pressed=true
	root.push_input(modified,true)
	need(not panel.is_open(),"Modified H accepted.")
	scene._open_directory()
	key(KEY_H)
	scene._open_physical_history()
	need(not panel.is_open(),"Modal behind physical entry accepted.")
	scene._close_directory()
	var foreign:=Camera3D.new()
	root.add_child(foreign)
	foreign.make_current()
	key(KEY_H)
	scene._open_physical_history()
	need(not panel.is_open() and root.get_camera_3d()==foreign,"Foreign camera seized.")
	scene.first_person_camera.make_current()
	foreign.queue_free()
	station.hide()
	key(KEY_H)
	need(not panel.is_open() and station.get_children().all(func(n):return not n.is_visible_in_tree()),"Hidden prop or signage remained active.")
	station.show()
	var anchor:Transform3D=station.transform
	station.position.z-=.4
	key(KEY_H)
	need(not panel.is_open(),"Relocated object accepted expected old location.")
	station.transform=anchor
	station.rotation.y=.2
	key(KEY_H)
	need(not panel.is_open(),"Rotated object accepted.")
	station.transform=anchor
	station.name="DetachedHistory"
	var substitute:=Node3D.new()
	substitute.name="WorkHistoryStation"
	substitute.position=station.position
	station.get_parent().add_child(substitute)
	key(KEY_H)
	need(not panel.is_open(),"Same-name substitute accepted.")
	station.get_parent().remove_child(substitute)
	substitute.queue_free()
	station.name="WorkHistoryStation"
	var registry:Dictionary=scene.city.registry
	scene.city.registry={}
	key(KEY_H)
	need(not panel.is_open(),"Invalid registry allowed History station.")
	scene.city.registry=registry
	key(KEY_H)
	need(panel.is_open() and panel.source.has_focus() and panel.source.text.is_empty() and panel.result.text=="No historical counts reviewed." and panel._link==null and panel.close_button.text=="Back to Agent annex" and scene.walker.position.distance_to(physical)<.02,"Physical H not an empty mounted review.")
	root.size=Vector2i(600,960)
	await process_frame
	need(compact(panel) and compact(panel.source) and compact(panel.close_button),"Physical portrait overflow.")
	panel.source.insert_text_at_caret(corpus[1].text)
	need(reach(panel.review_button),"Physical Review inaccessible.")
	key(KEY_ENTER)
	await process_frame
	need(panel.result.text.contains("12345 ms") and panel._link==null,"Direct station not real historical review.")
	var stale_review:Button=panel.review_button
	var stale_back:Button=panel.close_button
	var stale_local:Button=panel.local_button
	var stale_source:TextEdit=panel.source
	var stale_result:Label=panel.result
	need(reach(panel.close_button),"Physical Back inaccessible.")
	key(KEY_ENTER)
	need(not panel.is_open() and stale_source.text.is_empty() and not stale_source.has_undo() and stale_result.text=="No historical counts reviewed." and scene.directory_button.has_focus() and scene.walker.position.distance_to(physical)<.02,"Physical Back failed to scrub and return.")
	scene._open_directory()
	scene._open_time_tracker_history()
	stale_review.pressed.emit()
	stale_back.pressed.emit()
	stale_local.pressed.emit()
	need(panel.is_open() and panel.source.text.is_empty() and panel.result.text=="No historical counts reviewed." and panel._link==null and panel.close_button.text=="Back","Held physical callbacks affected later conventional history.")
	key(KEY_ESCAPE)
	need(scene.directory_panel.visible and scene.time_tracker_entry.has_focus(),"Conventional Escape altered by physical station.")
	scene._close_directory()
	key(KEY_H)
	need(panel.is_open() and panel._link==null and panel.source.text.is_empty(),"Physical reopen retained history or receiver.")
	key(KEY_ESCAPE)
	need(not panel.is_open() and scene.directory_button.has_focus() and scene.walker.position.distance_to(physical)<.02,"Physical Escape did not return visitor.")
	# Exercise repeated actual open/close and deferred disposal. Count actual
	# mesh faces and steady state Godot object monitors (not frame performance).
	var triangles:=0
	for child:Node in station.get_children():
		if child is MeshInstance3D: triangles+=child.mesh.get_faces().size()/3
	need(triangles==84,"Unexpected original geometry triangle count.")
	await process_frame
	await process_frame
	var nodes_before:=int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
	var resources_before:=int(Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT))
	var peak:=nodes_before
	for i:int in 10:
		key(KEY_H)
		need(panel.is_open() and panel.source.text.is_empty() and panel._link==null,"Repeat physical session not fresh.")
		peak=maxi(peak,int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT)))
		key(KEY_ESCAPE)
		await process_frame
		await process_frame
	var nodes_after:=int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
	var resources_after:=int(Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT))
	need(nodes_after==nodes_before and resources_after==resources_before and station.get_child_count()==9,"Repeated sessions retained nodes/resources.")
	print("HISTORY_STATION_LIFETIME triangles=",triangles," nodes=",nodes_before,"->",nodes_after," peak=",peak," resources=",resources_before,"->",resources_after)
	for error:String in errors:printerr(error)
	if errors.is_empty():print("GODOT_3D_TIME_TRACKER_HISTORY_OK:",args[0],":",records.size())
	quit(0 if errors.is_empty() else 1)
