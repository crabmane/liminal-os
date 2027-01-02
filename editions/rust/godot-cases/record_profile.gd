extends SceneTree
## The profile file: what is read, refused and written, and texts shown with what cannot be seen.
## godot --headless --path editions/godot --script "$PWD/editions/rust/godot-cases/record_profile.gd" -- "$PWD/editions/rust/cases/godot-profile.json"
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

func put(section: String, key: String, text: String) -> void:
	step("set",[section,key,text],error_string(profile.set_value(section,key,JSON.parse_string(text))))

func copy() -> void:
	var made: Dictionary = profile.save_recovery_copy()
	if made.has("error"):
		step("recovery",[],made)
		return
	step("recovery",[],FileAccess.get_file_as_string(made.path))
	DirAccess.remove_absolute(made.path)
	DirAccess.remove_absolute(str(made.path).get_base_dir())

func record() -> void:
	begin("a new profile")
	saved()
	copy()
	put("notes","First","\"One line.\"")
	saved()
	put("notes","Second","\"a\\u000bb\\u0001c \\\\v é🙂\"")
	put("reading_size","","125")
	put("a_new_section","","{\"kept\":[1,2.5,null,true]}")
	saved()
	reopen()
	saved()
	put("bays","E:0","\"Freight\"")
	saved()
	copy()
	read_only(true)
	put("notes","Third","\"No.\"")
	copy()
	read_only(false)
	put("notes","Long","\"" + "x".repeat(700) + "\"")
	saved()
	begin("several sections at once")
	step("sets",["{\"world_packages\":{},\"later\":{\"a\":1}}"],error_string(profile.set_values(JSON.parse_string("{\"world_packages\":{},\"later\":{\"a\":1}}"))))
	step("sets",["{\"lighting\":{}}"],error_string(profile.set_values({"lighting":{}})))
	step("sets",["{\"notes\":7}"],error_string(profile.set_values({"notes":7})))
	saved()
	begin("profiles read")
	for text: String in ["{\"version\":1}","{\"version\":1.0,\"notes\":{\"A\":\"B\"}}","{\"version\":2}","{\"version\":\"1\"}","{\"version\":true}","[]","","{truncated","{\"version\":1,\"notes\":[]}","{\"version\":1,\"wing_nooks\":7}","{\"version\":1,\"unknown\":7,\"crew_teams\":[]}",
			"{\"version\":1,\"lighting\":\"Noon\"}","{\"version\":1,\"lighting\":7}","{\"version\":1,\"lighting\":\"Dusk\"}","{\"version\":1,\"reduce_motion\":1}","{\"version\":1,\"full_motion\":null}","{\"version\":1,\"full_motion\":true}","{\"version\":1,\"low_effects\":\"no\"}","{\"version\":1,\"strong_focus\":0}",
			"{\"version\":1,\"reading_size\":150}","{\"version\":1,\"reading_size\":\"150\"}","{\"version\":1,\"reading_size\":110}","{\"version\":1,\"notes\":{\"old\":\"a\\vb\"}}","{\"version\":1,\"notes\":{\"old\":\"a\\\\vb\"}}",char(0xFEFF) + "{\"version\":1}","{\"version\":1,\"workbench\":{\"next\":3,\"tasks\":[]},\"worker_handoff\":{\"id\":2}}"]:
		load_text(text)
		put("notes","New","\"Words.\"")
		saved()
		copy()
	begin("what cannot be seen")
	var texts := ["Plain words.\r\nNext\tline","👩‍🚀 ❤️ 1️⃣ 👍🏽","می‌خواهم","क्‍ष","ℹ️ Note 〰️ ☎︎","🙂‍↔️","🏴󠁧󠁢󠁥󠁮󠁧󠁿 🏴󠁧󠁢󠁳󠁣󠁴󠁿","葛\U0e0100城","\r","\r\r\n","a\u200d","\u200d🚀","🏴\U0e0067\U0e0062","9\ufe0f\u20e3","9\ufe0f"]
	for code: int in [0x7,0xB,0x1F,0x7F,0x85,0xAD,0x34F,0x600,0x605,0x61C,0x6DD,0x70F,0x890,0x8E2,0x115F,0x17B4,0x180B,0x180E,0x200B,0x200C,0x200D,0x200E,0x2028,0x202E,0x2060,0x2065,0x2066,0x206F,0x2800,0x3164,0xFE00,0xFE0E,0xFE0F,0xFEFF,0xFFA0,0xFFF9,0xFFFC,0xFFFD,0x110BD,0x13430,0x1BCA0,0x1D173,0xE0001,0xE0041,0xE0100,0xE01F0]:
		for pair: Array in [["a","b"],["葛","一"],["م","م"],["🙂","🚀"],["क","ष"],["",""]]: texts.append(pair[0] + char(code) + pair[1])
	for text: String in texts:
		step("shown",[text],Exact.shown(text))
		step("warning",[text],Exact.warning(text))
