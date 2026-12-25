extends SceneTree
## Carried-bundle rehearsal stages, one engine process each, against a disposable profile.
## The driver leaves "<stage>.plan.json" in the link folder: a list of steps. Every step starts
## from the Community Catalog, opened from the World Directory, and goes through the catalog's
## own screens and buttons. The "export" step needs a real X11 display server: it opens the
## reviewed export, tells the driver where the copy button is on the screen and waits for the
## driver's pointer click. Nothing here presses the copy button or writes the clipboard. An
## export step with "stale" makes the one direct profile write in this file, to change the saved
## layout while its export review is still on screen.

const Station = preload("res://Main.tscn")
const CATALOG := "HYPERNET · Community Catalog"
const IMPORT := "HYPERNET · Bundle Import"
const COPY := "Copy this reviewed bundle"
const WAIT_MSEC := 20000

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 3 or args[0] != "--community-bundle-stage" or core.profile.read_only:
		printerr("Community bundle stage needs a stage name and a link folder, and must own the profile.")
		quit(2)
		return
	var plan: Variant = JSON.parse_string(FileAccess.get_file_as_string(args[2].path_join(args[1] + ".plan.json")))
	if not plan is Array or plan.is_empty():
		printerr("Community bundle stage found no plan for ", args[1])
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var done := 0
	for step: Variant in plan:
		if not step is Dictionary or not await _step(station,core,args[2],args[1],step): break
		done += 1
	if done == plan.size(): print("COMMUNITY_BUNDLE_OK:" + args[1])
	else: printerr("Community bundle stage ", args[1], " failed at step ", done + 1, ": ",
		JSON.stringify(plan[done]).left(200), " | ", station.title.text, " | ", station.status.text)
	quit(0 if done == plan.size() else 1)

func _step(station: Node, core: Node, link: String, stage: String, step: Dictionary) -> bool:
	station._world_panel()
	if not _press(station,"Community world manifests") or station.title.text != CATALOG: return false
	station.status.text = ""
	if step.has("manifest"): return _manifest(station,step)
	if step.has("layout"): return _layout(station,step)
	if step.has("bundle"): return _bundle(station,step)
	if step.has("refuse"): return _refuse(station,step)
	if step.has("enter"): return _enter(station,step)
	if step.has("remove"): return _remove(station,step)
	if step.has("listed"): return _listed(station,step)
	if step.has("export"): return await _export(station,core,link,stage,step)
	return false

# Paste a manifest, validate it and approve the reviewed install or update.
func _manifest(station: Node, step: Dictionary) -> bool:
	if not _paste(station,step.manifest) or not _press(station,"Validate and preview manifest"): return false
	if station.title.text != "HYPERNET · Review " + str(step.action) or not _press(station,"Approve local " + str(step.action)): return false
	return station.status.text == "Manifest saved to the local catalog." and station.title.text == CATALOG

# Paste a tile layout for one installed package, preview it and approve it.
func _layout(station: Node, step: Dictionary) -> bool:
	if not _press(station,"Review tile layout: " + str(step.id)) or not _paste(station,step.layout): return false
	if not _press(station,"Preview this grid") or not _press(station,"Approve and save layout"): return false
	return station.status.text == "Local layout saved." and station.title.text == CATALOG

# Paste a bundle, check what the review shows, and approve it.
func _bundle(station: Node, step: Dictionary) -> bool:
	if not _press(station,"Install or update a manifest + tile bundle") or station.title.text != IMPORT: return false
	if not _paste(station,step.bundle) or not _press(station,"Validate and preview bundle"): return false
	if station.title.text != "HYPERNET · Review Bundle": return false
	for copy: Variant in step.shows:
		if not _shows(station,str(copy)): return _fail("the review does not show: " + str(copy))
	if _shows(station,"This replaces the existing tile layout.") != bool(step.replaces): return _fail("the review is wrong about replacing a layout")
	var other := "update" if step.action == "install" else "install"
	if _button(station,"Approve bundle " + other) or not _press(station,"Approve bundle " + str(step.action)): return false
	return station.status.text == "Bundle saved to the local catalog." and station.title.text == CATALOG

# Paste a bundle that must be refused: the import screen stays, says why, and offers no approval.
func _refuse(station: Node, step: Dictionary) -> bool:
	if not _press(station,"Install or update a manifest + tile bundle") or station.title.text != IMPORT: return false
	if not _paste(station,step.refuse) or not _press(station,"Validate and preview bundle"): return false
	if station.status.text != step.error: return _fail("refused with '%s', expected '%s'" % [station.status.text,step.error])
	return station.title.text == IMPORT and not _button(station,"Approve bundle install") and not _button(station,"Approve bundle update")

# Enter a package's room and walk it; every move must be open, and the last tile is checked.
func _enter(station: Node, step: Dictionary) -> bool:
	if not _press(station,"Enter " + str(step.enter)) or station.title.text != "HYPERNET · " + str(step.enter): return false
	for move: Variant in step.moves:
		if not _press(station,"Move " + str(move)): return _fail("cannot move " + str(move))
	return _shows(station,str(step.tile))

func _remove(station: Node, step: Dictionary) -> bool:
	if not _press(station,"Review removal: " + str(step.remove)): return false
	var removed: bool = step.status == "Local catalog entry removed."
	if removed and not _press(station,"Remove this catalog entry"): return false
	if not removed and _button(station,"Remove this catalog entry"): return false
	return station.status.text == step.status and station.title.text == (CATALOG if removed else "HYPERNET · Remove manifest")

# The catalog's entry headings, and which packages have a room to enter and export.
func _listed(station: Node, step: Dictionary) -> bool:
	var headings := []
	var rooms := []
	for control: Node in station.features.get_children():
		if control is Label and " · version " in control.text: headings.append(control.text)
		if control is Button and control.text.begins_with("Preview bundle export: "): rooms.append(control.text.trim_prefix("Preview bundle export: "))
	headings.sort()
	rooms.sort()
	if headings != step.listed or rooms != step.rooms: return _fail("the catalog lists %s with rooms %s" % [headings,rooms])
	return true

# Open the reviewed export, say where the copy button is, wait for the driver's click, report
# what the screen then says, and stay open until the driver has read the clipboard.
func _export(station: Node, core: Node, link: String, stage: String, step: Dictionary) -> bool:
	if DisplayServer.get_name() != "X11": return _fail("the display server is %s, not X11" % DisplayServer.get_name())
	if not _press(station,"Preview bundle export: " + str(step.export)) or station.title.text != "HYPERNET · Review Bundle Export": return false
	var shown := _text(station)
	if shown == null or shown.editable or shown.text.is_empty(): return false
	var payload := shown.text
	if step.has("stale") and core.profile.set_value("world_layouts",str(step.export),str(step.stale)) != OK:
		return _fail("could not change the saved layout")
	var button: Button = null
	for control: Node in station.features.get_children():
		if control is Button and control.text == COPY and not control.disabled: button = control
	if button == null: return _fail("no enabled button says " + COPY)
	var scroll := station.features.get_parent() as ScrollContainer
	if scroll == null: return _fail("the side panel does not scroll")
	for frame in 3: await process_frame
	scroll.ensure_control_visible(button)
	for frame in 3: await process_frame
	var box := button.get_global_rect()
	if not button.is_visible_in_tree() or not scroll.get_global_rect().encloses(box) or not root.get_visible_rect().encloses(box):
		return _fail("the copy button is laid out at %s, outside the window" % box)
	var at: Vector2 = button.get_screen_transform() * (button.size / 2.0)
	station.status.text = ""
	if not _tell(link,stage + "-target",{"x":roundi(at.x),"y":roundi(at.y),"shown":payload}): return false
	var deadline := Time.get_ticks_msec() + WAIT_MSEC
	while station.status.text.is_empty() and Time.get_ticks_msec() < deadline: await process_frame
	if station.status.text != step.status:
		return _fail("after the click the status line says '%s'; the button is at %s, the pointer at %s, over %s" % [
			station.status.text, at, DisplayServer.mouse_get_position(), root.gui_get_hovered_control()])
	if _text(station) == null or _text(station).text != payload or station.title.text != "HYPERNET · Review Bundle Export": return false
	if not _tell(link,stage + "-pressed",{"status":station.status.text}): return false
	while not FileAccess.file_exists(link.path_join(stage + "-read")) and Time.get_ticks_msec() < deadline: await process_frame
	return FileAccess.file_exists(link.path_join(stage + "-read"))

# Leave one JSON message for the driver, whole or not at all.
func _tell(link: String, name: String, message: Dictionary) -> bool:
	var draft := link.path_join(name + ".tmp")
	var file := FileAccess.open(draft,FileAccess.WRITE)
	if file == null: return _fail("could not write " + draft)
	file.store_string(JSON.stringify(message))
	file.close()
	return DirAccess.rename_absolute(draft,link.path_join(name + ".json")) == OK or _fail("could not publish " + name)

func _fail(why: String) -> bool:
	printerr("Community bundle stage: ", why)
	return false

func _paste(station: Node, raw: Variant) -> bool:
	var field := _text(station)
	if field == null or not field.editable or not raw is String: return false
	field.text = raw
	return true

func _text(station: Node) -> TextEdit:
	for control: Node in station.features.get_children():
		if control is TextEdit: return control
	return null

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
