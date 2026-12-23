extends SceneTree
## Run with -- --hr-smoke to use an isolated profile. Fills the department ledger, clears acknowledged
## handoffs through the page, and reads the copy and the reopened profile back. Never sends a request.
const Station = preload("res://Main.tscn")
const Profile = preload("res://src/profile.gd")
const Workbench = preload("res://src/workbench.gd")
const Afterhours = preload("res://src/afterhours.gd")
const OPEN := "Clear acknowledged handoffs"
const CLEAR := "Save a copy and clear the chosen handoffs"
const CHANGED := "The records changed. Review the acknowledged handoffs again."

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
	print("GODOT_CLEAR_HANDOFFS_OK" if said.is_empty() else "GODOT_CLEAR_HANDOFFS_FAILED")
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

func _plain(value: Variant) -> String:
	return JSON.stringify(JSON.parse_string(JSON.stringify(value)),"",true)

func _copies(home: String) -> Array:
	return Array(DirAccess.get_directories_at(home)).filter(func(name: String) -> bool: return name.begins_with("cleared-handoffs-"))

func _done(station: Node, title: String) -> int:
	var board: RefCounted = station.core.workbench
	var id: int = board.add(title,"fixture","Kit").id
	_need(board.run(id,board.preview(id).fingerprint).get("ok",false) and station.afterhours.link_task("engineering",id).get("ok",false),"A sample did not run.")
	return id

func _send(ledger: RefCounted, id: int) -> Dictionary:
	return ledger.create_handoff("engineering","research",id,ledger.preview_handoff("engineering","research",id).get("proof",""))

func _receive(ledger: RefCounted, id: int) -> void:
	for row: Dictionary in ledger.handoffs("research"):
		if row.id == id: _need(ledger.receive_handoff("research",id,row.revision).get("ok",false),"A handoff was not received.")

func _check(station: Node) -> void:
	var core: Node = station.core
	var board: RefCounted = core.workbench
	var ledger: RefCounted = station.afterhours
	var home: String = ProjectSettings.globalize_path(core.profile.path.get_base_dir())
	_need(core.profile.path.begins_with("user://smoke-") and core.profile.state.afterhours.is_empty(),"The profile is not a new one.")
	core.permissions.set_permission("June","offline_fixture",true)
	core.permissions.set_permission("Moss","offline_fixture",false)
	var sent := []
	for title: String in ["Open one","Followed one","Unlinked one","Gone one","abc\u202Edef","Waiting one"]:
		var id := _done(station,title)
		_need(_send(ledger,id).get("ok",false),"A handoff was not made.")
		sent.append(id)
	var waiting: int = sent.back()
	station._afterhours_floor()
	_need(_button(station,OPEN) == null,"Clearing is offered before anything was acknowledged.")
	for id: int in sent.slice(0,5): _receive(ledger,id)
	_need(ledger.queue_followup("research",sent[1],"June",ledger.preview_followup("research",sent[1],"June").proof).get("ok",false),"No follow-up was queued.")
	var followup := int(board.tasks().back().id)
	_need(ledger.unlink_task("engineering",sent[2]).get("ok",false),"The link stayed.")
	_need(station.board_clearing.confirm([sent[3]],station.board_clearing.review().proof).get("ok",false),"The task was not cleared.")
	# Fill it.
	while ledger.review_clearing().held < 48: _need(_send(ledger,_done(station,"Filler")).get("ok",false),"The ledger is full too early.")
	var extra := _done(station,"One more")
	_need(_send(ledger,extra).get("error","") == "The handoff ledger is full: 48 handoffs. Withdraw one that is waiting, or clear acknowledged ones off it first.","A full ledger says: " + str(_send(ledger,extra)))
	var before: Dictionary = core.profile.state.afterhours.duplicate(true)
	var tasks: Array = board.tasks()
	var whole: Dictionary = core.profile.state.duplicate(true)
	station._afterhours_floor()
	_press(station,OPEN)
	var ticks := _ticks(station)
	var page := _page(station)
	_need(ticks.keys() == sent.slice(0,5),"The page offers " + str(ticks.keys()))
	_need(_button(station,CLEAR).disabled and "Chosen: 0 of 5" in page,"Something is chosen before anybody chose.")
	var again := "Its task is still on the board and can be handed off again afterwards."
	var none := "No follow-up was queued for it, and none can be afterwards unless its task is handed off again."
	for row: Array in [[sent[0],"Open one",[none,again]],[sent[1],"Followed one",[again]],[sent[2],"Unlinked one",[none,again]],[sent[3],"Gone one",[]],[sent[4],"abc[U+202E]def",[none,again]]]:
		var line := "#%d · %s · Engineering → Research · received %s UTC" % [row[0],row[1],before.handoffs[str(row[0])].received_utc]
		var at := page.find(line)
		_need(at >= 0,"The page does not say: " + line + " in " + str(page))
		var notes := []
		while at >= 0 and page[at + 1] in [none,again]:
			at += 1
			notes.append(page[at])
		_need(notes == row[2],"%s has the notes %s" % [row[1],notes])
	for part: String in ["The ledger holds 48 handoffs and has 48.","saved to a file beside this profile, with their task titles","This app cannot put them back.","Nothing is sent anywhere.","so these leave its counts.","Tasks, department links and follow-ups already queued stay as they are.","Waiting for a receipt, so staying: 43"]:
		_need(part in "\n".join(page),"The page does not say: " + part)
	_press(station,"Choose all")
	_need("Chosen: 5 of 5" in _page(station) and not _button(station,CLEAR).disabled,"Not all are chosen.")
	_press(station,"Choose none")
	_need("Chosen: 0 of 5" in _page(station) and _button(station,CLEAR).disabled,"Some are still chosen.")
	# A pending one, one that is not there, no choice and no proof are refused, and no copy is left behind.
	var proof: String = ledger.review_clearing().proof
	for wrong: Array in [[],[waiting],[sent[0],waiting],[extra],[9999]]:
		_need(ledger.clear_handoffs(wrong,proof).get("error","") == "Choose at least one of the listed handoffs.","These were cleared: " + str(wrong))
	_need(ledger.clear_handoffs([sent[0]],"").get("error","") == CHANGED,"A handoff was cleared without its review.")
	# Neither a failed copy nor a failed save changes anything.
	var path: String = core.profile.path
	core.profile.path = "user://no-such-folder/profile.json"
	_need(ledger.clear_handoffs([sent[0]],proof).get("error","") == "The copy could not be saved, so nothing was cleared.","A failed copy says something else.")
	# A folder where the profile should be: the copy can be written and the ledger cannot.
	core.profile.path = path.get_base_dir().path_join("blocked")
	DirAccess.make_dir_recursive_absolute(core.profile.path + "/inside")
	_need(ledger.clear_handoffs([sent[0]],proof).get("error","") == "Could not save the department ledger. Nothing was cleared.","A failed save says something else.")
	DirAccess.remove_absolute(core.profile.path + "/inside")
	DirAccess.remove_absolute(core.profile.path)
	core.profile.path = path
	_need(_plain(core.profile.state) == _plain(whole) and _copies(home).is_empty() and board.tasks() == tasks,"A refusal changed something.")
	# Clear three.
	var picks := [sent[0],sent[1],sent[3]]
	for id: int in picks: ticks[id].button_pressed = true
	_need("Chosen: 3 of 5" in _page(station),"Three are not chosen.")
	_press(station,CLEAR)
	_need(station.status.text == "3 handoffs were cleared off the ledger." and _button(station,"Measured operations report") != null,"Clearing says: " + station.status.text)
	var want := before.duplicate(true)
	for id: int in picks: want.handoffs.erase(str(id))
	whole.afterhours = want
	_need(_plain(core.profile.state) == _plain(whole) and board.tasks() == tasks and not ledger.unreadable(),"The profile is not the rest of it.")
	var file: String = station.info.text.trim_prefix("Copy saved to: ")
	var copy: Variant = JSON.parse_string(FileAccess.get_file_as_string(file))
	_need(file.get_file() == "cleared-handoffs.json" and _copies(home).size() == 1 and copy is Dictionary,"There is no copy at " + file)
	if copy is Dictionary:
		_need(_plain(copy.handoffs) == _plain(picks.map(func(id: int) -> Dictionary: return {"task":id,"handoff":before.handoffs[str(id)]})),"The copy is not what was cleared.")
		_need(int(copy.handoffs[1].handoff.followup) == followup and copy.version == 1,"The copy does not name the follow-up.")
	var report: Dictionary = ledger.operations_report(core.usage)
	_need(report.departments.engineering.handoffs.sent == 45 and report.departments.research.handoffs.received == 2 and report.departments.research.handoffs.waiting_for_receipt == 43,"The report counts something else.")
	# There is room again, also for a task that was handed off before, and a new start reads the same.
	_need(_send(ledger,extra).get("ok",false) and _send(ledger,sent[0]).get("ok",false),"There is no room again.")
	var fresh := Profile.new(core.profile.path)
	var reopened := Afterhours.new(fresh,Workbench.new(fresh,false))
	_need(not reopened.unreadable() and _plain(fresh.state.afterhours) == _plain(core.profile.state.afterhours) and reopened.review_clearing().handoffs == ledger.review_clearing().handoffs,"A new start does not read the same ledger.")
	# An older review, a read-only copy and records that cannot be read.
	_need(ledger.clear_handoffs([sent[2]],proof).get("error","") == CHANGED,"An old review was used.")
	proof = ledger.review_clearing().proof
	station._clear_handoffs()
	_ticks(station)[sent[2]].button_pressed = true
	board.add("Later","fixture","June")
	whole = core.profile.state.duplicate(true)
	_press(station,CLEAR)
	_need(station.status.text == CHANGED and _plain(core.profile.state) == _plain(whole) and _copies(home).size() == 1,"A page from before the board changed was used.")
	_need(ledger.clear_handoffs([sent[2]],proof).get("error","") == CHANGED,"A review from before the board changed was used.")
	core.profile.read_only = true
	station._clear_handoffs()
	_ticks(station)[sent[2]].button_pressed = true
	_need(_button(station,CLEAR).disabled and ledger.clear_handoffs([sent[2]],ledger.review_clearing().proof).get("error","") == "This instance is read-only.","A read-only copy cleared a handoff.")
	core.profile.read_only = false
	station._clear_handoffs()
	_ticks(station)[sent[2]].button_pressed = true
	_press(station,CLEAR)
	_need(station.status.text == "1 handoff was cleared off the ledger.","Clearing one says: " + station.status.text)
	var single: String = station.info.text.trim_prefix("Copy saved to: ")
	var good: Dictionary = core.profile.state.afterhours
	core.profile.state.afterhours = {"links":"none"}
	_need(ledger.review_clearing().get("error","") == Afterhours.UNREADABLE,"A ledger that cannot be read was used.")
	core.profile.state.afterhours = good
	board.unreadable = true
	_need(ledger.review_clearing().get("error","") == Workbench.UNREADABLE,"A board that cannot be read was used.")
	board.unreadable = false
	for old: String in [file,single]:
		DirAccess.remove_absolute(old)
		DirAccess.remove_absolute(old.get_base_dir())
	# A count of an Archive note holds whole numbers, which a saved profile gives back as fractions.
	core.profile.set_value("notes","Tide","three plain words")
	var counted: int = board.add("Counted","note","Kit","Tide").id
	_need(board.run(counted,board.preview(counted).fingerprint).get("ok",false) and ledger.link_task("engineering",counted).get("ok",false) and _send(ledger,counted).get("ok",false),"A note count was not handed off.")
	fresh = Profile.new(core.profile.path)
	reopened = Afterhours.new(fresh,Workbench.new(fresh,false))
	for row: Dictionary in reopened.handoffs("research"):
		if row.id == counted: _need(row.current,"A new start no longer matches the handoff of a note count.")
	finished = true
