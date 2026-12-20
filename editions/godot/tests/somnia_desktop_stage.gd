extends SceneTree
## One stage per engine process, all against the same disposable profile.
## Every stage loads the real desktop scene and presses its own buttons: the Workbench form,
## the World Directory, the SOMNIA field journal, outpost planner and collaboration board.
## Rides take their real twelve seconds.

const Station = preload("res://Main.tscn")
const Workbench = preload("res://src/workbench.gd")
const TITLE := "Sample for the outpost"
const FOLLOWUP := "SOMNIA · Arcade QA follow-up"
const NOTE := "Fog lifted at the east beds.\nTwo markers reset by hand."
const SEED := "glass tide"
const RESEED := "second light"
const RUN := "Approve exact input and run"
const JOURNAL := "SOMNIA field journal"
const PLANNER := "Open outpost planner"
const BOARD := "Review crew collaboration"
const PREVIEW := "Preview seeded outpost"
const SOURCE := "Prepare Arcade QA after #1"
const HINT := "Assign rooms to two crew members, then queue a task in Command Mode that depends on the other crew member’s task."
const CLEARS := "Applying this seed clears the previous room assignments. It does not change journeys or Workbench tasks."

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 2 or args[0] != "--somnia-desktop-stage" or core.profile.read_only:
		printerr("SOMNIA desktop stage needs one stage name and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		"prepare": ok = _prepare(station)
		"transfer": ok = _transfer(station)
		"record": ok = _record(station)
		"plan": ok = _plan(station)
		"assign": ok = _assign(station)
		"followup": ok = _followup(station)
		"pair": ok = _pair(station)
		"reseed": ok = _reseed(station)
		"cleared": ok = _cleared(station)
		"custom-create": ok = station.multiverse.roster.create("Kit").ok
		"custom-assign": ok = _custom_assign(station)
		"custom-permit": ok = station.workbench.policy.set_permission(_custom_id(station),"offline_fixture",true).ok
		"custom-queue": ok = _custom_queue(station)
		"custom-run": ok = _custom_run(station)
		"custom-rename": ok = station.multiverse.roster.rename(_custom_id(station),"Aster").ok
		"custom-reopen": ok = _custom_reopen(station)
	if ok:
		# The orchestrator compares the outpost across processes.
		print("SOMNIA_LAYOUT:" + JSON.stringify(station.somnia_panel.store.layout()))
		print("SOMNIA_DESKTOP_OK:" + args[1])
	else: printerr("SOMNIA desktop stage failed: ", args[1], " | ", station.title.text, " | ", station.status.text)
	quit(0 if ok else 1)

# Queue one offline sample for June, run it on the desktop, then board the first train.
func _prepare(station: Node) -> bool:
	if not station.workbench.tasks().is_empty() or not station.multiverse.ledger.log.is_empty(): return false
	station._task_board()
	if not _press(station,"Queue a new task"): return false
	var options: Array = []
	for control: Node in station.features.get_children():
		if control is LineEdit: control.text = TITLE
		elif control is OptionButton: options.append(control)
	# The form lists recipe, Archive note, crew and prerequisite, in that order.
	if options.size() != 4 or options[2].item_count < 3: return false
	options[0].select(0)
	options[2].select(0)
	options[3].select(0)
	if options[0].get_item_text(0) != Workbench.RECIPES.fixture or options[2].get_item_text(0) != "June": return false
	if not _press(station,"Queue task"): return false
	station._task_board()
	if not _press(station,"#1  %s · queued" % TITLE) or not _press(station,RUN): return false
	if station.workbench.task(1).get("state") != "done": return false
	# The field journal is offered at the mall too.
	station._world_panel()
	if not _button(station,JOURNAL) or not _press(station,"Board to " + _name(station,"eternal-transit")): return false
	return station.status.text == "Journey saved." and station.multiverse.visitor("you").ride.get("to") == "eternal-transit"

# Reopened at the station after the first ride: the field journal is offered here too; board the second train.
func _transfer(station: Node) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	if you.world != "eternal-transit" or not you.ride.is_empty(): return false
	station._world_panel()
	if not _button(station,JOURNAL) or not _press(station,"Board to " + _name(station,"somnia")): return false
	return station.status.text == "Journey saved." and station.multiverse.visitor("you").ride.get("to") == "somnia"

# Reopened in SOMNIA: the journal is offered here as it was at the mall. Save one observation.
func _record(station: Node) -> bool:
	if not _field(station): return false
	for caption: String in ["East Gardens","Quiet Stacks","Skylight Lookout",PLANNER,BOARD]:
		if not _button(station,caption): return false
	if not _press(station,"East Gardens") or not _shows(station,"East Gardens"): return false
	var notes := _notes(station)
	if notes == null or notes.text != "": return false
	notes.text = NOTE
	if not _press(station,"Save SOMNIA observation") or station.status.text != "Observation saved in SOMNIA.": return false
	return station.multiverse.ledger.sites == {"east-garden":NOTE}

# Reopened: the observation is shown as saved. Review a new outpost seed, back out once, then apply it.
func _plan(station: Node) -> bool:
	if not _field(station) or not _press(station,"East Gardens"): return false
	if _notes(station) == null or _notes(station).text != NOTE: return false
	if not _press(station,"Back to Field Station") or not _press(station,"Quiet Stacks"): return false
	if _notes(station) == null or _notes(station).text != "": return false
	if not _press(station,"Back to Field Station") or not _planner(station,"somnia"): return false
	# An empty seed is refused in place.
	if not _press(station,PREVIEW) or station.status.text != "Enter a single-line seed up to 80 UTF-8 bytes.": return false
	if not _seed(station,SEED) or station.title.text != "SOMNIA · Review outpost" or station.info.text != "Seed: " + SEED: return false
	if _shows(station,CLEARS) or not _button(station,"Apply this layout"): return false
	if not _press(station,"Back without changes") or not _planner_shown(station,"somnia"): return false
	if not _seed(station,SEED) or not _press(station,"Apply this layout"): return false
	return station.status.text == "Outpost saved locally." and _planner_shown(station,SEED)

# Reopened: the applied outpost is shown. Save a room for June and another for Kit.
func _assign(station: Node) -> bool:
	if not _field(station) or not _planner(station,SEED): return false
	var rooms: Array = station.somnia_panel.store.layout().rooms
	if not station.somnia_panel.store.assignments().is_empty(): return false
	if not _room(station,"June",1) or not _room(station,"Kit",2): return false
	if station.somnia_panel.store.assignments() != {"june":rooms[0].id,"kit":rooms[1].id}: return false
	# Rooms alone are not collaboration: the board lists no pair, and offers June's finished task as a source.
	if not _press(station,"Back to Field Station") or not _press(station,BOARD): return false
	return (station.title.text == "SOMNIA · Crew Collaboration" and _shows(station,HINT) and _button(station,SOURCE)
		and not _button(station,"Open predecessor #1") and station.workbench.tasks().size() == 1)

# Reopened: review an offline follow-up for the other assigned crew member, back out once, then queue it.
func _followup(station: Node) -> bool:
	if not _field(station) or not _press(station,BOARD) or not _press(station,SOURCE): return false
	# Only a different crew member with a saved room is offered.
	if station.title.text != "SOMNIA · Choose a coworker" or _button(station,"June") or _button(station,"Moss"): return false
	if not _press(station,"Kit") or station.title.text != "SOMNIA · Review Arcade Follow-up": return false
	if not _press(station,"Back without queueing") or station.workbench.tasks().size() != 1: return false
	if not _press(station,SOURCE) or not _press(station,"Kit") or not _press(station,"Approve and queue Arcade follow-up"): return false
	if station.status.text != "Offline follow-up queued. Nothing ran.": return false
	var job: Dictionary = station.workbench.task(2)
	return (job.get("title") == FOLLOWUP and job.get("recipe") == "fixture" and job.get("crew") == "Kit"
		and job.get("state") == "queued" and int(job.get("after",0)) == 1 and job.get("result") == {}
		and _shows(station,"#2 · Kit · queued") and _shows(station,"Requires task #1 to finish.")
		and station.profile.state.worker_handoff.is_empty())

# Reopened: the board lists the real dependency as not completed. Run the follow-up from the board.
func _pair(station: Node) -> bool:
	if not _field(station) or not _press(station,BOARD): return false
	if _shows(station,HINT) or _button(station,SOURCE) or not _shows(station,_line(station,"Not completed","queued")): return false
	if not _button(station,"Open predecessor #1") or not _press(station,"Open follow-up #2"): return false
	if not _press(station,RUN) or station.workbench.task(2).get("state") != "done": return false
	if not _field(station) or not _press(station,BOARD): return false
	return _shows(station,_line(station,"Both tasks completed","done")) and not _button(station,SOURCE)

# Reopened: the finished pair is still listed. Replacing the outpost clears the rooms and nothing else.
func _reseed(station: Node) -> bool:
	if not _field(station) or not _press(station,BOARD): return false
	if not _shows(station,_line(station,"Both tasks completed","done")): return false
	if not _press(station,PLANNER) or not _planner_shown(station,SEED) or not _seed(station,RESEED): return false
	if not _shows(station,CLEARS) or _button(station,"Apply this layout"): return false
	if not _press(station,"Replace layout and clear assignments") or station.status.text != "Outpost saved locally.": return false
	if not _planner_shown(station,RESEED) or not station.somnia_panel.store.assignments().is_empty(): return false
	if not _press(station,"Back to Field Station") or not _press(station,BOARD): return false
	return (_shows(station,HINT) and not _button(station,"Open predecessor #1") and not _button(station,SOURCE)
		and station.workbench.task(1).get("state") == "done" and station.workbench.task(2).get("state") == "done")

# Reopened once more: the new outpost, the empty rooms and the observation are as saved. Looking writes nothing.
func _cleared(station: Node) -> bool:
	if not _field(station) or not _planner(station,RESEED): return false
	for control: Node in station.features.get_children():
		if control is OptionButton and control.selected != 0: return false
	if not _press(station,"Back to Field Station") or not _press(station,BOARD) or not _shows(station,HINT): return false
	if not _press(station,"Back to Field Station") or not _press(station,"East Gardens"): return false
	return _notes(station) != null and _notes(station).text == NOTE and station.workbench.tasks().size() == 2

func _custom_id(station: Node) -> String:
	var members: Array = station.multiverse.roster.members()
	return str(members[0].id) if members.size() == 1 else ""

func _custom_assign(station: Node) -> bool:
	var id := _custom_id(station)
	var label: String = station._memory_name(id)
	if id.is_empty() or not _field(station) or not _planner(station,RESEED): return false
	if not _room(station,"Kit",1) or not _room(station,label,2): return false
	if not _press(station,"Back to Field Station") or not _press(station,BOARD): return false
	return (_press(station,"Prepare Arcade QA after #2") and not _button(station,label)
		and not station.workbench.eligible(id,"fixture"))

func _custom_queue(station: Node) -> bool:
	var id := _custom_id(station)
	if id.is_empty() or not _field(station) or not _press(station,BOARD): return false
	if not _press(station,"Prepare Arcade QA after #2") or not _press(station,station._memory_name(id)): return false
	if id in station.info.text or not _press(station,"Approve and queue Arcade follow-up"): return false
	var job: Dictionary = station.workbench.task(3)
	return job.get("crew") == id and job.get("state") == "queued" and _button(station,RUN)

func _custom_run(station: Node) -> bool:
	if not _field(station) or not _press(station,BOARD) or not _press(station,"Open follow-up #3"): return false
	return _press(station,RUN) and station.workbench.task(3).get("state") == "done"

func _custom_reopen(station: Node) -> bool:
	var id := _custom_id(station)
	var label: String = station._memory_name(id)
	if not label.begins_with("Aster · ") or not _field(station) or not _press(station,BOARD): return false
	var store: RefCounted = station.somnia_panel.store
	var rooms: Array = store.layout().rooms
	return (_shows(station,"Both tasks completed\n#2 Kit · %s · done\n#3 %s · %s · done" % [rooms[0].title,label,rooms[1].title])
		and _button(station,"Open predecessor #2") and _button(station,"Open follow-up #3")
		and not _button(station,"Prepare Arcade QA after #2"))

# From the World Directory in SOMNIA, press the journal button.
func _field(station: Node) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	if you.world != "somnia" or not you.ride.is_empty(): return false
	station._world_panel()
	return _press(station,JOURNAL) and station.title.text == "SOMNIA · Field Station"

func _planner(station: Node, seed: String) -> bool:
	return _press(station,PLANNER) and _planner_shown(station,seed)

# The planner shows the saved seed and one line per room of that outpost.
func _planner_shown(station: Node, seed: String) -> bool:
	var world: Dictionary = station.somnia_panel.store.layout()
	if station.title.text != "SOMNIA · Outpost Planner" or world.get("seed") != seed or not _shows(station,"Active seed: " + seed): return false
	var rooms: Array = world.get("rooms",[])
	if rooms.size() != 6: return false
	for room: Dictionary in rooms:
		if not _shows(station,"Bay %d-%d · %s" % [int(room.x) + 1,int(room.y) + 1,room.title]): return false
	return true

# On the planner, type a seed and open its review screen.
func _seed(station: Node, seed: String) -> bool:
	for control: Node in station.features.get_children():
		if control is LineEdit:
			control.text = seed
			return _press(station,PREVIEW)
	return false

# On the planner, pick the room at this menu position for one crew member and save it.
func _room(station: Node, crew: String, index: int) -> bool:
	var found := false
	for control: Node in station.features.get_children():
		if control is Label: found = control.text == crew
		elif control is OptionButton and found:
			if control.item_count != 7 or control.selected != 0: return false
			control.select(index)
			break
	if not found or not _press(station,"Save room assignment for " + crew): return false
	return station.status.text == "Room assignment saved; real work is unchanged."

# The board's line for the June and Kit pair.
func _line(station: Node, heading: String, state: String) -> String:
	var store: RefCounted = station.somnia_panel.store
	var titles := {}
	for room: Dictionary in store.layout().rooms: titles[room.id] = room.title
	var assigned: Dictionary = store.assignments()
	return "%s\n#1 June · %s · done\n#2 Kit · %s · %s" % [heading,titles.get(assigned.get("june"),""),titles.get(assigned.get("kit"),""),state]

func _notes(station: Node) -> TextEdit:
	for control: Node in station.features.get_children():
		if control is TextEdit: return control
	return null

func _name(station: Node, world: String) -> String:
	return str(station.world_registry.world(world).get("name",""))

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
