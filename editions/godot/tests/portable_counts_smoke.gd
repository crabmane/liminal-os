extends SceneTree
const Station=preload("res://Main.tscn")
const Counts=preload("res://src/portable_counts_review.gd")
const ENTRY:="Review portable operations / workforce"
const BASELINE:="Portable counts synthetic baseline"
var failures:=PackedStringArray()

func _initialize() -> void: _run.call_deferred()
func need(ok: bool,message: String) -> void:
	if not ok: failures.append(message)

func key(station: Node,code: Key,ctrl:=false,shift:=false,character:=0) -> void:
	for pressed in [true,false]:
		var event:=InputEventKey.new()
		event.keycode=code
		event.ctrl_pressed=ctrl
		event.shift_pressed=shift
		event.unicode=character
		event.pressed=pressed
		station.get_viewport().push_input(event)

func button(station: Node,caption: String) -> Button:
	for child: Node in station.features.get_children():
		if child is Button and child.text==caption: return child
	return null

func tab_to(station: Node,caption: String) -> bool:
	for i in 150:
		var control:=station.get_viewport().gui_get_focus_owner()
		if control is Button and control.text==caption: return true
		key(station,KEY_TAB)
	return false

func open_action(station: Node,caption: String) -> void:
	need(tab_to(station,caption),"Action not keyboard reachable: "+caption)
	if tab_to(station,caption): key(station,KEY_ENTER)

func paste_review(station: Node,input: String) -> void:
	var source: TextEdit=station.portable_counts_source
	source.grab_focus()
	source.text=input
	await process_frame
	key(station,KEY_TAB)
	need(station.portable_counts_review_button.has_focus(),"Review action not reachable from input.")
	key(station,KEY_ENTER)
	await process_frame

func empty_now(station: Node) -> bool:
	return station.portable_counts_source.text.is_empty() and station.portable_counts_result.text.is_empty() and not station.portable_counts_source.has_undo() and not station.portable_counts_result.has_undo()

func route(ground: Control,from: Vector2i,to: Vector2i) -> Array:
	var queue: Array=[from]
	var previous: Dictionary={from:from}
	while not queue.is_empty():
		var here: Vector2i=queue.pop_front()
		if here==to:
			var out: Array=[]
			while here!=from:
				var before: Vector2i=previous[here]
				out.push_front(here-before)
				here=before
			return out
		for delta: Vector2i in [Vector2i.LEFT,Vector2i.RIGHT,Vector2i.UP,Vector2i.DOWN]:
			var next:=here+delta
			if ground.open(next) and not previous.has(next):
				previous[next]=here
				queue.append(next)
	return []

func _run() -> void:
	root.size=Vector2i(960,600)
	var station: Node=Station.instantiate()
	root.add_child(station)
	await process_frame
	var args:=OS.get_cmdline_user_args()
	var stage: String=args[0]
	var inputs: Array=JSON.parse_string(FileAccess.get_file_as_string(args[1]))
	if stage=="review":
		need(station.profile.set_value("notes",BASELINE,"Synthetic saved note") == OK,"Baseline fixture did not save.")
	else:
		need(station.profile.state.notes.get(BASELINE)=="Synthetic saved note","Reopened baseline note missing.")
	var prior: Dictionary=station.profile.state.duplicate(true)
	var bytes:=FileAccess.get_file_as_bytes(station.profile.path)
	key(station,KEY_F6)
	need(station.title.text=="Multiverse World Directory","F6 directory unavailable.")
	open_action(station,"AFTERHOURS operations floor")
	need(station.title.text=="AFTERHOURS · Operations Floor" and button(station,"Measured operations report")!=null,"Original operations floor/report changed.")
	open_action(station,ENTRY)
	need(station.title.text=="Portable operations / workforce" and empty_now(station) and station.portable_counts_source.has_focus(),"Portable review entry missing or nonempty.")
	if stage=="review":
		for i in inputs.size():
			var row: Dictionary=inputs[i]
			await paste_review(station,row.text)
			var result: Dictionary=Counts.review(row.text)
			need(result.ok==row.valid,"Unexpected parser outcome: "+str(i))
			if row.valid:
				need(station.portable_counts_result.text==Counts.format_review(result) and station.portable_counts_result.text.contains(row.text.sha256_text()) and not station.portable_counts_result.text.contains("PRIVATE"),"Valid historical review failed: "+str(i))
			else:
				need(station.portable_counts_result.text.begins_with("Not reviewed:"),"Malformed source showed historical report: "+str(i))
		await paste_review(station,inputs[0].text)
		for size in [Vector2i(960,600),Vector2i(600,960)]:
			root.size=size
			await process_frame
			for control: Control in [station.portable_counts_source,station.portable_counts_review_button,station.portable_counts_result,button(station,"Clear pasted counts"),button(station,"Back to Operations Floor")]:
				control.grab_focus()
				await process_frame
				await process_frame
				var bounds: Rect2=station.features.get_parent().get_global_rect()
				var actual:=control.get_global_rect()
				need(actual.position.x>=bounds.position.x-1 and actual.end.x<=bounds.end.x+1 and actual.position.y>=bounds.position.y-1 and actual.end.y<=bounds.end.y+1,"Compact control clipped: "+str(size)+" "+str(control))
		# Same frame: return to editable source, type, tab to result, select all.
		station.portable_counts_review_button.grab_focus()
		key(station,KEY_TAB,false,true)
		key(station,KEY_X,false,false,120)
		key(station,KEY_TAB)
		key(station,KEY_TAB)
		key(station,KEY_A,true)
		need(station.portable_counts_result.has_focus() and station.portable_counts_result.text.is_empty() and station.portable_counts_result.get_selected_text().is_empty() and not station.portable_counts_result.has_undo(),"Stale report still selectable.")
		await paste_review(station,inputs[0].text)
		var old_source: TextEdit=station.portable_counts_source
		var old_result: TextEdit=station.portable_counts_result
		key(station,KEY_F6)
		need(old_source.text.is_empty() and old_result.text.is_empty() and not old_source.has_undo() and not old_result.has_undo() and station.portable_counts_source==null,"F6 did not synchronously clear input/result/undo.")
		root.size=Vector2i(960,600)
		# City reference shortcut; tampered registry must not offer it.
		open_action(station,"Infinite City · cross-edition directory")
		open_action(station,ENTRY)
		need(empty_now(station),"City shortcut retained prior report.")
		await paste_review(station,inputs[1].text)
		open_action(station,"Back to City directory")
		need(station.title.text=="Infinite City · directory" and station.portable_counts_source==null,"City return did not clear.")
		# Walk the mall floor to Residences (actual keyboard path) and open Crew
		# Quarters. All other existing tools remain available without travel.
		key(station,KEY_F6)
		station.floor_button.grab_focus()
		key(station,KEY_ENTER)
		var ground: Control=station.floor_view
		need(ground.visible and ground.has_focus(),"Physical floor inaccessible.")
		var pos: Array=station.atlas.data.rooms.residence.at
		var goal:=Vector2i(int(pos[0]),int(pos[1]))
		var arrows: Dictionary={Vector2i.LEFT:KEY_LEFT,Vector2i.RIGHT:KEY_RIGHT,Vector2i.UP:KEY_UP,Vector2i.DOWN:KEY_DOWN}
		for delta: Vector2i in route(ground,ground.focus,goal): key(station,arrows[delta])
		for i in 100:
			if ground.tile==goal: break
			await create_timer(.1).timeout
		need(ground.tile==goal and ground.has_focus(),"Physical walk to Residences failed.")
		key(station,KEY_ENTER)
		need(button(station,"Crew Permissions")!=null,"Residences did not open Crew Quarters.")
		open_action(station,ENTRY)
		need(empty_now(station),"Physical review retained prior report.")
		await paste_review(station,inputs[2].text)
		need(station.portable_counts_result.text.contains(inputs[2].text.sha256_text()),"Physical review did not parse real assigned report.")
	else:
		# A new process must start with an empty review and exact saved note.
		need(empty_now(station),"Prior input or result survived process restart.")
		open_action(station,"Back to Operations Floor")
		if stage=="invalid":
			key(station,KEY_F6)
			open_action(station,"Infinite City · cross-edition directory")
			need(button(station,ENTRY)==null,"Tampered City registry enabled City shortcut.")
	need(station.profile.state==prior and FileAccess.get_file_as_bytes(station.profile.path)==bytes,"Review changed actual profile.")
	for failure: String in failures: printerr(failure)
	if failures.is_empty(): print("GODOT_2D_PORTABLE_COUNTS_OK:"+stage)
	quit(0 if failures.is_empty() else 1)
