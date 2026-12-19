extends SceneTree
## One stage per engine process, all against the same disposable profile.
## Every stage loads the real desktop scene and uses each screen's own fields and buttons.

const Station = preload("res://Main.tscn")
const NOTE := "Opening plan"
const BRIEF := "Check the loading dock before nine."
const NOTES := "Platform 4, window seat."
const ASSIGNED := "Crew assignment saved. Existing permissions are unchanged."
const BRIEFED := "Department brief saved locally."
const DESKED := "Carriage desk saved locally."
const REMEMBERED := "Local reference saved. No model request was sent."
const LEDGER_NOTICE := "The saved department ledger uses a format this build cannot read. What could be read is shown and nothing will be saved over it."
const LEDGER_REFUSED := "The saved department ledger uses a format this build cannot read. Nothing was changed."
const DESK_NOTICE := "This saved carriage desk uses a format this build cannot read. What could be read is shown and nothing will be saved over it."
const DESK_REFUSED := "This saved carriage desk uses a format this build cannot read. Nothing was changed."
const MEMORY_NOTICE := "These saved memory references use a format this build cannot read. What could be read is shown and nothing will be saved over them."
const MEMORY_REFUSED := "These saved memory references use a format this build cannot read. Nothing was changed."

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 2 or args[0] != "--saved-rows-guard-stage" or core.profile.read_only:
		printerr("Saved rows guard stage needs one stage name and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		"fill": ok = _fill(station)
		"ledger": ok = _ledger(station)
		"desk": ok = _desk(station)
		"desk-plan": ok = _desk_plan(station)
		"memory": ok = _memory(station)
		"readable": ok = _readable(station)
	if ok: print("SAVED_ROWS_GUARD_OK:" + args[1])
	else: printerr("Saved rows guard stage failed: ", args[1], " | ", station.status.text)
	quit(0 if ok else 1)

# A fresh profile: one Archive note, June moved to Creative, a Research brief, a carriage desk
# notebook for you and one reviewed memory reference for June.
func _fill(station: Node) -> bool:
	station._archive()
	var heading := _line(station)
	var body := _text(station)
	if heading == null or body == null: return false
	heading.text = NOTE
	body.text = "Doors open at nine."
	if not _press(station,"Save note") or station.status.text != "Saved note: " + NOTE: return false
	if _assigned(station,"June") != "Research" or not _assign(station,"June","Creative") or station.status.text != ASSIGNED: return false
	if not _brief(station,BRIEF) or station.status.text != BRIEFED: return false
	if not _notebook(station,NOTES) or station.status.text != DESKED: return false
	if not _remember(station,0) or station.status.text != REMEMBERED: return false
	return _references(station) == ["Decision: %s (current)" % NOTE]

# Opened on a department ledger in another format. Report what the screens show, then save one
# unrelated assignment whatever they show, so the orchestrator sees what a change does to the file.
func _ledger(station: Node) -> bool:
	station._afterhours_floor()
	var seen := {"notice": _shows(station,LEDGER_NOTICE)}
	seen["june"] = _assigned(station,"June")
	seen["assign_notice"] = _shows(station,LEDGER_NOTICE)
	station._department("research")
	var brief := _text(station)
	seen["brief_notice"] = _shows(station,LEDGER_NOTICE)
	seen["brief"] = "" if brief == null else brief.text.left(40)
	seen["saved"] = _assign(station,"Kit","Operations")
	seen["status"] = station.status.text
	print("SAVED_ROWS_SEEN:" + JSON.stringify(seen))
	return (seen.notice and seen.assign_notice and seen.brief_notice and seen.saved
		and seen.status == LEDGER_REFUSED and _assigned(station,"Kit") == "Engineering")

# Opened on a carriage desk row in another format. Type a new line and save it whatever is shown.
func _desk(station: Node) -> bool:
	station._rail_workspace("you")
	var notebook := _text(station)
	var seen := {"notice": _shows(station,DESK_NOTICE), "notes": "" if notebook == null else notebook.text.left(40)}
	if notebook != null: notebook.text = "A new line."
	seen["saved"] = _press(station,"Save carriage desk")
	seen["status"] = station.status.text
	print("SAVED_ROWS_SEEN:" + JSON.stringify(seen))
	return seen.notice and seen.saved and seen.status == DESK_REFUSED

# Opened on a carriage desk row that is not a set of fields. Save a destination for the same
# traveler, which is kept in the same row.
func _desk_plan(station: Node) -> bool:
	station._rail_workspace("you")
	var seen := {"notice": _shows(station,DESK_NOTICE)}
	station._journey_plan("you")
	var picker: OptionButton = null
	for control: Node in station.features.get_children():
		if control is OptionButton: picker = control as OptionButton
	var wanted := str(station.world_registry.world("eternal-transit").name)
	seen["saved"] = false
	if picker != null:
		for index: int in picker.item_count:
			if picker.get_item_text(index) == wanted:
				picker.select(index)
				seen["saved"] = _press(station,"Preview route") and _press(station,"Save this destination")
	seen["status"] = station.status.text
	print("SAVED_ROWS_SEEN:" + JSON.stringify(seen))
	return seen.notice and seen.saved and seen.status == DESK_REFUSED

# Opened on June's memory references in another format. Add one reference and, where one is
# listed, remove the first, whatever is shown.
func _memory(station: Node) -> bool:
	var listed := _references(station)
	var seen := {"notice": _shows(station,MEMORY_NOTICE), "listed": listed.size()}
	seen["added"] = _remember(station,1)
	seen["add_status"] = station.status.text
	var first := _references(station)
	seen["remove_status"] = ""
	if not first.is_empty():
		seen["removed"] = (_press(station,first[0]) and _press(station,"Remove reference…")
			and _press(station,"Remove reference only"))
		seen["remove_status"] = station.status.text
	print("SAVED_ROWS_SEEN:" + JSON.stringify(seen))
	return (seen.notice and seen.added and seen.add_status == MEMORY_REFUSED
		and (first.is_empty() or (seen.removed and seen.remove_status == MEMORY_REFUSED)))

# The same records in the supported format are read as saved and one more change to each is saved.
func _readable(station: Node) -> bool:
	station._afterhours_floor()
	if _shows(station,LEDGER_NOTICE) or _assigned(station,"June") != "Creative": return false
	if _shows(station,LEDGER_NOTICE): return false
	station._department("research")
	var brief := _text(station)
	if brief == null or brief.text != BRIEF or _shows(station,LEDGER_NOTICE): return false
	if not _assign(station,"Kit","Operations") or station.status.text != ASSIGNED: return false
	station._rail_workspace("you")
	var notebook := _text(station)
	if notebook == null or notebook.text != NOTES or _shows(station,DESK_NOTICE): return false
	if not _notebook(station,NOTES + " Second line.") or station.status.text != DESKED: return false
	if _references(station) != ["Decision: %s (current)" % NOTE] or _shows(station,MEMORY_NOTICE): return false
	if not _remember(station,1) or station.status.text != REMEMBERED: return false
	return _references(station) == ["Preference: %s (current)" % NOTE, "Decision: %s (current)" % NOTE]

# The department a crew member's picker shows on the assignment screen.
func _assigned(station: Node, agent: String) -> String:
	station._assign_departments()
	var picker := _before(station,"Save %s’s department" % agent) as OptionButton
	return "" if picker == null else picker.get_item_text(picker.selected)

func _assign(station: Node, agent: String, department: String) -> bool:
	station._assign_departments()
	var picker := _before(station,"Save %s’s department" % agent) as OptionButton
	if picker == null: return false
	for index: int in picker.item_count:
		if picker.get_item_text(index) == department:
			picker.select(index)
			return _press(station,"Save %s’s department" % agent)
	return false

func _brief(station: Node, copy: String) -> bool:
	station._department("research")
	var brief := _text(station)
	if brief == null: return false
	brief.text = copy
	return _press(station,"Save department brief")

func _notebook(station: Node, copy: String) -> bool:
	station._rail_workspace("you")
	var notebook := _text(station)
	if notebook == null: return false
	notebook.text = copy
	return _press(station,"Save carriage desk")

# Review the one Archive note as the given memory type for June and save the reference.
func _remember(station: Node, kind: int) -> bool:
	station._agent_memory("June")
	if not _press(station,"Add a reviewed Archive reference"): return false
	var pickers: Array = station.features.get_children().filter(func(control: Node) -> bool: return control is OptionButton)
	if pickers.size() != 2 or pickers[0].item_count != 1 or pickers[0].get_item_text(0) != NOTE: return false
	pickers[1].select(kind)
	return _press(station,"Preview reference") and _press(station,"Save reviewed reference")

# The captions of June's listed references, in the order shown.
func _references(station: Node) -> Array:
	station._agent_memory("June")
	var captions := []
	for control: Node in station.features.get_children():
		if control is Button and (control.text.ends_with("(current)") or control.text.ends_with("(changed)") or control.text.ends_with("(missing)")):
			captions.append(control.text)
	return captions

# The control right before a button with this caption.
func _before(station: Node, caption: String) -> Node:
	var before: Node = null
	for control: Node in station.features.get_children():
		if control is Button and control.text == caption: return before
		before = control
	return null

func _line(station: Node) -> LineEdit:
	for control: Node in station.features.get_children():
		if control is LineEdit: return control
	return null

func _text(station: Node) -> TextEdit:
	for control: Node in station.features.get_children():
		if control is TextEdit: return control
	return null

func _press(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not control.disabled and control.text == caption:
			control.pressed.emit()
			return true
	return false

func _shows(station: Node, copy: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Label and control.text == copy: return true
	return false
