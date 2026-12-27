extends SceneTree
## One stage per engine process, all against the same disposable profile that never rides
## further than the train. Every stage loads the real desktop scene and uses the pointer only:
## mouse motion, the left button and the wheel, sent as mouse events to the window at the middle
## of the button, sign or tile that a person would aim at. The engine finds the control under
## the pointer itself, so a control that is covered or off the panel is not reached. A click is
## made only where the window shows the control and reports it under the pointer, and each stage
## checks first and last that the top bar, the side panel and the status line fit the window.

const Station = preload("res://Main.tscn")
const DIRECTORY := "Multiverse World Directory"
const TOOLS := {"Shared Command Mode":"Command Mode local scripted recipes",
	"Shared Crew Quarters":"Crew Quarters · optional model chat",
	"Shared Archive":"Archive · stored in this Godot profile"}
const DOOR := "SOMNIA field journal"
const DOOR_TITLE := "SOMNIA · Field Station"
const BACK := "Back to World Directory"

var why := ""
var turns := 0
var clicks := 0
var hovered := 0
var asked_twice := 0

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 2 or args[0] != "--mall-pointer-desktop-stage" or core.profile.read_only:
		printerr("Mall pointer desktop stage needs one stage name and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	await _settle()
	var ok := _fits(station)
	match args[1] if ok else "":
		"prepare": ok = await _prepare(station)
		"walk": ok = await _walk(station)
		"tools": ok = await _tools(station)
		"board": ok = await _board(station)
		"reduce": ok = await _reduce(station)
		"quiet-board": ok = await _quiet_board(station)
		"effects": ok = await _effects(station)
		"effects-kept": ok = _effects_kept(station)
		"reading": ok = await _reading(station)
		"reading-kept": ok = await _reading_kept(station)
		_: ok = false
	ok = ok and _fits(station)
	print("MALL_POINTER_DESKTOP_AIM:" + JSON.stringify({"clicks":clicks,"hovered":hovered,"asked_twice":asked_twice}))
	if ok: print("MALL_POINTER_DESKTOP_OK:" + args[1])
	else: printerr("Mall pointer desktop stage failed: ", args[1], " | ", why, " | ", station.title.text, " | ", station.status.text)
	quit(0 if ok else 1)

# A new profile at the mall. Click the top bar's floor button, click the Atrium's sign on the
# floor and choose a fixed light in the comfort settings.
func _prepare(station: Node) -> bool:
	if not _never_travelled(station): return _fail("The profile has travelled")
	if not await _floor(station) or not await _sign(station,"atrium"): return false
	if _opened(station) != "Lighting": return _fail("The Atrium's sign opened '%s'" % _opened(station))
	if not await _press(station,"Dusk"): return false
	return station.status.text == "Lighting: Dusk" or _fail("Clicking Dusk did not choose it")

# After a restart: a click beside the tiles moves nothing, a click on a tile walks there, and a
# click on each room's sign walks to the room and opens it. Then the floor button leads back to
# the colony map, where a click on a district selects it. What was seen is reported for the caller.
func _walk(station: Node) -> bool:
	if not _never_travelled(station): return _fail("The profile has travelled")
	if not await _floor(station): return false
	var ground: Control = station.floor_view
	var start: Vector2i = ground.tile
	var wall := _spot(ground,false)
	var free := _spot(ground,true)
	if wall.is_empty() or free.is_empty(): return _fail("No free spot on the floor to click: %s %s" % [wall,free])
	if not await _click(station,ground,ground.global_position + ground.point(Vector2(wall[0]))): return false
	await create_timer(0.4).timeout
	var stopped: bool = ground.tile == start and ground.focus == start
	if not await _click(station,ground,ground.global_position + ground.point(Vector2(free[0]))): return false
	var walked: bool = ground.focus == free[0] and await _arrived(ground,free[0])
	var rooms := {}
	var titles := {}
	for id: String in ["atrium","outbox","residence","passage","arcade","archive","shop","garden","transit"]:
		if not await _sign(station,id): return false
		rooms[id] = _opened(station)
		titles[id] = station.title.text
	var button: Button = station.floor_button
	if not await _click(station,button,button.get_global_rect().get_center()): return false
	var mapped: bool = not ground.visible and station.map.visible and button.text == "Local floor"
	var chosen := false
	for district: Dictionary in station.atlas.data.districts:
		if mapped and district.id != station.selected:
			if not await _click(station,station.map,station.map.global_position + station.map.point(district.at)): return false
			var expected_title := "Nexus station" if district.id == "nexus" else str(district.n) + "  " + str(district.name)
			chosen = station.selected == district.id and station.title.text == expected_title
			break
	print("MALL_POINTER_DESKTOP_SEEN:" + JSON.stringify({"stopped":stopped,"walked":walked,"rooms":rooms,"titles":titles,"mapped":mapped,"chosen":chosen}))
	return true

# After a restart: the top bar's World Directory button, then each shared tool and one world's
# own room, each found in the side panel, brought into view with the wheel where it is below the
# panel's edge, and clicked. The room's own button leads back to the directory.
func _tools(station: Node) -> bool:
	if not _never_travelled(station): return _fail("The profile has travelled")
	var reached := []
	for shared: String in TOOLS:
		if not await _directory(station) or not await _press(station,shared): return false
		if _opened(station) == TOOLS[shared]: reached.append(shared)
	if not await _directory(station): return false
	if not await _press(station,DOOR): return false
	var door: bool = station.title.text == DOOR_TITLE
	if not await _press(station,BACK): return false
	print("MALL_POINTER_DESKTOP_SEEN:" + JSON.stringify({"reached":reached,"door":door,"back":_in_directory(station),"turns":turns}))
	return _never_travelled(station) or _fail("Opening the tools moved the traveler")

# After a restart: a click on the train in the World Directory boards it. Aboard, the floor
# button is switched off and a click on it opens nothing, and the directory still opens.
func _board(station: Node) -> bool:
	if not _never_travelled(station): return _fail("The profile has travelled")
	if not await _directory(station) or not await _press(station,"Board to " + _name(station,"eternal-transit")): return false
	var you: Dictionary = station.multiverse.visitor("you")
	if station.status.text != "Journey saved." or you.ride.get("to") != "eternal-transit": return _fail("Clicking the train did not board it")
	var button: Button = station.floor_button
	for wait in 50:
		if button.disabled: break
		await create_timer(0.1).timeout
	if not button.disabled: return _fail("Aboard, the floor button stayed switched on")
	var window: Control = station.world_window
	var frame: int = window.second
	for wait in 30:
		if window.second != frame: break
		await create_timer(0.1).timeout
	if window.second == frame: return _fail("With full motion, the train scenery did not move")
	if not await _click(station,button,button.get_global_rect().get_center()): return false
	if station.floor_view.visible: return _fail("Aboard, a click on the floor button opened the floor")
	if not await _directory(station): return false
	return _find(station.features,"Review cancellation") != null or _fail("Aboard, the directory did not offer to review the cancellation")

# From the Atrium, the same visible control can enable, undo and save the preference again.
func _reduce(station: Node) -> bool:
	if not _never_travelled(station) or not await _floor(station) or not await _sign(station,"atrium"): return false
	if not await _press(station,"Reduce motion: Off"): return false
	if not await _press(station,"Reduce motion: On"): return false
	if not await _press(station,"Reduce motion: Off"): return false
	return _find(station.features,"Reduce motion: On") != null or _fail("The motion setting did not stay on")

# Reopen, walk to a reachable tile without stepping, then board a real timed trip. The
# countdown still ticks and the station scenery stays still while the ticket is active.
func _quiet_board(station: Node) -> bool:
	if not _never_travelled(station) or not await _floor(station): return false
	var ground: Control = station.floor_view
	var spot := _spot(ground,true)
	if spot.is_empty(): return _fail("No reachable tile under the pointer")
	var goal: Vector2i = spot[0]
	if not await _click(station,ground,ground.global_position + ground.point(Vector2(goal))): return false
	if ground.tile != goal: return _fail("A reduced-motion walk was still stepping through intermediate tiles")
	if not await _directory(station) or not await _press(station,"Board to " + _name(station,"eternal-transit")): return false
	var clock: Label = station.world_clock
	var initial := clock.text
	if not initial.begins_with("On train"): return _fail("Reduced motion did not start a timed journey")
	for wait in 30:
		await create_timer(0.1).timeout
		if not is_instance_valid(clock): return _fail("The journey ended before the countdown was seen")
		if station.world_window.visible and station.world_window.moving:
			if station.world_window.second != 0: return _fail("Reduced-motion train scenery still advanced")
			if clock.text != initial: return true
	return _fail("The train countdown did not tick")

# Apply all three presets in the visible Atrium. Confirm that changing the size twice uses
# the original font size, that the clock remains unchanged and that the setting is reversible.
func _effects(station: Node) -> bool:
	if not await _floor(station) or not await _sign(station,"atrium"): return false
	for enabled: bool in [true,false,true]:
		if not await _press(station,"Effects: Full" if enabled else "Effects: Low"): return false
		if station.map.low_effects != enabled or station.world_window.low_effects != enabled:
			return _fail("Effects setting did not reach both views")
	return _never_travelled(station) and not station.floor_view.reduce_motion

func _effects_kept(station: Node) -> bool:
	return station.map.low_effects and station.world_window.low_effects and not station.floor_view.reduce_motion and _never_travelled(station)

func _reading(station: Node) -> bool:
	if not _never_travelled(station) or not await _floor(station) or not await _sign(station,"atrium"): return false
	for pair: Array in [["150",33,23],["125",28,19],["100",22,15],["150",33,23]]:
		if not await _press(station,"Set reading size to " + pair[0] + "%"): return false
		if station.title.get_theme_font_size("font_size") != pair[1] or station.info.get_theme_font_size("font_size") != pair[2]:
			return _fail("The tool heading and body did not scale to " + pair[0])
		var caption := "Current reading size: " + str(pair[0]) + "%"
		var visible_size := false
		for child: Node in station.features.get_children():
			if child is Label and child.text == caption and child.get_theme_font_size("font_size") == pair[2]: visible_size = true
		if not visible_size: return _fail("The size label did not update in place")
		if station.time_label.get_theme_font_size("font_size") != 18 or not _fits(station): return false
	return true

func _reading_kept(station: Node) -> bool:
	if station.title.get_theme_font_size("font_size") != 33: return _fail("The saved size was not applied on startup")
	if not await _directory(station) or not await _press(station,DOOR): return false
	if station.title.text != DOOR_TITLE or station.info.get_theme_font_size("font_size") != 23: return _fail("The large-text panel did not open SOMNIA")
	if not await _press(station,BACK) or not _in_directory(station): return false
	return _never_travelled(station) or _fail("Reading settings or opening a room changed travel")

func _never_travelled(station: Node) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	return you.world == "mall" and you.ride.is_empty() and station.multiverse.ledger.log.is_empty()

# Click the top bar's floor button and see the floor with every room's sign drawn.
func _floor(station: Node) -> bool:
	var button: Button = station.floor_button
	var ground: Control = station.floor_view
	if ground.visible: return _fail("The floor was already open")
	if not await _click(station,button,button.get_global_rect().get_center()): return false
	if not ground.visible or button.text != "Colony map": return _fail("Clicking the floor button did not open the floor")
	if ground.labels.size() != station.atlas.data.rooms.size(): return _fail("The floor drew %d room signs" % ground.labels.size())
	return true

# Click the top bar's World Directory button.
func _directory(station: Node) -> bool:
	var button: Button = station.world_button
	if not await _click(station,button,button.get_global_rect().get_center()): return false
	return _in_directory(station) or _fail("Clicking World Directory did not open it")

# Click the middle of a room's sign on the floor and wait until the walker stands in the room.
func _sign(station: Node, room: String) -> bool:
	var ground: Control = station.floor_view
	if not ground.visible: return _fail("The floor is not open for the sign of %s" % room)
	var box: Rect2 = ground.labels[room]
	if not Rect2(Vector2.ZERO,ground.size).has_point(box.get_center()): return _fail("The sign for %s is off the floor: %s in %s" % [room,box,ground.size])
	if not await _click(station,ground,ground.global_position + box.get_center()): return false
	var goal := _at(station,room)
	if ground.focus != goal or not await _arrived(ground,goal): return _fail("The walker did not reach %s" % room)
	return true

func _arrived(ground: Control, goal: Vector2i) -> bool:
	for wait in 100:
		if ground.tile == goal: return true
		await create_timer(0.1).timeout
	return false

# A tile whose middle is on the floor panel and under no sign: one the walker can reach in two
# steps or more, or one that cannot be stood on.
func _spot(ground: Control, standable: bool) -> Array:
	for y in range(-2,14):
		for x in range(-2,14):
			var q := Vector2i(x,y)
			var p: Vector2 = ground.point(Vector2(q))
			if ground.open(q) != standable or not Rect2(Vector2.ZERO,ground.size).has_point(p): continue
			if standable and ground.path(q).size() < 2: continue
			var covered := false
			for key: String in ground.labels:
				if ground.labels[key].grow(2).has_point(p): covered = true
			if not covered: return [q]
	return []

# Find a button by its caption in the side panel, turn the wheel over the panel until the whole
# button is inside it, and click the button's middle.
func _press(station: Node, caption: String) -> bool:
	var button := _find(station.features,caption)
	if button == null: return _fail("No button '%s' in the side panel" % caption)
	var scroll: ScrollContainer = station.features.get_parent()
	for turn in 200:
		var frame := scroll.get_global_rect()
		var box := button.get_global_rect()
		if box.position.y >= frame.position.y and box.end.y <= frame.end.y:
			return await _click(station,button,box.get_center())
		var wheel: MouseButton = MOUSE_BUTTON_WHEEL_DOWN if box.end.y > frame.end.y else MOUSE_BUTTON_WHEEL_UP
		var before := scroll.scroll_vertical
		_point(station,frame.get_center())
		_button(station,frame.get_center(),wheel,true)
		_button(station,frame.get_center(),wheel,false)
		turns += 1
		await _settle()
		if scroll.scroll_vertical == before: return _fail("The wheel over the side panel did not scroll towards '%s' from %d: button %s, panel %s" % [caption,before,box,frame])
	return _fail("The wheel never brought '%s' into the side panel" % caption)

func _find(container: Node, caption: String) -> Button:
	for control: Node in container.get_children():
		if control is Button and not (control is OptionButton) and not (control is CheckButton) and control.visible and control.text == caption: return control
	return null

# Move the pointer to a spot the window shows and press and release the left button there. The
# engine finds the control at that spot itself, and the window has to report the control meant
# under the pointer before the button goes down.
func _click(station: Node, target: Control, at: Vector2) -> bool:
	if not target.is_visible_in_tree() or not target.get_global_rect().has_point(at):
		return _fail("%s is not shown at %s" % [_describe(target),at])
	var shown: Rect2 = station.get_viewport().get_visible_rect()
	if not shown.has_point(at): return _fail("%s is laid out outside the window, which shows %s" % [_describe(target),shown])
	clicks += 1
	_point(station,at)
	var under: Control = station.get_viewport().gui_get_hovered_control()
	if under == null:
		# Nothing reported: wait a frame, move the pointer off the spot and back, and ask again.
		await process_frame
		_point(station,at + Vector2(1,1))
		_point(station,at)
		under = station.get_viewport().gui_get_hovered_control()
		if under == target: asked_twice += 1
	if under != target:
		return _fail("The pointer at %s was over %s, not %s, in a window of %s" % [at,_describe(under),_describe(target),shown.size])
	hovered += 1
	_button(station,at,MOUSE_BUTTON_LEFT,true)
	_button(station,at,MOUSE_BUTTON_LEFT,false)
	await _settle()
	return true

# The top bar, the side panel and the status line are each laid out inside what the window
# shows, and the clock in the top bar is drawn along one line, not down a column.
func _fits(station: Node) -> bool:
	var shown: Rect2 = station.get_viewport().get_visible_rect()
	var clock: Control = station.time_label
	var bar := clock.get_parent() as Control
	var parts := {"top bar":bar,"side panel":station.features.get_parent(),"status line":station.status}
	for part: String in parts:
		var box: Rect2 = parts[part].get_global_rect()
		if not shown.encloses(box):
			return _fail("The %s is laid out at %s, outside the window, which shows %s; the top bar is %d tall and its clock is at %s" % [part,box,shown,int(bar.size.y),clock.get_global_rect()])
	if clock.size.x <= clock.size.y: return _fail("The clock in the top bar is drawn down a column: %s" % clock.get_global_rect())
	return true

func _point(station: Node, at: Vector2) -> void:
	var motion := InputEventMouseMotion.new()
	motion.position = at
	motion.global_position = at
	station.get_viewport().push_input(motion,true)

func _button(station: Node, at: Vector2, index: MouseButton, down: bool) -> void:
	var event := InputEventMouseButton.new()
	event.button_index = index
	event.pressed = down
	event.position = at
	event.global_position = at
	station.get_viewport().push_input(event,true)

func _describe(control: Control) -> String:
	if control == null: return "nothing"
	var words: Variant = control.get("text")
	return "%s '%s' at %s" % [control.get_class(),"" if words == null else str(words),control.get_global_rect()]

func _settle() -> void:
	await process_frame
	await process_frame

func _fail(reason: String) -> bool:
	why = reason
	return false

func _at(station: Node, room: String) -> Vector2i:
	var spot: Array = station.atlas.data.rooms[room].at
	return Vector2i(int(spot[0]),int(spot[1]))

func _name(station: Node, world: String) -> String:
	return str(station.world_registry.world(world).get("name",""))

# The World Directory is open: its title is shown and its first control is the traveler picker.
func _in_directory(station: Node) -> bool:
	return station.title.text == DIRECTORY and station.features.get_child_count() > 0 and station.features.get_child(0) is OptionButton

# What the side panel shows: the World Directory, or the first line of the open screen.
func _opened(station: Node) -> String:
	if _in_directory(station): return DIRECTORY
	for control: Node in station.features.get_children():
		if control is Label: return control.text
	return ""
