extends SceneTree
## Run with -- --hr-smoke to use an isolated profile. Moves a sub-agent between leads through the
## Teams and Leads page, and reads the page back. Never sends a model request.
const Station = preload("res://Main.tscn")
const Profile = preload("res://src/profile.gd")
const Roster = preload("res://src/custom_crew.gd")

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
	if not finished: said.append("The check did not reach its end.")
	for problem in said: printerr(problem)
	print("GODOT_TEAMS_OK" if said.is_empty() else "GODOT_TEAMS_FAILED")
	quit(0 if said.is_empty() else 1)

func _need(what: bool, message: String) -> void:
	if not what: said.append(message)

func _press(station: Node, caption: String) -> void:
	for button in station.features.get_children():
		if button is Button and caption in [button.text,button.accessibility_name] and not button.disabled:
			button.pressed.emit()
			return
	said.append("Missing action " + caption)

func _page(station: Node) -> PackedStringArray:
	var lines := PackedStringArray()
	for item in station.features.get_children():
		if item is Button and not item.accessibility_name.is_empty(): lines.append(item.accessibility_name)
		elif item is Label or item is Button: lines.append(item.text)
	return lines

func _unread(station: Node, line: String, note: String) -> void:
	station._hr_department()
	var page := _page(station)
	_need(note in page and not "0 of 16 custom crew files used, including travelers and former staff." in page,"The HR Department counts what it cannot read: " + str(page))
	station.status.text = ""
	_press(station,"Teams and leads")
	_need(station.status.text == line and "Nobody reports to June." not in _page(station),"Teams and leads says: " + station.status.text)

func _check(station: Node) -> void:
	var core: Node = station.core
	var roster: RefCounted = core.permissions.roster
	var board: RefCounted = core.workbench
	_need(core.profile.path.begins_with("user://smoke-") and roster.members().is_empty(),"The profile is not a new one.")
	var id: String = roster.hire("wren","June").id
	var free: String = roster.create("rowan").id
	var who: String = station._memory_name(id)
	_need(core.permissions.set_permission(id,"offline_fixture",true).get("ok",false),"The sample was not allowed.")
	_need(board.add("Sample one","fixture",id).get("ok",false) and board.run(1,board.preview(1).fingerprint).get("ok",false),"The first task did not run.")
	_need(board.add("Sample two","fixture",id).get("ok",false),"The second task was not queued.")
	_need(board.add("Sample three","fixture",id).get("ok",false) and board.add("Sample four","fixture","June").get("ok",false),"The other tasks were not queued.")
	station._hr_department()
	var firing: Dictionary = core.review_staff(id)
	_press(station,"Teams and leads")
	var page := _page(station)
	_need(station.title.text == "07  Teams and Leads","The page has another title.")
	_need(who + " · tasks: 2 queued, 1 done" in page,"The tasks are not counted: " + str(page))
	_need("June, lead · tasks: 1 queued" in page and "Kit, lead · tasks: none" in page and "Nobody reports to Kit." in page and "Nobody reports to June." not in page,"The teams are not listed: " + str(page))
	_need(station._memory_name(free) + " · tasks: none" in page,"The traveler without a lead is not listed.")
	_need(not "Move %s to June’s team" % who in page and not "Move %s to Kit’s team" % station._memory_name(free) in page,"A move is offered that cannot be made.")
	var before: Dictionary = core.profile.state.duplicate(true)
	_press(station,"Move %s to Kit’s team" % who)
	_press(station,"Stay with June")
	_need(core.profile.state == before,"Looking at a move changed the profile.")
	_press(station,"Move %s to Kit’s team" % who)
	_press(station,"Confirm the move")
	_need(station.status.text == who + " reports to Kit now.","The status line says: " + station.status.text)
	page = _page(station)
	_need("Nobody reports to June." in page and "Move %s to June’s team" % who in page,"The page was not drawn again: " + str(page))
	# Only the staff file's lead and its revision may differ, in memory and on the disk.
	var now: Dictionary = JSON.parse_string(JSON.stringify(Profile.new(core.profile.path).state))
	var row: Dictionary = Roster.new(core.profile).members()[0]
	_need(row.lead == "Kit" and row.active and row.id == id and row.revision != firing.member.revision,"The staff file is not as expected: " + str(row))
	var want: Dictionary = JSON.parse_string(JSON.stringify(before))
	want.custom_crew.members[0].lead = "Kit"
	want.custom_crew.members[0].revision = row.revision
	_need(JSON.stringify(now,"",true) == JSON.stringify(want,"",true),"Something else in the profile changed.")
	# A firing reviewed before the move no longer stands.
	_need(core.change_staff(firing).has("error") and roster.on_staff(id),"An old review still fired them.")
	_need(core.change_lead(id,firing.member.revision,"Moss").has("error"),"An old staff file was moved.")
	_need(core.change_lead(id,row.revision,"Kit").has("error"),"A move to the same lead was saved.")
	for wrong: String in ["",id,"kit","Reef"]:
		_need(core.change_lead(id,row.revision,wrong).has("error"),"A lead was accepted: " + wrong)
	_need(core.change_lead(free,"","Kit").has("error") and core.change_lead("June","","Kit").has("error"),"Somebody without a staff file was given a lead.")
	# A move that is refused when it is confirmed says so.
	station._teams()
	_press(station,"Move %s to Moss’s team" % who)
	_need(core.change_lead(id,row.revision,"June").get("ok",false),"They could not be moved back.")
	_press(station,"Confirm the move")
	_need(station.status.text == "The staff file changed. Review it again." and roster.members()[0].lead == "June","An old review was confirmed: " + station.status.text)
	_need(core.change_lead(id,roster.members()[0].revision,"Kit").get("ok",false),"They could not be moved again.")
	row = roster.members()[0]
	core.profile.read_only = true
	_need(core.change_lead(id,row.revision,"Moss").has("error"),"A read-only copy moved them.")
	station._teams()
	for button in station.features.get_children():
		if button is Button and button.text.begins_with("Move "): _need(button.disabled,"A read-only copy offers a move.")
	core.profile.read_only = false
	_need(core.change_staff(core.review_staff(id)).get("ok",false),"They could not be fired after a move.")
	_need(core.change_lead(id,roster.members()[0].revision,"Moss").has("error"),"Somebody fired was moved.")
	station._teams()
	_need("Nobody reports to Kit." in _page(station),"Somebody fired is still on a team.")
	_need(core.change_staff(core.review_staff(id)).get("ok",false) and roster.members()[0].lead == "Kit","Rehired, they do not report to their last lead.")
	# What cannot be read is said, not guessed.
	var kept: Dictionary = core.profile.state.custom_crew
	core.profile.state.custom_crew = {"version":2,"members":[]}
	_need(core.organization().has("error") and core.change_lead(id,"","Moss").has("error"),"A roster in another layout was read.")
	var broken: Dictionary = core.profile.state.custom_crew.duplicate(true)
	_unread(station,"The stored crew roster could not be read.","The stored crew roster could not be read. It is left as saved.")
	_need(core.profile.state.custom_crew == broken,"A roster that cannot be read was changed.")
	core.profile.state.custom_crew = {}
	core.profile.load_error = "Local profile is not valid."
	_unread(station,"Local profile is not valid.","Local profile is not valid.")
	core.profile.load_error = ""
	core.profile.state.custom_crew = kept
	board.unreadable = true
	station._teams()
	page = _page(station)
	_need("The saved task board cannot be read, so no tasks are counted." in page and who in page,"An unreadable board was counted: " + str(page))
	finished = true
