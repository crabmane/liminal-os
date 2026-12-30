extends SceneTree
## What the engine itself does with numbers, texts, JSON, sorting and Unicode, where a saved or shown text depends on it.
## godot --headless --path editions/godot --script "$PWD/editions/rust/godot-cases/record_engine.gd" -- "$PWD/editions/rust/cases/godot-engine.json"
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

func fresh() -> void: pass

func record() -> void:
	begin("numbers and keys as JSON")
	# Whole and decimal numbers cannot be told apart in a recorded file, so both sides build these by name.
	step("fixed",["numbers"],JSON.stringify({"whole":1,"decimal":1.0,"zero":0.0,"minus":-1.5,"big":9007199254740993,"small":0.000001234,"third":1.0 / 3.0,"time":1797979600.2147612,"far":1e21,"edge":123456789012345.67,"tenth":0.1,"near":0.30000000000000004}))
	step("fixed",["escapes"],JSON.stringify("\b\f\n\r\t\v\"\\/" + char(1) + char(31) + char(127) + "é🙂"))
	step("fixed",["exact"],Exact.json({"a":"\v" + char(1) + "\\v\\\v","b":[1,{"c":[]}],"d":{}}))
	step("fixed",["tabs"],Exact.json({"a":"\v" + char(1),"b":[1,{"c":[]}],"d":{}},"\t"))
	step("fixed",["spaces"],Exact.json({"b":[1.0,[2]],"a":null},"  "))
	step("fixed",["order"],JSON.stringify({"b":1,"a":2,"B":3,"é":4,"a-b":5,"a1":6,"10":7,"9":8,"🙂":9,"～":10,"":11,"ab":12}))
	begin("JSON read")
	for text: String in ["1","-1","01","1.","-","-.5",".5","1e5","1E+2","1e","1e-","+1","0.1","4.35","2.675","1797979600.21476","1797979600.2147612","123456789012345678","0.30000000000000004","1e23","1.7976931348623157e308","0.000001234","-0",
			"","  ","nul","null","true","True","true x","truex","[1 2]","[1,]","[,]","[1,,2]","{,}","{\"a\":1,}","{\"a\" 1}","{a:1}","{\"a\":1,\"b\":2,\"a\":3}","[[[]]]","[1","{\"a\":","\"a","\"a\nb\"","\"\\v\"","\"\\/\"","\"\\x\"",
			"\"\\u00e9\"","\"\\u00E9\"","\"\\ud83d\\ude42\"","\"\\ud83d\"","\"\\ude42\"","\"\\u12\"","\"" + char(1) + "\"","[1]" + char(0xA0),char(9) + "[1]" + char(13) + char(11),"'a'","// a\n1","\"" + char(0xFEFF) + "\"",char(0xFEFF) + "1"]:
		var reader := JSON.new()
		var good := reader.parse(text) == OK
		step("parse",[text],JSON.stringify(reader.data) if good else "refused")
	begin("texts")
	for text: String in [" a ","\t\r\n a b \v",char(0xA0) + " a","a" + char(0x85),char(1) + "a" + char(0x2003),"   ",""]: step("strip",[text],text.strip_edges())
	for text: String in ["","abc","é🙂"]:
		step("sha256",[text],text.sha256_text())
		step("length",[text],text.length())
	step("fixed",["errors"],[error_string(ERR_UNAUTHORIZED),error_string(ERR_OUT_OF_MEMORY),error_string(ERR_INVALID_DATA),error_string(ERR_INVALID_PARAMETER)])
	step("fixed",["equal"],[{"a":1} == {"a":1.0},[1] == [1.0],{"a":1,"b":2} == {"b":2,"a":1},1 == 1.0])
	begin("sorting with equal keys")
	for count: int in [2,10,16,17,33,64,200]:
		var rows := []
		var mix := 7
		for i: int in count:
			mix = (mix * 1103 + 12345) % 65536
			rows.append([mix % 5,i])
		var sorted := rows.duplicate()
		sorted.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0])
		step("sort",[rows],sorted)
	begin("Unicode classes")
	var joins := ""
	for script: String in ["Arabic","Syriac","Mongolian","Nko","Mandaic","Adlam","Devanagari","Bengali","Gurmukhi","Gujarati","Oriya","Tamil","Telugu","Kannada","Malayalam","Sinhala","Khmer","Myanmar","Tibetan"]: joins += "\\p{%s}" % script
	var classes := {"CC":"\\p{Cc}","CF":"\\p{Cf}","CN":"\\p{Cn}","CO":"\\p{Co}","L":"\\p{L}","M":"\\p{M}","N":"\\p{N}","ND":"\\p{Nd}","P":"\\p{P}","PO":"\\p{Po}","SK":"\\p{Sk}","SM":"\\p{Sm}","SO":"\\p{So}","ZS":"\\p{Zs}","ARABIC":"\\p{Arabic}","HAN":"\\p{Han}","LATIN":"\\p{Latin}","JOINS":joins}
	var blocks := {}
	# All of Unicode but the surrogates and U+0000, in blocks of 2048.
	for from: int in range(0,0x110000,0x800):
		if from == 0xD800: continue
		var letters := PackedStringArray()
		for code: int in range(maxi(from,1),from + 0x800): letters.append(char(code))
		blocks[maxi(from,1)] = "".join(letters)
	for name: String in classes:
		var pattern := RegEx.create_from_string("[%s]+" % classes[name])
		var found := []
		for from: int in blocks:
			if blocks[from].length() != (0x7FF if from == 1 else 0x800): printerr("A block at %x lost a character." % from)
			for hit: RegExMatch in pattern.search_all(blocks[from]):
				if not found.is_empty() and found[-1][1] == from + hit.get_start() - 1: found[-1][1] = from + hit.get_end() - 1
				else: found.append([from + hit.get_start(),from + hit.get_end() - 1])
		step("class",[name],",".join(PackedStringArray(found.map(func(pair: Array) -> String: return "%x-%x" % pair))))
