extends SceneTree
## One stage per engine process, all against the same disposable profile that never travels.
## Every stage loads the real desktop scene and moves with the keyboard: F6, Tab, Shift+Tab,
## Enter and the arrow keys, sent as key events to the window. A furnishing is chosen on the
## picker's own control and a district on the directory's own control: neither has a keyboard
## route here. Each step prints what the screen shows, for the caller to hold against its own
## model of the wings.

const Station = preload("res://Main.tscn")
const DIRECTORY := "Multiverse World Directory"
const FLOOR := "Local floor"
const HEADING := "Generated wings · the open station past the gate"
const SAVE := "Save wing nook"
const RETURN := "Return to the Atrium"
const BACK := "Back to district"
const NO_NOOK := "The passage hub keeps no nook."
const HUB := ["Walk north","Walk east","Walk south",BACK]
const WING := [SAVE,"Walk north","Walk east","Walk south","Walk west",RETURN,BACK]
const ARROWS := {Vector2i.UP:KEY_UP, Vector2i.DOWN:KEY_DOWN, Vector2i.LEFT:KEY_LEFT, Vector2i.RIGHT:KEY_RIGHT}

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 2 or args[0] != "--wings-desktop-stage" or core.profile.read_only:
		printerr("Wings desktop stage needs one stage name and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		"furnish": ok = await _furnish(station,core)
		"walk": ok = await _walk_out(station)
		"district": ok = await _district(station)
		"clear": ok = await _clear(station)
		"kept": ok = await _kept(station)
	if ok: print("WINGS_DESKTOP_OK:" + args[1])
	else: printerr("Wings desktop stage failed: ", args[1], " | ", station.title.text, " | ", station.status.text, " | ", _labels(station), " | ", _captions(station))
	quit(0 if ok else 1)

# A new profile at the mall. Walk to the Passage Gate and press Enter: the passage hub is
# shown, with its picture drawn. Walk one wing east, put a fern in its nook and save it.
func _furnish(station: Node, core: Node) -> bool:
	if not await _gate(station): return false
	if _captions(station) != HUB or _pickers(station).size() != 0 or not _labels(station).has(NO_NOOK): return false
	if not await _drawn(station) or not _report(station,"hub"): return false
	if not await _step(station,"Walk east","Now in Wing 1 east. Walking saves nothing."): return false
	if _captions(station) != WING or _chosen(station) != "Empty" or not _labels(station).has("Nook · Empty"): return false
	if not await _drawn(station) or not _report(station,"east"): return false
	# Looking and walking have saved nothing so far.
	if not core.profile.state.wing_nooks.is_empty(): return false
	if not _choose(station,"Fern") or not _tab_to(station,SAVE,true): return false
	_enter(station)
	if station.status.text != "Nook saved: Fern." or _focused(station) != SAVE or _chosen(station) != "Fern": return false
	if not _report(station,"saved"): return false
	_enter(station)
	return station.status.text == "This nook already holds Fern. Nothing was saved." and _focused(station) == SAVE

# After a restart: the walk starts at the hub again. East is the fern; Enter keeps walking
# east; then south, back to the hub, north of it, and into the Crew Neighborhood's slot.
func _walk_out(station: Node) -> bool:
	if not await _gate(station) or _captions(station) != HUB or not _report(station,"hub"): return false
	if not await _step(station,"Walk east","Now in Wing 1 east. Walking saves nothing."): return false
	if _chosen(station) != "Fern" or not _labels(station).has("Nook · Fern") or not _report(station,"east"): return false
	# The focus stayed on Walk east, so Enter alone walks on.
	_enter(station)
	if station.status.text != "Now in Wing 2 east. Walking saves nothing." or _focused(station) != "Walk east": return false
	if _chosen(station) != "Empty" or not _report(station,"east twice"): return false
	if not await _step(station,"Walk south","Now in Wing 2 east, 1 south. Walking saves nothing.") or not _report(station,"south-east"): return false
	if not await _step(station,RETURN,"Now in Passage hub. Walking saves nothing.","Walk east"): return false
	if _captions(station) != HUB or not _report(station,"hub again"): return false
	if not await _step(station,"Walk north","Now in Wing 1 north. Walking saves nothing.",""): return false
	# Nothing stands west of here: that is the dome side.
	if _captions(station) != [SAVE,"Walk north","Walk east","Walk south",RETURN,BACK] or not _report(station,"north"): return false
	if not await _step(station,RETURN,"Now in Passage hub. Walking saves nothing.","Walk east"): return false
	if not await _step(station,"Walk south","Now in Wing 1 south. Walking saves nothing.") or _captions(station) != WING: return false
	if not await _step(station,"Walk west","Now in Wing 1 west, 1 south. Walking saves nothing."): return false
	if _captions(station) != ["Walk east","Walk south","Walk west",RETURN,BACK] or _pickers(station).size() != 0 or _decks(station).size() != 0: return false
	return _labels(station).has("Wing 1 west, 1 south · Crew Neighborhood") and _report(station,"neighborhood")

# After a restart: the Backrooms Sandbox's own button opens the same wings, with the focus on
# its first button. East, the fern is replaced with a reading lamp.
func _district(station: Node) -> bool:
	var picker: OptionButton = station.directory
	for index in station.atlas.data.districts.size():
		if station.atlas.data.districts[index].id == "backrooms":
			picker.select(index)
			picker.item_selected.emit(index)
	if station.selected != "backrooms": return false
	picker.grab_focus()
	if not _tab_to(station,"Generated wings"): return false
	_enter(station)
	if _opened(station) != HEADING or _captions(station) != HUB or _focused(station) != "Walk north" or not _report(station,"hub"): return false
	if not await _step(station,"Walk east","Now in Wing 1 east. Walking saves nothing.") or _chosen(station) != "Fern": return false
	if not _choose(station,"Reading lamp") or not _tab_to(station,SAVE,true): return false
	_enter(station)
	return station.status.text == "Nook saved: Reading lamp." and _chosen(station) == "Reading lamp" and _report(station,"saved")

# After a restart: from the floor, the reading lamp is cleared.
func _clear(station: Node) -> bool:
	if not await _gate(station) or not await _step(station,"Walk east","Now in Wing 1 east. Walking saves nothing."): return false
	if _chosen(station) != "Reading lamp" or not _report(station,"east"): return false
	if not _choose(station,"Empty") or not _tab_to(station,SAVE,true): return false
	_enter(station)
	return station.status.text == "Nook saved: Empty." and _chosen(station) == "Empty" and _report(station,"saved")

# After a restart: the nook is as it was left.
func _kept(station: Node) -> bool:
	if not await _gate(station) or not await _step(station,"Walk east","Now in Wing 1 east. Walking saves nothing."): return false
	return _chosen(station) == "Empty" and _labels(station).has("Nook · Empty") and _report(station,"east")

# What the screen shows, for the caller.
func _report(station: Node, step: String) -> bool:
	var panel: RefCounted = station.wings_panel
	var seen: Dictionary = panel.store.view(panel.at.x,panel.at.y)
	var view := {}
	for key: String in seen:
		if key == "rows": view[key] = Array(seen[key])
		elif key != "theme": view[key] = seen[key]
	print("WINGS_DESKTOP_SEEN:" + JSON.stringify({"step":step, "view":view, "labels":_labels(station), "captions":_captions(station),
		"chosen":_chosen(station), "decks":_decks(station).size(), "status":station.status.text}))
	return seen.get("ok",false)

# Reach the floor by keyboard, walk to the Passage Gate with the arrow keys and press Enter.
func _gate(station: Node) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	if you.world != "mall" or not you.ride.is_empty() or not _floor(station): return false
	if not await _walk(station,_at(station,"passage")): return false
	_enter(station)
	return station.title.text == "Passage Gate" and _opened(station) == HEADING and station.floor_view.has_focus()

# Tab to a button on the wings screen and press Enter. The status says where the walker is,
# and the focus rests on the same button, or on `rests` when that button is not offered there.
func _step(station: Node, caption: String, said: String, rests: String = "same") -> bool:
	var backwards := caption == "Walk north"
	if not _tab_to(station,caption,backwards): return false
	_enter(station)
	await process_frame
	if station.status.text != said or _opened(station) != HEADING: return false
	return rests.is_empty() or _focused(station) == (caption if rests == "same" else rests)

# The caption of the button the keyboard rests on.
func _focused(station: Node) -> String:
	var landed := station.get_viewport().gui_get_focus_owner()
	if landed is Button and not (landed is OptionButton) and landed.get_parent() == station.features: return landed.text
	return ""

# The furnishing the nook's picker shows, or nothing where there is no picker.
func _chosen(station: Node) -> String:
	var pickers := _pickers(station)
	if pickers.size() != 1: return ""
	var picker: OptionButton = pickers[0]
	return picker.get_item_text(picker.selected)

func _choose(station: Node, item: String) -> bool:
	var pickers := _pickers(station)
	if pickers.size() != 1: return false
	var picker: OptionButton = pickers[0]
	for index in picker.item_count:
		if picker.get_item_text(index) == item:
			picker.select(index)
			return true
	return false

# The wing pictures on the screen.
func _decks(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is Control and control.get_script() != null: found.append(control)
	return found

# The one wing picture is drawn when asked.
func _drawn(station: Node) -> bool:
	var decks := _decks(station)
	if decks.size() != 1: return false
	var deck: Control = decks[0]
	var count := [0]
	deck.draw.connect(func() -> void: count[0] += 1)
	deck.queue_redraw()
	for wait in 20:
		await process_frame
		if count[0] > 0: return true
	return false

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
