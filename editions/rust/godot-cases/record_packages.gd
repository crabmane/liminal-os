extends SceneTree
## Community packages, their rooms and the bundles of both: what is taken, refused, told and saved.
## godot --headless --path editions/godot --script "$PWD/editions/rust/godot-cases/record_packages.gd" -- "$PWD/editions/rust/cases/godot-packages.json"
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

const Packages := preload("res://src/world_packages.gd")
const Layout := preload("res://src/community_layout.gd")
const Bundle := preload("res://src/world_bundle.gd")
var packages: RefCounted
var layouts: RefCounted
var bundles: RefCounted

func fresh() -> void:
	packages = Packages.new(profile)
	layouts = Layout.new(profile)
	bundles = Bundle.new(profile)

func manifest(id: String, version: Variant = 1, needs: Variant = {}, more: Dictionary = {}) -> String:
	return JSON.stringify({"schema":1,"id":id,"title":"Quiet Room","description":"A local discovery.","accent":"#AACCEF","version":version,"dependencies":needs}.merged(more,true))

func install(raw: String) -> void:
	var seen: Dictionary = step("package.preview",[raw],packages.preview(raw))
	if seen.get("ok",false): step("package.apply",[raw,seen.fingerprint],packages.apply(raw,seen.fingerprint))

func bundle(raw: String) -> void:
	var seen: Dictionary = step("bundle.preview",[raw],bundles.preview(raw))
	if seen.has("proof"): step("bundle.apply",[raw,seen.proof],bundles.apply(raw,seen.proof))

func room(id: String, raw: String, save: bool = true) -> void:
	var seen: Dictionary = step("room.preview",[id,raw],layouts.preview(id,raw))
	if save and seen.has("proof"): step("room.save",[id,raw,seen.proof],layouts.save(id,raw,seen.proof))

func look(id: String) -> void:
	step("installed",[],packages.installed())
	step("problem",[],packages.problem())
	step("room.load",[id],layouts.load_room(id))
	step("room.saved",[id],layouts.saved(id))
	step("bundle.export",[id],bundles.export_room(id))

func record() -> void:
	begin("packages")
	install(manifest("community-shore",1,{"community-quiet":1}))
	install(manifest("community-quiet"))
	install(manifest("community-quiet"))
	install(manifest("community-shore",1,{"community-quiet":1}))
	step("package.apply",[manifest("community-more"),"stale"],packages.apply(manifest("community-more"),"stale"))
	install(manifest("community-quiet",2,{"community-shore":1}))
	install(manifest("community-extra",1,{"community-shore":2}))
	step("package.remove",["community-quiet"],packages.remove("community-quiet"))
	step("package.remove",["community-none"],packages.remove("community-none"))
	saved()
	for raw: String in ["","[]","{","x".repeat(4097),manifest("community-quiet",3) + " ".repeat(4097),manifest("community-a",0),manifest("community-a",1.5),manifest("community-a",1000001),manifest("community-a","1"),manifest("community-a",true),manifest("community-a",1,[]),manifest("community-a",1,{"community-a":1}),manifest("community-a",1,{"mall":1}),
			manifest("community-A"),manifest("community-a-"),manifest("community-"),manifest("community--a"),manifest("community-a\n"),manifest("community-" + "a".repeat(38)),manifest("community-" + "a".repeat(39)),
			manifest("community-a",1,{},{"schema":2}),manifest("community-a",1,{},{"schema":"1"}),manifest("community-a",1,{},{"script":"x"}),manifest("community-a",1,{},{"title":" "}),manifest("community-a",1,{},{"title":"é".repeat(41)}),manifest("community-a",1,{},{"title":"é".repeat(40)}),manifest("community-a",1,{},{"title":"a\tb"}),manifest("community-a",1,{},{"title":"a\vb"}),manifest("community-a",1,{},{"title":7}),
			manifest("community-a",1,{},{"description":"see https://x.y"}),manifest("community-a",1,{},{"description":"a < b"}),manifest("community-a",1,{},{"description":"x".repeat(401)}),manifest("community-a",1,{},{"description":"a\u200bb"}),manifest("community-a",1,{},{"title":"a\u202eb"}),manifest("community-a",1,{},{"accent":"#abcde"}),manifest("community-a",1,{},{"accent":"#abcdeg"}),manifest("community-a",1,{},{"accent":"#abcdef\n"}),
			manifest("community-a",1,range(7).reduce(func(all: Dictionary, i: int) -> Dictionary: return all.merged({"community-%d" % i:1}),{}))]:
		step("package.preview",[raw],packages.preview(raw))
	for i: int in 18: install(manifest("community-n%d" % i))
	install(manifest("community-last"))
	look("community-quiet")
	begin("catalogs read")
	for catalog: Variant in [{"community-a":7},{"community-b":JSON.parse_string(manifest("community-a"))},{"community-a":JSON.parse_string(manifest("community-a",1,{"community-b":1}))},{"community-a":JSON.parse_string(manifest("community-a",1,{"community-b":1})),"community-b":JSON.parse_string(manifest("community-b",1,{"community-a":1}))},{"community-z":JSON.parse_string(manifest("community-z",3)),"community-a":JSON.parse_string(manifest("community-a",1,{"community-z":2}))}]:
		load_text(JSON.stringify({"version":1,"world_packages":catalog,"world_layouts":{"community-a":7,"community-z":"{}"}}))
		look("community-a")
		install(manifest("community-new"))
		step("package.remove",["community-a"],packages.remove("community-a"))
		saved()
	begin("rooms")
	var id := "community-quiet"
	install(manifest(id))
	var plain_room := {"id":id,"version":1,"rows":["#####","#S.E#","#####"]}
	room("community-none",JSON.stringify(plain_room))
	step("room.save",[id,JSON.stringify(plain_room),"stale"],layouts.save(id,JSON.stringify(plain_room),"stale"))
	room(id,JSON.stringify(plain_room))
	look(id)
	saved()
	for rows: Variant in [7,[],["###","###"],["#####","#S#E#","#####"],["#####","#SXE#","#####"],["#####","#S.E","#####"],["#####","#SSE#","#####"],["#####","#S.E#",7],["#S","#E","##"],["SE.","...","..."],["#".repeat(13),"#SE" + "#".repeat(10),"#".repeat(13)],["###","#S#","#E#"] + range(8).map(func(_i: int) -> String: return "###")]: room(id,JSON.stringify(plain_room.merged({"rows":rows},true)),false)
	for raw: String in ["","[]","{\"schema\":1}","x".repeat(2401),JSON.stringify(plain_room) + " ".repeat(960)]: room(id,raw,false)
	var furnished := {"schema":2,"id":id,"version":1,"rows":["########","#S.RR..#","#TBLPK.#","#..WC.E#","########"]}
	room(id,JSON.stringify(furnished))
	look(id)
	for schema: Variant in [1,3,"2",2.5,true,null]: room(id,JSON.stringify(furnished.merged({"schema":schema},true)),false)
	step("furniture",[furnished.rows],Layout.furniture(furnished.rows))
	step("furniture",[["###","SE."]],Layout.furniture(["###","SE."]))
	step("path",[furnished.rows,1,1,6,3],Layout.path(furnished.rows,Vector2i(1,1),Vector2i(6,3)))
	step("path",[furnished.rows,1,1,3,2],Layout.path(furnished.rows,Vector2i(1,1),Vector2i(3,2)))
	step("path",[furnished.rows,1,1,1,1],Layout.path(furnished.rows,Vector2i(1,1),Vector2i(1,1)))
	begin("doors and notices")
	install(manifest(id))
	var way := {"schema":3,"id":id,"version":1,"rows":["#######","#S.1.a#","#.B..E#","#######"],"doors":{"1":"community-shore"},"notices":{"a":"Quiet, please. It hears you."}}
	room(id,JSON.stringify(way))
	var known: Dictionary = layouts.load_room(id)
	for y: int in 4:
		for x: int in 7:
			step("door",[id,x,y],Layout.door(known,Vector2i(x,y)))
			step("read",[id,x,y],Layout.read(known,Vector2i(x,y)))
	step("words",[id,""],Layout.words(known,func(_id: String) -> String: return ""))
	step("words",[id,"Shore"],Layout.words(known,func(_id: String) -> String: return "Shore"))
	for from: String in ["community-shore","community-other",""]: step("arrival",[id,from],Layout.arrival(known,from))
	look(id)
	for change: Dictionary in [{"schema":2},{"rows":["#######","#S...a#","#.B..E#","#######"]},{"doors":{}},{"notices":{}},{"doors":[]},{"notices":null},{"script":"x"},{"rows":["#######","#S1..a#","#.B.1E#","#######"]},{"rows":["#######","#S..#1#","#aB.E##","#######"]},{"rows":["########","#S.1.E##","#.B.####","######a#"]},{"doors":{"1":id}},{"doors":{"12":"community-shore"}},{"doors":{"2":"community-shore"}},{"doors":{"1":"mall"}},{"doors":{"1":1}},{"notices":{"a":7}}]: room(id,JSON.stringify(way.merged(change,true)),false)
	var said := ["","  ","a\nb","<b>x</b>","x".repeat(160),"x".repeat(161),"... !","1","a  b","a\u0301\u0301\u0301","a\u0301\u0301\u0301\u0301","\u0301a","a \u0301","it's","it''s","it'’s","«\u00a0Fermé\u00a0»\u202f!","静かに！\u3000ここ","☂\ufe0f rain, 👩\u200d🚀 too","क्‍ष می‌خواهم","ที่นี่","မျှော်လင့်ပါသည်","می\u200c","a\u200cb","م\u200dم","+\ufe0f a","a\ufe0f","กิ่ำ"]
	for code: int in [0x22,0x60,0x85,0xA0,0xAD,0xB4,0x2B9,0x2BA,0x2BC,0x2C8,0x2DD,0x2EE,0x2F5,0x34F,0x5F3,0x5F4,0x600,0x61C,0x115F,0x180B,0x1AB0,0x2003,0x200B,0x200E,0x2019,0x201C,0x201D,0x2028,0x202E,0x202F,0x2032,0x2033,0x2057,0x20D0,0x2060,0x275B,0x275E,0x2760,0x2800,0x3000,0x3003,0x301D,0x3164,0xE000,0xFE00,0xFE0E,0xFEFF,0xFF02,0xFF07,0xFF40,0xFFA0,0xFFFC,0xFFFD,0x1F677,0x378,0xE0041,0xE0100,0x10FFFF]:
		said.append("a" + char(code) + "b")
		said.append("a" + char(code).repeat(2) + "b")
	for text: String in said: room(id,JSON.stringify(way.merged({"notices":{"a":text}},true)),false)
	begin("bundles")
	bundle(Bundle.EXAMPLE)
	bundle(Bundle.EXAMPLE)
	bundle(Bundle.NEXT_DOOR)
	look("community-rain-glass")
	look("community-night-kiosk")
	saved()
	var sent: String = bundles.export_room("community-rain-glass")
	step("bundle.reviewed",["community-rain-glass",sent],bundles.reviewed_export("community-rain-glass",sent))
	step("bundle.reviewed",["community-rain-glass",sent + " "],bundles.reviewed_export("community-rain-glass",sent + " "))
	step("bundle.reviewed",["community-none",""],bundles.reviewed_export("community-none",""))
	for raw: String in ["","[]","{\"schema\":1}","x".repeat(6145),sent.replace("\"schema\":1","\"schema\":\"1\""),Bundle.EXAMPLE.replace("\"version\": 1","\"version\": 2"),Bundle.EXAMPLE.replace("\"version\": 1,\n    \"rows\"","\"version\": 2,\n    \"rows\"")]: step("bundle.preview",[raw],bundles.preview(raw))
	step("bundle.apply",[Bundle.NEXT_DOOR,"stale"],bundles.apply(Bundle.NEXT_DOOR,"stale"))
	read_only(true)
	bundle(Bundle.NEXT_DOOR.replace("\"version\": 1","\"version\": 2"))
	read_only(false)
	bundle(Bundle.NEXT_DOOR.replace("\"version\": 1","\"version\": 2"))
	step("package.remove",["community-rain-glass"],packages.remove("community-rain-glass"))
	look("community-rain-glass")
	reopen()
	look("community-night-kiosk")
	saved()
