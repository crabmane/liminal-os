extends SceneTree
## Run with -- --hr-smoke to use an isolated profile. The Research Lab: its evidence is held to
## fixtures/research-parity.json, which the Electron edition's own programs are held to as well
## (test/colony-research.test.js); its results are made, kept, discarded and rolled back on the
## store and with the buttons of the real scene; and nothing but its own part of the profile may
## change. No model, network, shell or user file.
const Station = preload("res://Main.tscn")
const Profile = preload("res://src/profile.gd")
const Research = preload("res://src/research.gd")
const LabPanel = preload("res://src/research_panel.gd")

var said := PackedStringArray()
var finished := false

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	if not "--hr-smoke" in OS.get_cmdline_user_args():
		quit(1)
		return
	_evidence()
	_store()
	var station := Station.instantiate()
	root.add_child(station)
	_screen(station)
	# A script error ends the check early and says nothing by itself.
	if not finished: said.append("The check did not reach its end.")
	for problem in said: printerr(problem)
	print("GODOT_RESEARCH_OK" if said.is_empty() else "GODOT_RESEARCH_FAILED")
	quit(0 if said.is_empty() else 1)

func _need(what: bool, message: String) -> void:
	if not what: said.append(message)

func _plain(value: Variant) -> String:
	return JSON.stringify(JSON.parse_string(JSON.stringify(value)),"",true)

func _evidence() -> void:
	var fixture: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/research-parity.json"))
	_need(fixture.programs.keys() == Research.PROGRAMS.keys(),"The programs are " + str(Research.PROGRAMS.keys()))
	for id: String in fixture.programs:
		var found := {"title":Research.PROGRAMS[id].title, "artifact":Research.PROGRAMS[id].artifact}
		found.merge(Research.evidence(id))
		_need(_plain(found) == _plain(fixture.programs[id]),"%s finds something else:\n%s\n%s" % [id,_plain(found),_plain(fixture.programs[id])])

func _of(store: RefCounted, id: String) -> Dictionary:
	for program: Dictionary in store.view().get("programs",[]):
		if program.id == id: return program
	return {}

func _store() -> void:
	var profile := Profile.new("user://research-%d.json" % OS.get_process_id())
	var store := Research.new(profile)
	_need(store.view().programs.size() == 4 and not FileAccess.file_exists(profile.path) and not profile.state.has(Research.SECTION),"Looking saved something.")
	_need(store.run("weather").has("error") and store.keep("crew","").has("error") and store.discard("crew","").has("error") and store.roll_back("crew","").has("error"),"Something was done with no result.")
	_need(not FileAccess.file_exists(profile.path),"A refusal saved something.")
	_need(store.run("crew").get("ok",false),"The experiment did not run.")
	var first: String = _of(store,"crew").report.id
	_need(store.run("crew").get("ok",false),"It did not run again.")
	var second: String = _of(store,"crew").report.id
	_need(first != second and store.keep("crew",first).error == Research.CHANGED and _of(store,"crew").kept.is_empty(),"A result that is no longer shown was kept.")
	_need(store.keep("crew",second).get("ok",false) and _of(store,"crew").kept.id == second,"The result was not kept.")
	_need(store.run("crew").get("ok",false),"It did not run a third time.")
	var third: String = _of(store,"crew").report.id
	_need(_of(store,"crew").kept.id == second and third != second,"A new result took the kept one's place.")
	_need(store.roll_back("crew",third).has("error") and store.discard("crew",second).has("error"),"The wrong result was taken away.")
	_need(store.discard("crew",third).get("ok",false) and _of(store,"crew").report.is_empty() and _of(store,"crew").kept.id == second,"Discarding took the kept result too.")
	# After a restart the kept result is there with its evidence, and can be rolled back.
	var again := Research.new(Profile.new(profile.path))
	_need(_of(again,"crew").kept.id == second and _of(again,"crew").kept.variant_passed == 5 and _of(again,"crew").report.is_empty(),"The restart lost something.")
	_need(again.roll_back("crew",second).get("ok",false) and Profile.new(profile.path).state.get(Research.SECTION) == {},"The rollback left something.")
	_need(store.run("transit").get("ok",false),"The other experiment did not run.")
	# What cannot be saved is not shown as made.
	profile.read_only = true
	_need(store.run("memory").has("error") and _of(store,"memory").report.is_empty(),"A result that was not saved is shown.")
	profile.read_only = false
	# Anything the lab did not write is left alone.
	var good := {"id":"0123456789abcdef", "version":1}
	for wrong: Variant in [[],{"weather":{"kept":good}},{"crew":{}},{"crew":[]},{"crew":{"kept":good,"also":good}},{"crew":{"kept":{"id":"0123456789abcdef"}}},
			{"crew":{"kept":{"id":"0123456789abcdef","version":2}}},{"crew":{"kept":{"id":"short","version":1}}},{"crew":{"kept":{"id":"0123456789abcdeg","version":1}}},{"crew":{"kept":{"id":7,"version":1}}}]:
		profile.state[Research.SECTION] = wrong
		_need(store.view().get("error") == Research.UNREADABLE and store.run("crew").get("error") == Research.UNREADABLE and profile.state[Research.SECTION] == wrong,"This was read: " + str(wrong))
	profile.state[Research.SECTION] = {"crew":{"kept":good}}
	_need(_of(store,"crew").kept.id == good.id,"A good one was not read.")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(profile.path))

func _captions(station: Node) -> Array:
	return station.features.get_children().filter(func(item: Node) -> bool: return item is Button and not item.is_queued_for_deletion()).map(func(item: Button) -> String: return item.text)

func _press(station: Node, caption: String) -> void:
	for item: Node in station.features.get_children():
		if item is Button and not item.is_queued_for_deletion() and item.text == caption and not item.disabled:
			item.pressed.emit()
			return
	said.append("Missing action " + caption)

func _reads(station: Node) -> Array:
	return station.features.get_children().filter(func(item: Node) -> bool: return item is Label and not item.is_queued_for_deletion()).map(func(item: Label) -> String: return item.text)

func _screen(station: Node) -> void:
	var profile: RefCounted = station.profile
	_need(profile.path.begins_with("user://smoke-") and not profile.state.has(Research.SECTION),"The profile is not a new one.")
	var before := _plain(profile.state)
	station.colony_panel.open(station)
	_press(station,"Open the Research Lab")
	_need(_reads(station)[0] == LabPanel.HEADING and _reads(station)[1] == LabPanel.NOTE,"The lab did not open: " + str(_reads(station)))
	_need(_captions(station) == ["Run Memory retrieval","Run Automation recovery","Run Transit layout","Run Crew review","Back to the colony simulation"],"The lab shows " + str(_captions(station)))
	_need(_plain(profile.state) == before,"Opening the lab changed the profile.")
	_press(station,"Run Crew review")
	_need(station.status.text == "Research evidence is ready." and "One reviewer: links: 2 · Pair: links + structure + ownership: 5 checks passed." in _reads(station),"The result is not told: " + str(_reads(station)))
	_need(root.gui_get_focus_owner() != null and root.gui_get_focus_owner().text == "Run Crew review","The keyboard left the program.")
	_need(not "heading: nothing → structure · Expected: structure · Source: The guide skips an outline level" in _reads(station),"The cases are shown unasked.")
	_press(station,"Show the evidence for Crew review")
	_need("heading: nothing → structure · Expected: structure · Source: The guide skips an outline level" in _reads(station) and
		"Review effort (scripted): 5 criterion checks, 3 issues missed → 15 criterion checks across two roles, 0 issues missed" in _reads(station),"The cases are not told: " + str(_reads(station)))
	_press(station,"Keep Reviewer pairing checklist")
	_need(station.status.text == "Kept this result." and "Kept: Reviewer pairing checklist · version 1" in _reads(station) and Research.PROGRAMS.crew.copy in _reads(station),"The kept result is not told: " + str(_reads(station)))
	_press(station,"Discard the result for Crew review")
	_need(station.status.text == "Unkept result discarded." and "Kept: Reviewer pairing checklist · version 1" in _reads(station) and not "Keep Reviewer pairing checklist" in _captions(station),"Discarding went wrong: " + str(_captions(station)))
	var now := JSON.parse_string(_plain(profile.state)) as Dictionary
	_need(now.research_lab.keys() == ["crew"] and now.research_lab.crew.keys() == ["kept"],"Something else was saved: " + str(now.research_lab))
	now.erase("research_lab")
	_need(_plain(now) == before,"The lab changed another part of the profile.")
	_press(station,"Roll back Reviewer pairing checklist")
	_need(station.status.text == "Kept result rolled back." and profile.state.research_lab == {},"The rollback went wrong: " + str(profile.state.research_lab))
	_press(station,"Back to the colony simulation")
	_need(_reads(station)[0] == station.colony_panel.HEADING,"The way back is wrong: " + _reads(station)[0])
	# The kept transit layout opens a shortcut between two districts, and goes with it.
	var ways := {}
	for id: String in ["botanical","hypernet","archive"]:
		station._select(id)
		ways[id] = _captions(station).filter(func(caption: String) -> bool: return caption.contains("shortcut"))
	_need(ways == {"botanical":[], "hypernet":[], "archive":[]},"There is a shortcut already: " + str(ways))
	var lab: RefCounted = station.colony_panel.research.store
	_need(lab.run("transit").get("ok",false) and lab.shortcut("botanical").is_empty() and lab.keep("transit",_of(lab,"transit").report.id).get("ok",false),"The transit layout was not kept.")
	before = _plain(profile.state)
	station._select("archive")
	_need(not _captions(station).any(func(caption: String) -> bool: return caption.contains("shortcut")),"The Archive has a shortcut.")
	station._select("botanical")
	_press(station,"Take the garden shortcut to " + str(station.atlas.districts.hypernet.name))
	_need(station.selected == "hypernet","The shortcut leads to " + station.selected)
	_press(station,"Take the garden shortcut to " + str(station.atlas.districts.botanical.name))
	_need(station.selected == "botanical" and _plain(profile.state) == before,"The way back is wrong, or something was saved.")
	_need(lab.roll_back("transit",_of(lab,"transit").kept.id).get("ok",false) and lab.shortcut("botanical").is_empty() and lab.shortcut("hypernet").is_empty(),"The shortcut outlived the kept layout.")
	station.colony_panel.open(station)
	# What cannot be read is told and left alone.
	profile.state.research_lab = {"weather":{}}
	_need(lab.shortcut("botanical").is_empty(),"There is a shortcut from research that cannot be read.")
	_press(station,"Open the Research Lab")
	_need(Research.UNREADABLE in _reads(station) and _captions(station) == ["Back to the colony simulation"] and profile.state.research_lab == {"weather":{}},"Unreadable research: " + str(_reads(station)))
	DirAccess.remove_absolute(ProjectSettings.globalize_path(profile.path))
	finished = true
