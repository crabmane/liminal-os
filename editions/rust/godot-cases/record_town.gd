extends SceneTree
## The colony, its factions and guests, the story around the crew, the missing platform, wings and the lab.
## godot --headless --path editions/godot --script "$PWD/editions/rust/godot-cases/record_town.gd" -- "$PWD/editions/rust/cases/godot-town.json"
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
const Colony := preload("res://src/colony.gd")
const Factions := preload("res://src/factions.gd")
const CrewLife := preload("res://src/crew_life.gd")
const Casebook := preload("res://src/casebook.gd")
const Wings := preload("res://src/wings.gd")
const Buildings := preload("res://src/wing_buildings.gd")
const Research := preload("res://src/research.gd")
const A := "crew-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
var time := 5000.0
var board: RefCounted
var colony: RefCounted
var life: RefCounted
var book: RefCounted
var wings: RefCounted
var plots: RefCounted
var lab: RefCounted

func now() -> float: return time

func fresh() -> void:
	board = Workbench.new(profile)
	colony = Colony.new(profile,board,now)
	life = CrewLife.new(profile,board)
	book = Casebook.new(profile)
	wings = Wings.new(profile)
	plots = Buildings.new(profile)
	lab = Research.new(profile)

func at(seconds: float) -> void:
	time = seconds
	step("time",[time],null)

func setting(section: String, key: String, value: Variant) -> void:
	step("set",[section,key,JSON.stringify(value)],error_string(profile.set_value(section,key,JSON.parse_string(JSON.stringify(value)))))

func adopt(id: String, name: String) -> void: step("adopt",[id,name],board.policy.roster.adopt(id,name))
func town() -> void: step("colony.view",[],colony.view())
func run() -> void: step("colony.run",[],colony.catch_up())
func job(id: String, name: String) -> void: step("colony.job",[id,name],colony.assign_job(id,name))
func feast(a: String, b: String) -> void: step("colony.feast",[a,b],colony.host_feast(a,b))
func join(id: String, faction: String) -> void: step("colony.join",[id,faction],colony.join_faction(id,faction))
func invite(id: String) -> void: step("colony.invite",[id],colony.invite(id))
func see_off(id: String) -> void: step("colony.see_off",[id],colony.see_off(id))
func form() -> void: step("colony.form",[],colony.form_factions())
func found(name: String, motto: String) -> void: step("colony.found",[name,motto],colony.found_faction(name,motto))
func task(title: String, who: String) -> void: step("board.add",[title,"fixture",who,"",0,JSON.stringify({})],board.add(title,"fixture",who))
func crew(hour: int) -> void: step("life.crew",[hour],life.view(hour))
func pick(input: Dictionary) -> void: step("life.choose",[input],life.choose(input))
func solve(input: Dictionary) -> void:
	step("case.act",[input],book.act(input))
	step("case.open",[],Casebook.open(book.row()))
func wing(x: int, y: int) -> void: step("wing.view",[x,y],wings.view(x,y))
func furnish(x: int, y: int, item: String) -> void: step("wing.furnish",[x,y,item],wings.furnish(x,y,item))
func block(list: Array, item: String) -> void:
	var places: Array = list.map(func(place: Array) -> Vector2i: return Vector2i(place[0],place[1]))
	step("wing.block",[list,item],wings.furnish_many(places,item))
func build(x: int, y: int, kind: String) -> void: step("plot.build",[x,y,kind],plots.build(x,y,kind))
func programs() -> void: step("lab.view",[],lab.view())
func start() -> void: step("colony.start",[],colony.start())

func record() -> void:
	begin("the colony")
	at(5000.0)
	town()
	run()
	job("june","hydroponics")
	start()
	saved()
	at(5367.0)
	town()
	run()
	town()
	saved()
	reopen()
	at(5427.0)
	job("kit","generator")
	job("kit","farming")
	job("ren","generator")
	at(25000.0)
	town()
	run()
	town()
	saved()
	at(100.0)
	town()
	run()
	town()
	begin("factions and guests")
	at(1000.0)
	form()
	start()
	join("june","choir")
	adopt(A,"Ada é")
	town()
	invite(A)
	invite(A)
	invite("nobody")
	form()
	form()
	at(1090.0)
	run()
	town()
	saved()
	reopen()
	join("kit","tidewater")
	join("kit","nowhere")
	join("nobody","choir")
	feast("lantern","choir")
	feast("choir","choir")
	feast("tidewater","lantern")
	at(4690.0)
	run()
	town()
	saved()
	feast("lantern","choir")
	for row: Array in [["",""],["x".repeat(41),""],["é".repeat(40),"m".repeat(81)],["STATIC choir",""],["two\nlines",""],["two\tparts","a\u200bb"],["\u00a0x",""],[" ember ","m".repeat(80)],["EMBER",""]]: found(row[0],row[1])
	see_off("june")
	see_off(A)
	begin("what the colony hears")
	at(1000.0)
	setting("crew_chat","June",[{"at":"moment 1"}])
	start()
	setting("crew_chat","June",[{"at":"moment 1"},{"at":"moment 2"},{"at":""},{"at":5}])
	setting("crew_chat","Kit",[{"at":"a"},{"at":"b"}])
	run()
	run()
	setting("crew_chat","June",[{"at":"moment 9"},{"at":"moment 1"}])
	run()
	town()
	saved()
	task("Look at it","Kit")
	step("board.cancel",[1],board.cancel(1))
	run()
	saved()
	var good: Dictionary = profile.state.colony_sim.duplicate(true)
	for change: Array in [["version",2],["version",1.5],["tick",-1],["tick",1.5],["at","x"],["stock",{"rations":1}],["events",[{"tick":1.5,"text":"x"}]],["events",[{"tick":1,"text":"x".repeat(241)}]],["more",1]]:
		load_text(JSON.stringify({"version":1,"colony_sim":good.merged({change[0]:change[1]},true)}))
		town()
	for heard: Variant in [{"tasks":[]},{"tasks":[1.5]},{"tasks":[3,1]},{"talks":{"nova":"x"}},{"talks":{"june":"x".repeat(41)}},{"other":[1]},[1]]:
		load_text(JSON.stringify({"version":1,"colony_sim":good,"colony_heard":heard}))
		town()
	var formed := Factions.fresh()
	for change: Array in [["version",2],["list",[]],["members",{"june":"choir"}],["relations",{"choir|lantern":0}],["more",1]]:
		load_text(JSON.stringify({"version":1,"colony_sim":good,"colony_factions":formed.merged({change[0]:change[1]},true)}))
		town()
	for id: String in ["f-12345678","f-+1234567","f-1234567g","other"]:
		load_text(JSON.stringify({"version":1,"colony_sim":good,"colony_factions":{"version":1,"list":[{"id":id,"name":"Y","motto":""}],"members":{"june":id,"kit":id,"moss":id},"relations":{}}}))
		town()
	begin("the story around the crew")
	crew(9)
	adopt(A," Moss ")
	adopt(A,"moss")
	for hour: int in [0,6,12,18,22]: crew(hour)
	pick({"do":"offer","a":"moss","b":"june"})
	pick({"do":"offer","a":"kit","b":A})
	pick({"do":"offer","a":"june","b":"nobody"})
	pick({"do":"choose","a":"june","b":"moss","part":"bench","to":"held"})
	pick({"do":"choose","a":"june","b":"moss","part":"bench","to":"placed"})
	pick({"do":"choose","a":"june","b":"kit","part":"bench","to":"held"})
	task("Look at it","Kit")
	crew(23)
	saved()
	pick({"do":"forget","a":"june","b":"moss"})
	pick({"do":"wait","a":"june","b":"moss"})
	crew(12)
	for pair: Array in [["a","{b}"],["é","ß"],["one","two"],["x","y"],["crew-1","crew-2"]]:
		var first := {"id":pair[0],"name":pair[0]}
		var second := {"id":pair[1],"name":pair[1]}
		step("life.scene",[first,second],CrewLife.scene(first,second))
	begin("the missing platform")
	solve({"do":"act","at":"nexus"})
	solve({"do":"act","at":"hypernet"})
	solve({"do":"act","at":"nexus"})
	for turn in 5:
		for lead: Dictionary in Casebook.story().leads:
			for tried: String in ["","nobody"]: solve({"do":"act","at":lead.steps[mini(turn,lead.steps.size() - 1)].at,"pick":tried})
			solve({"do":"act","at":lead.steps[mini(turn,lead.steps.size() - 1)].at,"pick":lead.steps[mini(turn,lead.steps.size() - 1)].answer})
	solve({"do":"act","at":"botanical"})
	solve({"do":"end","choice":"fire"})
	for choice: String in Casebook.story().endings: solve({"do":"end","choice":choice})
	solve({"do":"shelve"})
	solve({"do":"act","at":"botanical"})
	saved()
	reopen()
	solve({"do":"reopen"})
	solve({"do":"reset"})
	begin("wings and buildings")
	for place: Array in [[0,0],[1,0],[-1,1],[-1,0],[4096,-4096],[4097,0]]: wing(place[0],place[1])
	for place: Array in [[-2,1],[-1,1],[-2,2],[-1,2]]: step("wing.hood",place,Wings.hood(place[0],place[1]))
	for seed_text: String in ["rain","","a\"b","é","x y ~"]: step("wing.chunk",[7,3,seed_text],Wings.chunk(7,3,seed_text))
	furnish(1,0,"plant")
	furnish(1,0,"plant")
	furnish(1,0,"couch")
	furnish(0,0,"plant")
	furnish(-1,1,"plant")
	block([[1,0],[2,0],[3,0]],"sofa")
	block([[1,0],[1,0]],"sofa")
	block([],"sofa")
	furnish(2,0,"lamp")
	step("wing.undoable",[],wings.undoable())
	saved()
	reopen()
	step("wing.undo",[],wings.undo())
	step("wing.undo",[],wings.undo())
	wing(1,0)
	step("wing.clear",[],wings.clear())
	saved()
	for key: String in ["1,0","+1,0","01,0","1, 0","-0,1","99999999999999999999,0","1,0,0"]:
		load_text(JSON.stringify({"version":1,"wing_nooks":{"version":1,"seeds":{"after-hours":{key:"plant"}}},"wing_buildings":{"seed":"after-hours","wings":{key:"commons"}}}))
		wing(1,0)
		step("plot.view",[1,0],plots.view(1,0))
	begin("one building in a wing")
	for row: Array in [[0,0,"commons"],[-1,1,"commons"],[-1,0,"commons"],[1,0,"project_lab"],[1,0,"commons"],[1,0,"server_room"],[2,0,"server_room"]]: build(row[0],row[1],row[2])
	step("plot.view",[1,0],plots.view(1,0))
	saved()
	step("plot.demolish",[1,0],plots.demolish(1,0))
	step("plot.demolish",[1,0],plots.demolish(1,0))
	begin("the research lab")
	for id: String in Research.PROGRAMS: step("lab.evidence",[id],Research.evidence(id))
	programs()
	step("lab.run",["weather"],lab.run("weather"))
	step("lab.run",["memory"],lab.run("memory"))
	var made := {"id":"0123456789abcdef","version":1}
	load_text(JSON.stringify({"version":1,"research_lab":{"transit":{"report":made}}}))
	step("lab.shortcut",["botanical"],lab.shortcut("botanical"))
	step("lab.keep",["transit","x"],lab.keep("transit","x"))
	step("lab.keep",["transit",made.id],lab.keep("transit",made.id))
	step("lab.shortcut",["botanical"],lab.shortcut("botanical"))
	saved()
	step("lab.discard",["transit",made.id],lab.discard("transit",made.id))
	step("lab.discard",["transit",made.id],lab.discard("transit",made.id))
	programs()
	step("lab.roll_back",["transit",made.id],lab.roll_back("transit",made.id))
	saved()
	for id: Variant in ["0123456789abcde","+123456789abcdef","0123456789ABCDEF",7]:
		load_text(JSON.stringify({"version":1,"research_lab":{"crew":{"kept":{"id":id,"version":1}}}}))
		programs()
