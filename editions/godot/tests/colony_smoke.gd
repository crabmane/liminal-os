extends SceneTree
## Greenhouse colony simulation, checked on its own store with a test clock and a stand-in
## task board. The numbers expected here come from a second model of the same rules, written
## separately in Python (tests/colony_desktop_smoke.py), not from this code.
## No model, no network, no shell and no user file.

const Profile := preload("res://src/profile.gd")
const Colony := preload("res://src/colony.gd")

class Board extends RefCounted:
	var rows: Array = []
	func tasks() -> Array: return rows

var stamp := 5000.0
var failed := false

func check(passed: bool, what: String) -> void:
	if not passed:
		printerr("COLONY FAIL: ", what)
		failed = true

func crew(colony: RefCounted, id: String) -> Dictionary:
	for row: Dictionary in colony.view().get("crew",[]):
		if row.id == id: return row
	return {}

func needs(row: Dictionary) -> Array:
	return [float(row.get("energy",-1)),float(row.get("mood",-1)),float(row.get("social",-1)),row.get("duty","")]

func stock(colony: RefCounted) -> Array:
	var kept: Dictionary = colony.view().get("stock",{})
	return [float(kept.get("rations",-1)),float(kept.get("power",-1)),float(kept.get("parts",-1))]

func _initialize() -> void:
	var path := "user://colony-test-%s.json" % OS.get_process_id()
	var saved := ProjectSettings.globalize_path(path)
	var clock := func() -> float: return stamp
	var board := Board.new()
	var profile := Profile.new(path)
	var colony := Colony.new(profile,board,clock)

	# A new profile: the colony is shown as it would start, and looking saves nothing.
	var first: Dictionary = colony.view()
	check(first.get("ok",false) and not first.started and first.tick == 0 and first.owed == 0, "fresh view")
	check(stock(colony) == [40.0,40.0,6.0] and needs(crew(colony,"moss")) == [80.0,60.0,60.0,"job"], "fresh numbers")
	check(not FileAccess.file_exists(path) and profile.state.colony_sim.is_empty(), "looking saved nothing")
	check(not colony.catch_up().get("ok",true) and not colony.assign_job("june","hydroponics").get("ok",true), "nothing before the clock starts")
	check(not FileAccess.file_exists(path), "refused actions saved nothing")

	# A profile that cannot be written: starting fails and leaves nothing behind.
	profile.read_only = true
	check(not colony.start().get("ok",true) and profile.state.colony_sim.is_empty(), "failed start rolled back")
	profile.read_only = false
	check(colony.start().get("ok",false) and colony.view().started and FileAccess.file_exists(path), "start")
	check(float(profile.state.colony_sim.at) == 5000.0 and colony.start().get("ok",false) and float(profile.state.colony_sim.at) == 5000.0, "starting twice keeps the first start")

	# Time passes: ticks are owed, shown, and not run until asked.
	stamp = 5000.0 + 29.0
	check(colony.view().owed == 0, "no tick before 30 seconds")
	stamp = 5000.0 + 12.0 * 30.0 + 7.0
	var before := FileAccess.get_file_as_bytes(path)
	var owed: Dictionary = colony.view()
	check(owed.owed == 12 and owed.dropped == 0 and owed.tick == 0 and not owed.behind, "twelve ticks owed")
	check(FileAccess.get_file_as_bytes(path) == before, "looking at owed ticks saved nothing")
	var ran: Dictionary = colony.catch_up()
	check(ran.get("ok",false) and ran.ticks == 12 and ran.dropped == 0, "twelve ticks run")
	check(colony.view().tick == 12 and colony.view().owed == 0, "nothing owed after the run")
	check(stock(colony) == [22.0,70.0,18.0], "stock after twelve ticks: %s" % [stock(colony)])
	for id: String in ["june","kit","moss"]:
		check(needs(crew(colony,id)) == [56.0,84.0,36.0,"job"], "%s after twelve ticks: %s" % [id,needs(crew(colony,id))])
	check(float(profile.state.colony_sim.at) == 5360.0, "the part of a tick already waited is kept")
	before = FileAccess.get_file_as_bytes(path)
	check(colony.catch_up().get("ticks",-1) == 0 and FileAccess.get_file_as_bytes(path) == before, "nothing owed, nothing saved")

	# Reopened from disk: the same colony.
	colony = Colony.new(Profile.new(path),board,clock)
	check(colony.view().tick == 12 and stock(colony) == [22.0,70.0,18.0], "reloaded")

	# A long absence: at most 120 ticks are caught up, the rest are dropped, and the count starts again.
	stamp = 5360.0 + 500.0 * 30.0 + 3.0
	var away: Dictionary = colony.view()
	check(away.owed == 120 and away.dropped == 380, "absence capped: %s %s" % [away.owed,away.dropped])
	ran = colony.catch_up()
	check(ran.get("ticks",-1) == 120 and ran.get("dropped",-1) == 380 and colony.view().tick == 132 and colony.view().owed == 0, "absence run")
	check(colony.view().events.size() >= 1 and colony.view().events.size() <= 12, "events kept and capped")

	# The device clock set back: nothing is owed, and the count starts again from the new time.
	stamp = 100.0
	var behind: Dictionary = colony.view()
	check(behind.behind and behind.owed == 0 and behind.tick == 132, "clock behind")
	ran = colony.catch_up()
	check(ran.get("ok",false) and ran.ticks == 0 and colony.view().tick == 132 and not colony.view().behind, "count restarted")
	stamp = 100.0 + 30.0
	check(colony.view().owed == 1, "ticks owed again after the restart")
	DirAccess.remove_absolute(saved)

	# The whole run from a fresh colony matches the second model, events included.
	stamp = 9000.0
	profile = Profile.new(path)
	colony = Colony.new(profile,board,clock)
	check(colony.start().get("ok",false), "second start")
	stamp = 9000.0 + 120.0 * 30.0
	check(colony.catch_up().get("ticks",-1) == 120, "120 ticks")
	check(stock(colony) == [0.0,190.0,86.0], "stock after 120 ticks: %s" % [stock(colony)])
	check(needs(crew(colony,"june")) == [55.0,15.0,26.0,"job"], "June after 120 ticks: %s" % [needs(crew(colony,"june"))])
	check(needs(crew(colony,"kit")) == [55.0,15.0,26.0,"job"], "Kit after 120 ticks: %s" % [needs(crew(colony,"kit"))])
	check(needs(crew(colony,"moss")) == [54.0,41.0,25.0,"job"], "Moss after 120 ticks: %s" % [needs(crew(colony,"moss"))])
	var told := []
	for event: Dictionary in colony.view().events: told.append("%d %s" % [int(event.tick),event.text])
	check(told == ["25 A pump broke down; spare parts fixed it.","48 A pump broke down; spare parts fixed it.",
		"56 A supply drop docked: rations and spare parts.","80 Moss had a burst of inspiration.",
		"84 Moss had a burst of inspiration.","105 A power surge tripped the breakers.",
		"116 A pump broke down; spare parts fixed it."], "events after 120 ticks: %s" % [told])
	DirAccess.remove_absolute(saved)

	# A job is chosen. The ticks already owed are run with the old job first.
	stamp = 20000.0
	profile = Profile.new(path)
	colony = Colony.new(profile,board,clock)
	check(colony.start().get("ok",false), "third start")
	check(not colony.assign_job("june","farming").get("ok",true) and not colony.assign_job("ren","hydroponics").get("ok",true), "unknown job or crew")
	check(colony.assign_job("june","hydroponics").get("ok",false) and crew(colony,"june").job == "hydroponics", "job saved")
	stamp = 20000.0 + 12.0 * 30.0
	check(colony.catch_up().get("ticks",-1) == 12 and stock(colony) == [58.0,70.0,18.0], "hydroponics for twelve ticks: %s" % [stock(colony)])
	check(needs(crew(colony,"kit")) == [56.0,72.0,36.0,"job"], "Kit beside hydroponics: %s" % [needs(crew(colony,"kit"))])
	stamp += 2.0 * 30.0
	check(colony.assign_job("june","auto").get("ok",false) and colony.view().tick == 14 and colony.view().owed == 0, "owed ticks run before the job changes")
	check(stock(colony)[0] == 61.0, "the old job covered the owed ticks: %s" % [stock(colony)])
	profile.read_only = true
	check(not colony.assign_job("kit","generator").get("ok",true) and crew(colony,"kit").job == "auto", "failed job save rolled back")
	profile.read_only = false
	DirAccess.remove_absolute(saved)

	# A real task running for Kit: Kit is shown at work, and the task board is only read.
	stamp = 30000.0
	profile = Profile.new(path)
	colony = Colony.new(profile,board,clock)
	check(colony.start().get("ok",false), "fourth start")
	board.rows = [{"id":1.0,"crew":"Kit","state":"running"},{"id":2.0,"crew":"June","state":"queued"},{"id":3.0,"crew":"Ren","state":"running"}]
	var rows := board.rows.duplicate(true)
	stamp = 30000.0 + 5.0 * 30.0
	check(crew(colony,"kit").working and not crew(colony,"june").working, "who has a task running")
	check(colony.catch_up().get("ticks",-1) == 5 and stock(colony) == [32.5,47.5,6.0], "five ticks with Kit at work: %s" % [stock(colony)])
	check(needs(crew(colony,"kit")) == [65.0,70.0,50.0,"work"] and needs(crew(colony,"june")) == [70.0,70.0,50.0,"job"], "needs with Kit at work: %s %s" % [needs(crew(colony,"kit")),needs(crew(colony,"june"))])
	check(board.rows == rows, "the task board was only read")

	# A saved colony this build cannot read is shown as unreadable and never saved over.
	var good: Dictionary = profile.state.colony_sim.duplicate(true)
	var broken := [{"version":2},{"version":1}]
	for change: Array in [["tick",-1.0],["tick",1.5],["tick","3"],["at","now"],["stock",{"rations":1.0}],["crew",{}],["events",{}],["events",[{"tick":1.0}]]]:
		var copy := good.duplicate(true)
		copy[change[0]] = change[1]
		broken.append(copy)
	for change: Array in [["energy",101.0],["mood",-1.0],["social","high"],["duty","dancing"],["job","farming"]]:
		var copy := good.duplicate(true)
		copy.crew.kit[change[0]] = change[1]
		broken.append(copy)
	var extra := good.duplicate(true)
	extra.crew["ren"] = good.crew.kit.duplicate(true)
	broken.append(extra)
	var heavy := good.duplicate(true)
	heavy.stock.power = 1000.0
	broken.append(heavy)
	for index in broken.size():
		profile.state.colony_sim = broken[index].duplicate(true)
		var refused: Dictionary = colony.view()
		check(not refused.get("ok",true) and refused.get("error","") == Colony.UNREADABLE, "unreadable colony %d shown" % index)
		check(not colony.start().get("ok",true) and not colony.catch_up().get("ok",true) and not colony.assign_job("kit","generator").get("ok",true), "unreadable colony %d refused" % index)
		check(profile.state.colony_sim == broken[index], "unreadable colony %d kept" % index)
	profile.state.colony_sim = good
	check(colony.view().get("ok",false), "the readable colony is read again")
	DirAccess.remove_absolute(saved)
	_real_tasks()
	_talks()
	print("GODOT_COLONY_OK" if not failed else "GODOT_COLONY_FAILED")
	quit(1 if failed else 0)

## A real task that ended is heard of once: a finished one lifts a mood by 20, a failed one lowers it by 8,
## and work handed on between two factions brings those 6 closer. The task board is only read.
func _real_tasks() -> void:
	var path := "user://colony-tasks-test-%s.json" % OS.get_process_id()
	var saved := ProjectSettings.globalize_path(path)
	var board := Board.new()
	var row := func(id: float, crew_name: String, state: String, after: float = 0.0) -> Dictionary:
		return {"id":id, "title":"Task %d" % int(id), "crew":crew_name, "state":state, "after":after}
	board.rows = [row.call(1.0,"June","done"), row.call(2.0,"Kit","queued")]
	stamp = 1000.0
	var clock := func() -> float: return stamp
	var profile := Profile.new(path)
	var colony := Colony.new(profile,board,clock)
	check(colony.start().ok and profile.state.colony_heard == {"tasks":[1]} and crew(colony,"june").mood == 60.0, "what ended before the colony began is no news")
	check(colony.form_factions().ok and colony.view().events.is_empty(), "the factions are formed")
	board.rows = [row.call(1.0,"June","done"), row.call(2.0,"Kit","done",1.0), row.call(3.0,"Moss","failed"), row.call(4.0,"Moss","cancelled"), row.call(5.0,"Nova","done"), row.call(6.0,"June","running")]
	var rows := board.rows.duplicate(true)
	var bytes := FileAccess.get_file_as_bytes(path)
	check(crew(colony,"kit").mood == 60.0 and FileAccess.get_file_as_bytes(path) == bytes, "looking hears nothing")
	check(colony.catch_up().ok and crew(colony,"kit").mood == 80.0 and crew(colony,"moss").mood == 52.0 and crew(colony,"june").mood == 60.0, "moods after the news: %s %s" % [crew(colony,"kit").mood,crew(colony,"moss").mood])
	check(colony.view().events == [{"tick":0, "text":"Kit finished a real task: Task 2"}, {"tick":0, "text":"Moss hit a block in a real task: Task 3"}], "the news is told: %s" % [colony.view().events])
	check(profile.state.colony_heard == {"tasks":[1,2,3,4,5]} and board.rows == rows, "what was heard of")
	check(profile.state.colony_factions.relations == {"choir|lantern":-4.0, "choir|tidewater":0.0, "lantern|tidewater":10.0}, "work handed on brings two factions closer")
	bytes = FileAccess.get_file_as_bytes(path)
	check(colony.catch_up().ok and FileAccess.get_file_as_bytes(path) == bytes and Colony.new(Profile.new(path),board,clock).catch_up().ok and FileAccess.get_file_as_bytes(path) == bytes, "news is told once, also after a restart")
	# It comes before the ticks, and a mood stays between 0 and 100.
	board.rows.append_array([row.call(7.0,"Kit","done"), row.call(8.0,"Kit","done")])
	check(colony.assign_job("kit","workshop").ok and crew(colony,"kit").mood == 100.0, "a mood has a top")
	# Another form of what was heard is told and kept.
	for bad: Variant in [[], {"tasks":[]}, {"tasks":[1.5]}, {"tasks":["1"]}, {"tasks":[0]}, {"tasks":[1], "more":1}, {"other":[1]}]:
		profile.state.colony_heard = bad
		check(colony.view().get("error") == Colony.UNREADABLE and colony.catch_up().get("error") == Colony.UNREADABLE and profile.state.colony_heard == bad, "this was read: %s" % str(bad))
	DirAccess.remove_absolute(saved)

## A saved Crew chat reply is company for whoever gave it: 15 social and 2 mood, once. The colony keeps the
## time of the last one and no word of it, and changes nothing in the chat.
func _talks() -> void:
	var path := "user://colony-talks-test-%s.json" % OS.get_process_id()
	stamp = 1000.0
	var clock := func() -> float: return stamp
	var turn := func(second: int) -> Dictionary: return {"prompt":"secret words", "answer":"more of them", "model":"local:test", "provider":"ollama", "at":"2026-12-23T10:00:%02d" % second}
	var profile := Profile.new(path)
	var colony := Colony.new(profile,null,clock)
	check(profile.set_value("crew_chat","June",[turn.call(1)]) == OK and colony.start().ok and profile.state.colony_heard == {"talks":{"june":turn.call(1).at}} and crew(colony,"june").social == 60.0, "what was said before the colony began is no news")
	check(profile.set_value("crew_chat","June",[turn.call(1),turn.call(2)]) == OK and profile.set_value("crew_chat","Kit",[turn.call(3),turn.call(4)]) == OK, "three replies are saved")
	var chat: Dictionary = profile.state.crew_chat.duplicate(true)
	var bytes := FileAccess.get_file_as_bytes(path)
	check(crew(colony,"june").social == 60.0 and FileAccess.get_file_as_bytes(path) == bytes, "looking hears nothing")
	check(colony.catch_up().ok and [crew(colony,"june").social,crew(colony,"june").mood,crew(colony,"kit").social,crew(colony,"kit").mood,crew(colony,"moss").social] == [75.0,62.0,90.0,64.0,60.0], "after the talks: %s" % [colony.view().crew])
	check(profile.state.crew_chat == chat and profile.state.colony_heard == {"talks":{"june":turn.call(2).at, "kit":turn.call(4).at}} and not JSON.stringify([profile.state.colony_sim,profile.state.colony_heard]).contains("secret"), "what was heard of: %s" % [profile.state.colony_heard])
	bytes = FileAccess.get_file_as_bytes(path)
	check(Colony.new(Profile.new(path),null,clock).catch_up().ok and FileAccess.get_file_as_bytes(path) == bytes, "it is heard once, also after a restart")
	# The last one heard of may have made room for others, and the clock may have been set back since.
	check(profile.set_value("crew_chat","June",[turn.call(9),turn.call(1)]) == OK and colony.catch_up().ok and crew(colony,"june").social == 100.0 and crew(colony,"june").mood == 66.0, "two more, and social has a top: %s" % [crew(colony,"june")])
	# A chat this build cannot read is no news. Another form of what was heard is told and kept.
	profile.state.crew_chat.Kit = "other"
	check(colony.catch_up().ok and crew(colony,"kit").social == 90.0, "an unreadable chat was heard of")
	for bad: Variant in [{"talks":{}}, {"talks":[]}, {"talks":{"nova":"2026"}}, {"talks":{"june":1}}, {"talks":{"june":""}}, {"talks":{"june":"2026"}, "more":{"a":1}}]:
		profile.state.colony_heard = bad
		check(colony.view().get("error") == Colony.UNREADABLE and colony.catch_up().get("error") == Colony.UNREADABLE and profile.state.colony_heard == bad, "this was read: %s" % str(bad))
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
