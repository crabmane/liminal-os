extends SceneTree
## Run with -- --hr-smoke to use an isolated profile. A lead's queued task is handed down twice
## through the task's own page and then run by its last owner. Never sends a model request.
const Station = preload("res://Main.tscn")
const Profile = preload("res://src/profile.gd")
const Workbench = preload("res://src/workbench.gd")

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
	print("GODOT_HAND_DOWN_OK" if said.is_empty() else "GODOT_HAND_DOWN_FAILED")
	quit(0 if said.is_empty() else 1)

func _need(what: bool, message: String) -> void:
	if not what: said.append(message)

func _button(station: Node, caption: String) -> Button:
	for item in station.features.get_children():
		if item is Button and item.text == caption: return item
	return null

func _press(station: Node, caption: String) -> void:
	var button := _button(station,caption)
	if button == null or button.disabled: said.append("Missing action " + caption)
	else: button.pressed.emit()

func _page(station: Node) -> PackedStringArray:
	var lines := PackedStringArray()
	for item in station.features.get_children():
		if item is Label or item is Button: lines.append(item.text)
	return lines

func _choose(station: Node, who: String) -> void:
	for item in station.features.get_children():
		if item is OptionButton:
			for index in item.item_count:
				if item.get_item_text(index) == who:
					item.select(index)
					item.item_selected.emit(index)
					return
	said.append(who + " is not offered the task.")

func _check(station: Node) -> void:
	var core: Node = station.core
	var roster: RefCounted = core.permissions.roster
	var policy: RefCounted = core.permissions
	var board: RefCounted = core.workbench
	_need(core.profile.path.begins_with("user://smoke-") and roster.members().is_empty(),"The profile is not a new one.")
	var ids := {}
	for name: String in ["wren","sorrel","finch","linnet"]: ids[name] = roster.hire(name,"June").id
	var who := {}
	for name: String in ids: who[name] = station._memory_name(ids[name])
	_need(core.change_lead(ids.sorrel,roster.members()[1].revision,ids.wren).get("ok",false),"The team could not be made.")
	for name: String in ["wren","sorrel"]: policy.set_permission(ids[name],"offline_fixture",true)
	# June's team is wren, finch and linnet; sorrel is one step further down.
	board.add("Sample","fixture","June")
	station._task_details(1)
	_press(station,"Hand down to their team")
	var page := _page(station)
	_need(who.finch + " is not allowed this kind of task in Crew Permissions." in page,"The page does not say why somebody cannot take it: " + str(page))
	_need(not who.sorrel in str(page),"Somebody further down is on the page.")
	var before: String = JSON.stringify(core.profile.state)
	_press(station,"Confirm the handover")
	_need(station.status.text == "Choose somebody first." and JSON.stringify(core.profile.state) == before,"Nobody was chosen and something changed.")
	_press(station,"Keep the task with them")
	_need(JSON.stringify(core.profile.state) == before,"Looking at a handover changed the profile.")
	var approval: String = board.preview(1).fingerprint
	_press(station,"Hand down to their team")
	_need("Only the owner changes. Nothing runs now: the task waits for your approval as before, and an approval given earlier no longer fits." in _page(station),"The page does not say what a handover does.")
	_need(station.features.get_children().any(func(item: Node) -> bool: return item is OptionButton and item.accessibility_name == "New owner"),"The list has no name for a screen reader.")
	_choose(station,who.wren)
	_need("New owner: " + who.wren in _page(station),"The page does not name the new owner.")
	_press(station,"Confirm the handover")
	_need(station.status.text == "Task #1 is with %s now. Nothing ran." % who.wren,"The status line says: " + station.status.text)
	_need("Handed down by June." in _page(station) and board.task(1).crew == ids.wren and board.task(1).state == "queued","The task is not with wren.")
	_need(board.run(1,approval).has("error") and board.task(1).state == "queued","An approval for the old owner ran the task.")
	# Only this task and the log may differ.
	var want: Dictionary = JSON.parse_string(before)
	want.workbench.tasks[0].crew = ids.wren
	want.workbench.tasks[0].handed = ["June"]
	want.workbench.events.append({"id":1,"action":"handed down","time":board.board.events[-1].time})
	_need(JSON.stringify(JSON.parse_string(JSON.stringify(core.profile.state)),"",true) == JSON.stringify(JSON.parse_string(JSON.stringify(want)),"",true),"Something else in the profile changed.")
	# One step further, and then its last owner's own approval runs it.
	_press(station,"Hand down to their team")
	_choose(station,who.sorrel)
	_press(station,"Confirm the handover")
	_need("Handed down by June, then %s." % who.wren in _page(station) and board.task(1).crew == ids.sorrel,"The task is not with sorrel: " + str(_page(station)))
	_need(_button(station,"Hand down to their team") == null,"Somebody without a team is offered a handover.")
	var again := Workbench.new(Profile.new(core.profile.path))
	_need(not again.unreadable and again.task(1).handed == ["June",ids.wren] and again.task(1).crew == ids.sorrel,"The disk says something else.")
	_press(station,"Approve exact input and run")
	_need(board.task(1).state == "done" and board.task(1).handed.size() == 2,"The last owner could not run it.")
	_refusals(station,ids,who)
	finished = true

func _shown(station: Node, id: int) -> PackedStringArray:
	station._hand_down(id)
	return _page(station)

func _refusals(station: Node, ids: Dictionary, who: Dictionary) -> void:
	var core: Node = station.core
	var roster: RefCounted = core.permissions.roster
	var policy: RefCounted = core.permissions
	var board: RefCounted = core.workbench
	var down: RefCounted = station.hand_down
	_need(down.review(1).has("error"),"A finished task can be handed down.")
	_need(down.review(99).has("error"),"A task that is not there can be handed down.")
	core.profile.set_value("notes","Tide","Low water at noon.")
	for task: Array in [["Note","note","June","Tide"],["Read","model","June","Tide"]]:
		var id: int = board.add(task[0],task[1],task[2],task[3]).id
		_need("reads no Archive note" in down.review(id).get("error",""),"A task with a note can be handed down.")
	var kept: int = board.add("Kept","fixture","June").id
	var ready: Dictionary = down.review(kept)
	# Everything the review rests on: the choice, the permission, the team and the task.
	for wrong: String in ["","June",ids.sorrel,ids.finch,"Kit"]: _need(down.confirm(kept,wrong,ready.proof).has("error"),"Handed to somebody who cannot take it: " + wrong)
	_need(down.confirm(kept,ids.wren,"").has("error"),"Handed over without a review.")
	policy.set_permission(ids.linnet,"offline_fixture",true)
	_need(down.confirm(kept,ids.wren,ready.proof).has("error"),"An old review stands after a permission changed.")
	ready = down.review(kept)
	core.change_lead(ids.linnet,roster.members()[3].revision,"Kit")
	_need(down.confirm(kept,ids.wren,ready.proof).has("error") and down.confirm(kept,ids.linnet,ready.proof).has("error"),"An old review stands after the team changed.")
	# Refused on the page, and said so there. The change comes from outside the page.
	station._task_details(kept)
	_press(station,"Hand down to their team")
	_choose(station,who.wren)
	policy.set_permission(ids.linnet,"offline_fixture",false)
	core.change_lead(ids.linnet,roster.members()[3].revision,"June")
	_press(station,"Confirm the handover")
	_need(station.status.text == "The task or the team changed. Review it again." and board.task(kept).crew == "June","A refused handover says: " + station.status.text)
	core.change_lead(ids.linnet,roster.members()[3].revision,"Kit")
	# A saved worker approval is taken back first, by the person.
	_need(core.stage_fixture_worker(kept,board.preview(kept).fingerprint,Time.get_unix_time_from_system()).get("ok",false),"The worker approval was not saved.")
	_need("Revoke" in down.review(kept).get("error",""),"A task approved for the worker can be handed down.")
	station._task_details(kept)
	_need(_button(station,"Hand down to their team") == null,"The page offers a task approved for the worker.")
	core.revoke_worker()
	station._task_details(board.add("Kit's","fixture","Moss").id)
	_need(_button(station,"Hand down to their team") == null,"A lead without a team is offered a handover.")
	# A pin on the old owner's carriage desk is spoken of, and only then.
	_need(not "carriage desk" in str(_shown(station,kept)),"A pin that is not there is spoken of.")
	core.profile.state.rail_desks["june"] = {"mode":"Writing desk","notes":"","task":kept}
	_need("It is pinned at June’s carriage desk. The pin stays behind and shows nothing." in _shown(station,kept),"Nothing is said of the pin: " + str(_page(station)))
	core.profile.state.rail_desks.erase("june")
	# A task linked to a department stays in it.
	var home: String = station.afterhours.assignment("June")
	ready = down.review(kept)
	_need(station.afterhours.link_task(home,kept).get("ok",false),"The task could not be linked.")
	_need(down.confirm(kept,ids.wren,ready.proof).has("error"),"An old review stands after the task was linked.")
	station._hand_down(kept)
	_need(who.wren + " does not work in the department this task is linked to." in _page(station) and _button(station,"Confirm the handover").disabled,"A linked task can leave its department: " + str(_page(station)))
	station.afterhours.assign(ids.wren,home)
	ready = down.review(kept)
	_need(down.confirm(kept,ids.wren,ready.proof).get("ok",false) and station.afterhours.tasks(home).size() == 1,"A linked task was lost on the way.")
	# A custom crew member's local model task goes down with its permission; its text is given later.
	policy.set_permission(ids.wren,"local_model",true)
	var local: int = board.add("Local","local_model",ids.wren).id
	_need(down.review(local).team[0].reason != "" and down.confirm(local,ids.sorrel,down.review(local).proof).has("error"),"Handed to somebody without the permission.")
	policy.set_permission(ids.sorrel,"local_model",true)
	_need(down.confirm(local,ids.sorrel,down.review(local).proof).get("ok",false) and board.task(local).crew == ids.sorrel,"A local model task was not handed down.")
	# Read-only copies, failed saves and records that cannot be read.
	var last: int = board.add("Last","fixture",ids.wren).id
	ready = down.review(last)
	core.profile.read_only = true
	station._task_details(last)
	station._hand_down(last)
	_need(_button(station,"Confirm the handover").disabled,"A read-only copy offers the confirmation.")
	station._task_details(last)
	_need(_button(station,"Hand down to their team").disabled and down.confirm(last,ids.sorrel,ready.proof).has("error") and board.task(last).crew == ids.wren,"A read-only copy handed a task down.")
	core.profile.read_only = false
	var path: String = core.profile.path
	core.profile.path = "user://no-such-folder/profile.json"
	_need(down.confirm(last,ids.sorrel,ready.proof).has("error") and board.task(last).crew == ids.wren and not board.task(last).has("handed"),"A failed save handed a task down.")
	core.profile.path = path
	for section: String in ["crew_teams","afterhours","agent_policy"]:
		var good: Dictionary = core.profile.state[section].duplicate(true)
		core.profile.state[section] = {"version":2}
		station._task_details(last)
		station.status.text = ""
		_press(station,"Hand down to their team")
		_need("could not be read" in station.status.text,"Nothing is said of a section that cannot be read: " + section)
		core.profile.state[section] = good
	# A task remembers sixteen owners at most, and a board with anything else there is left alone.
	var full: Dictionary = core.profile.state.workbench.duplicate(true)
	for row: Dictionary in full.tasks:
		if int(row.id) == last: row.handed = range(16).map(func(_i: int) -> String: return "June")
	core.profile.state.workbench = JSON.parse_string(JSON.stringify(full))
	var other := Workbench.new(core.profile)
	_need(not other.unreadable and other.hand_over(last,ids.wren,ids.sorrel).get("ok",false) and other.task(last).handed.size() == 16 and other.task(last).handed[-1] == ids.wren,"The list of owners grows without end.")
	for wrong: Variant in ["June",[],["Reef"],[1.0],range(17).map(func(_i: int) -> String: return "June")]:
		var bad: Dictionary = JSON.parse_string(JSON.stringify(full))
		bad.tasks[0].handed = wrong
		core.profile.state.workbench = bad
		_need(Workbench.new(core.profile).unreadable,"A board with this in it was read: " + str(wrong))
