extends SceneTree
## The sample checks, night shift and workflows, a saved approval, and the Server Room's words.
## godot --headless --path editions/godot --script "$PWD/editions/rust/godot-cases/record_shift.gd" -- "$PWD/editions/rust/cases/godot-shift.json"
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

const Workbench := preload("res://src/workbench.gd")
const Usage := preload("res://src/usage_ledger.gd")
const Guides := preload("res://src/guide_check.gd")
const Night := preload("res://src/guide_night.gd")
const Flow := preload("res://src/guide_flow.gd")
const Handoff := preload("res://src/approved_handoff.gd")
const ReplyWait := preload("res://src/reply_wait.gd")
const ServerRoom := preload("res://src/server_room.gd")
const START := 1797073200
var time := START
var board: RefCounted
var guides: RefCounted
var nights: RefCounted
var flows: RefCounted

func now() -> int: return time

func fresh() -> void:
	board = Workbench.new(profile)
	guides = Guides.new(profile,board)
	nights = Night.new(profile,board,guides)
	nights.clock = now
	flows = Flow.new(profile,board,guides)

func at(second: int) -> void:
	time = START + second
	step("time",[time],null)

func pause(value: bool) -> void:
	var told: Dictionary = board.pause(value)
	told.erase("id")
	step("board.pause",[value],told)

func checks() -> void: step("guide.view",[],guides.view())
func run(sample: String) -> void: step("guide.run",[sample],guides.run(sample))
func choose(id: int, guide: String) -> void: step("guide.choose",[id,guide],guides.choose(id,guide))
func shifts() -> void: step("night.view",[],nights.view())
func night(sample: String, second: int, count: int) -> void: step("night.schedule",[sample,START + second,count],nights.schedule(sample,START + second,count))
func tick() -> void: step("night.tick",[],nights.tick())
func recipes() -> void: step("flow.view",[],flows.view())
func recipe(given: Variant, parent: Variant = null) -> void: step("flow.save",[given,parent],flows.save(given,parent))
func start(id: int, sample: String, proof: String = "") -> void:
	var given: String = Flow.fingerprint(Flow.TEMPLATE) if proof.is_empty() else proof
	step("flow.start",[id,given,sample],flows.start(id,given,sample))
func decide(id: int, yes: bool) -> void: step("flow.decide",[id,yes],flows.decide(id,yes))
func ticket(row: Dictionary, moment: float) -> void: step("ticket.check",[row,moment],[Handoff.validate(row,moment),Handoff.reply_wait(row),Handoff.not_before(row)])

func record() -> void:
	begin("the sample checks")
	step("guide.holdouts",[],Guides.holdouts())
	for text: String in ["[a](docs/a.md) ![b](docs/b.md) [c](docs/c.md)","![a[b](docs/a.md)","[](docs/a.md) [x]](docs/a.md) [[x](docs/a.md)","[a](docs/A.md) [a](docs/a-1.md) [a](docs/1.md)","é😀[a](docs/a.md)\r\n[b](docs/b.md)"]:
		step("guide.links",[text,{"docs/a.md":"","docs/c.md":""}],Guides.links(text,{"docs/a.md":"","docs/c.md":""}))
	for title: String in ["# Quick Start","# Quick Start  \t\r","# Quick Start\u00a0","# Quick Start\u000b","# quick start","# Getting Started x"]:
		step("guide.stage",["x\n[a](docs/x.md)\ny",{"docs/a.md":title},null],Guides.stage("x\n[a](docs/x.md)\ny",{"docs/a.md":title}))
	step("guide.stage",["[a](docs/x.md)",{"docs/a.md":"# Quick Start"},"docs/b.md"],Guides.stage("[a](docs/x.md)",{"docs/a.md":"# Quick Start"},"docs/b.md"))
	checks()
	run("nowhere")
	run("single")
	run("two")
	choose(1,"docs/getting-started.md")
	choose(2,"docs/quick-start.md")
	choose(2,"docs/quick-start.md")
	choose(2,"docs/getting-started.md")
	checks()
	saved()
	pause(true)
	run("varied")
	pause(false)
	reopen()
	for number in 10: run("varied")
	saved()
	var good: Dictionary = profile.state.guide_checks.duplicate(true)
	for change: Array in [["id",3],["id",2.5],["parent",1],["choice",null],["choice","docs/start.md"],["sample","x"],["more",1]]:
		var bad := good.duplicate(true)
		bad.checks[2][change[0]] = change[1]
		load_text(JSON.stringify({"version":1,"guide_checks":bad}))
		checks()
	step("guide.clear",[],guides.clear())
	begin("a night shift")
	at(0)
	shifts()
	tick()
	night("single",4,1)
	night("single",60,1)
	night("single",60,1)
	night("nowhere",60,1)
	night("two",120,3)
	night("two",120,3)
	night("two",120,2)
	night("two",604801,1)
	night("two",604800,2)
	night("varied",60,8)
	saved()
	shifts()
	at(60)
	tick()
	tick()
	at(1020)
	tick()
	step("night.cancel",[3],nights.cancel(3))
	step("night.cancel",[3],nights.cancel(3))
	step("night.cancel_series",[2],nights.cancel_series(2))
	shifts()
	checks()
	saved()
	reopen()
	for count in 14:
		night("single",1100 + count,1)
		step("night.cancel",[5 + count],nights.cancel(5 + count))
	shifts()
	step("night.cleared",[],nights.cleared())
	pause(true)
	night("single",2000,1)
	pause(false)
	night("varied",2000,7)
	saved()
	var held: Dictionary = profile.state.guide_nights.duplicate(true)
	for change: Array in [["due",-1],["due",2.5],["digest","+" + "a".repeat(63)],["digest","a".repeat(63)],["digest","A".repeat(64)],["state","done"],["check",1],["series",{"id":1,"night":1,"of":8}],["sample",7]]:
		var bad := held.duplicate(true)
		bad.shifts[-1][change[0]] = change[1]
		load_text(JSON.stringify({"version":1,"guide_nights":bad}))
		shifts()
		tick()
	at(0)
	begin("workflows")
	recipe(Flow.TEMPLATE)
	recipe(Flow.TEMPLATE,1)
	recipe(Flow.TEMPLATE,3)
	for name: String in [""," ","  Named  ","n".repeat(90),"n".repeat(91),"😀".repeat(45),"😀".repeat(46),"a\u200bb","a\u00adb","a\tb","é ß"]:
		var given := Flow.TEMPLATE.duplicate(true)
		given.name = name
		recipe(given)
		var made: Variant = Flow.normalize(given)
		if made is Dictionary: step("flow.fingerprint",[made],Flow.fingerprint(made))
	for change: Array in [["id","A"],["id","a".repeat(37)],["id","a\n"],["id","verify-patch"],["kind","run"],["after",["none"]],["after",["handoff-draft"]],["after",["check-links","check-links"]],["after",[]],["more",1]]:
		var given := Flow.TEMPLATE.duplicate(true)
		given.steps[2][change[0]] = change[1]
		recipe(given)
	start(1,"varied","x")
	start(9,"varied")
	start(1,"nowhere")
	for sample: String in ["varied","two","single"]: start(1,sample)
	recipes()
	decide(1,true)
	decide(1,true)
	decide(3,false)
	decide(2,true)
	decide(9,true)
	saved()
	reopen()
	recipes()
	step("flow.cleared",[],flows.cleared())
	step("flow.clear",[],flows.clear())
	saved()
	begin("an approval for later and the numbers of the Server Room")
	for seconds: Variant in [120,300.0,300.5,0,"300",null,true]: step("wait.allowed",[seconds],ReplyWait.allowed(seconds))
	for seconds: int in ReplyWait.SECONDS: step("wait.choice",[seconds],ReplyWait.choice(seconds))
	var request := {"provider":"claude","model":"a-model","prompt":"Say hello.","fingerprint":"b".repeat(64)}
	for row: Array in [[0,120],[60,120],[300,1800],[45,120]]:
		var made := Handoff.build(1,request,"a".repeat(64),1000.5,row[0],row[1])
		step("ticket.build",[1,request,"a".repeat(64),1000.5,row[0],row[1]],made)
		for moment: float in [999.0,1000.5,1600.0,1600.5]: ticket(made,moment)
	step("ticket.fixture",[64,"c".repeat(64),1000.0],Handoff.build_fixture(64,"c".repeat(64),1000.0))
	ticket(Handoff.build_fixture(64,"c".repeat(64),1000.0),1000.0)
	var made := Handoff.build(2,request,"a".repeat(64),1000.0,0,300)
	for change: Array in [["version",2],["id",65],["id",1.5],["at","x"],["at",-1.0],["expires",1601.0],["expires",1600.005],["not_before",1030.0],["wait",120],["wait",301],["provider","x"],["model","m".repeat(81)],["model","é".repeat(80)],["prompt",""],["prompt","p".repeat(2401)],["task_proof","A".repeat(64)],["task_proof","a".repeat(64) + "\n"],["more",1]]:
		ticket(made.merged({change[0]:change[1]},true),1000.0)
	var v := {"clock":"10:20:30","system":"Linux","machine":"x86_64","threads":16,"total":34359738368,"free":8589934592,"open":125,"static":52428800,"video":1048576,"nodes":70,"tasks":2,"tokens":true,"day":"2026-12-23","input":120,"output":30,"untold":0}
	for change: Dictionary in [{},{"total":-1,"free":-1,"static":0,"video":0,"tasks":-1,"tokens":false},{"free":-1},{"free":34359738369},{"untold":3},{"static":1572864,"video":2621440,"free":17179869185}]:
		step("server.lines",[v.merged(change,true)],ServerRoom.lines(v.merged(change,true)))
	var counted := ServerRoom.measure(board,Usage.new(profile))
	step("server.counted",[],[counted.tasks,counted.tokens,counted.input,counted.output,counted.untold])
