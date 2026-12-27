extends SceneTree
const Station = preload("res://Main.tscn")
const Report = preload("res://src/civilization_report.gd")
var checks := 0

func _initialize() -> void:
	run.call_deferred()

func require(value: bool, message: String) -> bool:
	checks += 1
	if not value:
		printerr(message)
		quit(1)
	return value

func press(station: Node, label: String) -> bool:
	for child: Node in station.features.get_children():
		if child is Button and child.text == label:
			child.pressed.emit()
			return true
	return false

func run() -> void:
	var path := OS.get_cmdline_user_args()[0]
	var station: Node = Station.instantiate()
	root.add_child(station)
	var expected := {"active":1,"former":1,"departments":1,"assigned":1,"unassigned":0,"office":"former"}
	if not require(Report.read_selected(path) == expected, "Producer counts disagree"): return
	var before: Dictionary = station.profile.state.duplicate(true)
	station._world_panel()
	if not require(press(station,"Review Electron civilization report"),"Missing directory button"): return
	var chooser: FileDialog
	for child in station.get_children():
		if child is FileDialog: chooser = child
	if not require(chooser != null,"No chooser"): return
	chooser.file_selected.emit(path)
	if not require(press(station,"Read civilization report"),"No review confirmation"): return
	var lines := ""
	for child: Node in station.features.get_children():
		if child is Label: lines += child.text + "\n"
	if not require("Electron snapshot (unsigned, not live)" in lines and "Active: 1 · Former: 1" in lines and "Departments: 1" in lines and "Employee office: former" in lines,"Report UI does not show actual counts"): return
	if not require(press(station,"Back to World Directory"),"No return path"): return
	if not require(station.profile.state == before,"Read-only review changed profile"): return
	var bad_path := path.get_base_dir().path_join("bad.json")
	var obj: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(path))
	for change: Dictionary in [{"extra":"secret"},{"format":"liminal-civilization/2"},{"active":true},{"active":-1},{"assigned":2},{"former":0},{"office":"other"},{"departments":0},{"unassigned":0.5},{"active":1000001}]:
		var bad := obj.duplicate()
		bad.merge(change,true)
		var f := FileAccess.open(bad_path,FileAccess.WRITE)
		f.store_string(JSON.stringify(bad))
		f.close()
		if not require(Report.read_selected(bad_path).has("error"),"Invalid report accepted"): return
	var missing := obj.duplicate()
	missing.erase("former")
	for content: String in [JSON.stringify(missing),"{broken","x".repeat(8193),JSON.stringify(obj).insert(1,'"active":1,'),JSON.stringify(obj).insert(JSON.stringify(obj).length()-1,","),JSON.stringify(obj).replace('"active":1','"active":01'),JSON.stringify(obj).replace('"active":1','"active":1.0'),JSON.stringify(obj).replace('"active":1','"active":1e0'),JSON.stringify(obj).insert(1,"/*comment*/"),JSON.stringify(obj).replace('"active"','"\\u0061ctive"')]:
		var f := FileAccess.open(bad_path,FileAccess.WRITE)
		f.store_string(content)
		f.close()
		if not require(Report.read_selected(bad_path).has("error"),"Invalid/missing/oversize accepted"): return
	print("GODOT_CIVILIZATION_REPORT_OK ",checks)
	quit()
