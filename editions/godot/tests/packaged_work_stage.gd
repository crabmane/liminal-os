extends "res://tests/packaged_keys_stage.gd"
## The keyboard journey in fixtures/packaged-work.json, on the real desktop scene, one engine
## process for each list. After each step the focus, the screen's title, the status line, the
## saved profile and the number of saved reports are printed for the driver, which checks them. "count:<list>" takes the
## same journey but presses each Tab stretch until the focus named by the fixture is reached and
## prints how many presses that took, so a changed screen shows its new counts.

const WORK := "res://tests/fixtures/packaged-work.json"

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	var plan: Variant = JSON.parse_string(FileAccess.get_file_as_string(WORK))
	var list := "" if args.size() != 2 else args[1].trim_prefix("count:")
	var lost_f6 := list == "lost-f6"
	var compact := list == "compact"
	var nexus_only := list == "nexus"
	if lost_f6 or compact or nexus_only: list = "first"
	if core == null or args.size() != 2 or args[0] != "--packaged-work-stage" or core.profile.read_only or not plan is Dictionary or not plan.get(list) is Array:
		printerr("Packaged work stage needs one list name, the fixture, and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	if compact:
		root.size = Vector2i(960,600)
		# Preserve the shipped fixed logical viewport/stretched canvas.
	await process_frame
	await process_frame
	# Native Work's initial positive Nexus gate uses this real visible
	# punctuation-free control; its safety description remains visible.
	var canonical_nexus: Dictionary = station.atlas.districts["nexus"]
	if station.title.text != "Nexus station" or not station.title.is_visible_in_tree() or station.directory.get_item_text(station.directory.selected) != "01  The Nexus" or not station.directory.is_visible_in_tree() or canonical_nexus.id != "nexus" or canonical_nexus.name != "The Nexus" or canonical_nexus.short != "THE NEXUS" or station.map.district_caption(canonical_nexus) != "01 NEXUS":
		printerr("Nexus map, picker or operational heading is not distinct, or its canonical identity changed.")
		quit(1)
		return
	var sample_button: Button
	var sample_notice: Label
	for child: Node in station.features.get_children():
		if child is Button and child.text == "Offline scripted sample check":
			sample_button = child
		if child is Label and child.text == "Uses scripted samples, not AI.":
			sample_notice = child
	var nexus_view := (station.features.get_parent() as ScrollContainer).get_global_rect().grow(0.5)
	if sample_button == null or sample_notice == null or sample_button.accessibility_description != sample_notice.text or sample_button.tooltip_text != sample_notice.text or not sample_button.is_visible_in_tree() or not sample_notice.is_visible_in_tree() or not nexus_view.encloses(sample_button.get_global_rect()) or not nexus_view.encloses(sample_notice.get_global_rect()) or sample_notice.focus_mode != Control.FOCUS_NONE:
		printerr("Nexus scripted sample control or visible accessible non-AI description is missing/clipped.")
		quit(1)
		return
	if nexus_only:
		# Use the real button's existing activation, not a test-only route.
		# Merely previewing the fixture must not run it or write a receipt.
		sample_button.pressed.emit()
		await process_frame
		await process_frame
		var sample_title: Label
		var back: Button
		for child: Node in station.features.get_children():
			if child is Label and child.text == "Arcade QA · offline fixture (not AI)": sample_title = child
			if child is Button and child.text == "Back to district": back = child
		if sample_title == null or not sample_title.is_visible_in_tree() or back == null or FileAccess.file_exists(PROFILE):
			printerr("The Nexus button failed to open the existing offline fixture preview, or changed the saved profile.")
			quit(1)
			return
		back.pressed.emit()
		await process_frame
		if station.title.text != "Nexus station" or FileAccess.file_exists(PROFILE):
			printerr("The existing fixture's Back button failed to return to unchanged Nexus.")
			quit(1)
			return
		print("PACKAGED_WORK_STAGE_OK:nexus")
		quit(0)
		return
	var index := 0
	for step: Dictionary in plan[list]:
		index += 1
		var times := int(step.times)
		if lost_f6 and index == 1: times = 0
		if args[1].begins_with("count:") and step.key.ends_with("Tab"):
			times = 0
			while times == 0 or (_where(station) != step.focus and times < 90):
				_key(station,step.key)
				await process_frame
				times += 1
		elif step.key == "type":
			for letter: String in step.text: _letter(station,letter)
		else:
			for press in times: _key(station,step.key)
		await process_frame
		await process_frame
		var saved: Variant = JSON.parse_string(FileAccess.get_file_as_string(PROFILE)) if FileAccess.file_exists(PROFILE) else null
		var folders := DirAccess.get_directories_at("user://")
		if station.keyboard_hint.focus_mode != Control.FOCUS_NONE:
			printerr("The keyboard focus caption became a Tab stop.")
			quit(1)
			return
		var hint: String = station.keyboard_hint.text if station.keyboard_hint.visible else ""
		if hint == "Keyboard focus: Queue a new task":
			var board_title: Label
			var non_ai: Label
			for child: Node in station.features.get_children():
				if child is Label and child.text == "Command Mode local scripted recipes":
					board_title = child
				if child is Label and child.text.begins_with("Queue bounded offline work, not AI."):
					non_ai = child
			if board_title == null or non_ai == null or not board_title.is_visible_in_tree() or not non_ai.is_visible_in_tree():
				printerr("Work board lost its exact scripted title or non-AI notice.")
				quit(1)
				return
			if not compact:
				var board_view := (station.features.get_parent() as ScrollContainer).get_global_rect().grow(0.5)
				if not board_view.encloses(board_title.get_global_rect()) or not board_view.encloses(non_ai.get_global_rect()):
					printerr("Work board title or non-AI notice is clipped at the observed action.")
					quit(1)
					return
		if compact and station.keyboard_hint.visible:
			var scroll := station.features.get_parent() as ScrollContainer
			var frame := root.get_visible_rect().grow(0.5)
			var caption: Rect2 = station.keyboard_hint.get_global_rect()
			var keyboard: Control = root.gui_get_focus_owner()
			if not frame.encloses(caption) or not frame.encloses(station.status.get_global_rect()) or caption.end.y > scroll.get_global_rect().position.y or scroll.size.y <= 0:
				printerr("The compact work focus caption clips the desk or warning: ",frame," caption=",caption," status=",station.status.get_global_rect()," scroll=",scroll.get_global_rect()," index=",index)
				quit(1)
				return
			if keyboard != null and station.features.is_ancestor_of(keyboard) and not scroll.get_global_rect().grow(0.5).encloses(keyboard.get_global_rect()):
				printerr("The focused compact work control is outside its scroll area: ",_where(station))
				quit(1)
				return

		print("PACKAGED_WORK_SEEN:" + JSON.stringify({"name":step.name, "times":times, "focus":_where(station), "title":station.title.text, "hint":hint,
			"status":station.status.text, "saved":saved, "reports":Array(folders).filter(func(folder: String) -> bool: return folder.begins_with("afterhours-report-")).size()}))
		if compact and index == 8:
			if hint != "Keyboard focus: Queue task" or saved != null:
				printerr("Compact work focus route changed.")
				quit(1)
				return
			break
		if lost_f6 and index == 9:
			# The real source scene reproduces the hosted photograph and
			# unchanged profile when initial directory navigation is lost.
			if station.title.text != "Crew Quarters · Local Identities" or station.status.text != "Godot preview · Own local profile" or saved != null or _where(station) != "nothing":
				printerr("Lost initial F6 did not reproduce the observed wrong route.")
				quit(1)
				return
			break
	print("PACKAGED_WORK_STAGE_OK:" + args[1])
	quit(0)

func _letter(station: Node, letter: String) -> void:
	for down: bool in [true,false]:
		var event := InputEventKey.new()
		event.keycode = OS.find_keycode_from_string(letter.to_upper())
		event.unicode = letter.unicode_at(0)
		event.pressed = down
		station.get_viewport().push_input(event)
