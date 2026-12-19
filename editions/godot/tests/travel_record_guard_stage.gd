extends SceneTree
## One stage per engine process, all against the same disposable profile.
## Every stage loads the real desktop scene and presses the World Directory's own buttons.

const Station = preload("res://Main.tscn")
const MALL := "mall"
const RAIL := "eternal-transit"
const NOTICE := "The saved travel record uses a format this build cannot read. Travelers are shown at the mall and nothing will be saved over that record."
const REFUSED := "The saved travel record uses a format this build cannot read. Nothing was changed."

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 2 or args[0] != "--travel-record-guard-stage" or core.profile.read_only:
		printerr("Travel record guard stage needs one stage name and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		"board": ok = _board(station)
		"arrived": ok = _arrived(station)
		"guarded": ok = _guarded(station)
		"readable": ok = _readable(station)
	if ok: print("TRAVEL_RECORD_GUARD_OK:" + args[1])
	else: printerr("Travel record guard stage failed: ", args[1], " | ", station.status.text, " | ", _clock(station))
	quit(0 if ok else 1)

# A fresh profile: board the first train.
func _board(station: Node) -> bool:
	if not station.multiverse.ledger.log.is_empty(): return false
	station._world_panel()
	if _shows(station,NOTICE) or not _press(station,"Board to " + _name(station,RAIL)): return false
	return station.status.text == "Journey saved."

# Reopened after the ride: the arrival is settled and saved.
func _arrived(station: Node) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	station._world_panel()
	return you.world == RAIL and you.ride.is_empty() and _clock(station) == "At " + _name(station,RAIL) and not _shows(station,NOTICE)

# Opened on a travel record in another format: the directory says so and a boarding is refused.
func _guarded(station: Node) -> bool:
	station._world_panel()
	var told := _shows(station,NOTICE) and _clock(station) == "At " + _name(station,MALL)
	# Press the button whatever the screen says, so the orchestrator sees what a boarding does to the file.
	var pressed := _press(station,"Board to " + _name(station,RAIL))
	var you: Dictionary = station.multiverse.visitor("you")
	return (told and pressed and station.status.text == REFUSED and you.world == MALL and you.ride.is_empty()
		and _clock(station) == "At " + _name(station,MALL) and _button(station,"Board to " + _name(station,RAIL))
		and not _button(station,"Review cancellation"))

# The same record in the supported format is read as saved and travel works again.
func _readable(station: Node) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	if you.world != RAIL or not you.ride.is_empty(): return false
	station._world_panel()
	if _shows(station,NOTICE) or _clock(station) != "At " + _name(station,RAIL): return false
	if not _press(station,"Board to " + _name(station,MALL)): return false
	return station.status.text == "Journey saved." and station.multiverse.visitor("you").ride.get("to") == MALL

func _name(station: Node, world: String) -> String:
	return str(station.world_registry.world(world).get("name",""))

# The selected traveler's ticket line in the World Directory.
func _clock(station: Node) -> String:
	for control: Node in station.features.get_children():
		if control is Label and (control.text.begins_with("At ") or control.text.begins_with("On train from ")): return control.text
	return ""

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
