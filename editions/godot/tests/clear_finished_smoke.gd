extends SceneTree
## Run with -- --hr-smoke to use an isolated profile. Fills the task board, clears finished tasks
## through the page, and reads the copy and the reopened profile back. The model replies are put on
## the board by the script. Never sends a model request.
const Station = preload("res://Main.tscn")
const Profile = preload("res://src/profile.gd")
const Workbench = preload("res://src/workbench.gd")
const Somnia = preload("res://src/somnia.gd")
const CLEAR := "Save a copy and clear the chosen tasks"

var said := PackedStringArray()
var finished := false

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	if not "--hr-smoke" in OS.get_cmdline_user_args():
		quit(1)
		return
	var station := Station.instantiate()
	root.add_child(station)
	_check(station)
	# A script error ends the check early and says nothing by itself.
	_need(finished,"The check did not reach its end.")
	for problem in said: printerr(problem)
	print("GODOT_CLEAR_FINISHED_OK" if said.is_empty() else "GODOT_CLEAR_FINISHED_FAILED")
	quit(0 if said.is_empty() else 1)

func _need(what: bool, message: String) -> void:
	if not what: said.append(message)

func _button(station: Node, caption: String) -> Button:
	for item in station.features.get_children():
		if item is Button and item.text == caption: return item
	return null

func _press(station: Node, caption: String) -> void:
	var found := _button(station,caption)
	_need(found != null and not found.disabled,"Missing action " + caption)
	if found != null and not found.disabled: found.pressed.emit()

func _page(station: Node) -> PackedStringArray:
	var lines := PackedStringArray()
	for item in station.features.get_children():
		if item is Label or item is Button: lines.append(item.text)
	return lines

func _ticks(station: Node) -> Dictionary:
	var found := {}
	for item in station.features.get_children():
		if item is CheckBox: found[int(item.text.trim_prefix("#").get_slice(" ",0))] = item
	return found

func _done(board: RefCounted, crew: String, title: String = "Sample", after: int = 0) -> int:
	var id: int = board.add(title,"fixture",crew,"",after).id
	_need(board.run(id,board.preview(id).fingerprint).get("ok",false),"A sample did not run.")
	return id

func _answer(board: RefCounted, crew: String, reply: Dictionary) -> int:
	var id: int = board.add("Question","local_model",crew).id
	_need(board.start_model(id,board.preview(id).fingerprint).get("ok",false) and board.finish_model(id,reply).get("ok",false),"A model task did not end.")
	return id

func _numbers(board: RefCounted) -> Array:
	return board.tasks().map(func(job: Dictionary) -> int: return int(job.id))

func _plain(value: Variant) -> String:
	return JSON.stringify(JSON.parse_string(JSON.stringify(value)),"",true)

func _check(station: Node) -> void:
	var core: Node = station.core
	var board: RefCounted = core.workbench
	var ledger: RefCounted = station.afterhours
	var home: String = ProjectSettings.globalize_path(core.profile.path.get_base_dir())
	_need(core.profile.path.begins_with("user://smoke-") and board.tasks().is_empty(),"The profile is not a new one.")
	station._task_board()
	_need(_button(station,"Clear finished tasks") == null,"An empty board offers to clear it.")
	var wren: String = core.permissions.roster.hire("wren","June").id
	for right: String in ["offline_fixture","local_model"]: core.permissions.set_permission(wren,right,true)
	var plain := _done(board,"June","Plain one")
	var needed := _done(board,"Kit","Needed one")
	var waiting: int = board.add("Waiting one","fixture","Moss","",needed).id
	var answered := _answer(board,wren,{"answer":"The whole answer.","provider":"ollama","model":"made-up","usage":{"input":100,"output":10}})
	var failed := _answer(board,wren,{"error":"No answer."})
	var off: int = board.add("Called off","fixture","Moss").id
	board.cancel(off)
	var later := _done(board,"June","Later one",plain)
	# Three passed between departments: one not acknowledged, one that can have a follow-up, one that has it.
	var from: String = ledger.assignment("Kit")
	var to: String = ledger.assignment("June")
	_need(from != to,"Kit and June share a department.")
	var sent := []
	for title: String in ["Sent one","Received one","Followed one"]:
		var id := _done(board,"Kit",title)
		_need(ledger.link_task(from,id).get("ok",false) and ledger.create_handoff(from,to,id,ledger.preview_handoff(from,to,id).proof).get("ok",false),"A handoff was not made.")
		sent.append(id)
	for id: int in sent.slice(1):
		for row: Dictionary in ledger.handoffs(to):
			if row.id == id: _need(ledger.receive_handoff(to,id,row.revision).get("ok",false),"A handoff was not received.")
	_need(ledger.queue_followup(to,sent[2],"June",ledger.preview_followup(to,sent[2],"June").proof).get("ok",false),"No follow-up was queued.")
	var followup: int = _numbers(board).back()
	_need(station.rail_desk.save("june",station.RailDesk.MODES[0],"",plain,station.rail_desk.desk("june").revision).get("ok",false),"The desk was not saved.")
	# One that is running, one whose title turns the line around, and one named like a SOMNIA follow-up.
	var asked: int = board.add("Asked now","local_model",wren).id
	_need(board.start_model(asked,board.preview(asked).fingerprint).get("ok",false),"A model task did not start.")
	var turned := _done(board,"June","abc\u202Edef")
	var again_from := _done(board,"June",Somnia.FOLLOWUP_TITLE,plain)
	# Fill it.
	while board.tasks().size() < 64: board.cancel(board.add("Filler","fixture","Moss").id)
	var full: Dictionary = board.add("One more","fixture","June")
	_need(full.get("error","") == "The board is full: 64 tasks. Clear finished tasks off it first.","A full board says: " + str(full))
	var before: Array = board.tasks()
	var logged: int = board.board.events.size()
	station._task_board()
	_press(station,"Clear finished tasks")
	var ticks := _ticks(station)
	var page := _page(station)
	var stay := [needed,waiting,sent[0],sent[2],followup,asked]
	_need(ticks.keys() == _numbers(board).filter(func(id: int) -> bool: return id not in stay),"The page offers " + str(ticks.keys()))
	_need(_button(station,CLEAR).disabled and "Chosen: 0 of 58" in page and ticks.values().all(func(tick: CheckBox) -> bool: return not tick.button_pressed),"Something is chosen before anybody chose.")
	for line: String in ["#%d · Needed one · done\nTask #%d waits for it." % [needed,waiting],"#%d · Sent one · done\nIts department handoff is not acknowledged yet." % sent[0],
			"#%d · Followed one · done\nTask #%d waits for it." % [sent[2],followup],"#%d · Question · wren · %s · done" % [answered,wren.right(8)],
			"#%d · abc[U+202E]def · June · done" % turned,"SOMNIA can offer another follow-up to task #%d afterwards, if that one stays." % plain,
			"It is pinned at June’s carriage desk. The pin stays behind and shows nothing."]:
		_need(line in page,"The page does not say: " + line + " in " + str(page))
	for part: String in ["The board holds 64 tasks and has 64.","saved whole to a file beside this profile, with their replies","This app cannot put them back.","Nothing is sent anywhere.","so these leave those counts.","Handoffs and model requests already recorded are still counted."]:
		_need(part in "\n".join(page),"The page does not say: " + part)
	var after_row := page.slice(page.find("#%d · Received one · Kit · done" % sent[1]) + 1)
	_need(after_row.slice(0,2) == PackedStringArray(["Its department link goes too.","No follow-up can be prepared for its department handoff afterwards."]),"What goes with it is not said: " + str(after_row.slice(0,2)))
	_press(station,"Choose all")
	_need("Chosen: 58 of 58" in _page(station) and not _button(station,CLEAR).disabled,"Not all are chosen.")
	_press(station,"Choose none")
	_need("Chosen: 0 of 58" in _page(station) and _button(station,CLEAR).disabled,"Some are still chosen.")
	# Those that must stay, and anything out of date or already gone, are refused, and no copy is left behind.
	var review: Dictionary = station.board_clearing.review()
	var folders := _copies(home)
	for wrong: Array in [[],[needed],[waiting],[sent[0]],[plain,followup],[asked],[9999]]:
		_need(station.board_clearing.confirm(wrong,review.proof).get("error","") == "Choose at least one of the listed tasks.","These were cleared: " + str(wrong))
	_need(station.board_clearing.confirm([plain],"").has("error") and board.clear([needed],{}).has("error") and board.clear([waiting],{}).has("error") and board.clear([asked],{}).has("error"),"A task was cleared without its review.")
	# The save fails: the board, the departments and the disk are as before.
	var state := _plain(core.profile.state)
	var path: String = core.profile.path
	core.profile.path = "user://no-such-folder/profile.json"
	_need(station.board_clearing.confirm([plain],review.proof).get("error","") == "The copy could not be saved, so nothing was cleared.","A failed copy says something else.")
	# A folder where the profile should be: the copy can be written and the board cannot.
	core.profile.path = path.get_base_dir().path_join("blocked")
	DirAccess.make_dir_recursive_absolute(core.profile.path + "/inside")
	var blocked: String = station.board_clearing.confirm([plain],review.proof).get("error","")
	_need(blocked.begins_with("Could not save the task board: ") and blocked.ends_with(" Nothing was cleared."),"A failed save says: " + blocked)
	DirAccess.remove_absolute(core.profile.path + "/inside")
	DirAccess.remove_absolute(core.profile.path)
	core.profile.path = path
	_need(_plain(core.profile.state) == state and _copies(home) == folders and board.tasks() == before,"A refusal changed something.")
	# Clear five.
	var picks := [plain,answered,failed,off,sent[1]]
	for id: int in picks: ticks[id].button_pressed = true
	_need("Chosen: 5 of 58" in _page(station),"Five are not chosen.")
	_press(station,CLEAR)
	_need(station.status.text == "5 tasks were cleared off the board." and "Queue a new task" in _page(station),"Clearing says: " + station.status.text)
	var left := before.filter(func(job: Dictionary) -> bool: return int(job.id) not in picks)
	_need(board.tasks() == left and board.board.events.size() == logged + 1 and board.board.events.back().action == "5 finished tasks cleared","The board is not the rest of it.")
	var file: String = station.info.text.trim_prefix("Copy saved to: ")
	var copy: Variant = JSON.parse_string(FileAccess.get_file_as_string(file))
	_need(file.get_file() == "cleared-tasks.json" and _copies(home).size() == folders.size() + 1 and copy is Dictionary,"There is no copy at " + file)
	if copy is Dictionary:
		var gone := before.filter(func(job: Dictionary) -> bool: return int(job.id) in picks)
		_need(_plain(copy.tasks.map(func(row: Dictionary) -> Dictionary: return row.task)) == _plain(gone),"The copy is not what was cleared.")
		_need(copy.tasks[1].owner == "wren" and copy.tasks[1].activity.map(func(row: Dictionary) -> String: return row.action) == ["queued","model dispatch started","done"],"The copy does not say whose it was and what happened.")
	# Links go with the tasks, handoffs stay and say so.
	var kept: Dictionary = core.profile.state.afterhours
	_need(kept.links.map(func(id: Variant) -> int: return int(id)) == [sent[0],sent[2],followup] and kept.handoffs.size() == 3 and not ledger.unreadable(),"The department ledger is wrong: " + str(kept))
	station._department(to)
	_need(Array(_page(station)).any(func(line: String) -> bool: return "Received one" in line and "source cleared off the board" in line) and _button(station,"Prepare Arcade follow-up for #%d…" % sent[1]) == null,"The department does not say that the source is gone.")
	station._task_details(later)
	_need("Came after task #%d, which was cleared off the board." % plain in _page(station),"The later task does not say what it came after.")
	# There is room again, a number is never used twice, and a new start reads the same.
	var fresh: Dictionary = board.add("One more","fixture","June")
	_need(fresh.get("id",0) == 65,"The new task is " + str(fresh))
	var again := Workbench.new(Profile.new(core.profile.path),false)
	_need(not again.unreadable and _plain(again.tasks()) == _plain(board.tasks()),"A new start does not read the same board.")
	# An older review, a read-only copy and records that cannot be read.
	_need(station.board_clearing.confirm([later],review.proof).get("error","") == "The board changed. Review the finished tasks again.","An old review was used.")
	review = station.board_clearing.review()
	_need(ledger.link_task(ledger.assignment("June"),again_from).get("ok",false) and station.board_clearing.confirm([again_from],review.proof).get("error","") == "The board changed. Review the finished tasks again.","A review from before a new link was used.")
	core.profile.read_only = true
	station._clear_finished()
	_ticks(station)[later].button_pressed = true
	_need(_button(station,CLEAR).disabled and station.board_clearing.confirm([later],station.board_clearing.review().proof).get("error","") == "This instance is read-only.","A read-only copy cleared a task.")
	core.profile.read_only = false
	station._clear_finished()
	_ticks(station)[again_from].button_pressed = true
	_press(station,CLEAR)
	_need(station.status.text == "1 task was cleared off the board.","Clearing one says: " + station.status.text)
	var single: String = station.info.text.trim_prefix("Copy saved to: ")
	DirAccess.remove_absolute(single)
	DirAccess.remove_absolute(single.get_base_dir())
	var good: Dictionary = core.profile.state.afterhours
	core.profile.state.afterhours = {"links":"none"}
	_need(station.board_clearing.review().get("error","") == "The department ledger could not be read, so nothing can be cleared.","A ledger that cannot be read was used.")
	core.profile.state.afterhours = good
	board.unreadable = true
	_need(station.board_clearing.review().get("error","") == Workbench.UNREADABLE,"A board that cannot be read was used.")
	board.unreadable = false
	DirAccess.remove_absolute(file)
	DirAccess.remove_absolute(file.get_base_dir())
	finished = true

func _copies(home: String) -> Array:
	return Array(DirAccess.get_directories_at(home)).filter(func(name: String) -> bool: return name.begins_with("cleared-tasks-"))
