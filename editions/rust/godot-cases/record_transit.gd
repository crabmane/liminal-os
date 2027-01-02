extends SceneTree
## The stations and the ways between them, the world directory, travelers and their journeys.
## godot --headless --path editions/godot --script "$PWD/editions/rust/godot-cases/record_transit.gd" -- "$PWD/editions/rust/cases/godot-transit.json"
## Every answer comes from the real classes and the real engine. Only files under user://godot-cases are written.

const Exact := preload("res://src/exact_text.gd")
const Profile := preload("res://src/profile.gd")
const FOLDER := "user://godot-cases"
const PATH := "user://godot-cases/colony-v1.json"
var cases: Array = []
var steps: Array = []
var profile: RefCounted

## One call and what came of it. A refusal is kept as its words alone. Places are kept as the engine prints them.
func step(op: String, args: Array, result: Variant) -> Variant:
	var row := {"op":op,"args":args.duplicate(true)}
	if result is Dictionary and result.get("error") is String and not str(result.error).is_empty(): row["error"] = result.error
	else: row["want"] = plain(result)
	steps.append(row)
	return result

func plain(value: Variant) -> Variant:
	if value is Dictionary:
		var copy := {}
		for key: Variant in value: copy[str(key)] = plain(value[key])
		return copy
	if value is Array or value is PackedStringArray:
		var list := []
		for item: Variant in value: list.append(plain(item))
		return list
	if value is Vector2i: return str(value)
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

const Atlas := preload("res://src/atlas.gd")
const Registry := preload("res://src/world_registry.gd")
const Transit := preload("res://src/multiverse.gd")
var rail: RefCounted

func fresh() -> void: rail = Transit.new(profile,Registry.new())

func ledger() -> void:
	step("ledger",[],rail.ledger)
	step("unknown_format",[],rail.unreadable)

func board(id: String, to: String, now: float, ticks: int = -1) -> void: step("board",[id,to,now,ticks],rail.board(id,to,now,ticks))
func left(id: String, now: float, ticks: int = -1) -> void: step("remaining",[id,now,ticks],rail.remaining(id,now,ticks))
func cancel(id: String, started: float, now: float, ticks: int = -1) -> void: step("cancel",[id,started,now,ticks],rail.cancel(id,started,now,ticks))
func settle(now: float, ticks: int = -1) -> void: step("reconcile",[now,ticks],rail.reconcile(now,ticks))
func site(name: String, words: String) -> void: step("site",[name,words],rail.record_site(name,words))

func record() -> void:
	begin("every ride between two districts")
	var atlas := Atlas.new()
	for from: String in atlas.districts:
		for to: String in atlas.districts: step("ride",[from,to],atlas.ride(from,to))
	step("ride",["mall","nowhere"],atlas.ride("mall","nowhere"))
	for hour: int in range(0,24): step("phase",[hour],Atlas.phase(hour))
	begin("the world directory")
	var directory := Registry.new()
	step("worlds",[],directory.worlds())
	for from: String in Registry.IDS + ["nowhere"]:
		step("connections",[from],directory.connections(from))
		for to: String in Registry.IDS + ["nowhere"]: step("route",[from,to],directory.route(from,to))
	var good: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/world_registry.json"))
	var changes := [["version",2],["version",true],["links",[]],["worlds",[]],["more",1]]
	for change: Array in changes:
		var data := good.duplicate(true)
		data[change[0]] = change[1]
		step("manifest",[JSON.stringify(data)],Registry.new().load_manifest(data))
	for change: Array in [["accent","#12345g"],["accent","123456#"],["accent","#ABCDEF"],["name","  "],["name","x".repeat(65)],["name","é".repeat(64)],["description","x".repeat(241)],["id","somnia"],["id","new"],["more","1"]]:
		var data := good.duplicate(true)
		data.worlds[0][change[0]] = change[1]
		step("manifest",[JSON.stringify(data)],Registry.new().load_manifest(data))
	for edge: Variant in [["mall","somnia"],["mall","mall"],["mall"],7,["mall","eternal-transit"],["somnia","eternal-transit"],["mall","nowhere"]]:
		var data := good.duplicate(true)
		data.links[0] = edge
		step("manifest",[JSON.stringify(data)],Registry.new().load_manifest(data))
	begin("journeys")
	ledger()
	step("riders",[],rail.rider_ids())
	board("you","poolnet",1000.0)
	board("nobody","eternal-transit",1000.0)
	board("you","eternal-transit",-1.0)
	board("you","eternal-transit",1000.25)
	board("you","eternal-transit",1001.0)
	left("you",1003.75)
	left("june",1003.0)
	left("you",-5.0)
	left("you",900.0)
	saved()
	settle(1012.0)
	settle(1012.25)
	ledger()
	board("you","somnia",1797979600.2147612,5000)
	saved()
	left("you",1797979999.0,8500)
	left("you",1.0,9000)
	cancel("you",5.0,1797979603.0,9000)
	reopen()
	left("you",1797979606.0,100)
	board("kit","eternal-transit",1797979600.0,100)
	settle(1797979607.0,6200)
	settle(1797979607.0,12200)
	ledger()
	board("kit","dead-signal",20.0,1)
	cancel("kit",20.0,21.0,2)
	cancel("kit",20.0,21.0,2)
	read_only(true)
	board("moss","eternal-transit",30.0)
	site("observatory","No.")
	read_only(false)
	site("observatory","Clear sky, é.")
	site("moon","x")
	site("quiet-stack","x".repeat(2000))
	site("quiet-stack","x".repeat(2001))
	site("quiet-stack","")
	for i: int in 23:
		board("moss","eternal-transit" if i % 2 == 0 else "mall",100.0 + i * 20)
		settle(112.0 + i * 20)
	ledger()
	saved()
	begin("records of another build")
	var row := func(at: Variant, name: String, world: String) -> Dictionary: return {"rider":"you","name":name,"world":world,"at":at}
	for record: Variant in [{"schema":2},{"schema":1},{"schema":"1"},
			{"schema":1,"visitors":{"you":{"world":"later","ride":{}},"guest":{"world":"mall","ride":{}},"june":{"world":"poolnet"},"kit":{"world":"mall","ride":{"to":"eternal-transit","started":5,"arrives":17.005}},"moss":7},"log":[row.call(1,"departed","mall"),row.call(2,"sang","mall"),row.call("x","arrived","mall"),7,row.call(9,"arrived","later"),row.call(10,"arrived","mall")],"sites":{"observatory":"é","east-garden":7,"moon":"x"}},
			{"schema":1,"visitors":{"you":{"world":"mall","ride":{"to":"eternal-transit","started":5,"arrives":30}},"kit":{"world":"mall","ride":{"to":"poolnet","started":5,"arrives":17}},"june":{"world":"mall","ride":[]}},"log":7,"sites":[]},
			{"schema":1,"log":range(50).map(func(i: int) -> Dictionary: return row.call(i,"arrived" if i % 3 else "waved","mall"))}]:
		load_text(JSON.stringify({"version":1,"multiverse":record}))
		ledger()
		site("east-garden","Fern.")
		saved()
		settle(50.0)
		board("you","eternal-transit",60.0)
		board("kit","eternal-transit",8.0)
		saved()
		settle(75.0)
		ledger()
		reopen()
		saved()
