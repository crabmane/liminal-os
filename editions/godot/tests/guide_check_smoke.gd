extends SceneTree
## Run with -- --hr-smoke to use an isolated profile. The sample guide checks: what they make of
## every text, guide and choice in fixtures/guide-parity.json is held to it, as the Electron
## edition's is (test/shift.test.js); then they are run, chosen, read again and cleared with the
## buttons of the real scene, where they must change no other part of the profile. No model,
## network, shell or user file.
const Station = preload("res://Main.tscn")
const Guides = preload("res://src/guide_check.gd")
const GuidePage = preload("res://src/guide_check_panel.gd")
const CASES := 269

var said := PackedStringArray()
var finished := false

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	if not "--hr-smoke" in OS.get_cmdline_user_args():
		quit(1)
		return
	_parity()
	var station := Station.instantiate()
	root.add_child(station)
	_screen(station)
	# A script error ends the check early and says nothing by itself.
	if not finished: said.append("The check did not reach its end.")
	for problem in said: printerr(problem)
	print("GODOT_GUIDE_CHECK_OK" if said.is_empty() else "GODOT_GUIDE_CHECK_FAILED")
	quit(0 if said.is_empty() else 1)

func _need(what: bool, message: String) -> void:
	if not what: said.append(message)

func _listed(links: Variant) -> Variant:
	if links == null: return null
	return links.map(func(link: Dictionary) -> Array: return [float(link.line),link.target,link.exists,float(link.offset)])

func _parity() -> void:
	var shared: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/guide-parity.json"))
	_need(shared.cases.size() == CASES,"The fixture is not the whole one.")
	for row: Array in shared.cases:
		var made := Guides.stage(shared.texts[int(row[0])],shared.guides[int(row[1])],shared.choices[int(row[2])])
		var now: Variant = null if made.is_empty() else [made.status,_listed(made.before),_listed(made.after),made.candidates,made.patch,made.proposed]
		_need(now == row[3],"%s gives %s" % [row,now])
	_need(Guides.holdouts().map(func(row: Dictionary) -> Array: return [row.status,row.ok]) == [["review",true],["choice",true],["blocked",true]],"The Academy's examples: " + str(Guides.holdouts()))

func _items(station: Node, kind: Variant) -> Array:
	return station.features.get_children().filter(func(item: Node) -> bool: return is_instance_of(item,kind) and not item.is_queued_for_deletion()).map(func(item: Control) -> String: return item.text)

func _press(station: Node, caption: String) -> void:
	for item: Node in station.features.get_children():
		if item is Button and not item.is_queued_for_deletion() and item.text == caption:
			item.pressed.emit()
			return
	said.append("Missing action " + caption)

func _at() -> String:
	var held := root.gui_get_focus_owner()
	return held.text if held is Button else ""

func _screen(station: Node) -> void:
	var profile: RefCounted = station.profile
	var guides: RefCounted = station.guide_check_panel.store
	_need(profile.path.begins_with("user://smoke-") and not profile.state.has(Guides.SECTION),"The profile is not a new one.")
	var before := JSON.stringify(profile.state,"",true,true)
	station._select("engineering")
	_press(station,"Open Arcade QA fixture")
	_need(_at() == "Approve and run exact fixture","The keyboard is not on the page that opened, but on " + _at())
	_press(station,"Open the sample guide checks")
	var plain := ["Check Relay Electronics","Check After Hours Annex","Check Directory Workshop",GuidePage.EXAMPLES,GuidePage.NIGHT,GuidePage.FLOW,"Back to Arcade QA"]
	_need(_items(station,Label) == [GuidePage.HEADING,GuidePage.NOTE] and _items(station,Button) == plain,"The first page shows " + str(_items(station,Button)))
	_press(station,GuidePage.EXAMPLES)
	_need(station.status.text == "3 of 3 examples came out as written down beforehand." and "Two guides that fit: choice · as expected" in _items(station,Label),"The examples are not told: " + str(_items(station,Label)))
	_need(JSON.stringify(profile.state,"",true,true) == before,"Opening the page or running the examples changed the profile.")
	_press(station,"Check Relay Electronics")
	_need(profile.state.guide_checks == {"checks":[{"id":1,"sample":"single","parent":null,"choice":null}]} and _at() == "Check Relay Electronics","The first check: " + str(profile.state.guide_checks))
	_need("Line 4 leads to docs/start.md, which is missing." in _items(station,Label) and _items(station,Label).any(func(text: String) -> bool: return text.contains("+[Opening checklist](docs/getting-started.md)")),"The patch is not shown: " + str(_items(station,Label)))
	_press(station,"Check After Hours Annex")
	_need(GuidePage.VERDICTS.choice in _items(station,Label) and not GuidePage.COPY % 2 in _items(station,Button),"Two guides that fit gave a patch.")
	_press(station,"Choose docs/quick-start.md for check 2")
	_need(profile.state.guide_checks.checks[2] == {"id":3,"sample":"two","parent":2,"choice":"docs/quick-start.md"} and _at() == GuidePage.COPY % 3,"The choice: %s, %s" % [profile.state.guide_checks,_at()])
	_need("Your choice is check 3." in _items(station,Label) and not "Choose docs/quick-start.md for check 2" in _items(station,Button),"The choice can be made again.")
	# A patch is saved as a file of its own, exactly as shown; the profile keeps nothing of it.
	var held_state := JSON.stringify(profile.state,"",true,true)
	var shown: String = guides.view().checks[0].patch
	_press(station,GuidePage.SAVE % 3)
	var path: String = station.info.text.trim_prefix("Saved to: ")
	_need(station.status.text == "Patch saved as a file. Nothing was applied." and FileAccess.get_file_as_string(path) == shown,"The saved patch: %s, %s" % [station.status.text,path])
	_need(path.get_file() == "closing-shift.patch" and path.get_base_dir().get_file().begins_with("guide-patch-report-"),"The patch is at " + path)
	for wrong: Array in [[2,shown],[3,shown + " "],[1,shown],[9,shown],[3,""]]:
		_need(guides.save_patch(wrong[0],wrong[1]).get("error") == "This patch is not the one of a saved check.","This was saved as a patch: " + str(wrong))
	_need(JSON.stringify(profile.state,"",true,true) == held_state,"Saving a patch changed the profile.")
	DirAccess.remove_absolute(path)
	DirAccess.remove_absolute(path.get_base_dir())
	# The same choice again changes nothing, and another one, or one that was never offered, is refused.
	var held := JSON.stringify(profile.state.guide_checks)
	_need(guides.choose(2,"docs/quick-start.md") == {"ok":true,"id":3},"The same choice was refused.")
	_need(guides.choose(2,"docs/getting-started.md").get("error") == "A different choice was already saved.","A second choice was taken.")
	for wrong: Array in [[1,"docs/getting-started.md"],[2,"../README.md"],[3,"docs/quick-start.md"],[9,"docs/quick-start.md"]]:
		_need(guides.choose(wrong[0],wrong[1]).get("error") == "That choice does not match this check.","This was taken as a choice: " + str(wrong))
	_need(guides.run("elsewhere").get("error") == "Choose one of the samples.","A sample that is none was checked.")
	station.workbench.board.paused = true
	_need(str(guides.run("varied").get("error")).begins_with("Dispatch is paused."),"A check ran while dispatch was paused.")
	station.workbench.board.paused = false
	_need(JSON.stringify(profile.state.guide_checks) == held,"A refusal changed what is saved.")
	while guides.view().checks.size() < Guides.LIMIT: guides.run("varied")
	_need(str(guides.run("varied").get("error")).begins_with("12 checks are kept.") and guides.view().checks[0].id == 12,"More checks are kept than allowed.")
	# What was saved is read again after a restart, where every number is a float.
	profile.state.guide_checks = JSON.parse_string(JSON.stringify(profile.state.guide_checks))
	_need(guides.view().checks[9].choice == "docs/quick-start.md" and guides.view().checks[10].chosen == 3,"The saved checks cannot be read again.")
	_press(station,"Back to Arcade QA")
	_press(station,"Open the sample guide checks")
	_press(station,GuidePage.CLEAR)
	_need(profile.state.guide_checks.checks.size() == 12 and _at() == GuidePage.SURE,"One press cleared the checks.")
	_press(station,GuidePage.SURE)
	_need(profile.state.guide_checks == {"checks":[]} and _at() == plain[0],"The checks were not cleared.")
	var now: Dictionary = profile.state.duplicate(true)
	now.erase("guide_checks")
	_need(JSON.stringify(now,"",true,true) == before,"The checks changed another part of the profile.")
	# What cannot be read is told and left alone.
	var row := {"id":1,"sample":"two","parent":null,"choice":null}
	var chosen := {"id":2,"sample":"two","parent":1,"choice":"docs/quick-start.md"}
	for wrong: Variant in [[],{},{"checks":{}},{"checks":[],"more":1},{"checks":[1]},{"checks":[row.merged({"id":2},true)]},{"checks":[row.merged({"id":"1"},true)]},{"checks":[row.merged({"sample":"four"},true)]},
			{"checks":[row.merged({"choice":"docs/quick-start.md"},true)]},{"checks":[chosen.merged({"id":1},true)]},{"checks":[row,chosen.merged({"choice":null},true)]},{"checks":[row,chosen.merged({"choice":"docs/start.md"},true)]},
			{"checks":[row,chosen.merged({"sample":"single"},true)]},{"checks":[row,chosen,chosen.merged({"id":3},true)]},{"checks":[row,chosen.merged({"parent":"1"},true)]},{"checks":[row.merged({"sample":"single"},true),chosen.merged({"sample":"single","choice":"docs/getting-started.md"},true)]},
			{"checks":[row,chosen,chosen.merged({"id":3,"parent":2},true)]},{"checks":[row.merged({"more":1})]}]:
		profile.state.guide_checks = wrong
		_need(guides.view().get("error") == Guides.UNREADABLE and guides.run("single").get("error") == Guides.UNREADABLE and guides.clear().get("error") == Guides.UNREADABLE and guides.choose(1,"docs/quick-start.md").get("error") == Guides.UNREADABLE and profile.state.guide_checks == wrong,"This was read or overwritten: " + str(wrong))
	_press(station,"Back to Arcade QA")
	_press(station,"Open the sample guide checks")
	_need(_items(station,Button) == ["Back to Arcade QA"] and Guides.UNREADABLE in _items(station,Label),"Unreadable checks show " + str(_items(station,Button)))
	DirAccess.remove_absolute(ProjectSettings.globalize_path(profile.path))
	finished = true
