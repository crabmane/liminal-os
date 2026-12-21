extends SceneTree
## One stage per engine process, all against the same disposable profile that never rides
## further than the station. Every stage loads the real desktop scene and moves with the
## keyboard: F6, Tab, Shift+Tab, Enter and the arrow keys, sent as key events to the window.
## Where a screen needs text or a choice with no keyboard route here, its own controls are used.

const Station = preload("res://Main.tscn")
const DIRECTORY := "Multiverse World Directory"
const FLOOR := "Local floor"
const DOORS := {"SOMNIA field journal":"SOMNIA · Field Station","AFTERHOURS operations floor":"AFTERHOURS · Operations Floor",
	"DEAD SIGNAL local review terminal":"DEAD SIGNAL · Local Review","CROSSROADS story depot":"CROSSROADS · Story Depot",
	"ABYSSAL evidence archive":"ABYSSAL · Evidence Archive","POOLNET focus sanctuary":"POOLNET · Focus Sanctuary"}
const BACK := "Back to World Directory"
const SITE := "East Gardens"
const SEEN := "Seen from the mall: ROOM_MARKER_29."
const DESK := "Open ETERNAL TRANSIT carriage desk"
const DESK_TITLE := "ETERNAL TRANSIT · "
const KEPT := "Kept at the mall: DESK_MARKER_41."
const TOOLS := {"Shared Command Mode":["Crew chat · optional local model","Command Mode · local recipes (not AI)"],
	"Shared Crew Quarters":["Crew Permissions","Crew Quarters · optional model chat"],
	"Shared Archive":["Crew Memory","Archive · stored in this Godot profile"]}
const NOTE := "Hub note"
const BODY := "Left at the mall: HUB_MARKER_17."
const ARROWS := {Vector2i.UP:KEY_UP, Vector2i.DOWN:KEY_DOWN, Vector2i.LEFT:KEY_LEFT, Vector2i.RIGHT:KEY_RIGHT}

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 2 or args[0] != "--mall-hub-desktop-stage" or core.profile.read_only:
		printerr("Mall hub desktop stage needs one stage name and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		"prepare": ok = _prepare(station)
		"focus-kept": ok = _focus_kept(station)
		"walk": ok = await _walk_rooms(station)
		"tools": ok = _tools(station)
		"rooms": ok = _rooms(station)
		"journal": ok = _journal(station)
		"kept": ok = _kept(station)
		"desk": ok = _desk(station)
		"desk_kept": ok = _desk_kept(station)
		"aboard": ok = _aboard(station)
		"station": ok = _at_station(station)
	if ok: print("MALL_HUB_DESKTOP_OK:" + args[1])
	else: printerr("Mall hub desktop stage failed: ", args[1], " | ", station.title.text, " | ", station.status.text)
	quit(0 if ok else 1)

# A new profile at the mall. Reach the floor by keyboard; the walker stands in the Atrium,
# where Enter opens the comfort settings. Choose a fixed light there.
func _prepare(station: Node) -> bool:
	if not _never_travelled(station) or not _floor(station): return false
	var ground: Control = station.floor_view
	if ground.tile != _at(station,"atrium") or ground.focus != ground.tile: return false
	_enter(station)
	if _opened(station) != "Lighting" or not _press(station,"Dusk"): return false
	if station.status.text != "Lighting: Dusk": return false
	for label: String in ["Keyboard focus: Standard", "Keyboard focus: Strong", "Keyboard focus: Standard"]:
		if not _tab_to(station,label,false): return false
		_enter(station)
	return station.profile.state.strong_focus and _strong_outline(station.get_viewport().gui_get_focus_owner())

func _strong_outline(control: Control) -> bool:
	if control == null: return false
	var style := control.get_theme_stylebox("focus")
	return style is StyleBoxFlat and not style.draw_center and style.border_width_left == 3 and style.border_color == Color.WHITE and style.shadow_size == 2 and style.shadow_color == Color.BLACK

func _focus_kept(station: Node) -> bool:
	if not station.profile.state.strong_focus or not _directory(station): return false
	var picker: Control = station.get_viewport().gui_get_focus_owner()
	if not picker is OptionButton or not _strong_outline(picker): return false
	return _tool(station,"Shared Archive") and _opened(station) == TOOLS["Shared Archive"][1]

# After a restart: a wall stops the walker, Enter away from a room opens nothing, and every
# room on the floor is walked to with the arrow keys and opened with Enter. What each room
# opened is reported for the caller; Transit is walked to last because it may take the focus.
func _walk_rooms(station: Node) -> bool:
	if not _never_travelled(station) or not _floor(station): return false
	var ground: Control = station.floor_view
	var start: Vector2i = ground.tile
	_key(station,KEY_UP)
	var wall: bool = not ground.open(start + Vector2i.UP) and ground.focus == start and ground.tile == start
	var rooms := {}
	var titles := {}
	for id: String in ["atrium","outbox","residence","passage","arcade","archive","shop","garden"]:
		if not await _walk(station,_at(station,id)): return false
		_enter(station)
		rooms[id] = _opened(station)
		titles[id] = station.title.text
	var shown: Node = station.features.get_child(0)
	if not await _walk(station,_at(station,"garden") + Vector2i.UP): return false
	_enter(station)
	var nothing: bool = station.features.get_child(0) == shown and ground.has_focus()
	if not await _walk(station,_at(station,"transit")): return false
	_enter(station)
	rooms["transit"] = _opened(station)
	var landed := station.get_viewport().gui_get_focus_owner()
	var picker: bool = landed is OptionButton and landed.get_parent() == station.features
	var reached := []
	if rooms["transit"] == DIRECTORY:
		for shared: String in TOOLS:
			if _tool(station,shared): reached.append(shared)
			_key(station,KEY_F6)
	print("MALL_HUB_DESKTOP_SEEN:" + JSON.stringify({"wall":wall,"nothing":nothing,"rooms":rooms,"titles":titles,"picker":picker,"reached":reached}))
	return true

# After a restart, still never travelled: F6 opens the World Directory on the traveler picker.
# Every world's own room is offered at the mall. Tab and Enter open the three shared tools, and
# a note is saved in the shared Archive.
func _tools(station: Node) -> bool:
	if not _never_travelled(station) or not _directory(station): return false
	for shared: String in TOOLS:
		if not _tool(station,shared): return false
		if shared != "Shared Archive": _key(station,KEY_F6)
	_line(station).text = NOTE
	_text(station).text = BODY
	if not _press(station,"Save note") or station.status.text != "Saved note: " + NOTE: return false
	return _button(station,NOTE)

# After a restart, still never travelled: Tab and Enter open each world's own room from the
# World Directory at the mall, and each room's own button leads back to the directory.
func _rooms(station: Node) -> bool:
	if not _never_travelled(station) or not _directory(station): return false
	for door: String in DOORS:
		if not _tab_to(station,door,false): return false
		_enter(station)
		if station.title.text != DOORS[door] or not _press(station,BACK) or not _in_directory(station): return false
	return _never_travelled(station)

# After a restart, still never travelled: the SOMNIA field journal is opened at the mall and
# one observation is saved in it.
func _journal(station: Node) -> bool:
	if not _never_travelled(station) or not _site(station): return false
	var notes := _text(station)
	if notes == null or notes.text != "": return false
	notes.text = SEEN
	if not _press(station,"Save SOMNIA observation") or station.status.text != "Observation saved in SOMNIA.": return false
	return _never_travelled(station)

# After a restart, still never travelled: the observation is shown as saved.
func _kept(station: Node) -> bool:
	if not _never_travelled(station) or not _site(station): return false
	return _text(station) != null and _text(station).text == SEEN

# After a restart, still never travelled: Tab and Enter open the traveler's carriage desk from
# the World Directory at the mall, and one notebook line is saved in it.
func _desk(station: Node) -> bool:
	if not _never_travelled(station) or not _directory(station) or not _tab_to(station,DESK,false): return false
	_enter(station)
	var notebook := _text(station)
	if not station.title.text.begins_with(DESK_TITLE) or notebook == null or notebook.text != "": return false
	notebook.text = KEPT
	if not _press(station,"Save carriage desk") or station.status.text != "Carriage desk saved locally.": return false
	return _never_travelled(station)

# After a restart, still never travelled: the notebook line is shown as saved, and the desk's
# own button leads back to the directory.
func _desk_kept(station: Node) -> bool:
	if not _never_travelled(station) or not _directory(station) or not _press(station,DESK): return false
	if not station.title.text.begins_with(DESK_TITLE) or _text(station) == null or _text(station).text != KEPT: return false
	return _press(station,BACK) and _in_directory(station)

# From the World Directory, open the SOMNIA field journal and its first research site.
func _site(station: Node) -> bool:
	if not _directory(station) or not _press(station,DOORS.keys()[0]) or station.title.text != DOORS.values()[0]: return false
	return _press(station,SITE)

# After a restart: Tab from the traveler picker reaches the train, and Enter boards it. Aboard,
# the floor is closed, and the same three shared tools open with the note still in the Archive.
func _aboard(station: Node) -> bool:
	if not _never_travelled(station) or not _directory(station): return false
	_key(station,KEY_TAB)
	var train := station.get_viewport().gui_get_focus_owner()
	if not train is Button or train.text != "Board to " + _name(station,"eternal-transit"): return false
	_enter(station)
	var you: Dictionary = station.multiverse.visitor("you")
	if station.status.text != "Journey saved." or you.ride.get("to") != "eternal-transit": return false
	return _away(station,"Review cancellation")

# After the ride: arrived at the station, one stop from the mall. The floor is still closed,
# and the same three shared tools open with the note still in the Archive.
func _at_station(station: Node) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	if you.world != "eternal-transit" or not you.ride.is_empty(): return false
	return _away(station,"Board to " + _name(station,"mall"))

# Away from the mall the floor cannot be opened, the directory offers the given button, every
# world's own room and the carriage desk, and the shared tools open by keyboard with the saved
# note listed.
func _away(station: Node, offered: String) -> bool:
	if not station.floor_button.disabled or station.floor_view.visible: return false
	if not _directory(station) or not _button(station,offered): return false
	for shared: String in TOOLS:
		if not _tool(station,shared): return false
		if shared == "Shared Archive" and not _button(station,NOTE): return false
		_key(station,KEY_F6)
	return _in_directory(station)

func _never_travelled(station: Node) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	return you.world == "mall" and you.ride.is_empty() and station.multiverse.ledger.log.is_empty()

# F6 opens the World Directory with the focus on its traveler picker, every world's own room
# and the traveler's carriage desk.
func _directory(station: Node) -> bool:
	_key(station,KEY_F6)
	var landed := station.get_viewport().gui_get_focus_owner()
	if not _in_directory(station) or not landed is OptionButton or landed.get_parent() != station.features: return false
	for door: String in DOORS:
		if not _button(station,door): return false
	return _button(station,DESK)

# From the World Directory, Shift+Tab back to the top bar's floor button and press Enter.
func _floor(station: Node) -> bool:
	if not _directory(station) or not _tab_to(station,FLOOR,true): return false
	_enter(station)
	var ground: Control = station.floor_view
	return ground.visible and ground.has_focus() and station.floor_button.text == "Colony map"

# Tab to a shared tool in the World Directory and press Enter. The focus lands on the tool's
# first button, and the tool's heading is shown.
func _tool(station: Node, shared: String) -> bool:
	if not _in_directory(station) or not _tab_to(station,shared,false): return false
	_enter(station)
	var landed := station.get_viewport().gui_get_focus_owner()
	return landed is Button and landed.text == TOOLS[shared][0] and _opened(station) == TOOLS[shared][1]

# Move the keyboard focus until it rests on the button with this caption.
func _tab_to(station: Node, caption: String, backwards: bool) -> bool:
	for step in 80:
		var focused := station.get_viewport().gui_get_focus_owner()
		if focused is Button and not (focused is OptionButton) and focused.text == caption: return true
		_key(station,KEY_TAB,backwards)
	return false

# Walk to a tile with the arrow keys, one key for each step of a route over open tiles, and
# wait until the walker stands there.
func _walk(station: Node, goal: Vector2i) -> bool:
	var ground: Control = station.floor_view
	if not ground.visible or not ground.has_focus(): return false
	for delta: Vector2i in _route(ground,ground.focus,goal):
		_key(station,ARROWS[delta])
	if ground.focus != goal or not ground.has_focus(): return false
	for wait in 100:
		if ground.tile == goal: return true
		await create_timer(0.1).timeout
	return false

# The steps of a shortest route over the floor's open tiles.
func _route(ground: Control, origin: Vector2i, goal: Vector2i) -> Array:
	var queue := [origin]
	var previous := {origin:origin}
	while not queue.is_empty():
		var here: Vector2i = queue.pop_front()
		if here == goal:
			var steps := []
			while here != origin:
				var before: Vector2i = previous[here]
				steps.push_front(here - before)
				here = before
			return steps
		for delta: Vector2i in [Vector2i.LEFT,Vector2i.RIGHT,Vector2i.UP,Vector2i.DOWN]:
			var next: Vector2i = here + delta
			if ground.open(next) and not previous.has(next):
				previous[next] = here
				queue.append(next)
	return []

func _at(station: Node, room: String) -> Vector2i:
	var spot: Array = station.atlas.data.rooms[room].at
	return Vector2i(int(spot[0]),int(spot[1]))

# The World Directory is open: its title is shown and its first control is the traveler picker.
func _in_directory(station: Node) -> bool:
	return station.title.text == DIRECTORY and station.features.get_child_count() > 0 and station.features.get_child(0) is OptionButton

# What the side panel shows: the World Directory, or the first line of the open screen.
func _opened(station: Node) -> String:
	if _in_directory(station): return DIRECTORY
	for control: Node in station.features.get_children():
		if control is Label: return control.text
	return ""

func _key(station: Node, code: Key, shift: bool = false, down: bool = true) -> void:
	var event := InputEventKey.new()
	event.keycode = code
	event.shift_pressed = shift
	event.pressed = down
	station.get_viewport().push_input(event)

func _enter(station: Node) -> void:
	_key(station,KEY_ENTER)
	_key(station,KEY_ENTER,false,false)

func _captions(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not (control is CheckButton): found.append(control.text)
	return found

func _name(station: Node, world: String) -> String:
	return str(station.world_registry.world(world).get("name",""))

func _text(station: Node) -> TextEdit:
	for control: Node in station.features.get_children():
		if control is TextEdit: return control
	return null

func _line(station: Node) -> LineEdit:
	for control: Node in station.features.get_children():
		if control is LineEdit: return control
	return null

func _press(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not (control is CheckButton) and not control.disabled and control.text == caption:
			control.pressed.emit()
			return true
	return false

func _button(station: Node, caption: String) -> bool:
	return caption in _captions(station)
