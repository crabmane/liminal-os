extends SceneTree
## One chosen file or folder, searches in it, a capture, a crew file, and the service concourse.
## godot --headless --path editions/godot --script "$PWD/editions/rust/godot-cases/record_chosen.gd" -- "$PWD/editions/rust/cases/godot-chosen.json"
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

const Files := preload("res://src/scoped_text.gd")
const Capture := preload("res://src/session_capture.gd")
const Card := preload("res://src/crew_card.gd")
const Crew := preload("res://src/custom_crew.gd")
const Concourse := preload("res://src/concourse.gd")
const Atlas := preload("res://src/atlas.gd")
const PICKED := "user://godot-cases/chosen"
var roster: RefCounted
var hall: Control
var atlas: RefCounted

func fresh() -> void: roster = Crew.new(profile)

## A folder with these files and nothing else in it.
func fill(files: Dictionary) -> String:
	empty(PICKED)
	for name: String in files:
		var at := PICKED.path_join(name)
		DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(at.get_base_dir()))
		var file := FileAccess.open(at,FileAccess.WRITE)
		file.store_string(made(files[name]))
		file.close()
	return ProjectSettings.globalize_path(PICKED)

func empty(folder: String) -> void:
	if not DirAccess.dir_exists_absolute(folder): return
	var dir := DirAccess.open(folder)
	dir.include_hidden = true
	for name: String in dir.get_files(): DirAccess.remove_absolute(folder.path_join(name))
	for name: String in dir.get_directories(): empty(folder.path_join(name))
	DirAccess.remove_absolute(folder)

## A text is given whole, or as pairs of a piece and how many times it stands.
func made(told: Variant) -> String:
	if told is String: return told
	var text := ""
	for pair: Array in told: text += str(pair[0]).repeat(int(pair[1]))
	return text

func listed(files: Dictionary, insides: Array) -> void:
	var folder := fill(files)
	for inside: String in insides: step("folder.list",[files,inside],Files.list_selected_folder(folder,inside))
	step("folder.tree",[files],Files.list_selected_tree(folder))

## Each row: word, show, as a word, as a pattern, other, place.
func searched(files: Dictionary, rows: Array) -> void:
	var folder := fill(files)
	for row: Array in rows: step("folder.search",[files] + row,Files.search_selected_tree(folder,row[0],row[1],row[2],row[3],row[4],row[5]))

func every(files: Dictionary, inside: String, name: String, row: Array) -> void:
	step("folder.every",[files,inside,name] + row,Files.search_listed_file(fill(files),inside,name,row[0],row[1],row[2],row[3],row[4]))

func parts(told: Array) -> void:
	step("file.parts",[told],Files.read_selected_document_parts(fill({"long.md":told}).path_join("long.md")))

func picked(name: String, text: String) -> void:
	var path := fill({name:text}).path_join(name)
	step("file.read",[name,text],Files.read_selected(path))
	step("file.source",[name,text],Files.read_selected_source(path))
	step("file.document",[name,text],Files.read_selected_document(path))
	step("file.bundle",[name,text],Files.read_selected_bundle(path))

func card(text: String) -> void: step("card.read",[text],Card.read_selected(fill({"crew.json":text}).path_join("crew.json")))

func words(first: int, last: int) -> void:
	var ranges := []
	for code: int in range(first,last + 1):
		if not Files.word_character(code): continue
		if not ranges.is_empty() and ranges[-1][1] == code - 1: ranges[-1][1] = code
		else: ranges.append([code,code])
	step("text.words",[first,last],ranges)

func record() -> void:
	begin("what stands in a line")
	for row: Array in [["cart art_ art","art"],["éart","art"],["art中","art"],["café art","art"],["art’s","art"],["of(f(x))","f("],["ba-a-a","a-a"],["","art"],["art",""],["straße","straß"]]:
		step("text.word",row,Files.whole_word_at(row[0],row[1]))
	for row: Array in [["cat","c?t",""],["xaxbxaxc","a*c",""],["bxabx","a*b?",""],["a\\\\b","a\\\\\\\\b*",""],["\\?","\\\\\\?*",""],["1? to 2?","\\?*\\?",""],["cat cot","c?t","end"],["a cat x","*c?t","start"],["b x a*","x?a\\*","end"],["😀at","?at",""],["cat","*",""]]:
		step("text.pattern",row,Files.pattern_at(row[0],row[1],row[2]))
	for row: Array in [["a cat and a dog","dog","cat",false,false,""],["concat cat","con","cat",true,false,""],["a dog and a c?t","d?g","c\\?t*",false,true,""],["lamp by the door","door","lamp",false,false,"end"]]:
		step("text.either",row,Files.either_at(row[0],row[1],row[2],row[3],row[4],row[5]))
	for typed: String in ["c?t","","?","a*","c\\?t","a\\b*","\\\\*","\\?\\?*"]: step("text.fault",[typed],Files.pattern_fault(typed))
	for row: Array in [["cat","dog",false],[" cat ","\tDOG ",false],["","dog",false],["CAT","cat",false],["ΣΑΣ","σας",false],["İx","ix",false],["c?t","d\\og*",true],["c?t","dog",true],["a\nb","",false],["a","",false],["cat","a\rb",false],["x".repeat(41),"",false]]:
		step("text.typed",row,Files.typed_words(row[0],row[1],row[2]))
	var wide := "partly " + "z".repeat(150) + " a1b " + "y".repeat(150)
	for row: Array in [[wide,"a?b",false,true,"",""],[wide,"yyyy",false,false,"a1b",""],["  \tpin\twith tab  \r","pin",false,false,"",""],["pin\u202eend\u2028x\u0007y\u061c","pin",false,false,"",""],["\u00a0pin\u00a0","pin",false,false,"",""],["İSTANBUL pin","pin",false,false,"",""]]:
		step("text.line",row,Files.found_line(row[0],row[1],row[2],row[3],row[4],row[5]))
	words(1,0x58F)
	words(0x2010,0x2BFF)
	begin("a chosen folder")
	var files := {"app.gd":"# app\n","README.TXT":"x\n","b.json":"{}\n",".hidden.gd":"x\n","sub/inner.gd":"# inner\n","sub/deeper/leaf.md":"leaf\n","Zed.py":"x\n","émigré.md":"x\n","a.b/c.JS":"x\n"}
	listed(files,["","sub","sub/deeper","..","sub/","sub//deeper","missing","app.gd","sub\\deeper"])
	for row: Array in [["","app.gd"],["sub","inner.gd"],["",".hidden.gd"],["","b.json"],["","sub/inner.gd"],["..","app.gd"],["a.b","c.JS"]]:
		step("folder.read",[files] + row,Files.read_listed_source(fill(files),row[0],row[1]))
	var many := {}
	for number in 67: many["s%02d.gd" % number] = "needle\n"
	for number in 26: many["w%02d/x.md" % number] = "x\n"
	listed(many,[""])
	listed({"d1/d2/d3/d4/d5/d6/d7/d8/d9/f.gd":"x\n"},["","d1/d2/d3/d4/d5/d6/d7/d8","d1/d2/d3/d4/d5/d6/d7/d8/d9"])
	begin("a search")
	searched(many,[["needle",true,false,false,"",""]])
	var ends := {"edge.md":"lamp by the door\n  lamp, indented\nthe old lamp  \t\nlamps in a row\nLAMP and Lamp\n\nla\nlamplight, then a lamp by it","low/crlf.py":"lamp = 1\r\n# a lamp\r\n","low/long.txt":[["lamp ",1],["z",150],[" lamp\n",1]],"big.md":[["lamp\n",13200]],"blank.txt":" \n"}
	searched(ends,[["lamp",false,false,false,"",""],["lamp",true,false,false,"","start"],["lamp",true,true,false,"","end"],["l?mp",true,true,true,"",""],["door",true,false,false,"ROW",""],["l",false,false,false,"",""],["lamp",false,false,true,"",""],["",true,false,false," row ",""]])
	every(ends,"low","long.txt",["lamp",false,false,"",""])
	every(ends,"","edge.md",["l*p",false,true,"d??r","end"])
	every(ends,"","big.md",["lamp",false,false,"",""])
	every(ends,"","none.md",["lamp",false,false,"",""])
	begin("one chosen file")
	for row: Array in [["a.md","text\n"],["a.TXT","é"],["a.json","{}"],["a.gd","x"],[".a.md","x"],["a","x"],["a.md"," \t\n"],["a.md","\ufefftext"],["a.csv","x".repeat(8193)],["a.json","x".repeat(6145)]]: picked(row[0],row[1])
	for told: Array in [[["a\n",3]],[["seven c\n",5000]],[["é",20000],["\nend",1]],[["w",20000],[" ",1],["v",20000]],[["w",100],[" ",1],["v",40000]],[["x",32768]],[["x",32769]],[["x\n",16384],["y",3]],[["x",2097153]]]: parts(told)
	begin("a capture")
	for row: Array in [["{\"type\":\"error\"}","codex"],["{\"type\":\"error\",}","codex"],["{\"type\":\"error\"} x","codex"],["[]","codex"],["{\"type\":7}","codex"],["\ufeff{\"type\":\"error\",\"timestamp\":\"2026-02-29T00:00:00Z\"}\n\n","codex"],["{\"type\":\"error\",\"timestamp\":\"2024-02-29T00:00:00.5Z\"}\r\n{\"type\":\"new\"}","codex"],["{\"type\":\"system\",\"subtype\":\"init\",\"session_id\":\"s\"}\n{\"type\":\"result\",\"is_error\":false,\"subtype\":\"success\",\"session_id\":\"s\"}\n{\"type\":\"result\",\"is_error\":true,\"session_id\":\"s\"}","claude"],["{\"type\":\"user\"}","claude"],["","codex"],["x","other"]]:
		step("capture.count",row,Capture.count(str(row[0]).to_utf8_buffer(),row[1]))
	begin("a crew file")
	var ada := {"id":"0a1b2c3d-1111-4222-8333-0123456789ab","name":"Ada","profession":"Cartographer"}
	var good := {"format":"liminal-identity/1","edition":"electron","exportedAt":"2026-12-30T12:00:00.000Z","identities":[ada]}
	card(JSON.stringify(good))
	for change: Dictionary in [{"format":"x"},{"edition":"godot"},{"exportedAt":1},{"more":1},{"identities":{}},{"identities":[]},{"identities":[1]},{"identities":[ada,ada]}]: card(JSON.stringify(good.merged(change,true)))
	for change: Dictionary in [{"name":" Ada"},{"name":7},{"profession":""},{"profession":"C".repeat(41)},{"id":"0A1B2C3D-1111-4222-8333-0123456789AB"},{"more":"x"}]: card(JSON.stringify(good.merged({"identities":[ada.merged(change,true)]},true)))
	for text: String in ["0a1b2c3d-1111-4222-8333-0123456789ab","0a1b2c3d1-111-4222-8333-0123456789ab","x"]: step("card.local",[text],Card.local_id(text))
	for text: String in ["crew-0a1b2c3d1111422283330123456789ab","crew-x"]: step("card.electron",[text],Card.electron_id(text))
	step("crew.adopt",["crew-0a1b2c3d1111422283330123456789ab","Ada \"A\" é"],roster.adopt("crew-0a1b2c3d1111422283330123456789ab","Ada \"A\" é"))
	for id: String in ["crew-0a1b2c3d1111422283330123456789ab","june"]:
		var seen := Card.preview_export(roster,id)
		if seen.has("json"): seen.json = RegEx.create_from_string("\\.\\d{3}Z").sub(seen.json,".000Z")
		step("card.preview",[id],seen)
	begin("the service concourse")
	hall = Concourse.new()
	atlas = Atlas.new()
	for goal: Array in [[1,0],[15,5],[0,11],[15,11],[8,6],[0,0],[3,12],[3,2]]: step("hall.path",goal,hall.path(Vector2i(goal[0],goal[1])))
	for id: String in ["directory","sign","return",""]: step("hall.read",[id],hall.read(id,atlas))
	for id: String in ["directory","sign","return"]: step("hall.stand",[id],hall.stand(id))
	for at: Array in [[3,2],[1,1],[14,3],[14,5],[0,11]]: step("hall.reach",at,hall.in_reach(Vector2i(at[0],at[1])))
	hall.free()
	empty(PICKED)
