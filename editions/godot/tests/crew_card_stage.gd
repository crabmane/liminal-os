extends SceneTree
## One stage per engine process, all against the same disposable profile.
## Every stage loads the real desktop scene, opens Crew Quarters from the World Directory and
## presses its own buttons. The native file chooser cannot be driven in a headless engine
## process, so each stage answers the chooser's own signal with a path, as a selection would.
## A stage reports what the screens showed; the driver decides whether that is right.

const Station = preload("res://Main.tscn")
const PANEL := "Crew Quarters · Local Identities"
const FILE := "Crew Quarters · Electron Crew File"
const REVIEW := "Crew Quarters · Review Identity"
const CHOOSE := "Read an Electron crew file"
const READ := "Read this crew file"

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 3 or args[0] != "--crew-card-stage" or core.profile.read_only:
		printerr("Crew card stage needs one stage name and one plan file, and must own the profile.")
		quit(2)
		return
	var plan: Variant = JSON.parse_string(FileAccess.get_file_as_string(args[2]))
	var station: Node = Station.instantiate()
	root.add_child(station)
	var seen: Variant = null
	match args[1]:
		"refused": if plan is Array: seen = _refused(station,plan)
		"listed": if plan is Dictionary: seen = _listed(station,plan)
		"backed": if plan is Dictionary: seen = _backed(station,plan)
		"adopt": if plan is Dictionary: seen = _adopt(station,core,plan)
		"kept": if plan is Dictionary: seen = _kept(station,core,plan)
		"full": if plan is Dictionary: seen = _full(station,plan)
	if seen == null:
		printerr("Crew card stage failed: ", args[1], " | ", station.title.text, " | ", station.status.text)
		quit(1)
		return
	print("CREW_CARD_SEEN:" + JSON.stringify(seen))
	quit(0)

# Choose each path in turn and ask for it to be read.
func _refused(station: Node, paths: Array) -> Variant:
	var seen := []
	for path: Variant in paths:
		station.status.text = ""
		if not _choose(station,str(path)) or not _press(station,READ): return null
		seen.append({"title":station.title.text,"status":station.status.text,"reviews":_reviews(station)})
	return {"seen":seen,"roster":station.multiverse.roster.members()}

# What the list shows for one file.
func _listed(station: Node, plan: Dictionary) -> Variant:
	if not _choose(station,plan.path): return null
	var asked := {"title":station.title.text,"labels":_labels(station),"buttons":_buttons(station)}
	if not _press(station,READ): return null
	return {"asked":asked,"title":station.title.text,"info":station.info.text,"status":station.status.text,
		"labels":_labels(station),"buttons":_buttons(station),"roster":station.multiverse.roster.members()}

# Every way out of the three screens, one after another.
func _backed(station: Node, plan: Dictionary) -> Variant:
	var titles := []
	if not _choose(station,plan.path) or not _press(station,"Back without reading"): return null
	titles.append(station.title.text)
	if not _choose(station,plan.path) or not _press(station,READ) or not _press(station,"Back without adding"): return null
	titles.append(station.title.text)
	if not _choose(station,plan.path) or not _press(station,READ) or not _press(station,plan.review): return null
	titles.append(station.title.text)
	if not _press(station,"Back to the crew file"): return null
	titles.append(station.title.text)
	var offered := _reviews(station)
	if not _press(station,"Back without adding"): return null
	titles.append(station.title.text)
	return {"titles":titles,"offered":offered,"roster":station.multiverse.roster.members()}

# Review one identity, approve it, then read the same file again.
func _adopt(station: Node, core: Node, plan: Dictionary) -> Variant:
	if not _choose(station,plan.path) or not _press(station,READ) or not _press(station,plan.review): return null
	var review := {"title":station.title.text,"info":station.info.text,"labels":_labels(station),"buttons":_buttons(station)}
	# The file may change after it was read; what was reviewed is what must be added.
	if plan.has("swap"):
		var changed := FileAccess.open(plan.path,FileAccess.WRITE)
		if changed == null: return null
		changed.store_string(plan.swap)
		changed.close()
	station.status.text = ""
	if not _press(station,plan.add): return null
	var after := {"title":station.title.text,"status":station.status.text}
	var again := []
	if after.title == PANEL:
		if not _choose(station,plan.path) or not _press(station,READ): return null
		again = [_labels(station),_reviews(station)]
	return {"review":review,"after":after,"again":again,"roster":station.multiverse.roster.members(),
		"facts":_facts(station,core,plan.id)}

# After a restart: still there, renamed through the screen, boarded through the directory.
func _kept(station: Node, core: Node, plan: Dictionary) -> Variant:
	var before := {"roster":station.multiverse.roster.members(),"label":station.multiverse.rider_label(plan.id)}
	if not _crew(station): return null
	var field: LineEdit = null
	for control: Node in station.features.get_children():
		if control is LineEdit and control.text == plan.name: field = control
	if field == null: return null
	field.text = plan.renamed
	station.status.text = ""
	if not _press(station,"Rename " + plan.name): return null
	var renamed: String = station.status.text
	station._world_panel()
	var riders: OptionButton = null
	for control: Node in station.features.get_children():
		if control is OptionButton: riders = control
	if riders == null: return null
	var picked := -1
	for index in riders.item_count:
		if riders.get_item_text(index) == plan.renamed: picked = index
	if picked < 0: return null
	riders.item_selected.emit(picked)
	station.status.text = ""
	if not _press(station,"Board to " + station.world_registry.world(plan.stop).name): return null
	return {"before":before,"renamed":renamed,"boarded":station.status.text,"roster":station.multiverse.roster.members(),
		"ride":station.multiverse.visitor(plan.id).ride,"last_rider":station.multiverse.ledger.log.back().rider,
		"facts":_facts(station,core,plan.id)}

# Fill the roster through its own button, then try to add one more from the file.
func _full(station: Node, plan: Dictionary) -> Variant:
	for index in int(plan.fill):
		if not _crew(station): return null
		var field: LineEdit = null
		for control: Node in station.features.get_children():
			if control is LineEdit and control.placeholder_text == "New crew display name": field = control
		if field == null: return null
		field.text = "Filler %d" % index
		if not _press(station,"Create local traveler"): return null
	var filled: int = station.multiverse.roster.members().size()
	if not _choose(station,plan.path) or not _press(station,READ) or not _press(station,plan.review): return null
	station.status.text = ""
	if not _press(station,plan.add): return null
	return {"filled":filled,"title":station.title.text,"status":station.status.text,"count":station.multiverse.roster.members().size(),
		"has":station.multiverse.roster.has(plan.id)}

# What this profile lets the traveler do, and where they are.
func _facts(station: Node, core: Node, id: String) -> Dictionary:
	var gates := {}
	for provider: String in ["ollama","offline_fixture","local_model","local_worker","claude","openai"]:
		gates[provider] = core.permissions.check(id,provider,false).get("ok",false)
	return {"on_roster":station.multiverse.roster.has(id),"label":station.multiverse.rider_label(id),
		"world":station.multiverse.visitor(id).get("world",""),"rules":core.permissions.rules(id),"gates":gates,
		"unreadable":core.permissions.unreadable()}

func _crew(station: Node) -> bool:
	station._world_panel()
	return _press(station,"Manage local crew identities") and station.title.text == PANEL

# Press the button that opens the file chooser, and answer the chooser with this path.
func _choose(station: Node, path: String) -> bool:
	if not _crew(station) or not _press(station,CHOOSE): return false
	var chooser := _chooser(station)
	if chooser == null: return false
	chooser.file_selected.emit(path)
	return station.title.text == FILE

func _chooser(station: Node) -> FileDialog:
	for child: Node in station.get_children():
		if child is FileDialog and not child.is_queued_for_deletion(): return child
	return null

func _reviews(station: Node) -> Array:
	var found := []
	for caption: String in _buttons(station):
		if caption.begins_with("Review ") or caption.begins_with("Add "): found.append(caption)
	return found

func _buttons(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton): found.append(control.text)
	return found

func _labels(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is Label: found.append(control.text)
	return found

func _press(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not control.is_queued_for_deletion() and not control.disabled and control.text == caption:
			control.pressed.emit()
			return true
	return false
