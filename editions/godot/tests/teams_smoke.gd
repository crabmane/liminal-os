extends SceneTree
## Run with -- --hr-smoke to use an isolated profile. Moves a sub-agent between leads through the
## Teams and Leads page, and reads the page back. Never sends a model request.
const Station = preload("res://Main.tscn")
const Profile = preload("res://src/profile.gd")
const Roster = preload("res://src/custom_crew.gd")

const UNREAD := "The saved teams of sub-agents cannot be read. They are left as saved, everybody is listed under the original lead on their staff file, and nobody can be moved."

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

# Opens somebody's page and chooses a lead in its list, as far as the confirmation.
func _choose(station: Node, who: String, lead: String) -> void:
	station._teams()
	_press(station,"Change the lead of " + who)
	for item in station.features.get_children():
		if item is OptionButton:
			for index in item.item_count:
				if item.get_item_text(index) == lead:
					item.select(index)
					item.item_selected.emit(index)
					_need("New lead: " + lead in _page(station),"The page does not name the chosen lead.")
					return
	said.append("%s is not offered to %s" % [lead,who])

func _offered(station: Node) -> Array:
	for item in station.features.get_children():
		if item is OptionButton: return range(item.item_count).map(func(index: int) -> String: return item.get_item_text(index))
	return []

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
	_need(not "Change the lead of " + station._memory_name(free) in page,"A traveler is offered a lead.")
	var before: Dictionary = core.profile.state.duplicate(true)
	_choose(station,who,"Kit")
	_need(_offered(station) == ["Choose a lead","Kit","Moss"],"Other leads are offered: " + str(_offered(station)))
	_press(station,"Keep the lead")
	_press(station,"Change the lead of " + who)
	_press(station,"Confirm the move")
	_need(station.status.text == "Choose a lead first." and core.profile.state == before,"Looking at a move changed the profile.")
	_choose(station,who,"Kit")
	_press(station,"Confirm the move")
	_need(station.status.text == who + " reports to Kit now.","The status line says: " + station.status.text)
	page = _page(station)
	_need("Nobody reports to June." in page and who + " · tasks: 2 queued, 1 done" in page,"The page was not drawn again: " + str(page))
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
	_choose(station,who,"Moss")
	_need(core.change_lead(id,row.revision,"June").get("ok",false),"They could not be moved back.")
	_press(station,"Confirm the move")
	_need(station.status.text == "The staff file changed. Review it again." and roster.members()[0].lead == "June","An old review was confirmed: " + station.status.text)
	_need(core.change_lead(id,roster.members()[0].revision,"Kit").get("ok",false),"They could not be moved again.")
	row = roster.members()[0]
	core.profile.read_only = true
	_need(core.change_lead(id,row.revision,"Moss").has("error"),"A read-only copy moved them.")
	station._teams()
	for button in station.features.get_children():
		if button is Button and button.text == "Change lead": _need(button.disabled,"A read-only copy offers a move.")
	core.profile.read_only = false
	_need(core.change_staff(core.review_staff(id)).get("ok",false),"They could not be fired after a move.")
	_need(core.change_lead(id,roster.members()[0].revision,"Moss").has("error"),"Somebody fired was moved.")
	station._teams()
	_need("Nobody reports to Kit." in _page(station),"Somebody fired is still on a team.")
	_need(core.change_staff(core.review_staff(id)).get("ok",false) and roster.members()[0].lead == "Kit","Rehired, they do not report to their last lead.")
	_need(not core.profile.state.has("crew_teams"),"A profile without such teams has the section.")
	_teams_of_their_own(station)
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

# Sub-agents who lead: wren, on Kit's team, gets one, and one of its members gets the next.
func _teams_of_their_own(station: Node) -> void:
	var core: Node = station.core
	var roster: RefCounted = core.permissions.roster
	var ids := {"wren":roster.members()[0].id}
	for name: String in ["sorrel","finch","linnet"]: ids[name] = roster.hire(name,"June").id
	var who := {}
	for name: String in ids: who[name] = station._memory_name(ids[name])
	var policy: String = JSON.stringify(core.profile.state.agent_policy)
	var tasks: String = JSON.stringify(core.profile.state.workbench)
	for move: Array in [["sorrel","wren"],["finch","sorrel"]]:
		_choose(station,who[move[0]],who[move[1]])
		_press(station,"Confirm the move")
		_need(station.status.text == "%s reports to %s now." % [who[move[0]],who[move[1]]],"A move under a sub-agent says: " + station.status.text)
	var page := _page(station)
	_need(who.wren + "’s team" in page and who.wren + ", lead · reports to Kit · tasks: 1 done, 2 cancelled" in page,"Their team is not listed: " + str(page))
	_need(who.sorrel + ", lead · reports to " + who.wren + " · tasks: none" in page,"The team below is not listed: " + str(page))
	_need(roster.bosses() == {ids.wren:"Kit",ids.sorrel:ids.wren,ids.finch:ids.sorrel,ids.linnet:"June"},"The leads are " + str(roster.bosses()))
	_need(_tops(roster) == ["Kit","Kit","Kit","June"],"The staff files name " + str(_tops(roster)))
	_need(policy == JSON.stringify(core.profile.state.agent_policy) and tasks == JSON.stringify(core.profile.state.workbench),"A lead changed a permission or a task.")
	_need(not core.permissions.rules(ids.wren).ollama and not core.permissions.rules(ids.sorrel).ollama,"A lead was given a permission.")
	station._hr_department()
	_need(who.finch + " · Lead " + who.sorrel in _page(station),"The HR Department names another lead.")
	# Nobody is put below themselves, on the page or by the core.
	station._teams()
	_press(station,"Change the lead of " + who.wren)
	page = _page(station)
	_need("They report to Kit now. Their permissions, tasks, memory and travel records stay as they are." in page and "Their own team goes with them: %s, %s." % [who.sorrel,who.finch] in page,"The move does not say what goes along: " + str(page))
	_need(_offered(station) == ["Choose a lead","June","Moss",who.linnet],"Offered to somebody with a team: " + str(_offered(station)))
	for below: String in [ids.wren,ids.sorrel,ids.finch]:
		_need(core.change_lead(ids.wren,_file(roster,ids.wren).revision,below).has("error"),"Somebody was put on their own team.")
	# The team goes along, on the staff files too, and the disk says the same.
	var old: Dictionary = core.review_staff(ids.finch)
	_choose(station,who.wren,"Moss")
	_press(station,"Confirm the move")
	_need(_tops(roster) == ["Moss","Moss","Moss","June"] and roster.bosses()[ids.finch] == ids.sorrel,"The team stayed behind: " + str(roster.bosses()))
	_need(core.change_staff(old).has("error"),"A review from before the team moved still stands.")
	_need(Roster.new(Profile.new(core.profile.path)).bosses() == roster.bosses(),"The disk has other leads.")
	# Fired, somebody leaves their team to their own lead, and is told so first.
	station._hr_review(ids.sorrel)
	_need("Their team reports to %s from then on: %s." % [who.wren,who.finch] in _page(station),"The firing does not say who gets the team: " + str(_page(station)))
	_press(station,"Confirm firing")
	_need(roster.bosses() == {ids.wren:"Moss",ids.finch:ids.wren,ids.linnet:"June"},"After the firing the leads are " + str(roster.bosses()))
	_need(core.change_staff(core.review_staff(ids.sorrel)).get("ok",false) and roster.bosses()[ids.sorrel] == "Moss","Rehired, they do not report to the original lead on their file.")
	# A build that knows nothing of these teams changes a staff file: its line no longer counts.
	var kept: Dictionary = core.profile.state.duplicate(true)
	_edit(core,ids.finch).revision = "crew-" + "a".repeat(32)
	_need(roster.bosses()[ids.finch] == "Moss","A line for an older staff file counts.")
	core.profile.state = kept.duplicate(true)
	_edit(core,ids.wren).active = false
	_need(roster.bosses() == {ids.sorrel:"Moss",ids.finch:"Moss",ids.linnet:"June"},"Somebody who has left still leads: " + str(roster.bosses()))
	# A circle in the file is not followed.
	core.profile.state = kept.duplicate(true)
	core.profile.state.crew_teams.under[ids.wren] = {"lead":ids.finch,"revision":_file(roster,ids.wren).revision}
	_need(roster.bosses()[ids.wren] == "Moss" and roster.bosses()[ids.finch] == "Moss","A circle was followed: " + str(roster.bosses()))
	# The longest name there can be does not widen the page.
	roster.rename(ids.linnet,"W".repeat(64))
	_choose(station,who.finch,station._memory_name(ids.linnet))
	_need(station.features.get_combined_minimum_size().x < 320,"The page needs %d pixels." % station.features.get_combined_minimum_size().x)
	core.profile.state = kept.duplicate(true)
	# Teams that cannot be read are said to be so and left as saved, also by a firing.
	for wrong: Variant in [[],{"version":2,"under":{}},{"version":1,"under":{ids.finch:ids.wren}},{"version":1,"under":{ids.finch:{"lead":"Kit","revision":ids.wren}}}]:
		core.profile.state = kept.duplicate(true)
		core.profile.state.crew_teams = wrong
		station._teams()
		_need(UNREAD in _page(station),"Nothing is said of teams that cannot be read.")
		for button in station.features.get_children():
			if button is Button and button.text == "Change lead": _need(button.disabled,"A move is offered while the teams cannot be read.")
		station._hr_department()
		_need(UNREAD in _page(station),"The HR Department says nothing of teams that cannot be read.")
		station._hr_review(ids.wren)
		_need("The saved teams of sub-agents cannot be read, so it is not known who reports to them. The teams are left as saved." in _page(station),"The firing says nothing of teams that cannot be read.")
		_need(core.change_lead(ids.linnet,_file(roster,ids.linnet).revision,"Kit").has("error"),"Somebody was moved while the teams cannot be read.")
		_need(core.change_staff(core.review_staff(ids.finch)).get("ok",false) and JSON.stringify(core.profile.state.crew_teams) == JSON.stringify(wrong),"A firing changed teams that cannot be read.")
	core.profile.state = kept.duplicate(true)
	# A save that fails leaves everything as it was.
	var path: String = core.profile.path
	core.profile.path = "user://no-such-folder/profile.json"
	_need(core.change_lead(ids.linnet,_file(roster,ids.linnet).revision,ids.wren).has("error") and core.profile.state == kept,"A failed save changed the profile.")
	core.profile.state.erase("crew_teams")
	_need(core.change_lead(ids.linnet,_file(roster,ids.linnet).revision,ids.wren).has("error") and not core.profile.state.has("crew_teams"),"A failed first save left the section.")
	core.profile.path = path
	core.profile.state = kept
	# Many moves, firings and hirings in no order: always a tree, and always the top one's name on the file.
	seed(20261223)
	while roster.members().size() < 12: roster.hire("extra","Kit")
	var moves := 0
	for step in 400:
		var all: Array = roster.members().filter(func(row: Dictionary) -> bool: return row.has("lead"))
		var row: Dictionary = all[randi() % all.size()]
		if randi() % 5 == 0: _need(core.change_staff(core.review_staff(row.id)).get("ok",false),"Somebody could not be fired or hired.")
		else:
			var leads: Array = ["June","Kit","Moss"] + all.map(func(other: Dictionary) -> String: return other.id)
			var lead: String = leads[randi() % leads.size()]
			var may: bool = row.active and lead != roster.bosses().get(row.id) and lead != row.id and not lead in roster.below(row.id) and (lead.length() < 5 or roster.on_staff(lead))
			var done: bool = core.change_lead(row.id,row.revision,lead).get("ok",false)
			_need(done == may,"A move was wrongly allowed or refused.")
			if done:
				moves += 1
				_need(roster.bosses()[row.id] == lead,"A move went elsewhere.")
		var now: Dictionary = roster.bosses()
		_need(now.size() == roster.staff().size() - 1,"Somebody on staff has no lead.")
		for id: String in now:
			var at := id
			for hop in 20: at = now.get(at,at)
			_need(at == _file(roster,id).lead,"The file names another lead at the top.")
	_need(moves > 80,"Too few moves were tried: %d" % moves)
	_need(Roster.new(Profile.new(core.profile.path)).bosses() == roster.bosses(),"The disk has other leads after many moves.")
	finished = true

func _tops(roster: RefCounted) -> Array:
	return roster.members().filter(func(row: Dictionary) -> bool: return row.has("lead")).map(func(row: Dictionary) -> String: return row.lead)

func _file(roster: RefCounted, id: String) -> Dictionary:
	return roster.members().filter(func(row: Dictionary) -> bool: return row.id == id)[0]

# The saved row itself, to change it as something outside the app would.
func _edit(core: Node, id: String) -> Dictionary:
	return core.profile.state.custom_crew.members.filter(func(row: Dictionary) -> bool: return row.id == id)[0]
