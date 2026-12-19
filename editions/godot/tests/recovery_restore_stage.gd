extends SceneTree
## One stage per engine process. Every stage loads the real desktop scene and presses its
## own buttons, switches and forms. The native file chooser cannot be driven headless, so the
## check stages open the confirmation screen for a path given on the command line.

const Station = preload("res://Main.tscn")
const FIRST := "Restore traveler"
const RENAMED := "Renamed traveler"
const DONE_TITLE := "Finished before the copy"
const OPEN_TITLE := "Queued before the copy"
const RUN := "Approve exact input and run"
const HANDOFF := "Approve sample for one offline worker run"
const REVOKE := "Revoke worker approval"
const RESULT := "Original passed: false\nDraft passed: true"
const ARCADE := "Run the offline Arcade sample"
const CHAT := "Ollama text chat"
const CLAUDE := "Claude API"
const NOT_A_COPY := "This is not a paused recovery copy without a saved worker approval."

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() < 2 or args.size() > 3 or args[0] != "--recovery-restore-stage" or core.profile.read_only:
		printerr("Recovery restore stage needs one stage name and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var path := args[2] if args.size() == 3 else ""
	var ok := false
	match args[1]:
		"prepare": ok = _prepare(station)
		"check": ok = _check(station,path,true)
		"check-live": ok = _check(station,path,false)
		"restored": ok = _restored(station)
		"resume": ok = _resume(station)
	if ok: print("RECOVERY_RESTORE_OK:" + args[1])
	else: printerr("Recovery restore stage failed: ", args[1], " | ", station.status.text)
	quit(0 if ok else 1)

# Build a profile with history worth keeping, then save a recovery copy with the desktop button.
func _prepare(station: Node) -> bool:
	if not station.workbench.tasks().is_empty() or not station.multiverse.roster.members().is_empty(): return false
	station._custom_crew_panel()
	var name_field := _last_field(station)
	if name_field == null: return false
	name_field.text = FIRST
	if not _press(station,"Create local traveler") or station.multiverse.roster.members().size() != 1: return false
	var id := str(station.multiverse.roster.members()[0].id)
	# One grant that stays, one grant that is taken back, and one default that is switched off.
	station._crew_permissions()
	if not _toggle(station,FIRST,ARCADE,true) or not _toggle(station,FIRST,CHAT,true): return false
	if not _toggle(station,FIRST,CHAT,false) or not _toggle(station,"Moss",CLAUDE,false): return false
	if not _queue(station,DONE_TITLE,FIRST) or not _open(station,1,DONE_TITLE,"queued") or not _press(station,RUN): return false
	if station.workbench.task(1).get("state") != "done" or station.workbench.task(1).get("crew") != id: return false
	station._custom_crew_panel()
	var rename_field := _first_field(station)
	if rename_field == null or rename_field.text != FIRST: return false
	rename_field.text = RENAMED
	if not _press(station,"Rename " + FIRST): return false
	if str(station.multiverse.roster.members()[0].id) != id or station.multiverse.roster.members()[0].name != RENAMED: return false
	# A second task stays queued with a saved worker approval. The copy must leave the approval out.
	if not _queue(station,OPEN_TITLE,"June") or not _open(station,2,OPEN_TITLE,"queued") or not _press(station,HANDOFF): return false
	if int(station.profile.state.worker_handoff.get("id",0)) != 2 or station.workbench.board.paused: return false
	station._settings()
	if not _press(station,"Make a local recovery copy…"): return false
	var live := ProjectSettings.globalize_path(station.profile.path)
	var before := FileAccess.get_file_as_bytes(live)
	if before.is_empty() or not _press(station,"Save recovery copy"): return false
	var saved := ""
	for control: Node in station.features.get_children():
		if control is Label and control.text.ends_with("profile.json"): saved = control.text
	# Saving the copy changes neither the live file nor the running profile.
	return (FileAccess.file_exists(saved) and saved != live and FileAccess.get_file_as_bytes(live) == before
		and int(station.profile.state.worker_handoff.get("id",0)) == 2 and not station.workbench.board.paused
		and _button(station,"Copy file path"))

# Confirm reading one selected file and compare what the desktop reports.
func _check(station: Node, path: String, expect_copy: bool) -> bool:
	if path.is_empty(): return false
	station._review_recovery_copy(path)
	if not _shows(station,path) or not _press(station,"Read and check this copy"): return false
	if not expect_copy:
		return _shows(station,NOT_A_COPY) and not _shows(station,"Readable paused Workbench; no saved worker approval.")
	var counts := "%d notes · 2 tasks · 1 queued · 0 would be marked interrupted on reopen" % station.profile.state.notes.size()
	return (_shows(station,"Readable paused Workbench; no saved worker approval.") and _shows(station,counts)
		and _shows(station,"Nothing was restored. This check does not guarantee an older build can open the copy."))

# The restored copy opens paused, with its history, identity and switches as they were saved.
func _restored(station: Node) -> bool:
	if not station.workbench.board.paused or not station.profile.state.worker_handoff.is_empty(): return false
	station._task_board()
	if not _button(station,"Resume dispatch") or _button(station,"Pause dispatch and cancel reply"): return false
	if not _open(station,1,DONE_TITLE,"done") or not _shows(station,RESULT) or not _owner_line(station,1,"done"): return false
	if not _open(station,2,OPEN_TITLE,"queued") or not _shows(station,"Dispatch is paused."): return false
	for caption: String in [RUN,HANDOFF,REVOKE]:
		if _button(station,caption): return false
	station._custom_crew_panel()
	var field := _first_field(station)
	if field == null or field.text != RENAMED or station.multiverse.roster.members().size() != 1: return false
	station._crew_permissions()
	return (_switch(station,RENAMED,ARCADE) == 1 and _switch(station,RENAMED,CHAT) == 0
		and _switch(station,"Moss",CLAUDE) == 0 and _switch(station,"June",CLAUDE) == 1
		and _switch(station,FIRST,ARCADE) == -1)

# Dispatch resumes only when its button is pressed; the queued task then needs a fresh approval.
func _resume(station: Node) -> bool:
	station._task_board()
	if not _press(station,"Resume dispatch") or station.workbench.board.paused: return false
	if not _open(station,2,OPEN_TITLE,"queued") or _button(station,REVOKE) or not _press(station,RUN): return false
	return station.workbench.task(2).get("state") == "done" and _shows(station,RESULT)

func _queue(station: Node, heading: String, crew_name: String) -> bool:
	station._task_board()
	if not _press(station,"Queue a new task"): return false
	var options: Array = []
	for control: Node in station.features.get_children():
		if control is LineEdit: control.text = heading
		elif control is OptionButton: options.append(control)
	# The form lists recipe, Archive note, crew and prerequisite, in that order.
	if options.size() != 4: return false
	var picked := -1
	for index: int in range(options[2].item_count):
		var entry: String = options[2].get_item_text(index)
		if entry == crew_name or entry.begins_with(crew_name + " · "): picked = index
	if picked < 0: return false
	options[0].select(0)
	options[2].select(picked)
	options[3].select(0)
	var count: int = station.workbench.tasks().size()
	return _press(station,"Queue task") and station.workbench.tasks().size() == count + 1

func _open(station: Node, id: int, heading: String, state: String) -> bool:
	station._task_board()
	return _press(station,"#%d  %s · %s" % [id,heading,state])

# The task screen names its owner by the current display name and the end of the fixed ID.
func _owner_line(station: Node, id: int, state: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Label and control.text.begins_with("#%d · %s · " % [id,RENAMED]) and control.text.ends_with(" · " + state):
			return true
	return false

# Find one permission switch. Built-in crew switches follow a label with the crew name;
# a traveler's switch carries the display name in its own caption.
func _find_switch(station: Node, who: String, permission: String) -> CheckButton:
	var section := ""
	for control: Node in station.features.get_children():
		if control is Label: section = control.text
		elif control is CheckButton:
			if control.text == permission and section == who: return control
			if control.text.begins_with(who + " · ") and control.text.ends_with(" · " + permission): return control
	return null

func _toggle(station: Node, who: String, permission: String, allowed: bool) -> bool:
	var control := _find_switch(station,who,permission)
	if control == null or control.disabled or control.button_pressed == allowed: return false
	control.button_pressed = allowed
	return control.button_pressed == allowed and station.core.permissions.audit().size() > 0

func _switch(station: Node, who: String, permission: String) -> int:
	var control := _find_switch(station,who,permission)
	if control == null: return -1
	return 1 if control.button_pressed else 0

func _first_field(station: Node) -> LineEdit:
	for control: Node in station.features.get_children():
		if control is LineEdit: return control
	return null

func _last_field(station: Node) -> LineEdit:
	var found: LineEdit = null
	for control: Node in station.features.get_children():
		if control is LineEdit: found = control
	return found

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
