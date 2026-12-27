extends SceneTree
## Contrast measurement stage. It needs a real display server, because it reads the frames
## the application drew. It opens one screen after another in the real desktop scene and
## takes two frames of each: one as drawn, and one with every text colour made transparent
## and nothing else changed. The pixels that differ are the text. For each text it writes
## down the colour the application asked for, the size it is drawn at, the colours found in
## the second frame under those pixels, and how well the first frame agrees with the colour
## asked for. It judges nothing: tests/contrast_x11_smoke.py does the arithmetic and decides.
##
## Screens are opened with the application's own functions and buttons. The seven painted
## world scenes are shown by setting the world window's view, not by riding there; the
## journeys have their own rehearsals. The one-second clock is held so the two frames of a
## screen differ only in their text. No colour or font the application uses is changed.
##
## With --saved it reads a profile that tests/contrast_x11_fill.gd filled, and looks at the
## screens that show that saved work instead.

const Station = preload("res://Main.tscn")
const PaintedText = preload("res://src/painted_text.gd")
const LIGHTS := ["Dawn", "Day", "Dusk", "Night"]
const VIEWS := ["eternal-transit", "somnia", "afterhours", "dead-signal", "crossroads", "abyssal", "poolnet"]
## Controls that carry no text of their own. Anything not here and not read below stops the run.
const SILENT := ["Control", "HSlider", "HScrollBar", "VScrollBar", "ColorRect", "SpinBox", "Panel", "TextureRect"]

var station: Node
var blank := Theme.new()
var out := ""
var shots := false
var only := ""
# What the frames of a screen showed that this check cannot measure. The other screens are still visited, so one run names them all.
var faults := PackedStringArray()
var saved := false
var chosen := ""
var rows: Array = []
var screens: Array = []
var seen := {}
var problem := ""
## The size of the frames read back, and where they begin in the window. In a window of another
## shape the engine centres the picture between two bars. It counts the bars when it says where
## something is, and the frame does not hold them.
var frame_size := Vector2i.ZERO
var bars := Vector2.ZERO

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() < 2 or args[0] != "--contrast-stage" or core.profile.read_only:
		printerr("Contrast stage needs an output folder and must own the profile.")
		quit(2)
		return
	out = args[1]
	shots = "--shots" in args
	saved = "--saved" in args
	if saved == core.profile.state.notes.is_empty():
		printerr("Contrast stage: --saved needs the filled profile, and the first pass needs a new one.")
		quit(2)
		return
	if "--only" in args: only = args[args.find("--only") + 1]
	if "--chosen" in args: chosen = args[args.find("--chosen") + 1]
	if saved and chosen.is_empty():
		printerr("Contrast stage: --saved needs --chosen and the folder of files the driver made.")
		quit(2)
		return
	# The size a person sets on the comfort page. Kept in memory only, as nothing here is saved.
	var reading := int(args[args.find("--reading") + 1]) if "--reading" in args else 100
	if reading not in core.profile.READING_SIZES:
		printerr("Contrast stage: no such reading size: ", reading)
		quit(2)
		return
	core.profile.state.reading_size = reading
	var display := args[args.find("--display") + 1] if "--display" in args else "X11"
	if DisplayServer.get_name() != display or display == "headless":
		printerr("Contrast stage: the display server is %s, not %s" % [DisplayServer.get_name(), display])
		quit(2)
		return
	# Every text colour the default theme knows, set to nothing. Sizes and fonts are untouched,
	# so the layout of the second frame is the layout of the first.
	var theme := ThemeDB.get_default_theme()
	for type: String in theme.get_color_type_list():
		for color: String in theme.get_color_list(type):
			if color.begins_with("font_") or color in ["default_color", "title_color"]:
				blank.set_color(color, type, Color(0, 0, 0, 0))
	station = Station.instantiate()
	root.add_child(station)
	Input.warp_mouse(Vector2(3, 3))
	for frame in 6: await process_frame
	for child: Node in station.get_children():
		if child is Timer: child.stop()
	if saved: await _visit_saved()
	else: await _visit()
	if not problem.is_empty(): faults.append(problem)
	problem = "\n".join(faults)
	var ok := problem.is_empty() and not rows.is_empty() and PaintedText.ink and root.theme == null
	if ok:
		var file := FileAccess.open(out.path_join("contrast.json"), FileAccess.WRITE)
		ok = file != null
		if ok:
			file.store_string(JSON.stringify({"window": [root.size.x, root.size.y], "reading": reading, "frame": [frame_size.x, frame_size.y], "screens": screens, "rows": rows}))
			file.close()
	if ok: print("CONTRAST_STAGE_OK:%d screens, %d texts" % [screens.size(), rows.size()])
	else: printerr("Contrast stage failed: ", problem)
	quit(0 if ok else 1)

# Every screen this check looks at, in order. A caption that is not on screen stops the run.
func _visit() -> void:
	for light: String in LIGHTS:
		station._select("nexus")
		station._settings()
		if light == LIGHTS[0]:
			await _look("comfort and display")
			if not _press("Discord status…"): return
			await _look("discord status")
			station._settings()
		if not _press(light): return
		station._select("nexus")
		await _look("map, %s light" % light)
	for d: Dictionary in station.atlas.data.districts:
		if d.id == "nexus": continue
		station._select(d.id)
		await _look("district " + d.n)
	station._select("nexus")
	station.directory.show_popup()
	await _look("district picker open")
	station.directory.get_popup().hide()
	station.floor_button.pressed.emit()
	await _look("mall floor")
	for id: String in station.atlas.data.rooms:
		station._open_room(id)
		await _look("room " + id)
	station.floor_button.pressed.emit()
	for path: Array in [
			["Plan a destination"], ["Open ETERNAL TRANSIT carriage desk"], ["SOMNIA field journal"],
			["SOMNIA field journal", "Open outpost planner"], ["SOMNIA field journal", "Made-up outpost life"], ["AFTERHOURS operations floor"],
			["AFTERHOURS operations floor", "Measured operations report"], ["AFTERHOURS operations floor", "Typed expenses"],
			["DEAD SIGNAL local review terminal"], ["CROSSROADS story depot"], ["ABYSSAL evidence archive"],
			["POOLNET focus sanctuary"], ["Shared Command Mode"], ["Shared Crew Quarters"],
			["Manage local crew identities"], ["Community world manifests"], ["Shared Archive"]]:
		station._world_panel()
		if path == ["Plan a destination"]: await _look("World Directory")
		for caption: String in path:
			if not _press(caption): return
		await _look("directory > " + " > ".join(path))
	for pick: Array in [["nexus", "Offline scripted sample check"], ["residential", "HR Department"],
			["mall", "Open latest receipt"], ["botanical", "Colony simulation"], ["backrooms", "Generated wings"]]:
		station._select(pick[0])
		if not _press(pick[1]): return
		await _look("district tool > " + pick[1])
	# The proposed service concourse behind the Hypernet hub: as opened, then with each sign read.
	station._select("hypernet")
	if not _press("Service concourse · Platform 13 approach (optional)"): return
	await _look("concourse")
	for caption: String in ["Read the directory", "Read the maintenance sign"]:
		if not _press(caption): return
		await _look("concourse > " + caption)
	if not _press("Back to Hypernet Hub"): return
	# The example community room: filled in, reviewed, installed and entered as a person would.
	station._world_panel()
	for step: Array in [["Community world manifests", ""], ["Install or update a manifest + tile bundle", ""], ["Fill in an example bundle", "community > example filled in"],
			["Validate and preview bundle", "community > bundle review"], ["Approve bundle install", "community > catalog with a room"], ["Enter Rain Glass Pavilion", "community > room"]]:
		if not _press(step[0]): return
		if not step[1].is_empty(): await _look(step[1])
	if not _press("Back to Community Catalog"): return
	# The painted scenes, with the decorative effects on and then low.
	station._world_panel()
	station.map.hide()
	station.floor_view.hide()
	station.world_window.show()
	for low: bool in [false, true]:
		station.world_window.low_effects = low
		for view: String in VIEWS:
			station.world_window.view = view
			station.world_window.moving = false
			station.world_window.outpost = {} if view != "somnia" else {"rooms": [
				{"x": 0, "y": 0, "title": "Greenhouse"}, {"x": 1, "y": 0, "title": "Workshop"},
				{"x": 2, "y": 0, "title": "Observatory"}, {"x": 0, "y": 1, "title": "Quarters"}]}
			await _look("painted scene %s%s" % [view, ", low effects" if low else ""])

# The screens that show the work tests/contrast_x11_fill.gd saved, in order. Each is opened by
# a list of steps: a function of the application to call, a caption to press ("^" before it
# presses the first button that starts with it, "~" the first that holds it), or a picker's
# position and the line to choose in it.
func _visit_saved() -> void:
	if not await _arrivals(): return
	# Every screen is reached the way a person reaches it: the World Directory or a district
	# first, then the buttons on the way.
	var directory: Array = [station._world_panel]
	var archive: Array = directory + ["Shared Archive"]
	var somnia: Array = directory + ["SOMNIA field journal"]
	var floor: Array = directory + ["AFTERHOURS operations floor"]
	var terminal: Array = directory + ["DEAD SIGNAL local review terminal"]
	var universe: Array = directory + ["CROSSROADS story depot", "Harbor Lights"]
	var branch: Array = directory + ["CROSSROADS story depot", "Low Tide"]
	var compare: Array = branch + ["Compare with the original…"]
	var evidence: Array = directory + ["ABYSSAL evidence archive"]
	var sanctuary: Array = directory + ["POOLNET focus sanctuary"]
	var board: Array = directory + ["Shared Command Mode"]
	var quarters: Array = directory + ["Shared Crew Quarters"]
	var memory: Array = quarters + ["Crew Memory", "^June · "]
	var catalog: Array = directory + ["Community world manifests"]
	# Files a person would pick in the system's chooser. The chooser is not operated: each screen
	# it leads to is opened with the path it would have handed over, from the folder the driver made.
	var source: String = chosen.path_join("src")
	var folder: Array = terminal + [station.dead_signal_panel.folder.bind(station, source)]
	var listed: Array = terminal + ["List src again", "Open app.gd for review"]
	var gathering: Array = ["Read selected file for local review", "Preview source review", "Add to a review of several files"]
	var gathered: Array = terminal + ["^Continue the review set"]
	var checking: Array = terminal + [_check.bind(source.path_join("app.gd"))]
	var document: Array = evidence + [station.abyssal_panel._review_selected.bind(station, chosen.path_join("tide.txt"))]
	var importing: Array = document + ["Read selected source into preview", "Preview source import"]
	var longer: Array = evidence + [station.abyssal_panel._review_selected.bind(station, chosen.path_join("almanac.txt")), "Read a longer file in parts"]
	var longest: Array = evidence + [station.abyssal_panel._review_selected.bind(station, chosen.path_join("yearbook.txt")), "Read a longer file in parts"]
	var crew_file: Array = directory + ["Manage local crew identities", station._confirm_read_crew_card.bind(chosen.path_join("crew.json"))]
	var crew_list: Array = crew_file + ["Read this crew file"]
	var bundle_file: Array = catalog + [station.world_packages_panel._bundle_file.bind(station, chosen.path_join("quiet.json"))]
	var plan: Array = [
		["Shared Archive", archive],
		["Shared Archive > the saved note", archive + ["Opening plan"]],
		["World Directory", directory],
		["World Directory > Journey log", directory + ["Journey log"]],
		["World Directory > Plan a destination", directory + ["Plan a destination"]],
		["World Directory > June chosen", directory + [[0, "June"]]],
		["carriage desk", directory + [[0, "You"], "Open ETERNAL TRANSIT carriage desk"]],
		["SOMNIA > East Gardens", somnia + ["East Gardens"]],
		["SOMNIA > outpost planner", somnia + ["Open outpost planner"]],
		["SOMNIA > crew collaboration", somnia + ["Review crew collaboration"]],
		["SOMNIA > outpost life", somnia + ["Made-up outpost life"]],
		["AFTERHOURS floor", floor],
		["AFTERHOURS > Creative", floor + ["^Creative · "]],
		["AFTERHOURS > Research", floor + ["^Research · "]],
		["AFTERHOURS > assign crew", floor + ["Assign crew to departments"]],
		["AFTERHOURS > HR Department", floor + ["HR Department"]],
		["AFTERHOURS > operations report", floor + ["Measured operations report"]],
		["DEAD SIGNAL terminal", terminal],
		["DEAD SIGNAL > report preview", terminal + ["Preview report for copying"]],
		["DEAD SIGNAL > chosen folder", folder],
		["DEAD SIGNAL > whole folder asked", folder + ["List every folder below it in one step"]],
		["DEAD SIGNAL > whole folder listing", folder + ["List every folder below it in one step", "List the names in this folder and below"]],
		["DEAD SIGNAL > whole folder search asked", folder + ["Look for a word in every listed file"]],
		["DEAD SIGNAL > whole folder search", folder + ["Look for a word in every listed file", _typing.bind(0, "lamp"), "Open the listed files and look for this word"]],
		["DEAD SIGNAL > whole folder search lines", folder + ["Look for a word in every listed file", _typing.bind(0, "lamp"), "Open the listed files and look for this word", "Open the listed files again and show the lines that hold it"]],
		["DEAD SIGNAL > whole folder search, every line of one file", folder + ["Look for a word in every listed file", _typing.bind(0, "lamp"), "Open the listed files and look for this word", "Open the listed files again and show the lines that hold it", "Open app.gd again and show every found line of it"]],
		["DEAD SIGNAL > whole folder search by word", folder + ["Look for a word in every listed file", _typing.bind(0, "lamp"), "Open the listed files and look for it as a whole word", "Open the listed files again and show the lines that hold it"]],
		["DEAD SIGNAL > whole folder search by pattern", folder + ["Look for a word in every listed file", _typing.bind(0, "l?mp"), "Open the listed files and look for it as a pattern", "Open the listed files again and show the lines that hold it"]],
		["DEAD SIGNAL > whole folder search for either of two words", folder + ["Look for a word in every listed file", _typing.bind(0, "lamp"), _typing.bind(1, "tide"), "Open the listed files and look for this word", "Open the listed files again and show the lines that hold either"]],
		["DEAD SIGNAL > whole folder search at the end of a line", folder + ["Look for a word in every listed file", _typing.bind(0, "timer"), [0, "Only at the end of a line"], "Open the listed files and look for this word", "Open the listed files again and show the lines that hold it at the end"]],
		# A subfolder first: listing the selected folder afresh, in the entry after it, is what leaves it.
		["DEAD SIGNAL > subfolder listing", folder + ["List this folder's source files", "List subfolder vendor"]],
		["DEAD SIGNAL > folder listing", folder + ["List this folder's source files"]],
		["DEAD SIGNAL > chosen file", listed],
		["DEAD SIGNAL > file read", listed + ["Read selected file for local review"]],
		["DEAD SIGNAL > approve snapshot", listed + ["Read selected file for local review", "Preview source review"]],
		# The one screen that gathers: two files from the folder, one after the other.
		["DEAD SIGNAL > review set", listed + gathering + ["List src again", "Open notes.md for review"] + gathering],
		["DEAD SIGNAL > gathered file", gathered + ["Look at app.gd again"]],
		["DEAD SIGNAL > folder listing, set open", terminal + ["List src again"]],
		# The one screen that approves the set. It replaces the report of one source above.
		["DEAD SIGNAL > set report", gathered + ["^Approve these exact files and count"]],
		["DEAD SIGNAL > set report preview", terminal + ["Preview report for copying"]],
		["DEAD SIGNAL > check a file", checking],
		["DEAD SIGNAL > file compared", checking + ["Read selected file and compare"]],
		["CROSSROADS depot", directory + ["CROSSROADS story depot"]],
		["CROSSROADS > universe", universe],
		["CROSSROADS > canon entry", universe + ["~The lamp room"]],
		["CROSSROADS > draft entry", universe + ["~The night ferry"]],
		["CROSSROADS > character knowledge", universe + ["Knowledge: Captain Ines"]],
		["CROSSROADS > canon export", universe + ["Preview current canon export"]],
		["CROSSROADS > previously shared revisions", universe + ["Knowledge: Captain Ines", "Review previously shared revisions"]],
		["CROSSROADS > name a branch", universe + ["Branch current canon…"]],
		["CROSSROADS > review a branch", universe + ["Branch current canon…", _typing.bind(0, "Ebb Tide"), "Preview canon branch"]],
		["CROSSROADS > branch", branch],
		["CROSSROADS > branch > rewritten entry", branch + ["^canon · r2 · The lamp room"]],
		["CROSSROADS > compare branch", compare],
		["CROSSROADS > review return", compare + ["^changed here · "]],
		["CROSSROADS > review return, changed in both", compare + ["^changed in both · "]],
		["CROSSROADS > review return, new entry", compare + ["^new here · "]],
		["ABYSSAL archive", evidence],
		["ABYSSAL > citation report", evidence + ["Preview citation report"]],
		["ABYSSAL > chosen file", document],
		["ABYSSAL > file read", document + ["Read selected source into preview"]],
		["ABYSSAL > confirm import", importing],
		# The one screen that saves the document, then searches it for a word on more than ten lines.
		["ABYSSAL > more lines match", importing + ["Save source locally", [0, "Imported tide.txt"], _typing.bind(0, "tide"), "Find source passages"]],
		# A document too long for one note: the parts it was cut into, one part read, that part
		# saved, and the archive while a file read again is still held with one part saved.
		["ABYSSAL > parts of a longer file", longer],
		["ABYSSAL > a part read", longer + ["^Review part 1 of "]],
		["ABYSSAL > a part saved", longer + ["^Review part 1 of ", "Preview source import", "Save source locally"]],
		["ABYSSAL > parts of a much longer file", longest],
		["ABYSSAL > found in the held file", longest + [_typing.bind(0, "lamp"), "Find in the held file"]],
		["ABYSSAL archive > a file still held", longer + ["^Review part 2 of ", "Preview source import", "Save source locally", "Back to the Evidence Archive"]],
		["POOLNET sanctuary", sanctuary],
		["POOLNET > writing room", sanctuary + ["Open quiet writing room"]],
		["Command Mode", board],
		["Command Mode > task 1", board + ["^#1  "]],
		["Command Mode > task 2", board + ["^#2  "]],
		["Command Mode > task 3", board + ["^#3  "]],
		["Command Mode > activity", board + ["Open activity log"]],
		["Command Mode > new task", board + ["Queue a new task"]],
		["Command Mode > usage limits", board + ["Usage and request limits"]],
		["Crew Quarters", quarters],
		["Crew Memory", quarters + ["Crew Memory"]],
		["Crew Memory > June", memory],
		["Crew Memory > June > reference", memory + ["^Decision: Opening plan"]],
		["crew identities", directory + ["Manage local crew identities"]],
		["crew identities > crew file", crew_file],
		["crew identities > crew file list", crew_list],
		["crew identities > review identity", crew_list + ["^Review Ada"]],
		# The one screen that adds the traveler; the list after it names her as already here.
		["crew identities > traveler added", crew_list + ["^Review Ada", "^Add Ada"]],
		["crew identities > crew file list, one already here", crew_list],
		["community catalog", catalog],
		["community catalog > room", catalog + ["Enter Quiet Room"]],
		["community catalog > tile layout", catalog + ["Review tile layout: community-quiet"]],
		["community catalog > bundle export", catalog + ["Preview bundle export: community-quiet"]],
		["community catalog > bundle file", bundle_file],
		["community catalog > bundle file review", bundle_file + ["Read this bundle file"]],
		["latest receipt", [station._select.bind("mall"), "Open latest receipt"]],
		["colony simulation", [station._select.bind("botanical"), "Colony simulation"]],
		["furnished wing nook", [station._select.bind("backrooms"), "Generated wings", "^Walk "]]]
	for d: Dictionary in station.atlas.data.districts:
		plan.append(["district " + d.n, [station._select.bind(d.id)]])
	for screen: Array in plan:
		for step: Variant in screen[1]:
			if not _step(step): return
		await _look("saved > " + screen[0])
		if not problem.is_empty(): return
	# Saved work this build cannot read. No screen writes it, so it is put into the profile held in
	# memory, the way another build or a hand edit could leave it on disk. Nothing is saved.
	var state: Dictionary = root.get_node("LiminalCore").profile.state
	var room: Dictionary = JSON.parse_string(state.world_layouts["community-quiet"])
	room.version = 7
	state.world_layouts["community-quiet"] = JSON.stringify(room)
	for step: Variant in catalog:
		if not _step(step): return
	await _look("saved > community catalog, a room it cannot read")
	state.world_packages = {"community-quiet-copy": state.world_packages["community-quiet"]}
	for step: Variant in catalog:
		if not _step(step): return
	await _look("saved > community catalog it cannot read")
	state.dead_signal = {"utc": "yesterday"}
	for step: Variant in terminal:
		if not _step(step): return
	await _look("saved > DEAD SIGNAL terminal, a report it cannot read")
	if not problem.is_empty(): return
	# The painted SOMNIA scene with the outpost that was saved, not a sample one.
	station._world_panel()
	station.map.hide()
	station.floor_view.hide()
	station.world_window.show()
	station.world_window.view = "somnia"
	station.world_window.moving = false
	station.world_window.outpost = station.somnia_panel.store.layout()
	await _look("saved > painted scene somnia")

# A ride takes twelve seconds, and the profile this pass reads was filled moments ago with June
# on a train. Wait for every ride to arrive, so each screen is the same on every run.
func _arrivals() -> bool:
	for attempt in 100:
		station._tick_world()
		var riding := false
		for id: String in station.multiverse.rider_ids():
			if not station.multiverse.visitor(id).ride.is_empty(): riding = true
		if not riding: return true
		await create_timer(0.25).timeout
	problem = "a train ride did not arrive in twenty-five seconds"
	return false

# The screen "Check a file against this report" leads to once the chooser has handed a file over.
func _check(path: String) -> void:
	station.dead_signal_panel.check_file(station, path, station.dead_signal.latest())

# A screen that opens only once a field holds a name: put the name in the field, as typing does.
func _typing(index: int, copy: String) -> void:
	var fields: Array = station.features.get_children().filter(func(control: Node) -> bool: return control is LineEdit)
	if index < fields.size(): fields[index].text = copy
	else: problem = "no field to type '%s' into under '%s'" % [copy, station.title.text]

func _step(step: Variant) -> bool:
	if step is Callable:
		step.call()
		return true
	if step is Array:
		var pickers: Array = station.features.get_children().filter(func(control: Node) -> bool: return control is OptionButton)
		if step[0] < pickers.size():
			var picker: OptionButton = pickers[step[0]]
			for index: int in picker.item_count:
				if picker.get_item_text(index) == step[1]:
					picker.select(index)
					picker.item_selected.emit(index)
					return true
		problem = "no line '%s' in picker %d under '%s'" % [step[1], step[0], station.title.text]
		return false
	var caption: String = step
	if caption[0] != "^" and caption[0] != "~": return _press(caption)
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not control.disabled and (
				control.text.begins_with(caption.substr(1)) if caption[0] == "^" else control.text.contains(caption.substr(1))):
			control.pressed.emit()
			return true
	problem = "no enabled button fits '%s' under '%s'" % [caption, station.title.text]
	return false

func _press(caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not control.disabled and control.text == caption:
			control.pressed.emit()
			return true
	problem = "no enabled button says '%s' under '%s'" % [caption, station.title.text]
	return false

func _frame() -> Image:
	for frame in 3: await process_frame
	# POOLNET draws a frame only when something changed. Ask for the one waited for here.
	station.queue_redraw()
	await RenderingServer.frame_post_draw
	var image := root.get_texture().get_image()
	image.convert(Image.FORMAT_RGBA8)
	frame_size = image.get_size()
	bars = root.get_final_transform().origin
	return image

# From what the engine says is a place in the window to that place in the frame.
func _in_frame(place: Transform2D) -> Transform2D:
	return Transform2D(0.0, -bars) * place

func _ink(on: bool) -> void:
	root.theme = null if on else blank
	PaintedText.ink = on
	_repaint(station)

func _repaint(node: Node) -> void:
	if node is CanvasItem: node.queue_redraw()
	for child: Node in node.get_children(): _repaint(child)

# A restored frame that differs may have rewrapped, or may have changed for
# another reason. Keep the byte-difference gate, and report geometry, focus and
# clock from the exact pair of captured frames so native failures can be diagnosed.
func _capture_state(visible_clock: Label) -> Dictionary:
	var controls := {}
	_control_state(station, controls)
	var focused := root.gui_get_focus_owner()
	return {"controls": controls, "focus": str(focused.get_path()) if focused != null else "",
		"window_focused": root.has_focus(), "clock": visible_clock.text}

func _control_state(node: Node, state: Dictionary) -> void:
	if node is CanvasItem and not node.is_visible_in_tree(): return
	if node is Control:
		var entry := {"class": node.get_class(), "rect": str(node.get_global_rect())}
		if node is ScrollContainer:
			var bar: VScrollBar = node.get_v_scroll_bar()
			entry["scroll"] = [node.scroll_vertical, bar.visible, bar.value, bar.page, bar.max_value]
		state[str(node.get_path())] = entry
	for child: Node in node.get_children(): _control_state(child, state)

func _changed_pixels(first: Image, third: Image) -> Dictionary:
	if first.get_size() != third.get_size():
		return {"before_size": str(first.get_size()), "after_size": str(third.get_size())}
	var a := first.get_data()
	var b := third.get_data()
	var size := first.get_size()
	var bounds := Rect2i()
	var count := 0
	for y in size.y:
		var row := y * size.x * 4
		if a.slice(row, row + size.x * 4) == b.slice(row, row + size.x * 4): continue
		for x in size.x:
			var at := row + x * 4
			if a.decode_u32(at) == b.decode_u32(at): continue
			var pixel := Rect2i(x, y, 1, 1)
			bounds = pixel if count == 0 else bounds.merge(pixel)
			count += 1
	return {"changed_pixels": count, "pixel_bounds": str(bounds)}

func _rewrap_evidence(page: int, first: Image, third: Image, before: Dictionary, after: Dictionary) -> Dictionary:
	var altered := []
	var total := 0
	var paths: Array = before.controls.keys()
	for path: String in after.controls:
		if not before.controls.has(path): paths.append(path)
	for path: String in paths:
		var old: Variant = before.controls.get(path)
		var new: Variant = after.controls.get(path)
		if old == new: continue
		total += 1
		if altered.size() < 8: altered.append({"control": path, "before": old, "after": new})
	return {"page": page, "pixels": _changed_pixels(first, third),
		"changed_controls": total, "first_controls": altered,
		"focus_before": before.focus, "focus_after": after.focus,
		"window_focused_before": before.window_focused, "window_focused_after": after.window_focused,
		"clock_before": before.clock, "clock_after": after.clock}

# The application sets its clock whenever it gets the keyboard, and a Mac can hand that over a while
# after the start. Measured with the clock standing still: it moves on a label nobody sees until then.
func _look(screen: String) -> void:
	var clock: Label = station.time_label
	var spare := Label.new()
	station.time_label = spare
	await _look_still(screen, clock)
	station.time_label = clock
	spare.free()

# Measure every text that is whole on screen. The side panel is scrolled a page at a time
# until everything in it has been on screen once.
func _look_still(screen: String, visible_clock: Label) -> void:
	if not problem.is_empty() or (not only.is_empty() and not screen.contains(only)): return
	var scroll := station.features.get_parent() as ScrollContainer
	scroll.scroll_vertical = 0
	var count := 0
	var missed := 0
	var lost := ""
	var page := 0
	var rewrapped := false
	var diagnostics := []
	while true:
		_repaint(station)
		# Wait until the frame has not changed for a quarter of a second (the walker on the mall
		# floor takes a step every 75 ms), so nothing but the text differs below.
		var first := await _frame()
		var began := Time.get_ticks_msec()
		var since := began
		while Time.get_ticks_msec() - since < 250 and Time.get_ticks_msec() - began < 8000:
			var again := await _frame()
			if again.get_data() != first.get_data(): since = Time.get_ticks_msec()
			first = again
		var still := Time.get_ticks_msec() - since >= 250
		var before := _capture_state(visible_clock)
		_ink(false)
		var second := await _frame()
		_ink(true)
		var third := await _frame()
		if still and third.get_data() != first.get_data():
			# Record the exact differing frame pair before measuring again.
			var evidence := _rewrap_evidence(page, first, third, before, _capture_state(visible_clock))
			if diagnostics.size() < 4:
				diagnostics.append(evidence)
				printerr("CONTRAST_FRAME_CHANGED:", screen, ": ", JSON.stringify(evidence))
			first = third
			_ink(false)
			second = await _frame()
			_ink(true)
			third = await _frame()
			rewrapped = true
		if not still or third.get_data() != first.get_data():
			problem = "'%s' did not hold still while it was measured" % screen
			return
		if shots and page == 0:
			var name := "%02d %s" % [screens.size() + 1, screen.replace(">", "-").replace(",", "")]
			first.save_png(out.path_join(name + ".png"))
		var wide := first.get_width()
		var a := first.get_data()
		var b := second.get_data()
		# One byte per pixel: 1 where the two frames differ, which is where text is.
		var text := PackedByteArray()
		text.resize(wide * first.get_height())
		for y in first.get_height():
			var row := y * wide * 4
			if a.slice(row, row + wide * 4) == b.slice(row, row + wide * 4): continue
			for x in wide:
				if a.decode_u32(row + x * 4) != b.decode_u32(row + x * 4): text[y * wide + x] = 1
		var found: Array = []
		_texts(station, found)
		if not problem.is_empty(): return
		found = _lines(found, text, wide)
		if not problem.is_empty(): return
		missed = 0
		lost = ""
		var bar := scroll.get_v_scroll_bar()
		# A page less a little, and never past the top of a text whose foot this page cut off:
		# a text taller than the overlap would otherwise be cut at the foot here and at the
		# head on the next page, and never be whole.
		var ahead := bar.page - 60.0
		var scale: float = station.get_viewport_transform().get_scale().y
		for item: Dictionary in found:
			var key := "%s|%d|%s|%s" % [screen, item.id, item.state, item.text]
			if seen.has(key) or item.has("under"): continue
			if not item.whole:
				missed += 1
				if lost.is_empty(): lost = item.text
				var down: float = item.get("cut", -1.0) / scale - 2.0
				if down >= 1.0: ahead = minf(ahead, down)
				continue
			seen[key] = true
			var row := item.duplicate()
			_measure(row, Rect2i(item.box[0], item.box[1], item.box[2], item.box[3]), a, b, text, wide)
			row.screen = screen
			rows.append(row)
			count += 1
		# More columns on each side than are measured: a first letter such as J hangs left of where
		# its line starts, by about a tenth of its size.
		for item: Dictionary in found:
			var hang := maxi(1, int(item.px / 10.0))
			for y in range(item.box[1], item.box[1] + item.box[3]):
				for x in range(maxi(item.box[0] - hang, 0), mini(item.box[0] + item.box[2] + hang, wide)): text[y * wide + x] = 0
		# Whatever still differs belongs to no text this stage knows of.
		var stray := text.count(1)
		if stray > 0:
			var at := text.find(1)
			faults.append("%d pixels of text on '%s' belong to nothing this check reads, first at %d,%d of a %s frame in a %s window" % [stray, screen, at % wide, at / wide, frame_size, root.size])
			if shots:
				first.save_png(out.path_join("unread first.png"))
				second.save_png(out.path_join("unread second.png"))
			return
		var last := int(bar.max_value - bar.page)
		if missed == 0 or scroll.scroll_vertical >= last: break
		scroll.scroll_vertical = mini(last, scroll.scroll_vertical + maxi(1, int(ahead)))
		page += 1
	if missed > 0: faults.append("%d texts on '%s' never came fully on screen, the first '%s'" % [missed, screen, lost])
	var entry := {"name": screen, "texts": count}
	if rewrapped:
		entry.rewrapped = true
		entry.rewrap_evidence = diagnostics
	screens.append(entry)

# Every visible text below this node: what it says, the colour and size the application
# asked for, and the part of the window it is drawn in, in the frame's own pixels.
func _texts(node: Node, found: Array) -> void:
	if node is CanvasItem and not node.visible: return
	if node is Window and not node.visible: return
	if node is PopupMenu:
		# The menu paints its own lines, and the engine does not say where each one is. This
		# records the whole menu with its lines in order; _lines finds each line in the frame.
		var lines: Array = []
		for index in node.item_count:
			if node.is_item_separator(index) or node.get_item_text(index).strip_edges().is_empty(): continue
			var state := "disabled" if node.is_item_disabled(index) else ("focus" if index == node.get_focused_item() else "")
			var color: Color = node.get_theme_color({"disabled": "font_disabled_color", "focus": "font_hover_color", "": "font_color"}[state])
			lines.append({"text": node.get_item_text(index), "state": state, "ink": [color.r, color.g, color.b, color.a]})
		var frame: Transform2D = _in_frame(root.get_final_transform())
		_add(found, node, "PopupMenu", "", "", node.get_theme_font_size("font_size") * frame.get_scale().y,
			node.get_theme_color("font_color"), frame * Rect2(node.position, node.size), Rect2(Vector2.ZERO, Vector2(frame_size)))
		found[-1].lines = lines
		return
	elif node is Control:
		var tint := Color.WHITE
		var up: Node = node
		while up is CanvasItem:
			tint *= up.modulate * up.self_modulate if up == node else up.modulate
			up = up.get_parent()
		var to_frame: Transform2D = _in_frame(node.get_viewport_transform()) * node.get_global_transform()
		var grow := absf(to_frame.y.y)
		var clip := Rect2(Vector2.ZERO, Vector2(frame_size))
		up = node.get_parent()
		while up is Control:
			if up.clip_contents or up is ScrollContainer:
				clip = clip.intersection(_in_frame(up.get_viewport_transform()) * up.get_global_rect())
			up = up.get_parent()
		var color := ""
		var words := ""
		var state := ""
		if node.get("text_marks") is Array:
			for mark: Dictionary in node.text_marks:
				_add(found, node, "painted", mark.text, "", mark.size * grow, mark.color * tint, to_frame * mark.rect, clip)
		elif node is Label:
			color = "font_color"
			words = node.text
		elif node is BaseButton:
			words = node.text
			match node.get_draw_mode():
				BaseButton.DRAW_DISABLED: state = "disabled"
				BaseButton.DRAW_PRESSED: state = "pressed"
				BaseButton.DRAW_HOVER: state = "hover"
				BaseButton.DRAW_HOVER_PRESSED: state = "hover_pressed"
				_: state = "focus" if node.has_focus() else ""
			color = "font_color" if state.is_empty() else "font_%s_color" % state
		elif node is LineEdit or node is TextEdit:
			words = node.text
			state = "" if node.editable else "read-only"
			color = "font_color" if node.editable else ("font_uneditable_color" if node is LineEdit else "font_readonly_color")
			if words.is_empty():
				words = node.placeholder_text
				color = "font_placeholder_color"
				state = "placeholder"
		elif not (node is Container or node.get_class() in SILENT):
			problem = "a %s is on screen under '%s' and this check cannot read its text" % [node.get_class(), station.title.text]
			return
		if not words.strip_edges().is_empty():
			_add(found, node, node.get_class(), words, state, node.get_theme_font_size("font_size") * grow,
				node.get_theme_color(color) * tint, to_frame * Rect2(Vector2.ZERO, node.size), clip)
	for child: Node in node.get_children(true):
		_texts(child, found)

# An open menu becomes one text for each of its lines: the rows of the frame in which its
# text is, taken from the top, must fall into exactly as many bands as it has lines. Texts
# the menu lies over are marked, so that they are not measured through it.
func _lines(found: Array, text: PackedByteArray, wide: int) -> Array:
	var result: Array = []
	var menus: Array[Rect2i] = []
	for item: Dictionary in found:
		if not item.has("lines"):
			result.append(item)
			continue
		var box := Rect2i(item.box[0], item.box[1], item.box[2], item.box[3])
		menus.append(box)
		# The menu's panel is a pixel or two smaller than its window, and a text under the menu
		# can show in that rim. The menu's own text keeps further from its edge than this.
		box = box.grow(-3)
		var bands: Array = []
		var open := -1
		for y in range(box.position.y, box.end.y + 1):
			var inked := y < box.end.y and text.slice(y * wide + box.position.x, y * wide + box.end.x).has(1)
			if inked and open < 0: open = y
			elif not inked and open >= 0:
				bands.append([open, y])
				open = -1
		if bands.size() != item.lines.size():
			problem = "an open menu has %d lines of text but %d are in the frame" % [item.lines.size(), bands.size()]
			return result
		for index in bands.size():
			var line: Dictionary = item.lines[index]
			result.append({"id": item.id, "kind": "PopupMenu", "text": line.text.substr(0, 70), "state": line.state, "px": item.px,
				"ink": line.ink, "box": [box.position.x, bands[index][0], box.size.x, bands[index][1] - bands[index][0]], "whole": item.whole})
	for item: Dictionary in result:
		if item.kind == "PopupMenu": continue
		for menu in menus:
			if menu.intersects(Rect2i(item.box[0], item.box[1], item.box[2], item.box[3])): item.under = true
	return result

func _add(found: Array, node: Node, kind: String, words: String, state: String, px: float, color: Color, box: Rect2, clip: Rect2) -> void:
	# Every pixel the box touches, and one more on each side: smoothed letters reach that far.
	var part := box.intersection(clip)
	var from := Vector2i(part.position.floor()) - Vector2i.ONE
	var inside := Rect2i(from, Vector2i(part.end.ceil()) + Vector2i.ONE - from).intersection(Rect2i(Vector2i.ZERO, frame_size))
	# A text taller than what shows it is never whole. It is measured where it fills that from top to foot.
	var fills := box.size.y > clip.size.y - 2.0 and box.position.y <= clip.position.y + 8.0 and box.end.y >= clip.end.y - 8.0
	found.append({"id": node.get_instance_id(), "kind": kind, "text": words.replace("\n", " ").substr(0, 70), "state": state,
		"px": snappedf(px, 0.01), "ink": [color.r, color.g, color.b, color.a],
		"box": [inside.position.x, inside.position.y, inside.size.x, inside.size.y],
		"whole": inside.size.x >= 4 and inside.size.y >= 4 and (clip.grow(1.0).encloses(box) or fills),
		# How far below the top of what clips it a text starts, when only its foot is cut off.
		"cut": box.position.y - clip.position.y if box.position.y >= clip.position.y and box.end.y > clip.end.y + 1.0 else -1.0})
	# A long text is shown to the reader cut short. The driver looks for its sentences in more of it.
	if words.length() > 70: found[-1].said = words.replace("\n", " ").substr(0, 700)

# One text. pixels: how many of the first frame's pixels in its box are text. behind: every
# colour the second frame holds under them, commonest first, each with its number of pixels.
# reach: how far the text's most solid pixels get from what is behind them to the colour
# asked for (1 is all the way). off: how far, in steps of 1/255, the text's solid pixels lie
# from the straight blend of those two colours; drawn in the colour asked for, they lie on it.
func _measure(item: Dictionary, box: Rect2i, a: PackedByteArray, b: PackedByteArray, text: PackedByteArray, wide: int) -> void:
	var ink := Color(item.ink[0], item.ink[1], item.ink[2], item.ink[3])
	var counts := {}
	var along := PackedFloat32Array()
	var off := PackedFloat32Array()
	for y in range(box.position.y, box.end.y):
		for x in range(box.position.x, box.end.x):
			if text[y * wide + x] == 0: continue
			var at := (y * wide + x) * 4
			var key := b[at] << 16 | b[at + 1] << 8 | b[at + 2]
			counts[key] = counts.get(key, 0) + 1
			var ground := Vector3(b[at], b[at + 1], b[at + 2])
			var full := ground.lerp(Vector3(ink.r, ink.g, ink.b) * 255.0, ink.a)
			var line := full - ground
			if line.length_squared() < 1.0: continue
			var step := Vector3(a[at], a[at + 1], a[at + 2]) - ground
			var t := step.dot(line) / line.length_squared()
			along.append(t)
			if t >= 0.5: off.append((step - line * t).length())
	var pixels := 0
	for key: int in counts: pixels += counts[key]
	var order := counts.keys()
	order.sort_custom(func(p: int, q: int) -> bool: return counts[p] > counts[q] or (counts[p] == counts[q] and p < q))
	var behind: Array = []
	for key: int in order:
		behind.append([Color8(key >> 16, key >> 8 & 255, key & 255).to_html(false), counts[key]])
	along.sort()
	off.sort()
	item.pixels = pixels
	item.behind = behind
	item.reach = snappedf(along[maxi(0, along.size() - 3)], 0.001) if along.size() > 0 else 0.0
	item.off = snappedf(off[off.size() / 2], 0.01) if off.size() > 0 else -1.0
	item.erase("id")
	item.erase("whole")
	item.erase("cut")
