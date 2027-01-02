extends SceneTree
## The writing notebook and its branches, citations of notes, and counted text patterns.
## godot --headless --path editions/godot --script "$PWD/editions/rust/godot-cases/record_notebooks.gd" -- "$PWD/editions/rust/cases/godot-notebooks.json"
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

const Crossroads := preload("res://src/crossroads.gd")
const Abyssal := preload("res://src/abyssal.gd")
const DeadSignal := preload("res://src/dead_signal.gd")
var book: RefCounted
var archive: RefCounted
var watch: RefCounted

func fresh() -> void:
	book = Crossroads.new(profile)
	archive = Abyssal.new(profile)
	watch = DeadSignal.new(profile)

func setting(section: String, key: String, value: Variant) -> void:
	step("set",[section,key,JSON.stringify(value)],error_string(profile.set_value(section,key,JSON.parse_string(JSON.stringify(value)))))

func universe(title: String) -> void: step("book.universe",[title],book.create_universe(title))
func character(world: int, name: String) -> void: step("book.character",[world,name],book.create_character(world,name))
func draft(world: int, title: String, body: String, known: Array = [], entry: int = 0) -> void:
	step("book.draft",[world,title,body,known,entry],book.save_draft(world,title,body,known,entry))

func publish(world: int, entry: int, fingerprint: String = "now") -> void:
	var seen: Dictionary = book.preview_canon(world,entry)
	step("book.preview_canon",[world,entry],seen)
	var given: String = seen.get("fingerprint","") if fingerprint == "now" else fingerprint
	step("book.approve",[world,entry,given],book.approve_canon(world,entry,given))

func branch(source: int, title: String) -> void:
	var seen: Dictionary = book.preview_branch(source,title)
	step("book.preview_branch",[source,title],seen)
	var given: String = seen.get("fingerprint","")
	step("book.branch",[source,title,given],book.create_branch(source,title,given))

func bring(world: int, entry: int, fingerprint: String = "now") -> void:
	step("book.compare",[world],book.compare_branch(world))
	var seen: Dictionary = book.preview_return(world,entry)
	step("book.preview_return",[world,entry],seen)
	var given: String = seen.get("fingerprint","") if fingerprint == "now" else fingerprint
	step("book.return",[world,entry,given],book.return_entry(world,entry,given))

func look() -> void:
	step("book.universes",[],book.universes())
	step("book.unreadable",[],book.unreadable())
	for world: int in range(1,book.universes().size() + 1):
		step("book.characters",[world],book.characters(world))
		step("book.origin",[world],book.has_origin(world))
		step("book.entries",[world,0],book.entries(world))
		for who: int in [1,2]:
			step("book.entries",[world,who],book.entries(world,who))
			step("book.knowledge",[world,who],book.knowledge_history(world,who))
			step("book.export",[world,who],book.export_canon(world,who))
		step("book.export",[world,0],book.export_canon(world))
		step("book.history",[world,1],book.history(world,1))

func cite(note: String, claim: String, assessment: String, line: int, fingerprint: String = "now") -> void:
	var seen: Dictionary = archive.preview(note,claim,assessment,line)
	step("archive.preview",[note,claim,assessment,line],seen)
	var given: String = seen.get("fingerprint","") if fingerprint == "now" else fingerprint
	step("archive.cite",[note,claim,given,assessment,line],archive.save_citation(note,claim,given,assessment,line))

func cited() -> void:
	step("archive.citations",[],archive.citations())
	step("archive.report",[],archive.report())
	step("archive.unreadable",[],archive.unreadable())

func take(title: String, body: String) -> void:
	var seen: Dictionary = archive.preview_import(title,body)
	step("archive.preview_import",[title,body],seen)
	var given: String = seen.get("fingerprint","")
	step("archive.import",[title,body,given],archive.save_import(title,body,given))

func find(note: String, words: String) -> void: step("archive.find",[note,words],archive.find_evidence(note,words))

func told() -> void:
	step("signal.latest",[],watch.latest())
	step("signal.unreadable",[],watch.unreadable())

func read_note(title: String) -> void:
	var seen: Dictionary = watch.preview(title)
	step("signal.preview",[title],seen)
	var given: String = seen.get("fingerprint","")
	step("signal.run",[title,given],watch.run(title,given))
	told()

func read_text(label: String, body: String) -> void:
	var seen: Dictionary = watch.preview_source(label,body)
	step("signal.preview_source",[label,body],seen)
	var given: String = seen.get("fingerprint","")
	step("signal.source",[label,body,given],watch.run_source(label,body,given))
	told()

func read_set(files: Array) -> void:
	var seen: Dictionary = watch.preview_set(files)
	step("signal.preview_set",[files],seen)
	var given: String = seen.get("fingerprint","")
	step("signal.set",[files,given],watch.run_set(files,given))
	told()

func record() -> void:
	begin("a writing notebook")
	look()
	for title: String in [""," ","x".repeat(81),"é".repeat(41)," Rail Yard ","rail yard","Straße","STRASSE","STRAßE","ΝΊΚΟΣ","Νίκος","İx","ix"]: universe(title)
	character(9,"Ann")
	for name: String in ["Lio","lio"," Etta ","","ſam","SAM"]: character(1,name)
	character(2,"Etta")
	draft(1,"Shift","The train did not arrive.",[9])
	draft(1,"Shift","é".repeat(1501),[])
	draft(1,"Shift"," ",[])
	draft(9,"Shift","x",[])
	draft(1,"Shift","x",[],3)
	draft(1,"  Shift ","First \u000b ending ",[2,1,2])
	publish(1,1,"wrong")
	publish(1,2)
	draft(1,"Shift","Second ending",[2],1)
	reopen()
	publish(1,1)
	draft(1,"Shift","Third ending",[1],1)
	look()
	publish(1,1)
	draft(1,"Shift","Fourth",[1,2],1)
	publish(1,1)
	draft(1,"Shift","Fifth",[],1)
	publish(1,1)
	draft(1,"Shift","Waiting",[2],1)
	draft(1,"Only a draft","x",[1])
	look()
	saved()
	read_only(true)
	universe("Closed")
	read_only(false)
	begin("branches")
	universe("Harbor")
	universe("Empty")
	character(1,"Νίκος")
	character(1,"Mara")
	draft(1,"Tide","one",[1])
	publish(1,1)
	draft(1,"Bell","ring",[1,2])
	publish(1,2)
	for title: String in ["harbor",""]: branch(1,title)
	branch(2,"From nothing")
	branch(9,"From nobody")
	branch(1," Harbor two ")
	look()
	bring(1,1)
	bring(3,1)
	draft(3,"Tide","two",[1],1)
	publish(3,1)
	bring(3,1,"wrong")
	draft(1,"Tide","kept words",[2],1)
	bring(3,1)
	bring(3,1)
	draft(1,"Tide","three",[2],1)
	publish(1,1)
	bring(3,1)
	draft(3,"Tide","four",[1],1)
	publish(3,1)
	character(3,"Late")
	draft(3,"New here","x",[3,1])
	publish(3,3)
	bring(3,1)
	bring(3,3)
	bring(3,99)
	draft(1,"At home","y",[])
	publish(1,4)
	bring(3,2)
	saved()
	branch(3,"Inner")
	draft(4,"Tide","deep",[3],1)
	publish(4,1)
	bring(4,1)
	look()
	var whole: Dictionary = profile.state.crossroads.duplicate(true)
	for path: Array in [["version",2],["version","1"],["universes",{}],["universes",[7]]]:
		var bad := whole.duplicate(true)
		bad[path[0]] = path[1]
		load_text(JSON.stringify({"version":1,"crossroads":bad}))
		look()
		universe("More")
	for change: Array in [["id",2],["title"," "],["title",7],["characters",[{"id":2,"name":"A"}]],["characters",[{"id":1,"name":""}]],["entries",[{"id":1,"draft":{},"canon":[]}]],["entries",7],["more",1]]:
		var bad := whole.duplicate(true)
		bad.universes[0][change[0]] = change[1]
		load_text(JSON.stringify({"version":1,"crossroads":bad}))
		step("book.unreadable",[],book.unreadable())
		universe("More")
	for change: Array in [["universe",4],["universe",3],["entries",[]],["more",1],["entries",[{"entry":1,"at":99,"home":1,"home_at":1}]],["entries",[{"entry":1,"at":1,"home":1,"home_at":1},{"entry":2,"at":1,"home":1,"home_at":1}]],["entries",[{"entry":1,"at":1,"home":1}]]]:
		var bad := whole.duplicate(true)
		bad.universes[2].origin[change[0]] = change[1]
		load_text(JSON.stringify({"version":1,"crossroads":bad}))
		step("book.unreadable",[],book.unreadable())
		step("book.compare",[3],book.compare_branch(3))
	begin("citations")
	cited()
	for pair: Array in [["","x"],["a\nb","x"],["é".repeat(121),"x"],["A"," "],["A","x".repeat(32769)],[" Tide ","Heading\nLocal tide log verified.\r\n\nLast é line, tide"],["Tide","again"],["Long","x".repeat(80) + "TiDe" + "y".repeat(80) + "\ntide".repeat(12)]]: take(pair[0],pair[1])
	for words: String in ["tide","TIDE LOG",""," ","a\nb","é","É","x".repeat(241),"missing"]: find("Tide",words)
	find("Long","tide")
	find("Nowhere","tide")
	var parts := [{"text":"a\nTide\r\n","first_line":1},{"text":"none","first_line":3},{"text":"tide tide\nTIDE","first_line":4},{"text":"tide\n".repeat(12),"first_line":6}]
	step("archive.find_in_parts",[parts,"tide"],archive.find_in_parts(parts,"tide"))
	cite("Tide","tide log","confirmed_in_source",2)
	cite("Tide","tide log","confirmed_in_source",1)
	cite("Tide","tide log","confirmed_in_source",0)
	cite("Tide","It is so.","inferred",0)
	cite("Tide","It is so.","inferred",3)
	cite("Tide","It is so.","inferred",9)
	cite("Tide","It is so.","inferred",4)
	cite("Tide"," It is unknown. ","unknown",0)
	cite("Tide","x","guess",0)
	cite("Tide","x".repeat(2001),"unknown",0)
	cite("Nowhere","x","unknown",0)
	cite("Tide","x","unknown",0,"wrong")
	cited()
	saved()
	setting("notes","Tide","Changed")
	cited()
	setting("notes","",{})
	cited()
	step("archive.remove",[2],archive.remove_citation(2))
	step("archive.remove",[2],archive.remove_citation(2))
	reopen()
	cited()
	var row: Dictionary = profile.state.abyssal.rows[0].duplicate(true)
	for change: Dictionary in [{},{"id":0},{"id":9},{"note":""},{"claim":7},{"assessment":"x"},{"line":-1},{"line":0},{"line":1.5},{"digest":"g".repeat(64)},{"digest":"A".repeat(64)},{"digest":"+" + "a".repeat(63)},{"utc":"2026"},{"more":1}]:
		load_text(JSON.stringify({"version":1,"abyssal":{"next_id":5,"rows":[row.merged(change,true)]}}))
		cited()
		step("archive.remove",[1],archive.remove_citation(1))
	begin("counted patterns")
	told()
	setting("notes","Review","# Heading\n #no\n####### seven\n#\u00a0x\n###### six\nTODO todo xTODO TODO_ TODO.\nFIXME: a\nexport  NAME = 1\nname=\n9x=1\na-b=1\n" + "é".repeat(101))
	read_note("Review")
	read_note("")
	read_note("Nowhere")
	for label: String in ["","/a","a/","a//b",".a","a/.b","a.","a b","é","a".repeat(161),"src/app-1_2.gd"]: read_text(label,"x")
	read_text("a","")
	read_text("a","x".repeat(32769))
	read_text("ends.txt","one\r\ntwo\n")
	var secrets := ["password = \"abcd\"","password = \"abc\"","PASSWD:'long enough'","my_token_name=\"abcd\"","api-key = \"abcd\"","apikey : str = 'abcd'","{\"secret\": \"abcd\"}","token := \"a'bcd\"","token = `abcd`","ſecret = \"abcd\"","private_key\t=\t\"  é  \""]
	read_text("secrets.txt","\n".join(PackedStringArray(secrets)))
	var commands := ["eval (x)","x.eval(x)","_eval(x)","éeval(x)","exec(x)","execute(x)","os.system (x)","macos.system(x)","os.execvp(x)","OS.execute(x)","os.EXEC(x)","subprocess.run","xsubprocess.run","child_process","new  Function(x)","new Function","shell = True","shell=true","popen(","spawnSync(1)"]
	read_text("commands.txt","\n".join(PackedStringArray(commands)))
	var links := ["http://a","HTTP://A","xhttp://a","http://localhost","http://localhostile","http://127.0.0.1:1","http://127.0.0.11","http://[::1]/","http://0.0.0.0","http://www.w3.org/x","http://www.w3.org","https://a","éhttp://a"]
	read_text("links.txt","\n".join(PackedStringArray(links)))
	var closed := ["verify=False","VERIFY = false","verify=Falsehood","rejectUnauthorized: false","NODE_TLS_REJECT_UNAUTHORIZED","insecureskipverify","cert_none","_create_unverified_context","TLSOptions.client_unsafe","TLSOptionsXclient_unsafe","check_hostname = False","--insecure","--insecured"]
	read_text("closed.txt","\n".join(PackedStringArray(closed)))
	read_text("many.txt","eval(x) TODO\n".repeat(70))
	read_set([])
	read_set([{"label":"a","body":"x"},{"label":"a","body":"y"}])
	read_set([{"label":"a","body":"x"},{"label":"a b","body":"y"}])
	read_set([{"label":"a.txt","body":"TODO TODO\nFIXME"},{"label":"b.txt","body":"# x\nname = \"é\"\neval(1)"}])
	saved()
	reopen()
	told()
	var good: Dictionary = profile.state.dead_signal.duplicate(true)
	for change: Dictionary in [{"utc":"2026"},{"line_count":9},{"files":[]},{"files":7},{"more":1}]:
		load_text(JSON.stringify({"version":1,"dead_signal":good.merged(change,true)}))
		told()
	for change: Dictionary in [{"source_label":"b.txt"},{"source_sha256":"A".repeat(64)},{"check_set":"x"},{"checks":{}},{"lines":{}},{"todos":1.5},{"headings":5},{"more":1},{"utc":"x"}]:
		var bad := good.duplicate(true)
		bad.files[0].merge(change,true)
		load_text(JSON.stringify({"version":1,"dead_signal":bad}))
		told()
	for change: Array in [["todos",[2]],["todos",[]],["todos",[1,1]],["fixmes",[3]],["headings",[1]]]:
		var bad := good.duplicate(true)
		bad.files[0].lines[change[0]] = change[1]
		load_text(JSON.stringify({"version":1,"dead_signal":bad}))
		told()
