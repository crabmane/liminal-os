extends SceneTree
## Saves work into one disposable profile for the contrast check, the way a person would:
## through each screen's own fields and buttons in the real desktop scene. Every save is checked
## against the line the screen shows for it, so a step that did not save stops the run.

const Station = preload("res://Main.tscn")
const NOTE := "Opening plan"
const BODY := "# Opening plan\nDoors open at nine.\nTODO: confirm the loading dock rota.\nJune checks the east entrance."
const BRIEF := "Signs for the east entrance are due on Friday."
const DESK := "Platform 4, window seat."
const SITE := "Moss bloom along the east wall, about two metres."
const SEED := "harbor-17"
const HIRE := "Wren"
const TRAVELER := "Sable"
const TASKS := ["Check the sample strings", "Count the opening plan", "Recheck after the count"]
const SOURCE := "extends Node\n# TODO: wire the door sensor\nvar open := false\n"
const UNIVERSE := "Harbor Lights"
const CHARACTER := "Captain Ines"
const CANON := ["The lamp room", "The lamp is lit at dusk by whoever holds the brass key."]
const DRAFT := ["The night ferry", "The last ferry leaves when the lamp is lit."]
const KEY := ["The brass key", "The key hangs by the stair door."]
const HORN := ["The fog horn", "The horn sounds once for each boat still out."]
const CHART := ["The harbor chart", "The chart marks the sandbar in red."]
const BERTH := ["The winter berth", "Boats winter on the north quay."]
const BRANCH := "Low Tide"
const MATE := "Mate Oro"
const BELL := ["The tide bell", "The bell rings when the tide turns."]
const LAMP_BRANCH := "The lamp is lit at dusk by the mate on watch."
const HORN_BRANCH := "The horn sounds twice for each boat still out."
const HORN_HOME := "The horn sounds at every hour of fog."
const HORN_NEXT := "The horn is silent on calm nights."
const CHART_HOME := "The chart marks the sandbar and the wreck."
const CLAIM := "Doors open at nine."
const WRITING := "The pool lights hum at two in the morning."
const BUNDLE := {"schema": 1,
	"manifest": {"schema": 1, "id": "community-quiet", "title": "Quiet Room", "description": "A local discovery.",
		"accent": "#AACCEF", "version": 1, "dependencies": {}},
	"layout": {"id": "community-quiet", "version": 1, "rows": ["#####", "#S.E#", "#####"]}}

var station: Node
var problem := ""

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var core := root.get_node_or_null("LiminalCore")
	if core == null or OS.get_cmdline_user_args() != PackedStringArray(["--contrast-fill"]) or core.profile.read_only:
		printerr("Contrast fill takes no other argument and must own the profile.")
		quit(2)
		return
	if not core.profile.state.notes.is_empty() or not station_is_new(core):
		printerr("Contrast fill needs a profile with no saved work.")
		quit(2)
		return
	station = Station.instantiate()
	root.add_child(station)
	for step: Callable in [_journey, _note, _people, _tasks, _receipt, _limit, _departments, _desk, _memory,
			_somnia, _destination, _dead_signal, _crossroads, _abyssal, _poolnet, _colony, _wing, _bundle]:
		if not step.call():
			if problem.is_empty(): problem = "the step did not finish"
			printerr("Contrast fill failed in %s under '%s': %s | status: %s" % [step.get_method(), station.title.text, problem, station.status.text])
			quit(1)
			return
	print("CONTRAST_FILL_OK")
	quit(0)

func station_is_new(core: Node) -> bool:
	return core.profile.state.receipt.is_empty() and core.profile.state.workbench.is_empty()

# June boards the first train out of the mall. The ride takes twelve seconds; the check that
# reads this profile waits for it to arrive.
func _journey() -> bool:
	station._world_panel()
	if not _choose(_pickers()[0], "June"): return false
	if not _press_first("Board to ") or not _said("Journey saved."): return false
	station._world_panel()
	return _choose(_pickers()[0], "You")

func _note() -> bool:
	station._archive()
	if not _type(0, NOTE) or not _write(0, BODY): return false
	return _press("Save note") and _said("Saved note: " + NOTE)

# One hired sub-agent and one custom traveler.
func _people() -> bool:
	station._hr_department()
	if not _type(0, HIRE) or not _press("Hire sub-agent") or not _said("Hired. Local permissions are off."): return false
	station._custom_crew_panel()
	var fields := _fields()
	if fields.is_empty(): return _fail("no field for a new traveler")
	fields[-1].text = TRAVELER
	return _press("Create local traveler") and _said("Local traveler created at the mall. No permissions granted.")

# Three tasks: an offline sample check by June that ran, a note count by Moss that ran, and a
# second sample check by Kit that waits for the first.
func _tasks() -> bool:
	if not _queue(TASKS[0], 0, "June", 0) or not _run_task(1): return false
	if not _queue(TASKS[1], 1, "Moss", 0) or not _run_task(2): return false
	if not _queue(TASKS[2], 0, "Kit", 1): return false
	var states: Array = station.workbench.tasks().map(func(job: Dictionary) -> String: return "%d %s" % [int(job.id), job.state])
	return states == ["1 done", "2 done", "3 queued"] or _fail("the task board holds %s" % [states])

func _queue(heading: String, recipe: int, crew: String, after: int) -> bool:
	station._new_task()
	if not _type(0, heading): return false
	var pickers := _pickers()
	if pickers.size() != 4: return _fail("the new task form has %d pickers" % pickers.size())
	pickers[0].select(recipe)
	pickers[0].item_selected.emit(recipe)
	if recipe == 1 and not _choose(pickers[1], NOTE): return false
	if not _choose(pickers[2], crew): return false
	pickers[3].select(after)
	return _press("Queue task") and _said("Task queued; nothing ran.")

func _run_task(id: int) -> bool:
	station._task_details(id)
	return _press("Approve exact input and run") and _said("Task complete. No input was edited.")

func _receipt() -> bool:
	station._sample()
	return _press("Approve and run exact fixture") and _said("Offline check finished; fixture left intact.")

func _limit() -> bool:
	station._usage_panel()
	for control: Node in station.features.get_children():
		if control is SpinBox:
			control.value = 7
			return _press_first("Save limit: ") and _said("Daily request limit saved.")
	return _fail("no limit to set")

# June moves to Creative, Creative gets a brief and June's finished task, and that task is handed
# to Research.
func _departments() -> bool:
	station._assign_departments()
	var picker := _before("Save June’s department") as OptionButton
	if picker == null or not _choose(picker, "Creative"): return _fail("June cannot be moved to Creative")
	if not _press("Save June’s department") or not _said("Crew assignment saved. Existing permissions are unchanged."): return false
	station._department("creative")
	if not _write(0, BRIEF) or not _press("Save department brief") or not _said("Department brief saved locally."): return false
	station._department("creative")
	var link := _before("Link existing task") as OptionButton
	if link == null: return _fail("Creative has no task to link")
	link.select(0)
	if not _press("Link existing task") or not _said("Existing task linked. Nothing ran."): return false
	station._department("creative")
	if not _press_first("Prepare handoff for #1") or not _press_first("Research"): return false
	return _press("Confirm local handoff") and _said("Local handoff added to the receiving department.")

# Your carriage desk: a notebook line and the first task the desk can pin.
func _desk() -> bool:
	station._rail_workspace("you")
	if not _write(0, DESK): return false
	var pickers := _pickers()
	if pickers.size() != 2: return _fail("the carriage desk has %d pickers" % pickers.size())
	if pickers[1].item_count > 1: pickers[1].select(1)
	return _press("Save carriage desk") and _said("Carriage desk saved locally.")

func _memory() -> bool:
	station._agent_memory("June")
	if not _press("Add a reviewed Archive reference"): return false
	var pickers := _pickers()
	if pickers.size() != 2 or not _choose(pickers[0], NOTE): return _fail("the note cannot be chosen for June's memory")
	pickers[1].select(0)
	if not _press("Preview reference") or not _press("Save reviewed reference"): return false
	return _said("Local reference saved. No model request was sent.")

# One observation, a seeded outpost, rooms for June and Kit, and one made-up day there.
func _somnia() -> bool:
	station._somnia()
	if not _press("East Gardens") or not _write(0, SITE): return false
	if not _press("Save SOMNIA observation") or not _said("Observation saved in SOMNIA."): return false
	station.somnia_panel.open(station)
	if not _type(0, SEED) or not _press("Preview seeded outpost") or not _press("Apply this layout"): return false
	if not _said("Outpost saved locally."): return false
	for pick: Array in [["June", 1], ["Kit", 2]]:
		var rooms := _before("Save room assignment for " + pick[0]) as OptionButton
		if rooms == null or rooms.item_count <= pick[1]: return _fail("no room to give " + pick[0])
		rooms.select(pick[1])
		if not _press("Save room assignment for " + pick[0]) or not _said("Room assignment saved; real work is unchanged."): return false
	# One made-up day at that outpost, so that its page has a saved routine to show.
	station._somnia()
	if not _press("Made-up outpost life") or not _press("Gather moon tea and let a day pass"): return false
	return _said("A made-up day passed. No real work changed.")

func _destination() -> bool:
	station._world_panel()
	if not _press("Plan a destination") or not _choose(_pickers()[0], "SOMNIA"): return false
	if not _press("Preview route") or not _press("Save this destination"): return false
	return _said("Destination saved; no train boarded.")

# A review of the Archive note, then of a pasted source snapshot.
func _dead_signal() -> bool:
	station._dead_signal_terminal()
	if not _press("Preview one-note review") or not _press("Approve exact revision and count"): return false
	if not _said("Saved a redacted local report."): return false
	station._dead_signal_terminal()
	if not _press("Review pasted source snapshot") or not _type(0, "src/app.gd") or not _write(0, SOURCE): return false
	if not _press("Preview source review") or not _press("Approve exact source and count"): return false
	return _said("Saved a redacted local source report.")

# One universe with one character, four entries approved as canon and one left as a draft, and
# a branch of it. After the branch each side changes its own copy, so that a comparison shows
# every state an entry can be in and a return shows every note it can carry. Nothing is brought
# home here: the screens are measured with the differences still open.
func _crossroads() -> bool:
	station.crossroads_panel.open(station)
	if not _type(0, UNIVERSE) or not _press("Create universe") or not _said("Universe saved."): return false
	if not _type(0, CHARACTER) or not _press("Add fictional character") or not _said("Character saved."): return false
	for entry: Array in [CANON, KEY, HORN, CHART]:
		if not _draft(entry, true) or not _approve(entry[0]): return false
	if not _press("Branch current canon…") or not _type(0, BRANCH) or not _press("Preview canon branch"): return false
	if not _press("Create this private branch") or not _said("Private canon branch created."): return false
	# The branch: two entries rewritten, and one added that a character of its own knows.
	if not _rewrite(CANON[0], LAMP_BRANCH) or not _approve(CANON[0]): return false
	if not _rewrite(HORN[0], HORN_BRANCH) or not _approve(HORN[0]): return false
	if not _type(0, MATE) or not _press("Add fictional character") or not _said("Character saved."): return false
	if not _draft(BELL, true) or not _approve(BELL[0]): return false
	# The original: one of those entries rewritten too, with a further rewrite left as a draft;
	# one the branch left alone rewritten; one added; and the draft that was never approved.
	if not _open_universe(): return false
	if not _rewrite(HORN[0], HORN_HOME) or not _approve(HORN[0]) or not _rewrite(HORN[0], HORN_NEXT): return false
	if not _rewrite(CHART[0], CHART_HOME) or not _approve(CHART[0]): return false
	if not _draft(BERTH, true) or not _approve(BERTH[0]): return false
	return _draft(DRAFT, false)

func _open_universe() -> bool:
	station.crossroads_panel.open(station)
	return _press(UNIVERSE)

# From a universe's own screen: a new entry saved as a draft.
func _draft(entry: Array, known: bool) -> bool:
	if not _press("Write draft") or not _type(0, entry[0]) or not _write(0, entry[1]): return false
	for control: Node in station.features.get_children():
		if control is CheckBox: control.button_pressed = known
	return _press("Save draft locally") and _said("Draft saved; canon unchanged.")

# From a universe's own screen: the canon entry with this title, with new words saved as a draft.
func _rewrite(title: String, body: String) -> bool:
	if not _press_row("canon", title) or not _press("Write replacement draft") or not _write(0, body): return false
	return _press("Save draft locally") and _said("Draft saved; canon unchanged.")

# From a universe's own screen: the draft of the entry with this title, approved as canon.
func _approve(title: String) -> bool:
	if not _press_row("draft", title) or not _press("Preview canon approval"): return false
	return _press("Approve exact revision as canon") and _said("Local canon saved.")

# An entry's row says its status, its revision and its title; an entry can have a row of each status.
func _press_row(status: String, title: String) -> bool:
	return _press_where(func(text: String) -> bool: return text.begins_with(status + " · ") and text.ends_with(" · " + title),
		"for the %s of '%s'" % [status, title])

# One citation that quotes line two of the Archive note.
func _abyssal() -> bool:
	station.abyssal_panel.open(station)
	var pickers := _pickers()
	if pickers.size() != 2 or not _choose(pickers[0], NOTE): return _fail("the note cannot be chosen as a source")
	if not _write(0, CLAIM): return false
	pickers[1].select(2)
	for control: Node in station.features.get_children():
		if control is SpinBox: control.value = 2
	if not _press("Preview citation") or not _press("Save citation locally"): return false
	return _said("Local citation saved. No external verification performed.")

# A saved draft, a saved volume, and one focus session ended early. No session is left running.
func _poolnet() -> bool:
	station.poolnet_panel.open(station)
	if not _press("Open quiet writing room") or not _write(0, WRITING): return false
	for control: Node in station.features.get_children():
		if control is CheckButton: control.button_pressed = true
	if not _press("Save draft and preferences") or not _said("Draft and preferences saved locally."): return false
	station.poolnet_panel.open(station)
	if not _press("Save ventilation volume") or not _said("Volume saved; playback is never automatic."): return false
	if not _press("Start quiet focus session") or not _said("Focus started locally."): return false
	return _press("End early and record elapsed time") and _said("Session recorded locally.")

func _colony() -> bool:
	station._select("botanical")
	if not _press("Colony simulation") or not _press("Start the colony clock"): return false
	if not _said("Colony clock started (simulation)."): return false
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and control.text.begins_with("Save job for "):
			var jobs := _before(control.text) as OptionButton
			if jobs == null or jobs.item_count < 2: return _fail("no job to choose")
			jobs.select((jobs.selected + 1) % jobs.item_count)
			control.pressed.emit()
			return station.status.text.ends_with("(simulation).") or _fail("the job was not saved")
	return _fail("no job can be saved")

# Walk one passage from the hub and furnish the nook there.
func _wing() -> bool:
	station._select("backrooms")
	if not _press("Generated wings") or not _press_first("Walk "): return false
	var items := _before("Save wing nook") as OptionButton
	if items == null or items.item_count < 2: return _fail("no furnishing to choose")
	items.select((items.selected + 1) % items.item_count)
	return _press("Save wing nook") and (station.status.text.begins_with("Nook saved: ") or _fail("the nook was not saved"))

func _bundle() -> bool:
	station.world_packages_panel.open(station)
	if not _press("Install or update a manifest + tile bundle") or not _write(0, JSON.stringify(BUNDLE)): return false
	if not _press("Validate and preview bundle") or not _press("Approve bundle install"): return false
	return _said("Bundle saved to the local catalog.")

func _fail(what: String) -> bool:
	if problem.is_empty(): problem = what
	return false

func _said(line: String) -> bool:
	return station.status.text == line or _fail("expected the line '%s'" % line)

func _fields() -> Array:
	return station.features.get_children().filter(func(control: Node) -> bool: return control is LineEdit)

func _pickers() -> Array:
	return station.features.get_children().filter(func(control: Node) -> bool: return control is OptionButton)

func _type(index: int, copy: String) -> bool:
	var fields := _fields()
	if index >= fields.size(): return _fail("no field to type '%s' into" % copy)
	fields[index].text = copy
	return true

func _write(index: int, copy: String) -> bool:
	var areas: Array = station.features.get_children().filter(func(control: Node) -> bool: return control is TextEdit)
	if index >= areas.size(): return _fail("no text area to write '%s' into" % copy.substr(0, 30))
	areas[index].text = copy
	return true

# Choose the line of a picker that says exactly this, the way a pick from its menu does.
func _choose(picker: OptionButton, line: String) -> bool:
	for index: int in picker.item_count:
		if picker.get_item_text(index) == line:
			picker.select(index)
			picker.item_selected.emit(index)
			return true
	return _fail("no line '%s' in a picker" % line)

# The control right before a button with this caption.
func _before(caption: String) -> Node:
	var before: Node = null
	for control: Node in station.features.get_children():
		if control is Button and control.text == caption: return before
		before = control
	return null

func _press(caption: String) -> bool:
	return _press_where(func(text: String) -> bool: return text == caption, "says '%s'" % caption)

func _press_first(start: String) -> bool:
	return _press_where(func(text: String) -> bool: return text.begins_with(start), "starts with '%s'" % start)

func _press_holding(part: String) -> bool:
	return _press_where(func(text: String) -> bool: return text.contains(part), "holds '%s'" % part)

func _press_where(fits: Callable, what: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not control.disabled and fits.call(control.text):
			control.pressed.emit()
			return true
	return _fail("no enabled button %s" % what)
