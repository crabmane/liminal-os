extends SceneTree
## Focus sessions, the task board with its permissions and memories, the SOMNIA outpost and its made-up days.
## godot --headless --path editions/godot --script "$PWD/editions/rust/godot-cases/record_outpost.gd" -- "$PWD/editions/rust/cases/godot-outpost.json"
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

const Poolnet := preload("res://src/poolnet.gd")
const Somnia := preload("res://src/somnia.gd")
const Life := preload("res://src/somnia_life.gd")
const Workbench := preload("res://src/workbench.gd")
const Demo := preload("res://src/demo_check.gd")
const A := "crew-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const AT := "2026-12-30T12:00:00"
var stamp := 1000
var pool: RefCounted
var board: RefCounted
var camp: RefCounted
var life: RefCounted

func now() -> int: return stamp

func fresh() -> void:
	pool = Poolnet.new(profile,now)
	board = Workbench.new(profile)
	camp = Somnia.new(profile)
	life = Life.new(profile,camp)

func at(time: int) -> void:
	stamp = time
	step("clock",[time],null)

func setting(section: String, key: String, value: Variant) -> void:
	step("set",[section,key,JSON.stringify(value)],error_string(profile.set_value(section,key,JSON.parse_string(JSON.stringify(value)))))

func timer() -> void:
	step("pool.current",[],pool.current())
	step("pool.history",[],pool.history())
	step("pool.unreadable",[],pool.unreadable())

func start(minutes: int) -> void: step("pool.start",[minutes],pool.start(minutes))
func stop() -> void: step("pool.stop",[],pool.stop())
func complete() -> void: step("pool.complete",[],pool.complete())

func desk(draft: String, minutes: int, shown: bool, revision: String = "now") -> void:
	var opened: Dictionary = pool.desk()
	step("pool.desk",[],opened)
	var seen: String = opened.get("revision","") if revision == "now" else revision
	step("pool.save_desk",[draft,minutes,shown,seen],pool.save_desk(draft,minutes,shown,seen))

func volume(level: int) -> void:
	step("pool.volume",[level],pool.save_ambience_level(level))
	step("pool.level",[],[pool.ambience_level(),pool.ambience_unreadable()])

func add(title: String, recipe: String, crew: String, note: String = "", after: int = 0, reference: Dictionary = {}) -> void:
	step("board.add",[title,recipe,crew,note,after,JSON.stringify(reference)],board.add(title,recipe,crew,note,after,reference))

func look() -> void: step("board",[],[board.board,board.unreadable])

func run(id: int, approval: String = "now") -> void:
	var ready: Dictionary = board.preview(id)
	step("board.preview",[id],ready)
	var given: String = ready.get("fingerprint","") if approval == "now" else approval
	step("board.run",[id,given],board.run(id,given))

func model(id: int, result: Dictionary) -> void:
	var ready: Dictionary = board.preview(id)
	var given: String = ready.get("fingerprint","")
	step("board.start",[id,given],board.start_model(id,given))
	step("board.finish",[id,JSON.stringify(result)],board.finish_model(id,result))

func cancel(id: int) -> void: step("board.cancel",[id],board.cancel(id))
func pause(value: bool) -> void:
	var told: Dictionary = board.pause(value)
	told.erase("id")
	step("board.pause",[value],told)

func permit(agent: String, key: String, allow: bool) -> void: step("policy.set",[agent,key,allow],board.policy.set_permission(agent,key,allow))
func rules(agent: String) -> void: step("policy.rules",[agent],board.policy.rules(agent))
func check(agent: String, provider: String, archive: bool) -> void: step("policy.check",[agent,provider,archive],board.policy.check(agent,provider,archive))

func remember(agent: String, title: String, kind: String, proof: String = "now") -> void:
	var seen: Dictionary = board.memory.preview(agent,title,kind)
	step("memory.preview",[agent,title,kind],seen)
	var given: String = seen.get("proof","") if proof == "now" else proof
	step("memory.remember",[agent,title,kind,given],board.memory.remember(agent,title,kind,given))

func memories(agent: String) -> void: step("memory.entries",[agent],board.memory.entries(agent))

func outpost() -> void:
	step("camp.layout",[],camp.layout())
	step("camp.assignments",[],camp.assignments())

func move(seed: String, clear: bool) -> void:
	step("camp.preview",[seed],camp.preview(seed))
	step("camp.regenerate",[seed,clear],camp.regenerate(seed,clear))

func room(agent: String, at_place: int) -> void:
	var layout: Dictionary = camp.layout()
	var id: String = layout.rooms[at_place].id if at_place >= 0 and not layout.is_empty() else "unknown"
	step("camp.assign",[agent,id],camp.assign(agent,id))

func follow(id: int, crew: String, recipe: String = "fixture") -> void:
	step("camp.sources",[recipe],camp.followup_sources(board,recipe))
	var seen: Dictionary = camp.preview_followup(board,id,crew,recipe)
	step("camp.preview_followup",[id,crew,recipe],seen)
	var proof: String = seen.get("proof","")
	step("camp.queue",[id,crew,proof,recipe],camp.queue_followup(board,id,crew,proof,recipe))

func day(supply: String) -> void:
	step("life.pass",[supply],life.pass_day(supply))
	step("life.view",[],life.view())

func record() -> void:
	begin("numbers in a list and words of a note")
	for value: Variant in [1,1.0,"1",true,null]: step("among",[value,JSON.stringify(value)],[value in [1,2],value == null])
	setting("notes","Spaces","one\u00a0two three\u2003four\u0085five  six\u000bseven\u3000eight")
	add("Count","note","June","Spaces")
	run(1)
	step("demo",[],[Demo.approval(),Demo.run(Demo.approval()),Demo.run("other")])
	begin("focus sessions")
	timer()
	for minutes: int in [0,181,1]: start(minutes)
	start(5)
	at(999)
	timer()
	stop()
	at(1030)
	complete()
	timer()
	reopen()
	timer()
	desk("A draft é",45,false)
	desk("Late",60,true,"stale")
	desk("é".repeat(4001),45,true)
	desk("x",0,true)
	at(1060)
	stop()
	at(1300)
	complete()
	complete()
	timer()
	at(-1)
	start(1)
	at(253402300799)
	start(1)
	at(253402300739)
	start(1)
	stop()
	read_only(true)
	start(2)
	volume(5)
	read_only(false)
	for level: int in [-1,101,0,42]: volume(level)
	for i: int in 31:
		at(2000 + i)
		start(1)
		stop()
	timer()
	saved()
	begin("sessions of another build")
	var past := {"started_at":10,"duration_seconds":60,"ended_at":40,"elapsed_seconds":30,"outcome":"stopped"}
	for record: Variant in [{"version":1,"active":{},"history":[past]},{"version":2,"active":{},"history":[]},{"version":1,"active":{},"history":[],"more":1},{"version":1,"active":{"started_at":5,"duration_seconds":61},"history":[]},{"version":1,"active":{"started_at":5,"duration_seconds":60,"x":1},"history":[]},{"version":1,"active":{},"history":[past.merged({"outcome":"completed"},true)]},{"version":1,"active":{},"history":[past.merged({"ended_at":41},true)]},{"version":1,"active":{},"history":[7]},{"version":1,"active":{},"history":{}}]:
		load_text(JSON.stringify({"version":1,"poolnet":record,"poolnet_desk":{"minutes":7.5},"poolnet_audio":{"level":300}}))
		timer()
		start(1)
		desk("x",25,true)
		volume(9)
	load_text(JSON.stringify({"version":1,"poolnet_desk":{"draft":"Only"},"poolnet_audio":{"level":9,"more":1}}))
	desk("x",25,true)
	volume(9)
	begin("the task board")
	look()
	setting("notes","Lamp","dim glow\nof one lamp")
	for given: Array in [["","fixture","June"],["x".repeat(81),"fixture","June"],["A","shell","June"],["A","fixture","Nobody"],["A","local_model","June"],["A","note","June"],["A","note","June","Missing"],["A","fixture","Kit","",9],["A","fixture","Kit","",-1]]: add(given[0],given[1],given[2],given[3] if given.size() > 3 else "",given[4] if given.size() > 4 else 0)
	add("  Count \t","note","June","Lamp")
	add("After it","fixture","Kit","ignored",1)
	add("Review","model","Moss","Lamp")
	run(2)
	run(1,"")
	run(1,"wrong")
	run(1)
	run(1)
	run(2)
	run(3)
	model(3,{"answer":"Fine.","provider":"ollama","model":"tiny","usage":{"input":7,"output":3}})
	model(3,{})
	look()
	pause(true)
	pause(true)
	add("Later","fixture","Kit")
	run(4)
	pause(false)
	setting("worker_handoff","",{"id":4})
	run(4)
	setting("worker_handoff","",{})
	cancel(4)
	cancel(4)
	add("Model","model","June","Lamp")
	model(5,{"error":"No answer."})
	add("Model","model","June","Lamp")
	model(6,{"error":"Stopped.","cancelled":true})
	saved()
	reopen()
	look()
	add("Cut off","model","June","Lamp")
	var ready: Dictionary = board.preview(7)
	step("board.start",[7,ready.fingerprint],board.start_model(7,ready.fingerprint))
	reopen()
	look()
	saved()
	read_only(true)
	add("No","fixture","Kit")
	read_only(false)
	for i: int in 58: add("Fill %d" % i,"fixture","Kit")
	for i: int in 50:
		pause(true)
		pause(false)
	look()
	begin("boards of another build")
	var task := {"id":1,"title":"A","recipe":"fixture","crew":"Kit","note":"","after":0,"state":"queued","result":{}}
	for change: Dictionary in [{},{"id":2},{"id":0},{"id":1.5},{"title":7},{"recipe":"shell"},{"crew":"Nobody"},{"crew":A},{"crew":A,"recipe":"note"},{"crew":"Kit","recipe":"local_model"},{"note":null},{"after":-1},{"after":7},{"state":"paused"},{"result":[]},{"handed":[]},{"handed":["June",A]},{"handed":["Nobody"]},{"memory_ref":7},{"more":1}]:
		load_text(JSON.stringify({"version":1,"workbench":{"next":2,"paused":false,"tasks":[task.merged(change,true)],"events":[]}}))
		look()
		run(1)
		pause(true)
	for whole: Dictionary in [{"next":2,"paused":false,"tasks":[task,task],"events":[]},{"next":1.5,"paused":false,"tasks":[],"events":[]},{"next":1,"paused":0,"tasks":[],"events":[]},{"next":1,"paused":true,"tasks":[],"events":[{"id":1,"action":"x"}]},{"next":1,"paused":true,"tasks":[],"events":[],"more":1},{"next":1000001,"paused":true,"tasks":[],"events":[]}]:
		load_text(JSON.stringify({"version":1,"workbench":whole}))
		look()
	begin("permissions")
	step("adopt",[A,"Guest"],board.policy.roster.adopt(A,"Guest"))
	for agent: String in ["June",A,"crew-" + "b".repeat(32),"you"]: rules(agent)
	for provider: String in ["ollama","claude","openai","lmstudio","magnitude","other"]:
		check("June",provider,false)
		check("June",provider,true)
		check(A,provider,false)
	permit("June","magnitude",true)
	permit("June","lmstudio",true)
	permit("June","lmstudio",true)
	check("June","lmstudio",true)
	check("June","magnitude",true)
	permit("June","archive_context",false)
	check("June","claude",true)
	permit("June","shell",true)
	permit("you","ollama",true)
	permit(A,"claude",true)
	permit(A,"offline_fixture",true)
	permit(A,"local_model",true)
	permit(A,"ollama",true)
	rules(A)
	add("Theirs","local_model",A)
	add("Theirs","local_model",A,"Lamp")
	add("Theirs","fixture",A)
	step("policy.audit",[],board.policy.audit())
	saved()
	step("policy.without",[A],board.policy.without(A))
	step("board.without",[A],board.without_queued_work(A))
	setting("notes","Lamp","glow")
	add("Ask","model","Moss","Lamp")
	for version: Variant in [2,3]:
		profile.set_value("worker_handoff","",{"version":version,"id":3,"provider":"claude"})
		step("ticket",[version,3,"claude"],"OK")
		permit("Moss","openai",version == 3)
		step("section",["worker_handoff"],profile.state.worker_handoff)
		permit("Moss","claude",version == 3)
		step("section",["worker_handoff"],profile.state.worker_handoff)
	setting("worker_handoff","",{"version":2,"id":3,"provider":"claude"})
	permit("Moss","archive_context",false)
	step("section",["worker_handoff"],profile.state.worker_handoff)
	for i: int in 50: permit("Kit","openai",i % 2 == 1)
	step("policy.audit",[],board.policy.audit())
	for record: Variant in [{"rules":[]},{"rules":{},"audit":7},{"rules":{"June":7}},{"rules":{"June":{"ollama":1,"lmstudio":1}},"audit":[7,{"agent":"June","permission":"ollama","enabled":true,"utc":AT},{"agent":"Nobody","permission":"ollama","enabled":true,"utc":AT}]}]:
		load_text(JSON.stringify({"version":1,"agent_policy":record}))
		rules("June")
		rules("Kit")
		permit("Kit","ollama",false)
		step("policy.audit",[],board.policy.audit())
	begin("memories")
	setting("notes","Lamp","glow é")
	remember("June","Lamp","Decision")
	remember("June","Lamp","Rumour")
	remember("June","Missing","Decision")
	remember("Nobody","Lamp","Decision")
	remember("June","Lamp","Reference","stale")
	remember("June","Lamp","Reference")
	remember("June","Lamp","Decision")
	memories("June")
	memories("Nobody")
	setting("notes","Lamp","glows")
	memories("June")
	step("memory.forget",["June","Lamp","Decision","x"],board.memory.forget("June","Lamp","Decision","x"))
	var first: Dictionary = board.memory.entries("June")[0]
	step("memory.forget",["June","Lamp","Decision",first.proof],board.memory.forget("June","Lamp","Decision",first.proof))
	setting("notes","Lamp","glow é")
	var kept: Dictionary = board.memory.entries("June")[0]
	add("With it","model","June","Lamp",0,{"kind":"Reference","proof":kept.proof})
	add("With it","model","June","Lamp",0,{"kind":"Decision","proof":kept.proof})
	add("With it","note","June","Lamp",0,{"kind":"Reference","proof":kept.proof})
	step("board.preview",[1],board.preview(1))
	for i: int in 24:
		setting("notes","N%d" % i,"n")
		remember("June","N%d" % i,"Preference")
	saved()
	load_text(JSON.stringify({"version":1,"notes":{"Lamp":"x"},"crew_memory":{"June":7,"Kit":[7,{"kind":"Decision","title":"Lamp","proof":"p","at":"t","more":1}]}}))
	memories("June")
	memories("Kit")
	remember("June","Lamp","Decision")
	remember("Kit","Lamp","Decision")
	saved()
	begin("the outpost")
	outpost()
	for seed: String in ["","  ","four\nseven","é".repeat(41),"a\u2028b","é \"x\" \\ 🙂"," beta "]:
		step("camp.layout_of",[seed],camp.layout_of(seed))
		step("camp.preview",[seed],camp.preview(seed))
	room("kit",0)
	room("June",0)
	room("kit",-1)
	move("beta",false)
	move("beta",true)
	room("june",1)
	room("kit",2)
	outpost()
	saved()
	setting("notes","Lamp","glow")
	add("Count","note","June","Lamp")
	add("Next","fixture","Kit","",1)
	add("Own","fixture","June","",1)
	step("camp.collaborations",[],camp.collaborations(board))
	follow(1,"Kit")
	run(1)
	run(2)
	step("camp.collaborations",[],camp.collaborations(board))
	follow(1,"June")
	follow(1,"Kit","note")
	follow(1,"Kit")
	follow(1,"Kit")
	step("adopt",[A,"Kit"],board.policy.roster.adopt(A,"Kit"))
	room(A,3)
	follow(2,A)
	permit(A,"offline_fixture",true)
	permit(A,"local_model",true)
	follow(2,A)
	follow(2,A,"local_model")
	pause(true)
	follow(2,A)
	look()
	step("camp.unassign",[A],camp.unassign(A))
	step("camp.unassign",["you"],camp.unassign("you"))
	saved()
	for record: Variant in [{"version":3},{"version":1,"seed":"beta","assignments":{A:"x"}},{"version":2,"seed":"beta","assignments":{"kit":"x"}},{"version":1,"seed":" beta","assignments":{}},{"version":1,"seed":"a\nb","assignments":{}}]:
		load_text(JSON.stringify({"version":1,"somnia":record}))
		outpost()
		move("new",true)
		room("kit",0)
	begin("made-up days")
	step("life.view",[],life.view())
	day("salt")
	for supply: String in ["tea","tea","oil","thread","tea","tea","tea","tea","oil","oil"]: day(supply)
	saved()
	move("glass tide",true)
	step("life.view",[],life.view())
	day("tea")
	step("life.start",[],life.start_here())
	step("life.start",[],life.start_here())
	for i: int in 9: day("oil")
	reopen()
	step("life.view",[],life.view())
	var story: Dictionary = profile.state.somnia_life.duplicate(true)
	for change: Dictionary in [{"version":2},{"day":9999},{"day":0},{"gathered":"salt"},{"gathered":""},{"quiet":["attic"]},{"quiet":["housing","housing"]},{"quiet":["workshop"]},{"stock":{"tea":13,"oil":1,"thread":1}},{"seed":""},{"more":1}]:
		load_text(JSON.stringify({"version":1,"somnia":{"version":1,"seed":"glass tide","assignments":{}},"somnia_life":story.merged(change,true)}))
		step("life.view",[],life.view())
		day("tea")
		step("life.start",[],life.start_here())
