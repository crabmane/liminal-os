extends SceneTree
## One stage per engine process, all against the same disposable profile.
## Every stage loads the real desktop scene, opens the Community Catalog from the World Directory
## and presses its own buttons. The native file chooser cannot be driven in a headless engine
## process, so each stage answers the chooser's own signal with a path, as a selection would.
## A stage reports what the screens showed; the driver decides whether that is right.

const Station = preload("res://Main.tscn")
const CATALOG := "HYPERNET · Community Catalog"
const IMPORT := "HYPERNET · Bundle Import"
const CHOOSE := "Choose a bundle file"
const READ := "Read this bundle file"

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 3 or args[0] != "--community-bundle-file-stage" or core.profile.read_only:
		printerr("Community bundle file stage needs one stage name and one plan file, and must own the profile.")
		quit(2)
		return
	var plan: Variant = JSON.parse_string(FileAccess.get_file_as_string(args[2]))
	var station: Node = Station.instantiate()
	root.add_child(station)
	var seen: Variant = null
	match args[1]:
		"refused": if plan is Array: seen = _refused(station,plan)
		"approve": if plan is Dictionary: seen = _approve(station,plan)
		"backed": if plan is Dictionary: seen = _backed(station,plan)
		"kept": seen = _kept(station)
	if seen == null:
		printerr("Community bundle file stage failed: ", args[1], " | ", station.title.text, " | ", station.status.text)
		quit(1)
		return
	print("COMMUNITY_BUNDLE_FILE_SEEN:" + JSON.stringify(seen))
	quit(0)

# Choose each path in turn and ask for it to be read.
func _refused(station: Node, paths: Array) -> Variant:
	var seen := []
	for path: String in paths:
		if not _import(station) or not _choose(station,path): return null
		var row := {"path": path, "confirm": station.title.text, "named": _shows(station,path)}
		row["pressed"] = _press(station,READ)
		row.merge({"title": station.title.text, "status": station.status.text, "approve": _approvals(station)})
		seen.append(row)
	return seen

# Choose one file, read it, and approve what the review shows. With "late", the file on disk is
# replaced after it is chosen and before it is read; with "swap", after the review is on screen
# and before approval.
func _approve(station: Node, plan: Dictionary) -> Variant:
	if not _import(station) or not _choose(station,plan.path): return null
	if plan.has("late") and not _write(plan.path,plan.late): return null
	if not _press(station,READ): return null
	var seen := {"review": station.title.text, "labels": _labels(station), "approve": _approvals(station)}
	if plan.has("swap") and not _write(plan.path,plan.swap): return null
	seen["pressed"] = _press(station,"Approve bundle " + str(plan.action))
	seen.merge({"title": station.title.text, "status": station.status.text})
	return seen

# Every way out that saves nothing: the chooser closed, the file not read, the review cancelled,
# and a file that is gone by the time it is asked for.
func _backed(station: Node, plan: Dictionary) -> Variant:
	var seen := {}
	if not _import(station) or not _press(station,CHOOSE): return null
	var chooser := _chooser(station)
	if chooser == null: return null
	chooser.canceled.emit()
	seen["closed"] = {"title": station.title.text, "open": _chooser(station) != null}
	if not _choose(station,plan.path): return null
	seen["unread"] = {"confirm": station.title.text, "pressed": _press(station,"Back without reading"), "title": station.title.text}
	if not _choose(station,plan.path) or not _press(station,READ): return null
	seen["cancelled"] = {"review": station.title.text, "approve": _approvals(station),
		"pressed": _press(station,"Cancel without saving"), "title": station.title.text}
	if not _import(station) or not _choose(station,plan.gone): return null
	seen["gone"] = {"confirm": station.title.text, "removed": DirAccess.remove_absolute(plan.gone) == OK,
		"pressed": _press(station,READ), "title": station.title.text, "status": station.status.text, "approve": _approvals(station)}
	return seen

# After a restart: what the catalog lists and whether the room is offered.
func _kept(station: Node) -> Variant:
	if not _open(station): return null
	var listed := []
	for control: Node in station.features.get_children():
		if control is Label and " · version " in control.text: listed.append(control.text)
	return {"listed": listed, "room": _button(station,"Enter Lantern Arcade")}

func _write(path: String, content: String) -> bool:
	var file := FileAccess.open(path,FileAccess.WRITE)
	if file == null: return false
	file.store_string(content)
	file.close()
	return true

func _open(station: Node) -> bool:
	station._world_panel()
	return _press(station,"Community world manifests") and station.title.text == CATALOG

func _import(station: Node) -> bool:
	return _open(station) and _press(station,"Install or update a manifest + tile bundle") and station.title.text == IMPORT

# Press the button that opens the file chooser, and answer the chooser with this path.
func _choose(station: Node, path: String) -> bool:
	if station.title.text != IMPORT and not _import(station): return false
	if not _press(station,CHOOSE): return false
	var chooser := _chooser(station)
	if chooser == null: return false
	chooser.file_selected.emit(path)
	return true

func _chooser(station: Node) -> FileDialog:
	for child: Node in station.get_children():
		if child is FileDialog and not child.is_queued_for_deletion(): return child
	return null

func _approvals(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is Button and control.text.begins_with("Approve"): found.append(control.text)
	return found

func _labels(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is Label: found.append(control.text)
	return found

func _press(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not control.disabled and control.text == caption:
			control.pressed.emit()
			return true
	return false

func _button(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and control.text == caption: return true
	return false

func _shows(station: Node, copy: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Label and control.text == copy: return true
	return false
