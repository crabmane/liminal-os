extends SceneTree
## One stage per engine process, all against the same disposable profile.
## Every stage loads the real desktop scene, opens Crew Quarters from the World Directory and
## presses its own buttons: a traveler is made in the field there, exported with the button
## beside their name, reviewed, and saved with a second press. Staff are hired and let go at
## the HR desk. A stage reports what the screens showed; the driver decides whether that is
## right, and reads the saved file itself.

const Station = preload("res://Main.tscn")
const CrewCard = preload("res://src/crew_card.gd")
const PANEL := "Crew Quarters · Local Identities"
const NEW_NAME := "New crew display name"

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 3 or args[0] != "--crew-card-export-stage" or core.profile.read_only:
		printerr("Crew card export stage needs one stage name and one plan file, and must own the profile.")
		quit(2)
		return
	var plan: Variant = JSON.parse_string(FileAccess.get_file_as_string(args[2]))
	var station: Node = Station.instantiate()
	root.add_child(station)
	var seen: Variant = null
	if plan is Dictionary:
		match args[1]:
			"made": seen = _made(station,plan)
			"backed": seen = _backed(station,plan)
			"saved": seen = _saved(station,plan)
			"stale": seen = _stale(station,plan)
			"observer": seen = _observer(station,plan)
			"hired": seen = _hired(station,plan)
			"dismissed": seen = _dismissed(station,plan)
	if seen == null:
		printerr("Crew card export stage failed: ", args[1], " | ", station.title.text, " | ", station.status.text)
		quit(1)
		return
	print("CREW_CARD_EXPORT_SEEN:" + JSON.stringify(seen))
	quit(0)

# Type each name into the field and press the button under it.
func _made(station: Node, plan: Dictionary) -> Variant:
	var said := []
	for name: Variant in plan.names:
		if not _crew(station): return null
		var field := _field(station,NEW_NAME)
		if field == null: return null
		field.text = str(name)
		station.status.text = ""
		if not _press(station,"Create local traveler"): return null
		said.append(station.status.text)
	if not _crew(station): return null
	return {"said":said,"buttons":_buttons(station),"roster":station.multiverse.roster.members()}

# Open the review and leave it without saving.
func _backed(station: Node, plan: Dictionary) -> Variant:
	if not _review(station,plan.name): return null
	var review := _screen(station)
	if not _press(station,"Back without saving"): return null
	return {"review":review,"after":station.title.text,"roster":station.multiverse.roster.members()}

# Open the review, save, and go back to the list.
func _saved(station: Node, plan: Dictionary) -> Variant:
	if not _review(station,plan.name): return null
	var review := _screen(station)
	station.status.text = ""
	if not _press(station,"Save crew file for " + plan.name): return null
	var saved := _screen(station)
	# The copy button is pressed for what it does to the screen; a headless engine has no clipboard.
	if not _press(station,"Copy file path"): return null
	var copied := _screen(station)
	if not _press(station,"Back to Local Identities"): return null
	return {"review":review,"saved":saved,"copied":copied,"after":station.title.text,"roster":station.multiverse.roster.members()}

# The traveler is renamed after the review was shown; the reviewed text no longer describes them.
func _stale(station: Node, plan: Dictionary) -> Variant:
	if not _review(station,plan.name): return null
	var id := _id(station,plan.name)
	var renamed: Dictionary = station.multiverse.roster.rename(id,plan.renamed)
	if not renamed.get("ok",false): return null
	station.status.text = ""
	if not _press(station,"Save crew file for " + plan.name): return null
	return {"after":_screen(station),"roster":station.multiverse.roster.members()}

# The profile stops being this window's to write after the review was shown.
func _observer(station: Node, plan: Dictionary) -> Variant:
	if not _review(station,plan.name): return null
	station.profile.read_only = true
	station.status.text = ""
	var pressed := _press(station,"Save crew file for " + plan.name)
	var after := _screen(station)
	station.profile.read_only = false
	return {"after":after} if pressed else null

# Hire one sub-agent at the HR desk, then look at the list of identities.
func _hired(station: Node, plan: Dictionary) -> Variant:
	station._hr_department()
	var field := _field(station,"Sub-agent name")
	if field == null: return null
	field.text = plan.name
	station.status.text = ""
	if not _press(station,"Hire sub-agent"): return null
	var said: String = station.status.text
	if not _crew(station): return null
	return {"said":said,"buttons":_buttons(station),"roster":station.multiverse.roster.members()}

# Open the review for a sub-agent, let them go at the HR desk, and come back to the same press.
func _dismissed(station: Node, plan: Dictionary) -> Variant:
	if not _review(station,plan.name): return null
	var id := _id(station,plan.name)
	var reviewed: String = _labels(station).back()
	station._hr_department()
	station.status.text = ""
	if not _press(station,"Fire sub-agent") or not _press(station,"Confirm firing"): return null
	var said: String = station.status.text
	# The press a person could still make on a review they left open.
	var late: Dictionary = CrewCard.save_export(station.profile,station.multiverse.roster,id,reviewed)
	var fresh: Dictionary = CrewCard.preview_export(station.multiverse.roster,id)
	if not _crew(station): return null
	return {"said":said,"late":late,"fresh":fresh,"buttons":_buttons(station),"roster":station.multiverse.roster.members()}

func _crew(station: Node) -> bool:
	station._world_panel()
	return _press(station,"Manage local crew identities") and station.title.text == PANEL

func _review(station: Node, name: String) -> bool:
	station.status.text = ""
	return _crew(station) and _press(station,"Export " + name + " for the Electron edition") and station.title.text != PANEL

func _id(station: Node, name: String) -> String:
	for row: Dictionary in station.multiverse.roster.members():
		if row.name == name: return row.id
	return ""

func _screen(station: Node) -> Dictionary:
	return {"title":station.title.text,"status":station.status.text,"labels":_labels(station),"buttons":_buttons(station)}

func _field(station: Node, placeholder: String) -> LineEdit:
	for control: Node in station.features.get_children():
		if control is LineEdit and not control.is_queued_for_deletion() and control.placeholder_text == placeholder: return control
	return null

func _buttons(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not control.is_queued_for_deletion(): found.append(control.text)
	return found

func _labels(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is Label and not control.is_queued_for_deletion(): found.append(control.text)
	return found

func _press(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not control.is_queued_for_deletion() and not control.disabled and control.text == caption:
			control.pressed.emit()
			return true
	return false
