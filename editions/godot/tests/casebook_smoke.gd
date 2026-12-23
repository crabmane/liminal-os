extends SceneTree
## Run with -- --hr-smoke to use an isolated profile. The case of Platform 13: every state it can be
## in and every input is held to fixtures/casebook-parity.json, as the Electron edition's is
## (test/casebook.test.js); then it is played, put away and started over with the buttons of the
## real scene, where it must change no other part of the profile. No model, network, shell or user file.
const Station = preload("res://Main.tscn")
const Casebook = preload("res://src/casebook.gd")
const CasePanel = preload("res://src/casebook_panel.gd")
const NAMES := ["ticket","lead_where","lead_when","lead_how","rode","ending","shelved"]

var said := PackedStringArray()
var finished := false

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	if not "--hr-smoke" in OS.get_cmdline_user_args():
		quit(1)
		return
	_parity()
	_unreadable()
	var station := Station.instantiate()
	root.add_child(station)
	_screen(station)
	# A script error ends the check early and says nothing by itself.
	if not finished: said.append("The check did not reach its end.")
	for problem in said: printerr(problem)
	print("GODOT_CASEBOOK_OK" if said.is_empty() else "GODOT_CASEBOOK_FAILED")
	quit(0 if said.is_empty() else 1)

func _need(what: bool, message: String) -> void:
	if not what: said.append(message)

func _row(listed: Array) -> Variant:
	var raw := {}
	for index in NAMES.size(): raw[NAMES[index]] = listed[index]
	return Casebook.read(raw)

func _parity() -> void:
	var shared: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/casebook-parity.json"))
	_need(shared.states.size() == 130 and shared.inputs.size() == 36,"The fixture is not the whole one.")
	for state: Dictionary in shared.states:
		var row: Variant = _row(state.row)
		if row == null:
			said.append("A state cannot be read: " + str(state.row))
			continue
		var now := Casebook.open(row).map(func(move: Dictionary) -> Array:
			var ids: Variant = null if move.options == null else move.options.map(func(option: Dictionary) -> String: return option.id)
			return [move.at,move.lead,move.label,move.prompt,ids])
		var want: Array = state.now.map(func(move: Array) -> Array: return [move[0],move[1],shared.said[int(move[2])],shared.said[int(move[3])],move[4]])
		_need(now == want,"%s shows %s" % [state.row,now])
		for index in shared.inputs.size():
			var result := Casebook.step(row,shared.inputs[index])
			var gives: Array = state.gives[index]
			var next: Variant = result.row if result.ok else row
			_need((result.said if result.ok else result.error) == shared.said[int(gives[0])] and next == _row(shared.states[int(gives[1])].row),"%s, %s gives %s" % [state.row,shared.inputs[index],result])

func _unreadable() -> void:
	_need(Casebook.read(Casebook.START) == Casebook.START,"The untouched case cannot be read.")
	for change: Dictionary in [{"ticket":"lost"},{"lead_where":5},{"lead_when":-1},{"lead_how":1.5},{"lead_how":"1"},{"rode":2},{"rode":true},{"ending":"fire"},{"ending":3},{"shelved":null},{"more":1}]:
		_need(Casebook.read(Casebook.START.merged(change,true)) == null,"This was read as a case: " + str(change))
	var short := Casebook.START.duplicate()
	short.erase("ending")
	short["end"] = null
	_need(Casebook.read(short) == null and Casebook.read([]) == null and Casebook.read(null) == null,"A part that is no case was read.")

func _items(station: Node, kind: Variant) -> Array:
	return station.features.get_children().filter(func(item: Node) -> bool: return is_instance_of(item,kind) and not item.is_queued_for_deletion()).map(func(item: Control) -> String: return item.text)

func _press(station: Node, caption: String) -> void:
	for item: Node in station.features.get_children():
		if item is Button and not item.is_queued_for_deletion() and item.text == caption:
			item.pressed.emit()
			return
	said.append("Missing action " + caption)

func _screen(station: Node) -> void:
	var profile: RefCounted = station.profile
	_need(profile.path.begins_with("user://smoke-") and not profile.state.has(Casebook.SECTION),"The profile is not a new one.")
	var before := JSON.stringify(profile.state,"",true,true)
	station.colony_panel.open(station)
	_press(station,"Open the casebook")
	_need(_items(station,Label).slice(0,3) == [CasePanel.HEADING,CasePanel.NOTE,CasePanel.TICKET.booth],"The casebook did not open: " + str(_items(station,Label)))
	_need(_items(station,Button) == ["Take the ticket from the booth","Back to the colony simulation"],"The first page shows " + str(_items(station,Button)))
	_need(JSON.stringify(profile.state,"",true,true) == before,"Opening the casebook changed the profile.")
	for caption: String in ["Take the ticket from the booth","Place the ticket over the directory","Ask the resident on the stoop"]: _press(station,caption)
	_need(profile.state.casebook.lead_where == 1 and station.status.text == Casebook.story().leads[0].steps[0].found,"The first lead did not move: " + str(profile.state.casebook))
	var held := JSON.stringify(profile.state.casebook)
	_press(station,"COMET SALE: everything must glow")
	_need(station.status.text == "Not that one. Nothing is lost; look again." and JSON.stringify(profile.state.casebook) == held,"A wrong poster was not told or changed the case.")
	_need(root.gui_get_focus_owner() != null and root.gui_get_focus_owner().text == "COMET SALE: everything must glow","The keyboard left the poster.")
	# The other two leads first: any order goes.
	for lead: Dictionary in [Casebook.story().leads[2],Casebook.story().leads[1],Casebook.story().leads[0]]:
		for index in range(int(profile.state.casebook["lead_" + lead.id]),lead.steps.size()):
			var step: Dictionary = lead.steps[index]
			_press(station,step.label if step.options == null else step.options.filter(func(option: Dictionary) -> bool: return option.id == step.answer)[0].label)
	_need("In the casebook: Punched ticket. “Board where it rains indoors.”" in _items(station,Label),"The solved leads are not told: " + str(_items(station,Label)))
	_press(station,"Replay closing time")
	_need("A woman in a paper crown lowers her sign. She has June’s voice." in _items(station,Label),"The scene is not told.")
	_press(station,"Keep it a quiet garden")
	_need(profile.state.casebook.ending == "garden" and root.gui_get_focus_owner().text == "Keep it a quiet garden","The ending was not chosen.")
	_press(station,"Put the case away")
	_need(_items(station,Button) == ["Reopen the case",CasePanel.AGAIN,"Back to the colony simulation"],"Put away, it shows " + str(_items(station,Button)))
	_press(station,"Reopen the case")
	_press(station,CasePanel.AGAIN)
	_need(profile.state.casebook.ending == "garden" and CasePanel.SURE in _items(station,Button),"One press started the case over.")
	_press(station,CasePanel.SURE)
	_need(Casebook.read(profile.state.casebook) == Casebook.START,"The case did not start over: " + str(profile.state.casebook))
	var now: Dictionary = profile.state.duplicate(true)
	now.erase("casebook")
	_need(JSON.stringify(now,"",true,true) == before,"The case changed another part of the profile.")
	# What cannot be read is told and left alone.
	profile.state.casebook = {"ticket":"lost"}
	_press(station,"Back to the colony simulation")
	_need(_items(station,Label)[0] == station.colony_panel.HEADING,"The way back is wrong.")
	_press(station,"Open the casebook")
	_need(_items(station,Button) == ["Back to the colony simulation"] and Casebook.UNREADABLE in _items(station,Label),"An unreadable case: " + str(_items(station,Button)))
	_need(station.colony_panel.casebook.store.act({"do":"reset"}).error == Casebook.UNREADABLE and profile.state.casebook == {"ticket":"lost"},"An unreadable case was overwritten.")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(profile.path))
	finished = true
