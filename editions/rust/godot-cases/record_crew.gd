extends SceneTree
## The roster of sub-agents and who reports to whom. New IDs count up instead of being drawn.
## godot --headless --path editions/godot --script "$PWD/editions/rust/godot-cases/record_crew.gd" -- "$PWD/editions/rust/cases/godot-crew.json"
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

const Crew := preload("res://src/custom_crew.gd")
class Counted extends Crew:
	var drawn := 0
	func _new_id() -> String:
		drawn += 1
		return "crew-" + ("%x" % drawn).lpad(32,"0")
var crew: Counted
var drawn := 0

func fresh() -> void:
	if steps.is_empty(): drawn = 0
	elif crew != null: drawn = crew.drawn
	crew = Counted.new(profile)
	crew.drawn = drawn

func look() -> void:
	step("members",[],crew.members())
	step("bosses",[],crew.bosses())

func revision(id: String) -> String:
	for row: Dictionary in crew.members():
		if row.id == id: return row.get("revision","")
	return ""

func lead(id: String, to: String, at: String = "now") -> void:
	var seen := revision(id) if at == "now" else at
	step("change_lead",[id,seen,to],crew.change_lead(id,seen,to))

func employ(id: String, at: String = "now") -> void:
	var seen := revision(id) if at == "now" else at
	var sections: Dictionary = crew.employment_change(id,seen)
	step("employment",[id,seen],sections)
	if not sections.is_empty(): step("applied",[],error_string(profile.set_values(sections)))

func record() -> void:
	begin("names and limits")
	for name: String in ["Snow","  Snow \t","","   ","A\nB","x".repeat(64),"x".repeat(65),"é".repeat(32),"é".repeat(33),"a\u202eb","a\u2066b","a\u2028b","a\u007fb",char(0xA0) + "a","🙂 é"]: step("create",[name],crew.create(name))
	step("hire",["Ren","Snow"],crew.hire("Ren","Snow"))
	step("rename",["crew-" + "1".lpad(32,"0")," Lantern "],crew.rename("crew-" + "1".lpad(32,"0")," Lantern "))
	step("rename",["nobody","A"],crew.rename("nobody","A"))
	for id: String in ["crew-" + "a".repeat(32),"crew-" + "A".repeat(32),"crew-" + "a".repeat(31),"june","crew-" + "1".lpad(32,"0")]: step("adopt",[id,"Guest"],crew.adopt(id,"Guest"))
	profile.set_value("notes","about","See crew-" + "b".repeat(32))
	step("set",["notes","about",JSON.stringify("See crew-" + "b".repeat(32))],"OK")
	step("adopt",["crew-" + "b".repeat(32),"Ghost"],crew.adopt("crew-" + "b".repeat(32),"Ghost"))
	for i: int in 14: step("create",["Crew %d" % i],crew.create("Crew %d" % i))
	look()
	saved()
	begin("teams")
	var ids := []
	for pair: Array in [["Ada","June"],["Bo","June"],["Cy","Kit"],["Di","Moss"],["Ed","June"],["Flo","Kit"]]: ids.append(step("hire",pair,crew.hire(pair[0],pair[1])).id)
	step("create",["Guest"],crew.create("Guest"))
	saved()
	lead(ids[1],ids[0])
	lead(ids[2],ids[1])
	lead(ids[4],ids[1])
	look()
	saved()
	for id: String in ids: step("below",[id],crew.below(id))
	lead(ids[0],ids[2])
	lead(ids[0],ids[0])
	lead(ids[1],ids[0])
	lead(ids[1],"Nobody")
	lead(ids[1],"Moss","stale")
	lead("crew-" + "7".lpad(32,"0"),"June","")
	lead(ids[0],"Moss")
	look()
	reopen()
	look()
	employ(ids[1])
	look()
	step("staff",[],crew.staff())
	lead(ids[2],ids[1])
	employ(ids[1],"stale")
	employ(ids[1])
	look()
	saved()
	read_only(true)
	lead(ids[3],ids[0])
	step("hire",["Gus","Kit"],crew.hire("Gus","Kit"))
	read_only(false)
	employ(ids[0])
	employ(ids[3])
	look()
	saved()
	begin("rosters and teams read")
	var a := "crew-" + "a".repeat(32)
	var b := "crew-" + "b".repeat(32)
	var staff := func(id: String, under: String) -> Dictionary: return {"id":id,"name":"N","lead":under,"active":true,"revision":id}
	for roster: Variant in [{"version":2},{"version":1,"members":[]},{"version":1,"members":[{"id":a,"name":"A"},{"id":a,"name":"B"}]},{"version":1,"members":[{"id":a,"name":" A"}]},{"version":1,"members":[{"id":a,"name":"A","lead":"June"}]},{"version":1,"members":[staff.call(a,"Ren")]},{"version":1,"members":[7]},{"version":1,"members":[],"more":1}]:
		load_text(JSON.stringify({"version":1,"custom_crew":roster}))
		step("unreadable",[],[crew.unreadable(),crew.teams_unreadable()])
		look()
		step("create",["New"],crew.create("New"))
	for teams: Variant in [{},[],7,{"version":1,"under":{}},{"version":2,"under":{}},{"version":1,"under":{a:{"lead":b,"revision":a}}},{"version":1,"under":{a:{"lead":b,"revision":a},b:{"lead":a,"revision":b}}},{"version":1,"under":{a:{"lead":b,"revision":b}}},{"version":1,"under":{a:{"lead":a,"revision":a}}},{"version":1,"under":{a:{"lead":"June","revision":a}}},{"version":1,"under":{"x":{"lead":b,"revision":a}}},{"version":1,"under":{b:{"lead":"crew-" + "c".repeat(32),"revision":b}}}]:
		load_text(JSON.stringify({"version":1,"custom_crew":{"version":1,"members":[staff.call(a,"June"),staff.call(b,"Kit")]},"crew_teams":teams}))
		step("unreadable",[],[crew.unreadable(),crew.teams_unreadable()])
		look()
		lead(a,"Moss")
		employ(b)
		saved()
