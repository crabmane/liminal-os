extends SceneTree
## Run with -- --hr-smoke to use an isolated profile. Reads the team report against figures this
## script adds up by itself, saves it through its button and reads the file back. The model
## replies are put on the board by the script. Never sends a model request.
const Station = preload("res://Main.tscn")
const Profile = preload("res://src/profile.gd")
const SECRETS := ["TITLE_MARKER","NOTE_MARKER","ANSWER_MARKER","MODEL_MARKER"]
const NONE := {"queued":0,"running":0,"done":0,"failed":0,"cancelled":0}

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
	print("GODOT_TEAM_REPORT_OK" if said.is_empty() else "GODOT_TEAM_REPORT_FAILED")
	quit(0 if said.is_empty() else 1)

func _need(what: bool, message: String) -> void:
	if not what: said.append(message)

func _press(station: Node, caption: String) -> void:
	for item in station.features.get_children():
		if item is Button and item.text == caption and not item.disabled:
			item.pressed.emit()
			return
	said.append("Missing action " + caption)

func _page(station: Node) -> PackedStringArray:
	var lines := PackedStringArray()
	for item in station.features.get_children():
		if item is Label or item is Button: lines.append(item.text)
	return lines

func _tasks(changes: Dictionary) -> Dictionary:
	var row := NONE.duplicate()
	row.merge(changes,true)
	return row

func _model(completed: int, counted: int, input: int, output: int) -> Dictionary:
	return {"completed":completed,"with_usage":counted,"without_usage":completed - counted,
		"providers":{"ollama":{"tasks":counted,"input":input,"output":output}} if counted > 0 else {}}

func _work(tasks: Dictionary, handed: int = 0, model: Dictionary = _model(0,0,0,0)) -> Dictionary:
	return {"tasks":_tasks(tasks),"handed_to_others":handed,"completed_model_tasks":model}

func _same(got: Variant, want: Variant) -> bool:
	return JSON.stringify(JSON.parse_string(JSON.stringify(got)),"",true) == JSON.stringify(JSON.parse_string(JSON.stringify(want)),"",true)

func _check(station: Node) -> void:
	var core: Node = station.core
	var roster: RefCounted = core.permissions.roster
	var policy: RefCounted = core.permissions
	var board: RefCounted = core.workbench
	_need(core.profile.path.begins_with("user://smoke-") and roster.members().is_empty(),"The profile is not a new one.")
	# June leads wren, wren leads sorrel, sorrel leads finch. Linnet is under Kit and is fired later.
	var ids := {}
	for name: String in ["wren","sorrel","finch"]: ids[name] = roster.hire(name,"June").id
	ids.linnet = roster.hire("linnet","Kit").id
	ids.robin = roster.hire("robin","Kit").id
	ids.rowan = roster.create("rowan").id
	var who := {}
	for name: String in ids: who[name] = "%s · %s" % [name,ids[name].right(8)]
	for pair: Array in [["sorrel","wren"],["finch","sorrel"]]:
		var file: Dictionary = roster.members().filter(func(row: Dictionary) -> bool: return row.id == ids[pair[0]])[0]
		_need(core.change_lead(file.id,file.revision,ids[pair[1]]).get("ok",false),"The teams could not be made.")
	for name: String in ids:
		policy.set_permission(ids[name],"offline_fixture",true)
		policy.set_permission(ids[name],"local_model",true)
	core.profile.set_value("notes","Tide","NOTE_MARKER")
	# June: one done, one handed to wren. Wren: that one, and a model answer with counts.
	_done(board,"June")
	var passed: int = board.add("TITLE_MARKER passed","fixture","June").id
	var down: Dictionary = station.hand_down.review(passed)
	_need(station.hand_down.confirm(passed,ids.wren,down.proof).get("ok",false),"The task was not handed down.")
	_answer(board,ids.wren,"local_model",{"input":100,"output":10})
	# Sorrel: a model answer without counts and one that failed. Finch: a model answer with counts.
	_answer(board,ids.sorrel,"local_model",null)
	_answer(board,ids.sorrel,"local_model",{"input":7000,"output":700},true)
	_answer(board,ids.finch,"local_model",{"input":30,"output":3})
	# Moss has a cancelled one, the traveler one done, and linnet one done and one cancelled by the firing.
	board.cancel(board.add("TITLE_MARKER off","fixture","Moss").id)
	_done(board,ids.rowan)
	_done(board,ids.linnet)
	# Handed down twice, by June and by wren; and one passed on by robin, who has no other and is fired below.
	var twice: int = board.add("TITLE_MARKER twice","fixture","June").id
	for to: String in [ids.wren,ids.sorrel]: _need(station.hand_down.confirm(twice,to,station.hand_down.review(twice).proof).get("ok",false),"A task was not handed down twice.")
	board.hand_over(board.add("TITLE_MARKER gone","fixture",ids.robin).id,ids.robin,"Moss")
	board.add("TITLE_MARKER left","fixture",ids.linnet)
	for gone: String in [ids.linnet,ids.robin]: _need(core.change_staff(core.review_staff(gone)).get("ok",false),"Somebody could not be fired.")
	var june := _work({"done":1},2)
	var wren := _work({"queued":1,"done":1},1,_model(1,1,100,10))
	var sorrel := _work({"queued":1,"done":1,"failed":1},0,_model(1,0,0,0))
	var finch := _work({"done":1},0,_model(1,1,30,3))
	var nothing := _work({})
	var before := JSON.stringify(core.profile.state)
	station._teams()
	_press(station,"Team report")
	var report: Dictionary = station.team_report.report()
	var want := [
		{"lead":"June","reports_to":"","lead_work":june,"members":[{"name":who.wren,"work":wren}],"people":4,
			"whole_team":_work({"queued":2,"done":4,"failed":1},0,_model(3,2,130,13))},
		{"lead":"Kit","reports_to":"","lead_work":nothing,"members":[],"people":1,"whole_team":nothing},
		{"lead":"Moss","reports_to":"","lead_work":_work({"queued":1,"cancelled":1}),"members":[],"people":1,"whole_team":_work({"queued":1,"cancelled":1})},
		{"lead":who.wren,"reports_to":"June","lead_work":wren,"members":[{"name":who.sorrel,"work":sorrel}],"people":3,
			"whole_team":_work({"queued":2,"done":3,"failed":1},0,_model(3,2,130,13))},
		{"lead":who.sorrel,"reports_to":who.wren,"lead_work":sorrel,"members":[{"name":who.finch,"work":finch}],"people":2,
			"whole_team":_work({"queued":1,"done":2,"failed":1},0,_model(2,1,30,3))}]
	for index in want.size():
		_need(index < report.teams.size() and _same(report.teams[index],want[index]),"A team is wrong: " + JSON.stringify(report.teams[index] if index < report.teams.size() else {}))
	_need(report.teams.size() == want.size() and _same(report.in_no_team,_work({"done":2,"cancelled":1},1)),"Those in no team are wrong: " + JSON.stringify(report.in_no_team))
	# The three original teams and the last row hold every task once.
	var sum := 0
	for row: Dictionary in [report.teams[0].whole_team,report.teams[1].whole_team,report.teams[2].whole_team,report.in_no_team]:
		for state: String in row.tasks: sum += row.tasks[state]
	_need(sum == board.tasks().size(),"The parts are %d tasks and the board has %d." % [sum,board.tasks().size()])
	var page := _page(station)
	for line: String in ["June, lead: 1 done, 2 handed to others",who.wren + ": 1 queued, 1 done, 1 handed to others","Ollama · local: 1 tasks · 100 input / 10 output tokens reported",
			"Whole team, 4 people with everybody further down: 2 queued, 4 done, 1 failed","Completed model tasks: 3 · 2 with token counts · 1 without",
			who.sorrel + " reports to " + who.wren + ".","Nobody reports to Kit.","Travelers and former staff: 2 done, 1 cancelled, 1 handed to others",
			"Completed model tasks: 1 · 0 with token counts · 1 without","Actual expenses: unavailable. Check provider billing separately.",report.coverage]:
		_need(line in page,"The page does not say: " + line + " in " + str(page))
	# The saved file is the text on the page, in a new folder, and nothing private is in it.
	_need("Names of your sub-agents are included; no task title, note, prompt or answer is. Nothing is sent anywhere." in station.info.text,"The page does not say what is in the report.")
	var shown := ""
	for item in station.features.get_children():
		if item is TextEdit:
			shown = item.text
			_need(item.accessibility_name == "Report as it would be saved" and not item.editable,"The box has no name, or can be written in.")
	_press(station,"Save this report locally as JSON")
	_need(station.status.text == "Team report saved locally." and JSON.stringify(core.profile.state) == before,"Saving says: " + station.status.text)
	var path: String = station.info.text.trim_prefix("Saved to: ")
	_need(path.get_file() == "teams-report.json" and FileAccess.get_file_as_string(path) == shown and _same(JSON.parse_string(shown),report),"The file is not what the page showed.")
	for secret: String in SECRETS + ids.values(): _need(not secret in shown and not secret in str(page),"The report holds " + secret)
	# A second one never takes the first one's place; one that is out of date is refused.
	_press(station,"Save this report locally as JSON")
	var second: String = station.info.text.trim_prefix("Saved to: ")
	_need(second != path and FileAccess.file_exists(path) and FileAccess.file_exists(second),"The first report was replaced.")
	board.add("TITLE_MARKER late","fixture","Kit")
	_press(station,"Save this report locally as JSON")
	_need(station.status.text == "The records changed. Review a fresh report.","An old report was saved: " + station.status.text)
	for file: String in [path,second]:
		DirAccess.remove_absolute(file)
		DirAccess.remove_absolute(file.get_base_dir())
	# A character that cannot be seen is written as its number on the page and kept in the file.
	roster.rename(ids.finch,"fin\u200Bch")
	station._team_report()
	var warned := _page(station)
	_need("This text has 1 character that cannot be seen. Here it is written as a number, like [U+200B]. The text itself keeps them." in warned,"Nothing is said of a character that cannot be seen: " + str(warned))
	_press(station,"Save this report locally as JSON")
	var odd: String = station.info.text.trim_prefix("Saved to: ")
	_need("fin\u200Bch" in FileAccess.get_file_as_string(odd) and not "[U+200B]" in FileAccess.get_file_as_string(odd),"The file is not the report itself.")
	DirAccess.remove_absolute(odd)
	DirAccess.remove_absolute(odd.get_base_dir())
	_closed(station)
	finished = true

func _closed(station: Node) -> void:
	var core: Node = station.core
	core.profile.read_only = true
	station._team_report()
	var closed := false
	for item in station.features.get_children():
		if item is Button and item.text == "Save this report locally as JSON": closed = item.disabled
	_need(closed and station.team_report.save(_exact(station)).has("error"),"A read-only copy saved a report.")
	core.profile.read_only = false
	for section: String in ["custom_crew","crew_teams"]:
		var good: Dictionary = core.profile.state[section]
		core.profile.state[section] = {"version":2}
		_refused(station,section)
		core.profile.state[section] = good
	core.workbench.unreadable = true
	_refused(station,"workbench")
	core.workbench.unreadable = false
	core.profile.load_error = "Local profile is not valid."
	_refused(station,"the profile")
	core.profile.load_error = ""

func _refused(station: Node, what: String) -> void:
	station._team_report()
	var page := _page(station)
	_need(page.size() == 2 and page[1] == "Back to teams and leads" and station.team_report.report().get("error","") == page[0] and station.team_report.save("{}").has("error"),"A report was made without " + what + ": " + str(page))

func _exact(station: Node) -> String:
	return preload("res://src/exact_text.gd").json(station.team_report.report(),"  ")

func _done(board: RefCounted, crew: String) -> void:
	var id: int = board.add("TITLE_MARKER done","fixture",crew).id
	_need(board.run(id,board.preview(id).fingerprint).get("ok",false),"A sample did not run.")

func _answer(board: RefCounted, crew: String, recipe: String, usage: Variant, fails: bool = false) -> void:
	var id: int = board.add("TITLE_MARKER model",recipe,crew).id
	_need(board.start_model(id,board.preview(id).fingerprint).get("ok",false),"A model task did not start.")
	var reply := {"answer":"ANSWER_MARKER","provider":"ollama","model":"MODEL_MARKER"}
	if fails: reply = {"error":"No answer."}
	if usage != null: reply.usage = usage
	_need(board.finish_model(id,reply).get("ok",false),"A model task did not end.")
