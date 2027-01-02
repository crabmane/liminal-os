extends SceneTree
## A report, a crew file, who is signed in and the cargo ride of the 3D edition.
## godot --headless --path editions/godot --script "$PWD/editions/rust/godot-cases/record_preview.gd" -- "$PWD/editions/rust/cases/godot-preview.json"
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

## The ride is a part of a scene, and there is none before the first frame.
func _initialize() -> void: _write.call_deferred()

func _write() -> void:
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

## The 3D edition is a project of its own. These three of its files need nothing else of it, so they are
## loaded from beside this one. Signing in writes user://traveler-v1.json, which is removed again.
const CARD := "user://traveler-v1.json"
const ADA := "0a1b2c3d-1111-4222-8333-0123456789ab"
const BO := "ffffffff-1111-4222-8333-0123456789ab"
var beside := ProjectSettings.globalize_path("res://").path_join("../godot-3d").simplify_path()
var report: Variant = load(beside.path_join("core_snapshot.gd"))
var traveler: Variant = load(beside.path_join("traveler.gd"))
var ride: Variant = load(beside.path_join("freight.gd"))
var flight: Variant

func fresh() -> void: pass

func made(text: String) -> String:
	var path := ProjectSettings.globalize_path(FOLDER).path_join("chosen.json")
	var file := FileAccess.open(path,FileAccess.WRITE)
	file.store_string(text)
	file.close()
	return path

func told(text: String) -> void:
	var answer: Dictionary = report.read_file(made(text))
	step("report",[text],answer if answer.has("error") else [report.describe(answer),report.describe(answer,"10:20:30")])
	DirAccess.remove_absolute(made(""))

func crew(text: String) -> void:
	step("crew",[text],traveler.read_file(made(text)))
	DirAccess.remove_absolute(made(""))

func kept(text: String) -> void:
	var file := FileAccess.open(CARD,FileAccess.WRITE)
	file.store_string(text)
	file.close()
	var answer: Dictionary = traveler.kept()
	step("kept",[text],"unreadable" if answer.has("error") else answer)
	DirAccess.remove_absolute(ProjectSettings.globalize_path(CARD))

func keep(id: String, name: String) -> void:
	var ok: bool = traveler.keep(id,name)
	step("card",[id,name],FileAccess.get_file_as_string(CARD) if ok else null)
	if ok: DirAccess.remove_absolute(ProjectSettings.globalize_path(CARD))

func seen() -> Array:
	var at: Vector3 = flight.body.position
	var speed: Vector3 = flight.velocity
	return [at.x,at.y,at.z,speed.x,speed.y,speed.z,flight.stop,flight.elapsed,flight.airborne,flight.assisted,flight.finished,flight.readout.text,flight.guidance.text]

func fly(axis: Array, delta: float, ticks: int) -> void:
	for tick in ticks: flight.fly(Vector3(axis[0],axis[1],axis[2]),delta)
	step("fly",[axis,delta,ticks],seen())

func assist() -> void:
	flight.assisted = not flight.assisted
	step("assist",[],null)

func record() -> void:
	if FileAccess.file_exists(CARD) or report == null or traveler == null or ride == null:
		printerr("The 3D edition's files could not be used.")
		quit(1)
		return
	begin("a report")
	var tasks := {"queued":1,"running":2,"waiting":3,"done":4,"failed":5,"cancelled":6,"other":1000000000}
	var good := {"version":1,"operation":"core_summary","edition":"electron","available":true,"dispatch_paused":true,"tasks":tasks}
	var trace := {"version":1,"operation":"task_trace","edition":"godot","available":true,"state":"done","recent":["queued","running","done"]}
	told(JSON.stringify(good))
	told(JSON.stringify(trace))
	for change: Array in [["version",2],["version",1.5],["version",true],["edition",[]],["available",1],["available",false],["dispatch_paused",null],["tasks",{}],["more",1]]:
		told(JSON.stringify(good.merged({change[0]:change[1]},true)))
	for count: Variant in [-1,0.5,1000000001,true,null,"1"]: told(JSON.stringify(good.merged({"tasks":tasks.merged({"done":count},true)},true)))
	for change: Array in [["state","x"],["state",null],["recent",[]],["recent",["x"]],["available",false]]: told(JSON.stringify(trace.merged({change[0]:change[1]},true)))
	told(JSON.stringify({"version":1,"operation":"task_trace","edition":"godot","available":false,"state":null,"recent":[]}))
	for text: String in [""," ","[]","{","\ufeff" + JSON.stringify(good),JSON.stringify(good) + " ".repeat(4096)]: told(text)
	begin("a crew file")
	var card := {"format":"liminal-identity/1","edition":"electron","exportedAt":"2026-12-30T12:00:00.000Z","identities":[{"id":ADA,"name":"Ada","profession":"Cartographer"},{"id":BO,"name":"Wrén O'Dell","profession":"é"}]}
	crew(JSON.stringify(card))
	for change: Array in [["format",1],["edition","godot"],["edition","x"],["exportedAt","2026-12-30T12:00:00.000z"],["identities",[]],["identities",{}],["identities",["x"]],["more",1]]: crew(JSON.stringify(card.merged({change[0]:change[1]},true)))
	for change: Array in [["id",ADA.to_upper()],["id",BO],["id",7],["name",""],["name"," Ada"],["name","a\u00a0"],["name","a\u200b"],["name","a\u2028b"],["name","a\u0085b"],["name","é".repeat(32)],["name","é".repeat(33)],["profession",""],["profession","C".repeat(41)],["profession","é".repeat(33)]]:
		var bad := card.duplicate(true)
		bad.identities[0][change[0]] = change[1]
		crew(JSON.stringify(bad))
	for text: String in [""," \n","[]","\ufeff" + JSON.stringify(card)]: crew(text)
	begin("who is signed in")
	step("kept",[null],traveler.kept())
	for row: Array in [[ADA,"Ada"],[ADA,"Wrén \"O\" \\ / 😀"],[ADA," Ada"],["ada","Ada"]]: keep(row[0],row[1])
	var here := {"format":"liminal-3d-traveler/1","id":BO,"name":"Bo Li"}
	kept(JSON.stringify(here))
	kept("\ufeff" + JSON.stringify(here))
	for change: Array in [["format","liminal-3d-traveler/2"],["id",BO.to_upper()],["name",7],["name",""],["more",1]]: kept(JSON.stringify(here.merged({change[0]:change[1]},true)))
	for text: String in ["","{","[]",JSON.stringify(here) + " ".repeat(1024)]: kept(text)
	begin("a cargo ride")
	flight = ride.new()
	root.add_child(flight)
	flight.set_physics_process(false)
	step("ride",[],seen())
	fly([0.0,0.0,-1.0],0.1,1)
	for part in 6: fly([0.0,1.0,0.0],1.0 / 60,10)
	for part in 10: fly([-1.0,0.5,0.25],1.0 / 60,30)
	for part in 4: fly([0.0,-1.0,0.0],1.0 / 60,30)
	flight.reset()
	step("ride",[],seen())
	for leg in 4:
		assist()
		for part in 90:
			fly([0.0,0.0,0.0],1.0 / 60,1 if part < 20 else 7)
			if not flight.airborne: break
	flight.queue_free()
