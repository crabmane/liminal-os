extends SceneTree
## Run with -- --hr-smoke to use an isolated profile. The crew's story: its words, its hours and its
## choices are held to fixtures/crew-life-parity.json, as the Electron edition's are
## (test/crew-life.test.js); it is kept, refused and read on the store; and it is used with the buttons
## of the real scene. No model, network, shell or user file.
const Station = preload("res://Main.tscn")
const Profile = preload("res://src/profile.gd")
const Workbench = preload("res://src/workbench.gd")
const CrewLife = preload("res://src/crew_life.gd")
const CustomCrew = preload("res://src/custom_crew.gd")

var said := PackedStringArray()
var finished := false

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	if not "--hr-smoke" in OS.get_cmdline_user_args():
		quit(1)
		return
	_parity()
	_store()
	var station := Station.instantiate()
	root.add_child(station)
	_screen(station)
	# A script error ends the check early and says nothing by itself.
	if not finished: said.append("The check did not reach its end.")
	for problem in said: printerr(problem)
	print("GODOT_CREW_LIFE_OK" if said.is_empty() else "GODOT_CREW_LIFE_FAILED")
	quit(0 if said.is_empty() else 1)

func _need(what: bool, message: String) -> void:
	if not what: said.append(message)

func _parity() -> void:
	var fixture: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/crew-life-parity.json"))
	_need(fixture.doing.size() == 7 and fixture.scenes.size() == 56 and fixture.walks.size() == 10 and fixture.full.size() == 64,"The evidence is not whole.")
	for who: String in fixture.doing:
		for hour in 24: _need(CrewLife.doing(who,hour) == fixture.doing[who][hour],"%s at %d: %s" % [who,hour,CrewLife.doing(who,hour)])
	var crew := {}
	for one: Dictionary in fixture.crew: crew[one.id] = one
	for case: Array in fixture.scenes: _need(CrewLife.scene(crew[case[0]],crew[case[1]]) == case[2],"%s and %s: %s" % [case[0],case[1],CrewLife.scene(crew[case[0]],crew[case[1]])])
	for walk: Array in fixture.walks:
		var bonds := []
		var rows := []
		for index: int in walk.size():
			var result: Dictionary = CrewLife.act(bonds,walk[index][0])
			if walk[index][2] != null: rows = walk[index][2]
			_need(result.get("error") == walk[index][1],"Step %d says %s, not %s." % [index,result,walk[index][1]])
			if result.ok: bonds = result.bonds
			_need(_rows(bonds) == rows,"After step %d there is %s, not %s." % [index,_rows(bonds),rows])
	var many := []
	for step: Array in fixture.full:
		var result: Dictionary = CrewLife.act(many,step[0])
		if result.ok: many = result.bonds
		_need(result.get("error") == step[1] and many.size() == int(step[2]),"With %d friendships: %s" % [many.size(),result])

func _rows(bonds: Array) -> Array:
	return bonds.map(func(row: Dictionary) -> Array: return [row.a,row.b,row.scene,row.decoration,row.bench])

func _store() -> void:
	var profile := Profile.new("user://crew-life-%d.json" % OS.get_process_id())
	var workbench := Workbench.new(profile)
	var life := CrewLife.new(profile,workbench)
	var now: Dictionary = life.view(9)
	_need(now.ok and now.bonds.is_empty() and now.unknown == 0 and not profile.state.has(CrewLife.SECTION),"Looking at the crew saved something.")
	_need(now.crew.map(func(row: Dictionary) -> String: return row.name) == ["June","Kit","Moss"] and now.crew[0].doing == "Hunting old shop directories along the Infinite Mall","The crew reads " + str(now.crew))
	for wrong: Dictionary in [{"do":"offer", "a":"june", "b":"nobody"}, {"do":"offer", "a":"june"}, {"do":"offer", "a":"june", "b":4}, {"do":"offer", "a":"june", "b":"june"}]: _need(life.choose(wrong).get("error") == CrewLife.NOBODY,"This was offered: " + str(wrong))
	_need(life.choose({"do":"choose", "a":"june", "b":"kit", "part":"scene", "to":"watched"}).get("error") == CrewLife.NOTHING and not profile.state.has(CrewLife.SECTION),"A scene nobody offered was watched.")
	_need(life.choose({"do":"offer", "a":"moss", "b":"june"}).ok and life.choose({"do":"choose", "a":"june", "b":"moss", "part":"bench", "to":"held"}).ok,"The offer was refused.")
	now = CrewLife.new(Profile.new(profile.path),workbench).view(23)
	_need(now.bonds.size() == 1 and now.bonds[0].names == "June and Moss" and now.bonds[0].bench == "held" and now.bonds[0].story.title == "Night flowers on the sill","A restart reads " + str(now.bonds))
	var kept: String = JSON.stringify(profile.state)
	_need(life.choose({"do":"offer", "a":"june", "b":"moss"}).ok and JSON.stringify(profile.state) == kept,"Offering twice changed something.")
	# What cannot be saved is not shown as done.
	profile.read_only = true
	_need(life.choose({"do":"forget", "a":"june", "b":"moss"}).has("error") and life.view().bonds.size() == 1,"An unsaved choice is shown.")
	profile.read_only = false
	# A saved task puts somebody to work here, and the story changes nothing about it.
	var task: Dictionary = workbench.add("Check the sample","fixture","Kit")
	_need(task.get("ok",false) and life.view().crew[1].job != null and life.view().crew[0].job == null,"Kit's saved task is not seen: " + str(task))
	_need(life.choose({"do":"offer", "a":"kit", "b":"moss"}).ok and workbench.task(int(task.id)).state == "queued","The story touched the task.")
	workbench.cancel(int(task.id))
	_need(life.view().crew[1].job == null and life.choose({"do":"forget", "a":"kit", "b":"moss"}).ok,"Kit is still at work.")
	# Somebody the person hired takes part too, and once fired is counted and not shown.
	var staff := CustomCrew.new(profile)
	var wren: String = staff.hire("Wren","June").get("id","")
	_need(life.choose({"do":"offer", "a":wren, "b":"june"}).ok and life.view(9).crew[3].doing == "At home, having breakfast" and life.view().bonds.size() == 2 and "Wren" in life.view().bonds[1].names,"Wren's friendship reads " + str(life.view()))
	var fired: Dictionary = staff.employment_change(wren,staff.members()[0].revision)
	_need(not fired.is_empty() and profile.set_values(fired) == OK and life.view().bonds.size() == 1 and life.view().unknown == 1 and life.view().crew.size() == 3,"After Wren left: " + str(life.view()))
	_need(life.choose({"do":"offer", "a":wren, "b":"kit"}).get("error") == CrewLife.NOBODY and life.choose({"do":"forget", "a":wren, "b":"june"}).ok,"Somebody who left was offered a scene.")
	var good: Dictionary = profile.state[CrewLife.SECTION].duplicate(true)
	for change: Callable in [func(s: Dictionary) -> void: s.more = 1, func(s: Dictionary) -> void: s.bonds = {}, func(s: Dictionary) -> void: s.bonds[0].erase("bench"), func(s: Dictionary) -> void: s.bonds[0].scene = "placed",
			func(s: Dictionary) -> void: s.bonds[0].a = "zed", func(s: Dictionary) -> void: s.bonds[0].b = 3, func(s: Dictionary) -> void: s.bonds.append(s.bonds[0].duplicate()), func(s: Dictionary) -> void: s.bonds[0].more = 1]:
		var bad := good.duplicate(true)
		change.call(bad)
		profile.state[CrewLife.SECTION] = bad
		_need(life.view().get("error") == CrewLife.UNREADABLE and life.choose({"do":"offer", "a":"june", "b":"kit"}).get("error") == CrewLife.UNREADABLE and profile.state[CrewLife.SECTION] == bad,"This was read: " + str(bad))
	# A friendship with somebody who has left is kept and counted, and shown to nobody.
	profile.state[CrewLife.SECTION] = {"bonds":[good.bonds[0].merged({"a":"gone", "b":"june"},true)]}
	now = life.view()
	_need(now.ok and now.bonds.is_empty() and now.unknown == 1,"A friendship with nobody reads " + str(now))
	DirAccess.remove_absolute(ProjectSettings.globalize_path(profile.path))

func _items(station: Node) -> Array:
	return station.features.get_children().filter(func(item: Node) -> bool: return not item.is_queued_for_deletion())

func _press(station: Node, caption: String) -> void:
	for item: Node in _items(station):
		if item is Button and not item is OptionButton and item.text == caption:
			item.pressed.emit()
			return
	said.append("Missing action " + caption)

func _reads(station: Node) -> Array:
	return _items(station).filter(func(item: Node) -> bool: return item is Label).map(func(item: Label) -> String: return item.text)

func _buttons(station: Node) -> Array:
	return _items(station).filter(func(item: Node) -> bool: return item is Button and not item is OptionButton).map(func(item: Button) -> String: return item.text)

func _on(station: Node, caption: String) -> void:
	var owner: Control = station.get_viewport().gui_get_focus_owner()
	_need(owner is Button and owner.text == caption,"The keyboard is on %s, not on %s." % [owner.text if owner is Button else str(owner),caption])

func _screen(station: Node) -> void:
	var panel: RefCounted = station.colony_panel.crew_life
	station.colony_panel.open(station)
	_press(station,"Open crew life")
	_need(_reads(station).slice(0,2) == [panel.HEADING,panel.NOTE] and _reads(station).size() == 5 and _reads(station)[2].begins_with("June · Off duty (simulation): "),"The page reads " + str(_reads(station)))
	_on(station,panel.OFFER)
	var lists: Array = _items(station).filter(func(item: Node) -> bool: return item is OptionButton)
	_need(lists.map(func(list: OptionButton) -> String: return list.accessibility_name) == Array(panel.WHO) and lists[0].selected == 0 and lists[1].selected == 1,"The lists are wrong.")
	lists[1].select(0)
	_press(station,panel.OFFER)
	_need(station.status.text == CrewLife.NOBODY and not station.profile.state.has(CrewLife.SECTION),"One person was offered a scene alone.")
	_press(station,panel.OFFER)
	_need(station.status.text == "A shared scene at home is on offer for June and Kit (simulation)." and "June and Kit · at home (simulation) · A miniature of the mall" in _reads(station),"The offer reads " + str(_reads(station)))
	_on(station,panel.OFFER)
	_press(station,"Skip the scene of June and Kit")
	_need("Scene skipped." in _reads(station) and station.status.text == "Scene skipped (simulation).","The skipped scene reads " + str(_reads(station)))
	_on(station,"Watch the scene of June and Kit")
	_press(station,"Watch the scene of June and Kit")
	_need("It has one more platform than the printed directory." in _reads(station),"The scene reads " + str(_reads(station)))
	_press(station,"Place the decoration of June and Kit at home")
	_need(station.status.text == "Miniature mall placed at home (simulation)." and "At home: Miniature mall. A card model on the shelf at home. It has one more platform than the printed directory." in _reads(station),"The decoration reads " + str(_reads(station)))
	_on(station,"Keep the decoration of June and Kit in storage")
	_press(station,"Hold the debrief of June and Kit")
	_need("Botanical District: A bench by the rain garden. It faces the station lookout. June and Kit can come back to it." in _reads(station),"The bench reads " + str(_reads(station)))
	_need(_buttons(station) == [panel.OFFER,"Keep the decoration of June and Kit in storage","Forget the friendship of June and Kit","Back to the colony simulation"],"What is left: " + str(_buttons(station)))
	_need(station.profile.state[CrewLife.SECTION] == {"bonds":[{"a":"june", "b":"kit", "scene":"watched", "decoration":"placed", "bench":"held"}]} and not station.profile.state.has("colony_sim"),"This is saved: " + str(station.profile.state.get(CrewLife.SECTION)))
	_press(station,"Forget the friendship of June and Kit")
	_need(station.status.text == "Friendship of June and Kit forgotten (simulation)." and _reads(station).size() == 5,"After forgetting: " + str(_reads(station)))
	_on(station,panel.OFFER)
	_press(station,"Back to the colony simulation")
	_need(_reads(station)[0] == station.colony_panel.HEADING,"The way back is wrong.")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(station.profile.path))
	finished = true
