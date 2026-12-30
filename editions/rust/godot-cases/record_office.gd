extends SceneTree
## Departments, handoffs, typed expenses, counted requests, teams, cleared tasks and the desks on the train.
## godot --headless --path editions/godot --script "$PWD/editions/rust/godot-cases/record_office.gd" -- "$PWD/editions/rust/cases/godot-office.json"
## Every answer comes from the real classes and the real engine. Only files under user://godot-cases are written.
## The time of day and what is drawn at random are written as fixed words, so that two runs are the same.

const Exact := preload("res://src/exact_text.gd")
const Profile := preload("res://src/profile.gd")
const FOLDER := "user://godot-cases"
const PATH := "user://godot-cases/colony-v1.json"
var cases: Array = []
var steps: Array = []
var profile: RefCounted
var began := Time.get_datetime_string_from_system(true)
var clock := RegEx.create_from_string("\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d")
var epoch := RegEx.create_from_string("(\"worker_epoch\":\")[0-9a-f]{32}")

## One call and what came of it. A refusal is kept as its words alone. Places are kept as the engine prints them, and fields in the order of their names.
func step(op: String, args: Array, result: Variant) -> Variant:
	var row := {"op":op,"args":taken(args)}
	if result is Dictionary and result.get("error") is String and not str(result.error).is_empty(): row["error"] = result.error
	else: row["want"] = plain(result)
	steps.append(row)
	return result

func plain(value: Variant) -> Variant:
	if value is Dictionary:
		var copy := {}
		var names := {}
		for key: Variant in value: names[str(key)] = value[key]
		var order: Array = names.keys()
		order.sort()
		for name: String in order: copy[name] = plain(names[name])
		return copy
	if value is Array or value is PackedStringArray:
		var list := []
		for item: Variant in value: list.append(plain(item))
		return list
	if value is Vector2i: return str(value)
	if value is String: return masked(value)
	return value

## Only a time of this very run is made the same for every run. One that a case brings with it stays what it is.
func masked(text: String) -> String:
	var now := Time.get_datetime_string_from_system(true)
	var out := ""
	var at := 0
	for hit: RegExMatch in clock.search_all(text):
		if hit.get_string() < began or hit.get_string() > now: continue
		out += text.substr(at,hit.get_start() - at) + "2026-12-30T12:00:00"
		at = hit.get_end()
	return epoch.sub(out + text.substr(at),"$1" + "e".repeat(32),true)

## What a call is given may hold what an earlier one answered.
func taken(value: Variant) -> Variant:
	if value is String: return masked(value)
	if value is Array: return value.map(taken)
	if value is Dictionary:
		var copy := {}
		for key: Variant in value: copy[key] = taken(value[key])
		return copy
	return value

func begin(name: String) -> void:
	steps = []
	cases.append({"name":name,"steps":steps})
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(FOLDER))
	sweep()
	profile = Profile.new(PATH)
	fresh()

func sweep() -> void:
	for name: String in [PATH,PATH + ".tmp"]:
		if FileAccess.file_exists(name): DirAccess.remove_absolute(ProjectSettings.globalize_path(name))

func load_text(text: String) -> void:
	var file := FileAccess.open(PATH,FileAccess.WRITE)
	file.store_string(text)
	file.close()
	profile = Profile.new(PATH)
	step("load",[text],profile.load_error)
	fresh()

func reopen() -> void:
	profile = Profile.new(PATH)
	step("reopen",[],profile.load_error)
	fresh()

func read_only(value: bool) -> void:
	profile.read_only = value
	step("read_only",[value],null)

func saved() -> void:
	step("saved",[],FileAccess.get_file_as_string(PATH) if FileAccess.file_exists(PATH) else null)

func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() != 1:
		printerr("Give the one file to write.")
		quit(2)
		return
	record()
	sweep()
	DirAccess.remove_absolute(ProjectSettings.globalize_path(FOLDER))
	var text := Exact.repaired(JSON.stringify({"engine":Engine.get_version_info().string,"cases":cases},"",false,true))
	for code: int in range(1,32): text = text.replace(char(code),"\\u%04x" % code)
	var file := FileAccess.open(args[0],FileAccess.WRITE)
	if file == null:
		printerr("Could not write " + args[0])
		quit(1)
		return
	file.store_string(text + "\n")
	file.close()
	print("%d cases written" % cases.size())
	quit()

const Exp := preload("res://src/typed_expenses.gd")
const Usage := preload("res://src/usage_ledger.gd")
const Workbench := preload("res://src/workbench.gd")
const Afterhours := preload("res://src/afterhours.gd")
const HandDown := preload("res://src/hand_down.gd")
const Clearing := preload("res://src/board_clearing.gd")
const TeamReport := preload("res://src/team_report.gd")
const RailDesk := preload("res://src/rail_desk.gd")
const Registry := preload("res://src/world_registry.gd")
const Transit := preload("res://src/multiverse.gd")
const A := "crew-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const B := "crew-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
const C := "crew-cccccccccccccccccccccccccccccccc"
var board: RefCounted
var usage: RefCounted
var office: RefCounted
var down: RefCounted
var clearing: RefCounted
var teams: RefCounted
var rail: RefCounted
var desks: RefCounted

func fresh() -> void:
	board = Workbench.new(profile)
	usage = Usage.new(profile)
	office = Afterhours.new(profile,board)
	down = HandDown.new(board,office)
	clearing = Clearing.new(profile,board,office)
	teams = TeamReport.new(profile,board,office)
	rail = Transit.new(profile,Registry.new())
	desks = RailDesk.new(profile,rail,board)

func setting(section: String, key: String, value: Variant) -> void:
	step("set",[section,key,JSON.stringify(value)],error_string(profile.set_value(section,key,JSON.parse_string(JSON.stringify(value)))))

func add(title: String, recipe: String, crew: String, note: String = "", after: int = 0) -> void:
	step("board.add",[title,recipe,crew,note,after,"{}"],board.add(title,recipe,crew,note,after))

func run(id: int) -> void:
	var ready: Dictionary = board.preview(id)
	var given: String = ready.get("fingerprint","")
	step("board.run",[id,given],board.run(id,given))

func model(id: int, result: Dictionary) -> void:
	var ready: Dictionary = board.preview(id)
	var given: String = ready.get("fingerprint","")
	step("board.start",[id,given],board.start_model(id,given))
	step("board.finish",[id,JSON.stringify(result)],board.finish_model(id,result))

func look() -> void: step("board",[],[board.board,board.unreadable])
func permit(agent: String, key: String, allow: bool) -> void: step("policy.set",[agent,key,allow],board.policy.set_permission(agent,key,allow))

func cost(date: String, amount: String, currency: String, source: String, department: String, note: String) -> void:
	step("costs.add",[date,amount,currency,source,department,note],office.expenses.add(date,amount,currency,source,department,note))

func costs() -> void:
	step("costs.rows",[],office.expenses.rows())
	step("costs.totals",[],office.expenses.totals())
	step("costs.unreadable",[],office.expenses.unreadable())

func reserve(provider: String, day: String) -> void: step("usage.reserve",[provider,day],usage.reserve(provider,day))
func count(provider: String, day: String, counts: Dictionary) -> void: step("usage.report",[provider,day,JSON.stringify(counts)],usage.report(provider,day,counts))
func limits(provider: String, capacity: int) -> void: step("usage.set_limit",[provider,capacity],usage.set_limit(provider,capacity))
func counted(day: String) -> void:
	step("usage.snapshot",[day],usage.snapshot(day))
	step("usage.retained",[],usage.retained_report())
	step("usage.states",[],[usage.unreadable(),usage.whole()])

func assign(agent: String, department: String) -> void: step("floor.assign",[agent,department],office.assign(agent,department))
func link(department: String, id: int) -> void: step("floor.link",[department,id],office.link_task(department,id))
func unlink(department: String, id: int) -> void: step("floor.unlink",[department,id],office.unlink_task(department,id))
func brief(department: String, body: String) -> void:
	step("floor.save_brief",[department,body],office.save_brief(department,body))
	step("floor.brief",[department],office.brief(department))

func send(source: String, destination: String, id: int) -> void:
	var seen: Dictionary = office.preview_handoff(source,destination,id)
	step("floor.preview_handoff",[source,destination,id],seen)
	var proof: String = seen.get("proof","")
	step("floor.handoff",[source,destination,id,proof],office.create_handoff(source,destination,id,proof))

func receive(department: String, id: int, revision: String = "now") -> void:
	var seen := revision
	if revision == "now":
		for row: Dictionary in office.handoffs(department):
			if row.id == id: seen = row.revision
	step("floor.receive",[department,id,seen],office.receive_handoff(department,id,seen))

func follow(department: String, id: int, crew: String) -> void:
	var seen: Dictionary = office.preview_followup(department,id,crew)
	step("floor.preview_followup",[department,id,crew],seen)
	var proof: String = seen.get("proof","")
	step("floor.queue",[department,id,crew,proof],office.queue_followup(department,id,crew,proof))

func floors() -> void:
	step("floor.unreadable",[],office.unreadable())
	for department: String in ["operations","engineering","research","creative","sales"]:
		step("floor.tasks",[department],office.tasks(department))
		step("floor.handoffs",[department],office.handoffs(department))
		step("floor.metrics",[department],office.metrics(department))
		step("floor.usage",[department],office.linked_usage(department))
	step("floor.crew",[],[office.crew_ids(),office.crew_ids(true)])

func ties(id: int) -> void: step("floor.ties",[id],office.ties(id))
func report() -> void: step("floor.report",[],office.operations_report(usage))

## The proofs of the two clearings are made of times of day, so they stay out and each side brings its own.
func unproved(seen: Dictionary) -> Dictionary:
	seen = seen.duplicate(true)
	seen.erase("proof")
	return seen

func copied(result: Dictionary) -> Variant:
	if result.has("error"): return result
	var text := FileAccess.get_file_as_string(result.path)
	DirAccess.remove_absolute(result.path)
	DirAccess.remove_absolute(str(result.path).get_base_dir())
	return text

func clear_handoffs(ids: Array) -> void:
	var seen: Dictionary = office.review_clearing()
	step("floor.review_clearing",[],unproved(seen))
	step("floor.clear",[ids],copied(office.clear_handoffs(ids,seen.get("proof",""))))

func clear_tasks(ids: Array) -> void:
	var seen: Dictionary = clearing.review()
	step("clearing.review",[],unproved(seen))
	step("clearing.confirm",[ids],copied(clearing.confirm(ids,seen.get("proof",""))))

func hand(id: int, to: String) -> void:
	var seen: Dictionary = down.review(id)
	step("down.review",[id],seen)
	var proof: String = seen.get("proof","")
	step("down.confirm",[id,to,proof],down.confirm(id,to,proof))

func desk(rider: String, mode: String, notes: String, task: int, revision: String = "now") -> void:
	var seen: Dictionary = desks.desk(rider)
	step("desk",[rider],seen)
	var given: String = seen.get("revision","") if revision == "now" else revision
	step("desk.save",[rider,mode,notes,task,given],desks.save(rider,mode,notes,task,given))
	step("desk.states",[rider],[desks.unreadable(rider),desks.accessible(rider),desks.destination(rider)])

func plan(rider: String, goal: String) -> void:
	var seen: Dictionary = desks.preview_plan(rider,goal)
	step("desk.preview_plan",[rider,goal],seen)
	var proof: String = seen.get("proof","")
	step("desk.save_plan",[rider,goal,proof],desks.save_plan(rider,goal,proof))

func staff(id: String, lead: String) -> Dictionary: return {"id":id,"name":"N%s" % id[5],"lead":lead,"active":true,"revision":id}

func record() -> void:
	begin("typed expenses")
	costs()
	for row: Array in [["2026-02-29","1","USD","claude","",""],["1999-12-31","1","USD","claude","",""],["9999-12-31","1","USD","claude","",""],["2026-01-01","0","USD","claude","",""],["2026-01-01","1.23456","USD","claude","",""],["2026-01-01","1\n","USD","claude","",""],["2026-01-01","1","US","claude","",""],["2026-01-01","1","uß","claude","",""],["2026-01-01","1","usı","claude","",""],["2026-01-01","1","USD","gemini","",""],["2026-01-01","1","USD","claude","sales",""],["2026-01-01","1","USD","claude","","a\u200bb"],["2026-01-01","1","USD","claude","","a\nb"],["2026-01-01","1","USD","claude","","n".repeat(81)],
			[" 2026-02-28 ","12.50","usd","claude","research"," February invoice "],["2026-03-01","0.1","USD","openai","",""],["2024-02-29","0.2","USD","openai","engineering",""],["2026-03-01","0007.0305","EUR","other","operations","é"],["2026-03-01","9999999.9999","JPY","magnitude","creative",""],["2026-03-01","1.1000","EUR","lmstudio","creative",""]]: cost(row[0],row[1],row[2],row[3],row[4],row[5])
	costs()
	report()
	saved()
	reopen()
	var shown: Dictionary = office.expenses.rows()[2]
	step("costs.remove",[JSON.stringify(shown)],office.expenses.remove(shown))
	step("costs.remove",[JSON.stringify(shown)],office.expenses.remove(shown))
	read_only(true)
	cost("2026-01-01","1","USD","claude","","")
	read_only(false)
	cost("2026-01-01","1","USD","claude","","")
	saved()
	var good: Dictionary = profile.state.expenses.duplicate(true)
	for change: Dictionary in [{"more":1},{"next":2},{"next":1.5},{"next":9007199254740991},{"rows":{}},{"rows":[]}]:
		load_text(JSON.stringify({"version":1,"expenses":good.merged(change,true)}))
		costs()
		cost("2026-01-01","1","USD","claude","","")
	for change: Dictionary in [{"id":1.5},{"id":2},{"amount":"12.5"},{"amount":7},{"currency":"usd"},{"source":"x"},{"department":"x"},{"date":"2026-02-30"},{"note":"a\u202eb"},{"tax":1}]:
		var bad := good.duplicate(true)
		bad.rows[0].merge(change,true)
		load_text(JSON.stringify({"version":1,"expenses":bad}))
		costs()
		report()
	begin("counted requests")
	counted("2026-12-20")
	reserve("gemini","2026-12-20")
	reserve("ollama","2026")
	count("ollama","2026-12-20",{"input":1,"output":1})
	limits("openai",2)
	limits("openai",101)
	limits("gemini",1)
	for i: int in 3: reserve("openai","2026-12-20")
	count("openai","2026-12-20",{})
	count("openai","2026-12-20",{"input":1})
	count("openai","2026-12-20",{"input":12,"output":3.5})
	count("openai","2026-12-20",{"input":2000000000,"output":4})
	count("openai","2026-12-20",{"input":1,"output":4})
	for i: int in 8: reserve("claude","2026-12-%d" % (21 + i))
	reserve("claude","2026-01-01")
	counted("2026-12-28")
	reopen()
	counted("2026-12-20")
	saved()
	for record: Variant in [{"version":2},{"caps":{},"days":[]},{"caps":{"claude":300,"openai":"1"},"days":{"2026-12-01":{"claude":{"attempts":200,"reported":5,"input":-1,"output":1.5}}}},{"caps":{},"days":{"2026-02-30":{}}},{"caps":{},"days":{"2026-02-20":{"gemini":{}}}},{"caps":{},"days":{"2026-02-20":7}},{"caps":{},"days":{"2026-02-20":{"claude":{"attempts":1,"reported":0,"input":0,"output":0}}}},{"caps":{},"days":{"2026-02-20":{"claude":{"attempts":1,"reported":2,"input":0,"output":0}}}}]:
		load_text(JSON.stringify({"version":1,"model_usage":record}))
		counted("2026-12-01")
		report()
		limits("ollama",5)
	begin("departments and handoffs")
	setting("notes","Lamp","dim glow")
	for id: int in 3: add("Count %d" % id,"note","Kit","Lamp")
	add("Ask","model","June","Lamp")
	add("Wait","fixture","Moss","",1)
	for id: int in [1,2,3]: run(id)
	model(4,{"answer":"x","provider":"ollama","usage":{"input":7,"output":3}})
	brief("research","Keep é.")
	brief("research"," ")
	brief("creative","x".repeat(1501))
	brief("sales","x")
	send("engineering","research",1)
	for id: int in [1,2,3,4,9]: link("engineering",id)
	link("engineering",1)
	link("research",4)
	link("sales",1)
	unlink("research",1)
	unlink("engineering",9)
	send("engineering","engineering",1)
	for id: int in [1,2,3]: send("engineering","research",id)
	send("engineering","research",1)
	floors()
	receive("research",1,"stale")
	receive("creative",1)
	receive("research",1)
	receive("research",1)
	receive("research",2)
	follow("research",3,"June")
	follow("research",1,"Kit")
	follow("research",1,"June")
	follow("research",1,"June")
	for id: int in [1,2,3,4,5,9]: ties(id)
	step("floor.withdraw",["research",3],office.withdraw_handoff("research",3))
	step("floor.withdraw",["engineering",1],office.withdraw_handoff("engineering",1))
	step("floor.withdraw",["engineering",3],office.withdraw_handoff("engineering",3))
	send("engineering","creative",3)
	assign("Kit","creative")
	assign("Nobody","creative")
	assign("Kit","sales")
	floors()
	report()
	assign("Kit","engineering")
	report()
	saved()
	reopen()
	floors()
	clear_tasks([])
	clear_tasks([1])
	clear_tasks([2,4])
	floors()
	clear_handoffs([3])
	clear_handoffs([1,2])
	floors()
	look()
	saved()
	begin("ledgers of another build")
	var given := {"title":"T","source":"research","destination":"creative","state":"pending","revision":"a".repeat(64),"received_utc":""}
	for record: Variant in [{"assignments":{"June":"creative"}},{"assignments":{"Nobody":"creative"}},{"assignments":[]},{"briefs":{"research":"x".repeat(1501)}},{"links":[1,2.5]},{"links":[1,1]},{"links":[1,2]},{"more":{}},{"handoffs":{"1":given}},{"handoffs":{"01":given}},{"handoffs":{"0":given}},{"handoffs":{"+1":given}},{"handoffs":{"1":given.merged({"destination":"research"},true)}},{"handoffs":{"1":given.merged({"revision":"a"},true)}},{"handoffs":{"1":given.merged({"state":"lost"},true)}},{"handoffs":{"1":given.merged({"followup":2},true)}},{"handoffs":{"1":given.merged({"followup":"2"},true)}},{"handoffs":{"1":given.merged({"more":1},true)}}]:
		load_text(JSON.stringify({"version":1,"afterhours":record}))
		step("floor.unreadable",[],office.unreadable())
		assign("Kit","creative")
		step("floor.handoffs",["research"],office.handoffs("research"))
		report()
	begin("teams")
	load_text(JSON.stringify({"version":1,"notes":{"Lamp":"glow"},"custom_crew":{"version":1,"members":[staff(A,"June"),staff(B,"June"),staff(C,"Kit"),{"id":"crew-" + "d".repeat(32),"name":"Guest"}]},"crew_teams":{"version":1,"under":{B:{"lead":A,"revision":B}}}}))
	for id: String in [A,B]:
		permit(id,"offline_fixture",true)
		permit(id,"local_model",true)
	add("Sample","fixture","June")
	add("Read","note","June","Lamp")
	add("Alone","fixture","Moss")
	step("down.has_team",["June"],down.has_team("June"))
	step("down.has_team",[B],down.has_team(B))
	hand(9,A)
	hand(2,A)
	hand(3,A)
	hand(1,B)
	hand(1,A)
	hand(1,B)
	hand(1,"June")
	add("Local","local_model",A)
	hand(4,B)
	model(4,{"answer":"x","provider":"ollama","usage":{"input":7,"output":3}})
	add("Linked","fixture","June")
	link("research",5)
	hand(5,A)
	assign(A,"research")
	setting("worker_handoff","",{"id":5})
	hand(5,A)
	setting("worker_handoff","",{})
	hand(5,A)
	step("teams.report",[],teams.report())
	look()
	setting("crew_teams","",{"version":2})
	hand(5,B)
	step("teams.report",[],teams.report())
	begin("desks on the train")
	add("One","fixture","June")
	add("Two","fixture","Kit")
	desk("you","Writing desk","é window",1)
	desk("june","Research desk","x".repeat(1200),1)
	desk("june","Research desk","x".repeat(1201),1)
	desk("june","Attic","x",1)
	desk("june","Quiet cabin","x",2)
	desk("june","Quiet cabin","x",0,"stale")
	desk("nobody","Quiet cabin","x",0)
	for goal: String in ["somnia","","nowhere","mall","abyssal"]: plan("june",goal)
	plan("nobody","somnia")
	step("board",[],[board.board,board.unreadable])
	step("rail.board",["june","eternal-transit",1000.0],rail.board("june","eternal-transit",1000.0))
	plan("june","somnia")
	desk("june","Quiet cabin","On the way.",1)
	for rider: String in ["you","june","kit"]: step("desk.task",[rider,1],desks.task_for(rider,1))
	saved()
	reopen()
	plan("june","somnia")
	for row: Variant in [7,{"mode":"Attic"},{"notes":"x".repeat(1201)},{"task":-1},{"task":1.5},{"destination":7},{"destination":"nowhere"},{"more":1},{"mode":"Quiet cabin"}]:
		load_text(JSON.stringify({"version":1,"rail_desks":{"june":row}}))
		desk("june","Quiet cabin","x",0)
		plan("june","somnia")
