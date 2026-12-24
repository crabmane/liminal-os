extends SceneTree
## Run with -- --hr-smoke to use an isolated profile. Night Shift for the sample guide checks: each
## of the step lists in fixtures/night-parity.json is taken with a clock of the test's own and held
## to it, as the Electron edition's is (test/m2.test.js); then the page is used with the buttons and
## lists of the real scene. No model, network, shell or user file, and no waiting for a real hour.
const Station = preload("res://Main.tscn")
const Night = preload("res://src/guide_night.gd")
const Guides = preload("res://src/guide_check.gd")
const GuidePage = preload("res://src/guide_check_panel.gd")
const NightPage = preload("res://src/guide_night_panel.gd")
const CASES := 80

var said := PackedStringArray()
var finished := false
var time := 0

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	if not "--hr-smoke" in OS.get_cmdline_user_args():
		quit(1)
		return
	var core: Node = root.get_node("LiminalCore")
	var station: Node = Station.instantiate()
	root.add_child(station)
	# The test ticks by hand, with its own clock.
	for child: Node in station.get_children():
		if child is Timer: child.stop()
	var nights: RefCounted = station.guide_check_panel.night.store
	_need(core.profile.path.begins_with("user://smoke-") and absi(nights.clock.call() - Night.wall()) < 3,"The profile is not a new one, or the clock is not the wall's.")
	nights.clock = func() -> int: return time
	_parity(station,nights)
	_page(station,nights)
	_need(finished,"The page was not used to its end.")
	for line: String in said: printerr("GODOT_NIGHT_WRONG " + line)
	if said.is_empty(): print("GODOT_NIGHT_OK {\"cases\":%d}" % CASES)
	quit(0 if said.is_empty() else 1)

func _need(right: bool, wrong: String) -> void:
	if not right and said.size() < 12: said.append(wrong)

func _states(nights: RefCounted) -> String:
	var now: Dictionary = nights.view()
	if not now.ok: return now.error
	var rows: Array = now.waiting + now.ended
	rows.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a.id < b.id)
	return " ".join(rows.map(func(row: Dictionary) -> String: return row.state.left(1) + (str(row.check) if row.check != null else "")))

func _parity(station: Node, nights: RefCounted) -> void:
	var data: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/night-parity.json"))
	_need(data.cases.size() == CASES,"There are %d cases." % data.cases.size())
	for index in data.cases.size():
		station.profile.state.erase(Night.SECTION)
		station.profile.state.erase(Guides.SECTION)
		station.workbench.board.paused = false
		time = int(data.start)
		for step: Array in data.cases[index]:
			time += int(step[0])
			var came: Variant = 1
			match step[1]:
				"schedule": 
					var result: Dictionary = nights.schedule(step[2],int(data.start) + int(step[3]),int(step[4]))
					came = result.id if result.ok else result.error
				"cancel": came = nights.cancel(int(step[2])).count
				"cancel series": came = nights.cancel_series(int(step[2])).count
				"tick": came = 1 if " ran as check " in str(nights.tick().get("said","")) else 0
				"pause": station.workbench.board.paused = step[2]
			var want: Variant = step[-2]
			_need(str(came) == str(want if want is String else int(want)) and _states(nights) == step[-1],"Case %d, %s gave %s and %s" % [index,step,came,_states(nights)])
			# What was saved is read again after a restart, where every number is a float.
			for part: String in [Night.SECTION,Guides.SECTION]:
				if station.profile.state.has(part): station.profile.state[part] = JSON.parse_string(JSON.stringify(station.profile.state[part]))
	for part: String in [Night.SECTION,Guides.SECTION]: station.profile.state.erase(part)
	station.workbench.board.paused = false
	station.profile.save()

func _page(station: Node, nights: RefCounted) -> void:
	var profile: RefCounted = station.profile
	var before := JSON.stringify(profile.state,"",true,true)
	time = 1797073200 + 1234
	station._select("engineering")
	_press(station,"Open Arcade QA fixture")
	_press(station,"Open the sample guide checks")
	_press(station,GuidePage.NIGHT)
	_need(_buttons(station) == [NightPage.APPROVE,"Back to the sample checks"] and _at() == "Sample to check","The first page shows %s, with the keyboard on %s" % [_buttons(station),_at()])
	var starts := _list(station,"Start, local time")
	_need(starts.item_count == 25 and starts.get_item_text(0) == NightPage.SOON and starts.get_item_text(1) == "2026-12-12 12:00" and starts.get_item_text(24) == "2026-12-13 11:00","The starts are %s to %s" % [starts.get_item_text(1),starts.get_item_text(starts.item_count - 1)])
	nights.tick()
	_need(JSON.stringify(profile.state,"",true,true) == before,"Opening the page changed the profile.")
	# One soon: approved with one press, run once when due, and told on the page that is open.
	_press(station,NightPage.APPROVE)
	_need(station.status.text == "Night Shift 1 is approved. Keep the app open." and _at() == NightPage.APPROVE,"The approval: %s, %s" % [station.status.text,_at()])
	time += 14
	station.guide_check_panel.night.tick(station)
	_need(not profile.state.has(Guides.SECTION),"It ran before its time.")
	time += 1
	station.guide_check_panel.night.tick(station)
	_need(station.status.text == "Night Shift 1 ran as check 1. Nothing was changed." and profile.state.guide_checks == {"checks":[{"id":1,"sample":"single","parent":null,"choice":null}]},"The run: %s, %s" % [station.status.text,profile.state.get(Guides.SECTION)])
	_need(_at() == NightPage.APPROVE and _labels(station).any(func(text: String) -> bool: return text.begins_with("Night Shift 1 · Relay Electronics · ") and text.ends_with(" · ran as check 1")),"The page after the run: " + str(_labels(station)))
	# A series at the next hour, with a list open while another one is missed.
	_pick(station,"Sample to check",2)
	_pick(station,"Start, local time",1)
	_pick(station,"Nights in a row",2)
	_press(station,NightPage.APPROVE)
	_need(nights.view().waiting.map(func(row: Dictionary) -> String: return "%d %s %s" % [row.id,row.sample,NightPage.clock_time(row.due)]) == ["2 varied 2026-12-12 12:00","3 varied 2026-12-13 12:00","4 varied 2026-12-14 12:00"],"The series: " + str(nights.view()))
	_need(_buttons(station) == [NightPage.APPROVE,"Cancel Night Shift 2","Cancel Night Shift 3","Cancel Night Shift 4","Cancel the rest of series 2","Back to the sample checks"],"The buttons: " + str(_buttons(station)))
	_need(_list(station,"Sample to check").selected == 2 and _list(station,"Start, local time").selected == 1 and _list(station,"Nights in a row").selected == 2,"What was picked is not kept.")
	time += 3 * 3600
	var open := _list(station,"Nights in a row")
	open.show_popup()
	station.guide_check_panel.night.tick(station)
	_need(station.status.text == "Night Shift 2 was missed." and is_instance_valid(open) and not open.is_queued_for_deletion(),"The page was drawn again under an open list, or: " + station.status.text)
	open.get_popup().hide()
	_press(station,"Cancel Night Shift 3")
	_need(station.status.text == "Cancelled: 1. No other night changed." and _states(nights) == "f1 m c q","Cancelling one: %s, %s" % [station.status.text,_states(nights)])
	_press(station,"Cancel the rest of series 2")
	_need(_states(nights) == "f1 m c c" and not "Cancel the rest of series 2" in _buttons(station),"Cancelling the rest: " + _states(nights))
	# Clearing the checks clears the ended ones, which name them, and leaves what waits.
	_pick(station,"Start, local time",24)
	_pick(station,"Nights in a row",0)
	_press(station,NightPage.APPROVE)
	_press(station,"Back to the sample checks")
	_need(_at() == GuidePage.NIGHT,"The keyboard is on " + _at())
	_press(station,GuidePage.CLEAR)
	_need(station.status.text == "Clearing erases only these checks and the ended Night Shifts. Press again to confirm.","The question: " + station.status.text)
	_press(station,GuidePage.SURE)
	_need(profile.state.guide_checks == {"checks":[]} and _states(nights) == "q" and nights.view().waiting[0].id == 5,"After clearing: %s, %s" % [profile.state.guide_checks,_states(nights)])
	# While dispatch is paused nothing is approved or run.
	station.workbench.board.paused = true
	_need(str(nights.schedule("single",time + 60).get("error")).begins_with("Dispatch is paused."),"One was approved while dispatch was paused.")
	station.workbench.board.paused = false
	_need(nights.schedule("elsewhere",time + 60).get("error") == "Choose one of the samples.","A sample that is none was approved.")
	# One that was approved for another text is blocked, and one that finds twelve checks is not run.
	nights.schedule("single",time + 60)
	nights.schedule("two",time + 60)
	profile.state.guide_nights.shifts[1].digest = "0".repeat(64)
	while nights.checks.view().checks.size() < Guides.LIMIT: nights.checks.run("two")
	var held := JSON.stringify(profile.state.guide_checks)
	time += 60
	_need(nights.tick().said == "Night Shift 6 was blocked." and nights.tick().said == "Night Shift 7 did not run: Twelve checks were already kept." and nights.tick().is_empty(),"The two that could not run: " + str(nights.view()))
	_need(JSON.stringify(profile.state.guide_checks) == held and _states(nights) == "q b f","They changed the checks, or: " + _states(nights))
	# At most twelve ended ones are kept; the oldest go first.
	for turn in 12:
		nights.schedule("single",time + 600)
		nights.cancel(8 + turn)
	_need(nights.view().ended.size() == Night.KEPT and nights.view().ended[-1].id == 8 and nights.view().waiting[0].id == 5,"Kept are " + str(nights.view().ended.map(func(row: Dictionary) -> int: return row.id)))
	# A window that may not write runs none.
	profile.read_only = true
	time += 40 * Night.DAY
	_need(nights.tick().is_empty() and nights.view().waiting.size() == 1,"A window that only reads marked one.")
	profile.read_only = false
	# What cannot be read is told, left alone and never run.
	var row := {"id":1,"sample":"two","digest":Night.digest("two"),"due":time - 5,"state":"queued","check":null,"series":null}
	var of := {"id":1,"night":1,"of":2}
	var wrongs := [[],{},{"last":1,"shifts":{}},{"last":1,"shifts":[],"more":1},{"last":0,"shifts":[row]},{"last":"1","shifts":[row]},{"last":1.5,"shifts":[row]},{"last":-1,"shifts":[]},{"last":2,"shifts":[row,row]},{"last":30,"shifts":[1]}]
	for change: Dictionary in [{"id":0},{"id":"1"},{"sample":"four"},{"sample":4},{"digest":"ab"},{"digest":"z".repeat(64)},{"due":-1},{"due":"soon"},{"state":"lost"},{"state":1},{"check":1},{"state":"finished"},{"state":"finished","check":13},{"series":1},{"more":1},
			{"series":of.merged({"of":8},true)},{"series":of.merged({"of":1},true)},{"series":of.merged({"night":3},true)},{"series":of.merged({"id":2},true)},{"series":of.merged({"more":1})}]:
		wrongs.append({"last":2,"shifts":[row.merged(change,true)]})
	var crowd := []
	for id in 13: crowd.append(row.merged({"id":id + 1},true))
	wrongs.append({"last":13,"shifts":crowd})
	for wrong: Variant in wrongs:
		profile.state.guide_nights = wrong
		_need(nights.view().get("error") == Night.UNREADABLE and nights.schedule("single",time + 60).get("error") == Night.UNREADABLE and nights.cancel(1).get("error") == Night.UNREADABLE and nights.tick().is_empty() and profile.state.guide_nights == wrong,"This was read or overwritten: " + str(wrong))
	_press(station,GuidePage.NIGHT)
	_need(_buttons(station) == ["Back to the sample checks"] and Night.UNREADABLE in _labels(station),"Unreadable Night Shifts show " + str(_buttons(station)))
	profile.state.guide_nights = {"last":1,"shifts":[row.merged({"series":of},true)]}
	_need(nights.view().ok and nights.view().waiting.size() == 1,"The row that the others were made from cannot be read.")
	for part: String in [Night.SECTION,Guides.SECTION]: profile.state.erase(part)
	_need(JSON.stringify(profile.state,"",true,true) == before,"Another part of the profile changed.")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(profile.path))
	finished = true

func _list(station: Node, title: String) -> OptionButton:
	for control: Node in station.features.get_children():
		if control is OptionButton and control.accessibility_name == title and not control.is_queued_for_deletion(): return control
	_need(false,"There is no list " + title)
	return OptionButton.new()

func _pick(station: Node, title: String, index: int) -> void:
	var list := _list(station,title)
	list.select(index)
	list.item_selected.emit(index)

func _buttons(station: Node) -> Array:
	return station.features.get_children().filter(func(control: Node) -> bool: return control is Button and not control is OptionButton and not control.is_queued_for_deletion()).map(func(control: Button) -> String: return control.text)

func _labels(station: Node) -> Array:
	return station.features.get_children().filter(func(control: Node) -> bool: return control is Label and not control.is_queued_for_deletion()).map(func(control: Label) -> String: return control.text)

func _press(station: Node, caption: String) -> void:
	for control: Node in station.features.get_children():
		if control is Button and not control is OptionButton and control.text == caption and not control.is_queued_for_deletion() and not control.disabled:
			control.pressed.emit()
			return
	_need(false,"There is no button %s among %s" % [caption,_buttons(station)])

func _at() -> String:
	var control := root.gui_get_focus_owner()
	return "nothing" if control == null else NightPage.name_of(control)
