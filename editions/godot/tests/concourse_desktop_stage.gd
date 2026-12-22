extends SceneTree
## Platform 13 · Service Concourse in the real desktop scene, one stage per engine process.
## "keyboard" uses key events only, on a profile that has never been saved: Tab, Enter, the arrow
## keys and Escape. "prepare" saves one comfort setting so that a profile file exists. "pointer"
## uses mouse events only, each click made where the window shows the control and reports it
## under the pointer. "tools" checks that the World Directory, a shared tool, the district picker
## and the top bar still work while the concourse is open. The caller compares the saved profile.

const Station = preload("res://Main.tscn")
const Concourse = preload("res://src/concourse.gd")
const NAME := "Platform 13 · Service Concourse"
const HUB := "12  Hypernet Transit Hub"
const DIRECTORY := "Directory · districts 01 to 12"
const SIGN := "SERVICE ACCESS — PLATFORM 13 →"
const WORLDS := "Multiverse World Directory"
const ARROWS := {Vector2i.UP:KEY_UP, Vector2i.DOWN:KEY_DOWN, Vector2i.LEFT:KEY_LEFT, Vector2i.RIGHT:KEY_RIGHT}

var why := ""
var clicks := 0
var keys := 0

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 2 or args[0] != "--concourse-desktop-stage" or core.profile.read_only:
		printerr("Concourse desktop stage needs one stage name and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	await _settle()
	var ok := _fits(station)
	match args[1] if ok else "":
		"keyboard": ok = await _keyboard(station)
		"prepare": ok = _prepare(station)
		"pointer": ok = await _pointer(station)
		"tools": ok = await _tools(station)
		_: ok = false
	ok = ok and (_fits(station) or _fail("The window no longer fits: " + why))
	ok = ok and (_no_case(station) or _fail("The concourse left a case, ticket or platform record"))
	print("CONCOURSE_DESKTOP_USED:" + JSON.stringify({"clicks":clicks,"keys":keys}))
	if ok: print("CONCOURSE_DESKTOP_OK:" + args[1])
	else: printerr("Concourse desktop stage failed: ", args[1], " | ", why, " | ", station.title.text, " | ", station.status.text)
	quit(0 if ok else 1)

# Keyboard only, with walking shown step by step. The district picker leads to 12 Hypernet and
# its button to the concourse; the arrow keys walk to each sign and Enter reads it; the void and
# the shutter stop the walker; Escape, and Enter at the doorway, lead back.
func _keyboard(station: Node) -> bool:
	if station.profile.state.reduce_motion: return _fail("This stage needs motion on")
	var hall: Control = station.concourse_view
	if not _district_by_keys(station, 11) or station.selected != "hypernet" or station.title.text != HUB:
		return _fail("The district picker did not reach 12 Hypernet by keyboard")
	if hall.visible or not await _enter_by_keys(station): return false
	var entry: Vector2i = hall.cell(hall.data.entry)
	if _lines(station).size() != 1 or _lines(station)[0] != Concourse.HELP: return _fail("A sign was read before any was reached")
	if not await _walk(station, hall.stand("directory")): return _fail("The arrow keys did not reach the directory")
	_enter(station)
	if not _reads_directory(station) or not hall.has_focus(): return _fail("Enter at the directory did not list districts 01 to 12")
	if not await _walk(station, hall.stand("sign")): return _fail("The arrow keys did not reach the maintenance sign")
	_enter(station)
	if not _reads_sign(station) or not hall.has_focus(): return _fail("Enter at the maintenance sign did not show its words")
	var overlook := Concourse.box(hall.data.zones[2].rect)
	var edge := Vector2i(overlook.end.x - 2, overlook.end.y - 1)
	if not await _walk(station, edge): return _fail("The arrow keys did not reach the platform edge")
	_key(station, KEY_DOWN)
	await create_timer(0.3).timeout
	if hall.tile != edge or hall.focus != edge: return _fail("The walker stepped into the railway void")
	var far := Vector2i(overlook.position.x, overlook.position.y + 3)
	if not await _walk(station, far): return _fail("The arrow keys did not reach the far end")
	_key(station, KEY_LEFT)
	await create_timer(0.3).timeout
	if hall.tile != far: return _fail("The walker passed the closed shutter")
	_enter(station)
	if not _reads_sign(station) or not hall.visible: return _fail("Enter away from a sign changed what is shown")
	_key(station, KEY_ESCAPE)
	await _settle()
	if not _at_hub(station) or not _focus_is(station, Concourse.ENTRY): return _fail("Escape did not lead back to 12 Hypernet with its button focused")
	_enter(station)
	await _settle()
	if not hall.visible or not hall.has_focus() or hall.tile != entry: return _fail("Reopening did not start at the entry")
	if not await _walk(station, hall.stand("sign")) or not await _walk(station, hall.stand("return")): return _fail("The walk back to the doorway failed")
	_enter(station)
	await _settle()
	return _at_hub(station) or _fail("Enter at the doorway did not lead back to 12 Hypernet")

# Save one comfort setting, so that the next stages run on a profile that exists on disk.
func _prepare(station: Node) -> bool:
	if station.profile.state.reduce_motion: return _fail("The profile already reduces motion")
	station._write("reduce_motion", "", true, "Motion preference saved.")
	return station.profile.state.reduce_motion or _fail("The comfort setting was not saved")

# Pointer only, with reduced motion. A click on the colony map selects 12 Hypernet and a click on
# its button opens the concourse. A click on each sign walks there and reads it, a click on a
# tile walks there, a click on the void moves nothing, and the doorway's sign, the side panel's
# buttons and the top bar each lead back.
func _pointer(station: Node) -> bool:
	if not station.profile.state.reduce_motion: return _fail("This stage needs the prepared profile")
	var hall: Control = station.concourse_view
	if not await _enter_by_pointer(station): return false
	if not hall.reduce_motion: return _fail("The concourse ignores reduced motion")
	var entry: Vector2i = hall.cell(hall.data.entry)
	for id: String in ["directory", "sign"]:
		if not await _tag(station, id): return false
		if hall.tile != hall.stand(id): return _fail("A click on the %s sign did not walk there" % id)
		if not (_reads_directory(station) if id == "directory" else _reads_sign(station)): return _fail("A click on the %s sign did not read it" % id)
	var overlook := Concourse.box(hall.data.zones[2].rect)
	var spot := Vector2i(overlook.position.x + 8, overlook.position.y + 3)
	if not await _click(station, hall, hall.global_position + hall.point(Vector2(spot))): return false
	if hall.tile != spot: return _fail("A click on an overlook tile did not walk there")
	var deep := Concourse.box(hall.data.void).position + Vector2i(8, 1)
	if hall.open(deep): return _fail("The void is open")
	if not await _click(station, hall, hall.global_position + hall.point(Vector2(deep))): return false
	if hall.tile != spot or hall.focus != spot: return _fail("A click on the railway void moved the walker")
	if not await _tag(station, "return") or not _at_hub(station): return _fail("The doorway's sign did not lead back: " + why)
	if not await _enter_by_pointer(station) or hall.tile != entry: return _fail("Reopening did not start at the entry: " + why)
	if not await _press(station, "Read the maintenance sign") or not _reads_sign(station) or hall.tile != hall.stand("sign"):
		return _fail("The side panel's sign button failed: " + why)
	if not await _press(station, "Read the directory") or not _reads_directory(station) or hall.tile != hall.stand("directory"):
		return _fail("The side panel's directory button failed: " + why)
	if not await _press(station, "Back to Hypernet Hub") or not _at_hub(station): return _fail("The side panel's back button failed: " + why)
	if not await _enter_by_pointer(station): return false
	var bar: Button = station.floor_button
	if bar.text != "Colony map" or not await _click(station, bar, bar.get_global_rect().get_center()): return _fail("The top bar does not offer the colony map: " + why)
	return _at_hub(station) or _fail("The top bar's button did not lead back to the colony map")

# With the concourse open: F6 opens the World Directory and a shared tool opens from it, while
# the concourse stays in view; its own keys still work afterwards; and choosing another district
# in the picker closes it and shows the colony map.
func _tools(station: Node) -> bool:
	var hall: Control = station.concourse_view
	if not _district_by_keys(station, 11) or not await _enter_by_keys(station): return false
	_key(station, KEY_F6)
	await _settle()
	if station.title.text != WORLDS or not hall.visible: return _fail("F6 did not open the World Directory over the concourse")
	if not _tab_to(station, "Shared Archive"): return _fail("No shared tool in the World Directory")
	_enter(station)
	await _settle()
	if _lines(station).is_empty() or _lines(station)[0] != "Archive · stored in this Godot profile": return _fail("The shared Archive did not open")
	if not await _click(station, hall, hall.global_position + hall.tags["sign"].get_center()): return false
	if not _reads_sign(station) or station.title.text != NAME: return _fail("The concourse did not answer after a shared tool")
	if not _district_by_keys(station, -8): return _fail("The district picker did not answer")
	if station.selected == "hypernet" or hall.visible or not station.map.visible or station.floor_button.text != "Local floor":
		return _fail("Choosing another district did not close the concourse")
	return true

func _at_hub(station: Node) -> bool:
	return station.selected == "hypernet" and station.title.text == HUB and station.map.visible \
		and not station.concourse_view.visible and not station.floor_view.visible and station.floor_button.text == "Local floor"

# The Godot edition keeps no case: nothing named for one may appear in its profile.
func _no_case(station: Node) -> bool:
	var saved := JSON.stringify(station.profile.state).to_lower()
	for word: String in ["platform", "ticket", "casebook", "concourse"]:
		if word in saved: return false
	return true

func _reads_directory(station: Node) -> bool:
	var lines := _lines(station)
	if lines.size() != 4 or lines[0] != DIRECTORY or station.title.text != NAME: return false
	var rows: PackedStringArray = lines[1].split("\n")
	if rows.size() != 12 or "13" in lines[1]: return false
	for i: int in 12:
		var d: Dictionary = station.atlas.data.districts[i]
		if rows[i] != "%s  %s" % [d.n, d.name]: return false
	return true

func _reads_sign(station: Node) -> bool:
	var lines := _lines(station)
	return lines.size() == 4 and lines[0] == "Maintenance sign" and lines[1] == SIGN and station.title.text == NAME

# The lines of text in the side panel, in order.
func _lines(station: Node) -> Array[String]:
	var found: Array[String] = []
	for control: Node in station.features.get_children():
		if control is Label: found.append(control.text)
	return found

# Tab to the district picker, open it with Enter, move by a number of rows and choose with Enter.
func _district_by_keys(station: Node, rows: int) -> bool:
	for step in 80:
		if station.get_viewport().gui_get_focus_owner() == station.directory: break
		_key(station, KEY_TAB)
	if station.get_viewport().gui_get_focus_owner() != station.directory: return false
	_enter(station)
	if not station.directory.get_popup().visible: return false
	for step in absi(rows):
		_key(station, KEY_DOWN if rows > 0 else KEY_UP)
		_key(station, KEY_DOWN if rows > 0 else KEY_UP, false)
	_enter(station)
	return not station.directory.get_popup().visible

func _enter_by_keys(station: Node) -> bool:
	var hall: Control = station.concourse_view
	if not _tab_to(station, Concourse.ENTRY): return _fail("Tab did not reach the concourse's button")
	_enter(station)
	await _settle()
	if not hall.visible or not hall.has_focus() or station.map.visible or station.floor_view.visible or station.title.text != NAME:
		return _fail("Enter on the concourse's button did not open it")
	if hall.tile != hall.cell(hall.data.entry) or hall.tags.size() != 3 or station.info.text != Concourse.NOTE:
		return _fail("The concourse did not open at its entry with three signs")
	return true

func _enter_by_pointer(station: Node) -> bool:
	var hall: Control = station.concourse_view
	if station.selected != "hypernet":
		var hub: Dictionary = station.atlas.districts["hypernet"]
		if not await _click(station, station.map, station.map.global_position + station.map.point(hub.at)): return false
	if station.selected != "hypernet" or station.title.text != HUB: return _fail("A click on the map did not select 12 Hypernet")
	if not await _press(station, Concourse.ENTRY): return false
	if not hall.visible or station.map.visible or station.title.text != NAME or hall.tags.size() != 3: return _fail("A click on the concourse's button did not open it")
	return true

# Click the middle of one of the concourse's signs.
func _tag(station: Node, id: String) -> bool:
	var hall: Control = station.concourse_view
	if not hall.visible or not hall.tags.has(id): return _fail("No %s sign is drawn" % id)
	var box: Rect2 = hall.tags[id]
	if not Rect2(Vector2.ZERO, hall.size).encloses(box): return _fail("The %s sign is drawn off the panel: %s in %s" % [id, box, hall.size])
	return await _click(station, hall, hall.global_position + box.get_center())

# Walk to a tile with the arrow keys, one key for each step, and wait until the walker is there.
func _walk(station: Node, goal: Vector2i) -> bool:
	var hall: Control = station.concourse_view
	if not hall.visible or not hall.has_focus(): return false
	var origin: Vector2i = hall.tile
	hall.tile = hall.focus
	var steps: Array[Vector2i] = hall.path(goal)
	hall.tile = origin
	var at: Vector2i = hall.focus
	for step: Vector2i in steps:
		_key(station, ARROWS[step - at])
		at = step
	if hall.focus != goal: return false
	for wait in 100:
		if hall.tile == goal: return true
		await create_timer(0.1).timeout
	return false

func _tab_to(station: Node, caption: String) -> bool:
	for step in 80:
		if _focus_is(station, caption): return true
		_key(station, KEY_TAB)
	return false

func _focus_is(station: Node, caption: String) -> bool:
	var focused := station.get_viewport().gui_get_focus_owner()
	return focused is Button and not (focused is OptionButton) and focused.text == caption

func _key(station: Node, code: Key, down: bool = true) -> void:
	var event := InputEventKey.new()
	event.keycode = code
	event.pressed = down
	station.get_viewport().push_input(event)
	if down: keys += 1

func _enter(station: Node) -> void:
	_key(station, KEY_ENTER)
	_key(station, KEY_ENTER, false)

# Find a button by its caption in the side panel, turn the wheel over the panel until the whole
# button is inside it, and click the button's middle.
func _press(station: Node, caption: String) -> bool:
	var button: Button = null
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and control.visible and control.text == caption: button = control
	if button == null: return _fail("No button '%s' in the side panel" % caption)
	var scroll: ScrollContainer = station.features.get_parent()
	for turn in 200:
		var frame := scroll.get_global_rect()
		var box := button.get_global_rect()
		if box.position.y >= frame.position.y and box.end.y <= frame.end.y:
			return await _click(station, button, box.get_center())
		var wheel: MouseButton = MOUSE_BUTTON_WHEEL_DOWN if box.end.y > frame.end.y else MOUSE_BUTTON_WHEEL_UP
		var before := scroll.scroll_vertical
		_point(station, frame.get_center())
		_button(station, frame.get_center(), wheel, true)
		_button(station, frame.get_center(), wheel, false)
		await _settle()
		if scroll.scroll_vertical == before: return _fail("The wheel did not scroll towards '%s'" % caption)
	return _fail("The wheel never brought '%s' into the side panel" % caption)

# Move the pointer to a spot the window shows and press and release the left button there, only
# when the window reports the control meant under the pointer.
func _click(station: Node, target: Control, at: Vector2) -> bool:
	if not target.is_visible_in_tree() or not target.get_global_rect().has_point(at):
		return _fail("%s is not shown at %s" % [target.get_class(), at])
	var shown: Rect2 = station.get_viewport().get_visible_rect()
	if not shown.has_point(at): return _fail("%s is laid out outside the window" % target.get_class())
	_point(station, at)
	var under: Control = station.get_viewport().gui_get_hovered_control()
	if under == null:
		await process_frame
		_point(station, at + Vector2(1, 1))
		_point(station, at)
		under = station.get_viewport().gui_get_hovered_control()
	if under != target: return _fail("The pointer at %s was over %s, not %s" % [at, under, target.get_class()])
	clicks += 1
	_button(station, at, MOUSE_BUTTON_LEFT, true)
	_button(station, at, MOUSE_BUTTON_LEFT, false)
	await _settle()
	return true

# The top bar, the side panel and the status line are each laid out inside what the window shows.
func _fits(station: Node) -> bool:
	var shown: Rect2 = station.get_viewport().get_visible_rect()
	var parts := {"top bar":station.time_label.get_parent(), "side panel":station.features.get_parent(), "status line":station.status}
	for part: String in parts:
		if not shown.encloses(parts[part].get_global_rect()): return _fail("The %s is outside the window" % part)
	return true

func _point(station: Node, at: Vector2) -> void:
	var motion := InputEventMouseMotion.new()
	motion.position = at
	motion.global_position = at
	station.get_viewport().push_input(motion, true)

func _button(station: Node, at: Vector2, index: MouseButton, down: bool) -> void:
	var event := InputEventMouseButton.new()
	event.button_index = index
	event.pressed = down
	event.position = at
	event.global_position = at
	station.get_viewport().push_input(event, true)

func _settle() -> void:
	await process_frame
	await process_frame

func _fail(reason: String) -> bool:
	if why.is_empty() or not reason.ends_with(why): why = reason
	return false
