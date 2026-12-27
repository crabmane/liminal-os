extends "res://tests/packaged_traveler_stage.gd"
## The keyboard journey in fixtures/packaged-busy.json, on the real desktop scene: the traveler
## stage with this journey's word and the HR Department's list of leads. The stand-in for the
## model holds its answers. It is told to let one go, and tells that a request has come, by
## files in the folder that packaged_busy_source_smoke.py names in LIMINAL_STAND_IN_GATE.

func _word() -> String:
	return "busy"

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() != 2 or args[0] != "--packaged-busy-stage" or args[1] != "compact-hire":
		await super()
		return
	var core := root.get_node_or_null("LiminalCore")
	var plan: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/packaged-busy.json"))
	if core == null or core.profile.read_only or not plan is Dictionary or not plan.get("first") is Array:
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	root.size = Vector2i(960,600)
	await process_frame
	await process_frame
	for step: Dictionary in plan.first.slice(0,12):
		if step.has("saves"):
			quit(1)
			return
		if step.key == "type":
			for letter: String in step.text: _letter(station,letter)
		else:
			for press in int(step.times):
				_key(station,step.key)
				await process_frame
		await process_frame
		await process_frame
		var focus: String = _where(station)
		if focus != step.focus or station.title.text != step.title or station.status.text != step.status or FileAccess.file_exists(PROFILE):
			printerr("Compact Busy route changed before hire: ",step.name," | ",focus)
			quit(1)
			return
		if station.keyboard_hint.visible:
			var frame := root.get_visible_rect().grow(0.5)
			var scroll := station.features.get_parent() as ScrollContainer
			var caption: Rect2 = station.keyboard_hint.get_global_rect()
			var keyboard: Control = root.gui_get_focus_owner()
			if not frame.encloses(caption) or not frame.encloses(station.status.get_global_rect()) or caption.end.y > scroll.get_global_rect().position.y or scroll.size.y <= 0:
				printerr("Compact Busy focus caption clips the panel or status.")
				quit(1)
				return
			if keyboard != null and station.features.is_ancestor_of(keyboard) and not scroll.get_global_rect().grow(0.5).encloses(keyboard.get_global_rect()):
				printerr("Compact Busy focused control is outside its scroll area.")
				quit(1)
				return
	if station.keyboard_hint.text != "Keyboard focus: Hire sub-agent":
		quit(1)
		return
	# Stop before Hire. This compact rehearsal must never persist a record.
	print("GODOT_PACKAGED_BUSY_COMPACT_FOCUS_OK")
	quit(0)

func _gate(name: String) -> String:
	return OS.get_environment("LIMINAL_STAND_IN_GATE").path_join(name)

func _answer() -> void:
	FileAccess.open(_gate("go"),FileAccess.WRITE).close()

func _asked(step: Dictionary) -> void:
	if step.get("saves") not in ["dispatch","ask"]: return
	var tries := 0
	while not FileAccess.file_exists(_gate(step.saves)) and tries < 200:
		await create_timer(0.05).timeout
		tries += 1

func _where(station: Node) -> String:
	var at := station.get_viewport().gui_get_focus_owner()
	if at is OptionButton and at.item_count > 0 and at.get_item_text(0) == "Reports to June":
		assert(station.keyboard_hint.visible and station.keyboard_hint.text == "Keyboard focus: Lead agent")
		return "lead: " + at.get_item_text(maxi(at.selected,0))
	var focus: String = super(station)
	var caption := ""
	if station.title.text == "Multiverse World Directory" and focus in ["Shared Crew Quarters", "Crew Permissions", "HR Department"]:
		caption = focus
		if focus != "Shared Crew Quarters":
			assert(station.features.get_child(0).text == "Crew Quarters optional chat")
			assert(Array(station.features.get_children()).any(func(control: Node) -> bool:
				return control is Label and control.text == "Optional model chat. One request at a time. No files, tools, shell, or automatic dispatch. Their jobs on the task board are separate offline recipes."))
	elif station.title.text == "07  HR Department" and focus == "LineEdit":
		caption = "Sub-agent name"
	elif station.title.text == "07  HR Department" and focus == "Hire sub-agent":
		caption = focus
	if not caption.is_empty():
		assert(station.keyboard_hint.visible and station.keyboard_hint.focus_mode == Control.FOCUS_NONE and station.keyboard_hint.text == "Keyboard focus: " + caption)
	return focus
