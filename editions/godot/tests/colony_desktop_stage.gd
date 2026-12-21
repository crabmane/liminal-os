extends SceneTree
## One stage per engine process, all against the same disposable profile that never travels.
## Every stage loads the real desktop scene and moves with the keyboard: F6, Tab, Shift+Tab,
## Enter and the arrow keys, sent as key events to the window. The colony's clock is set by
## the stage, so the ticks owed are known. A job is chosen on the picker's own control and a
## district on the directory's own control: neither has a keyboard route here.

const Station = preload("res://Main.tscn")
const DIRECTORY := "Multiverse World Directory"
const FLOOR := "Local floor"
const HEADING := "Colony simulation · a game, not real work"
const START := "Start the colony clock"
const RUN := "Run the owed ticks"
const IDLE := "No ticks are owed. One is owed every 30 seconds, and at most 120 are caught up after an absence."
const BACK := "Back to district"
const T0 := 1800000000.0
const ARROWS := {Vector2i.UP:KEY_UP, Vector2i.DOWN:KEY_DOWN, Vector2i.LEFT:KEY_LEFT, Vector2i.RIGHT:KEY_RIGHT}

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 2 or args[0] != "--colony-desktop-stage" or core.profile.read_only:
		printerr("Colony desktop stage needs one stage name and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		"start": ok = await _start(station)
		"job": ok = await _job(station)
		"owed": ok = _owed(station)
		"run": ok = await _ticks(station)
		"kept": ok = await _kept(station)
	if ok: print("COLONY_DESKTOP_OK:" + args[1])
	else: printerr("Colony desktop stage failed: ", args[1], " | ", station.title.text, " | ", station.status.text, " | ", _labels(station), " | ", _captions(station))
	quit(0 if ok else 1)

func _clock(station: Node, seconds: float) -> void:
	station.colony_panel.store.clock = func() -> float: return T0 + seconds

# A new profile at the mall. Walk to the Greenhouse and press Enter: the colony is shown as it
# would start, with one way to start its clock. Tab to it and press Enter.
func _start(station: Node) -> bool:
	_clock(station,0.0)
	if not await _greenhouse(station): return false
	if _captions(station) != [START,BACK] or _pickers(station).size() != 0: return false
	if not station.floor_view.has_focus() or not _tab_to(station,START): return false
	_enter(station)
	if station.status.text != "Colony clock started (simulation).": return false
	var landed := station.get_viewport().gui_get_focus_owner()
	if landed == null or landed.get_parent() != station.features: return false
	return _report(station) and _labels(station).has(IDLE) and _pickers(station).size() == 3

# After a restart, five seconds later: nothing is owed. June is given Hydroponics.
func _job(station: Node) -> bool:
	_clock(station,5.0)
	if not await _greenhouse(station) or not _labels(station).has(IDLE) or _button(station,RUN): return false
	var picker: OptionButton = _pickers(station)[0]
	if picker.get_item_text(picker.selected) != "Role default": return false
	for index in picker.item_count:
		if picker.get_item_text(index) == "Hydroponics": picker.select(index)
	if not _tab_to(station,"Save job for June"): return false
	_enter(station)
	return station.status.text == "June now works Hydroponics (simulation)." and _report(station)

# After a restart, twelve ticks and seven seconds later: the Botanical District's own button
# opens the same colony, which shows what is owed and runs nothing.
func _owed(station: Node) -> bool:
	_clock(station,367.0)
	var picker: OptionButton = station.directory
	for index in station.atlas.data.districts.size():
		if station.atlas.data.districts[index].id == "botanical":
			picker.select(index)
			picker.item_selected.emit(index)
	if station.selected != "botanical": return false
	picker.grab_focus()
	if not _tab_to(station,"Colony simulation"): return false
	_enter(station)
	if _opened(station) != HEADING or not _labels(station).has("12 ticks are owed since the last save.") or not _button(station,RUN): return false
	return _report(station)

# After a restart at the same time: from the floor, Tab to the owed ticks and press Enter.
func _ticks(station: Node) -> bool:
	_clock(station,367.0)
	if not await _greenhouse(station) or not _tab_to(station,RUN): return false
	_enter(station)
	if station.status.text != "Ran 12 ticks (simulation).": return false
	return _report(station) and _labels(station).has(IDLE) and not _button(station,RUN)

# After a restart, thirteen seconds later: the colony is shown as it was left.
func _kept(station: Node) -> bool:
	_clock(station,380.0)
	if not await _greenhouse(station) or not _labels(station).has(IDLE): return false
	var picker: OptionButton = _pickers(station)[0]
	return picker.get_item_text(picker.selected) == "Hydroponics" and _report(station)

# What the colony shows, for the caller.
func _report(station: Node) -> bool:
	var seen: Dictionary = station.colony_panel.store.view()
	print("COLONY_DESKTOP_SEEN:" + JSON.stringify({"view":seen,"labels":_labels(station),"captions":_captions(station)}))
	return seen.get("ok",false)

# Reach the floor by keyboard, walk to the Greenhouse with the arrow keys and press Enter.
func _greenhouse(station: Node) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	if you.world != "mall" or not you.ride.is_empty() or not _floor(station): return false
	if not await _walk(station,_at(station,"garden")): return false
	_enter(station)
	return station.title.text == "Greenhouse" and _opened(station) == HEADING and station.floor_view.has_focus()

# F6 opens the World Directory with the focus on its traveler picker; Shift+Tab reaches the
# top bar's floor button and Enter opens the floor.
func _floor(station: Node) -> bool:
	_key(station,KEY_F6)
	var landed := station.get_viewport().gui_get_focus_owner()
	if station.title.text != DIRECTORY or not landed is OptionButton or landed.get_parent() != station.features: return false
	if not _tab_to(station,FLOOR,true): return false
	_enter(station)
	var ground: Control = station.floor_view
	return ground.visible and ground.has_focus()

# Move the keyboard focus until it rests on the button with this caption.
func _tab_to(station: Node, caption: String, backwards: bool = false) -> bool:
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

# The first line of the open screen.
func _opened(station: Node) -> String:
	for control: Node in station.features.get_children():
		if control is Label: return control.text
	return ""

func _labels(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is Label: found.append(control.text)
	return found

func _pickers(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is OptionButton: found.append(control)
	return found

func _captions(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton): found.append(control.text)
	return found

func _button(station: Node, caption: String) -> bool:
	return caption in _captions(station)

func _key(station: Node, code: Key, shift: bool = false, down: bool = true) -> void:
	var event := InputEventKey.new()
	event.keycode = code
	event.shift_pressed = shift
	event.pressed = down
	station.get_viewport().push_input(event)

func _enter(station: Node) -> void:
	_key(station,KEY_ENTER)
	_key(station,KEY_ENTER,false,false)
