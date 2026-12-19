extends SceneTree
## One stage per engine process, all against the same disposable profile.
## Every stage loads the real desktop scene, opens its World Directory and presses its own
## buttons. Rides take their real twelve seconds; no clock value is injected.

const Station = preload("res://Main.tscn")
const TITLE := "Waiting while the train runs"
const REVIEW := "Review cancellation"
const CONFIRM := "Confirm journey cancellation"
const KEEP := "Keep journey"
const RAIL := "eternal-transit"
const MALL := "mall"

var late := false

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 2 or args[0] != "--transit-desktop-stage" or core.profile.read_only:
		printerr("Transit desktop stage needs one stage name and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		"board": ok = _board(station,false)
		"board-paused": ok = _board(station,true)
		"midway": ok = await _midway(station)
		"cancel": ok = _cancel(station)
		"arrived": ok = _arrived(station)
		"stayed": ok = _stayed(station)
	if late:
		# The runner was too slow to reach this stage during the ride. The orchestrator starts over.
		print("TRANSIT_DESKTOP_LATE")
		quit(3)
		return
	if ok: print("TRANSIT_DESKTOP_OK:" + args[1])
	else: printerr("Transit desktop stage failed: ", args[1], " | ", station.status.text, " | ", _clock(station))
	quit(0 if ok else 1)

# Queue one task, optionally pause dispatch, then board the train from the World Directory.
func _board(station: Node, pause: bool) -> bool:
	if not station.workbench.tasks().is_empty() or not station.multiverse.ledger.log.is_empty(): return false
	station._task_board()
	if not _press(station,"Queue a new task"): return false
	var options: Array = []
	for control: Node in station.features.get_children():
		if control is LineEdit: control.text = TITLE
		elif control is OptionButton: options.append(control)
	if options.size() != 4: return false
	options[0].select(0)
	options[2].select(0)
	options[3].select(0)
	if not _press(station,"Queue task") or station.workbench.task(1).get("state") != "queued": return false
	if pause:
		station._task_board()
		if not _press(station,"Pause dispatch and cancel reply") or not station.workbench.board.paused: return false
	station._world_panel()
	if _clock(station) != "At " + _name(station,MALL) or _button(station,REVIEW): return false
	if not _press(station,"Board to " + _name(station,RAIL)): return false
	var you: Dictionary = station.multiverse.visitor("you")
	return (station.status.text == "Journey saved." and you.world == MALL and you.ride.get("to") == RAIL
		and _seconds(_clock(station)) >= 1 and _button(station,REVIEW)
		and not _button(station,"Board to " + _name(station,RAIL)))

# Reopened during the ride: the ticket is still there and the live countdown only moves down.
func _midway(station: Node) -> bool:
	if _too_late(station,5.5): return false
	station._world_panel()
	var first := _seconds(_clock(station))
	if first < 1 or first > 12 or not _button(station,REVIEW) or _button(station,"Board to " + _name(station,RAIL)): return false
	await create_timer(2.3).timeout
	var second := _seconds(_clock(station))
	return second >= 1 and second < first and station.multiverse.visitor("you").ride.get("to") == RAIL

# Reopened during the ride: look at the cancellation screen, keep the journey, then cancel it.
func _cancel(station: Node) -> bool:
	if _too_late(station,3.0): return false
	station._world_panel()
	if not _press(station,REVIEW) or not _button(station,CONFIRM) or not _press(station,KEEP): return false
	if station.multiverse.visitor("you").ride.get("to") != RAIL or _seconds(_clock(station)) < 1: return false
	if not _press(station,REVIEW) or not _press(station,CONFIRM): return false
	var you: Dictionary = station.multiverse.visitor("you")
	return (station.status.text == "Journey cancelled; departure stop retained." and you.world == MALL
		and you.ride.is_empty() and _clock(station) == "At " + _name(station,MALL)
		and _button(station,"Board to " + _name(station,RAIL)) and not _button(station,REVIEW))

# Reopened after the ride was due while the app was closed: the arrival is settled once on open.
func _arrived(station: Node) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	if you.world != RAIL or not you.ride.is_empty(): return false
	station._world_panel()
	if _clock(station) != "At " + _name(station,RAIL) or _button(station,REVIEW): return false
	var onward: Array = station.world_registry.connections(RAIL)
	if onward.is_empty(): return false
	for stop: String in onward:
		if not _button(station,"Board to " + _name(station,stop)): return false
	var journal: Array = station.multiverse.ledger.log
	return (journal.size() == 2 and journal[1].get("name") == "arrived" and journal[1].get("world") == RAIL
		and station.workbench.task(1).get("state") == "queued")

# Reopened after a cancelled ride's arrival time has passed: still at the mall, nothing arrives.
func _stayed(station: Node) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	if you.world != MALL or not you.ride.is_empty(): return false
	station._world_panel()
	var journal: Array = station.multiverse.ledger.log
	return (_clock(station) == "At " + _name(station,MALL) and _button(station,"Board to " + _name(station,RAIL))
		and not _button(station,REVIEW) and journal.size() == 2 and journal[1].get("name") == "cancelled"
		and station.workbench.task(1).get("state") == "queued")

func _too_late(station: Node, margin: float) -> bool:
	var ride: Dictionary = station.multiverse.visitor("you").ride
	if ride.is_empty() or float(ride.arrives) - Time.get_unix_time_from_system() < margin: late = true
	return late

func _name(station: Node, world: String) -> String:
	return str(station.world_registry.world(world).get("name",""))

# The selected traveler's ticket line in the World Directory.
func _clock(station: Node) -> String:
	for control: Node in station.features.get_children():
		if control is Label and (control.text.begins_with("At ") or control.text.begins_with("On train from ")): return control.text
	return ""

func _seconds(line: String) -> int:
	if not line.begins_with("On train from ") or not line.ends_with("s"): return -1
	var parts := line.split(" · ")
	var count := parts[parts.size() - 1].trim_suffix("s")
	return int(count) if count.is_valid_int() else -1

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
