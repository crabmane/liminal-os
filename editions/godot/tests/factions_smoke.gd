extends SceneTree
## Run with -- --hr-smoke to use an isolated profile. The colony simulation's factions: one tick is
## held to fixtures/factions-parity.json, as the Electron edition's is (test/colony.test.js); they are
## formed, joined, founded and feasted on the store and with the buttons of the real scene; and a
## colony without them runs as before. No model, network, shell or user file.
const Station = preload("res://Main.tscn")
const Profile = preload("res://src/profile.gd")
const Colony = preload("res://src/colony.gd")
const Factions = preload("res://src/factions.gd")
const Multiverse = preload("res://src/multiverse.gd")
const CustomCrew = preload("res://src/custom_crew.gd")

var said := PackedStringArray()
var finished := false
var stamp := 5000.0

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	if not "--hr-smoke" in OS.get_cmdline_user_args():
		quit(1)
		return
	_parity("factions",72)
	_parity("colony-guests",48)
	_store()
	_guests()
	_unreadable()
	var station := Station.instantiate()
	root.add_child(station)
	_screen(station)
	# A script error ends the check early and says nothing by itself.
	if not finished: said.append("The check did not reach its end.")
	for problem in said: printerr(problem)
	print("GODOT_FACTIONS_OK" if said.is_empty() else "GODOT_FACTIONS_FAILED")
	quit(0 if said.is_empty() else 1)

func _need(what: bool, message: String) -> void:
	if not what: said.append(message)

func _same(a: Variant, b: Variant) -> bool:
	if a is Dictionary and b is Dictionary: return a.size() == b.size() and a.keys().all(func(key: Variant) -> bool: return b.has(key) and _same(a[key],b[key]))
	if a is Array and b is Array: return a.size() == b.size() and range(a.size()).all(func(index: int) -> bool: return _same(a[index],b[index]))
	if (a is float or a is int) and (b is float or b is int): return absf(float(a) - float(b)) < 0.000001
	return typeof(a) == typeof(b) and a == b

func _parity(file: String, count: int) -> void:
	var fixture: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/%s-parity.json" % file))
	var list: Array = fixture.names.keys().map(func(id: String) -> Dictionary: return {"id":id, "name":fixture.names[id], "motto":""})
	_need(fixture.cases.size() == count,"There are %d cases." % fixture.cases.size())
	for index: int in fixture.cases.size():
		var case: Dictionary = fixture.cases[index]
		var data: Dictionary = case.before.duplicate(true)
		data.merge({"version":1, "at":0.0, "events":[]})
		if fixture.has("labels"): data.names = fixture.labels
		data.factions.merge({"version":1, "list":list})
		Colony.step(data,case.before.busy,case.drawn)
		var crew := {}
		for id: String in data.crew:
			crew[id] = data.crew[id].duplicate()
			crew[id].erase("job")
		var after := {"tick":data.tick, "stock":data.stock, "relations":data.factions.relations, "crew":crew, "events":data.events.map(func(row: Dictionary) -> String: return row.text)}
		_need(_same(after,case.after),"Case %d of %s ends otherwise:\n%s\n%s" % [index,file,JSON.stringify(after,"",true),JSON.stringify(case.after,"",true)])

func _store() -> void:
	var profile := Profile.new("user://factions-%d.json" % OS.get_process_id())
	var colony := Colony.new(profile,null,func() -> float: return stamp)
	_need(colony.form_factions().get("error") == Colony.NOT_STARTED and not profile.state.has(Factions.SECTION),"Factions were formed before the clock started.")
	colony.start()
	for refused: Dictionary in [colony.found_faction("ember",""),colony.join_faction("june","choir"),colony.host_feast("choir","lantern")]:
		_need(refused.get("error") == Colony.NOT_FORMED,"Something was done with no faction: " + str(refused))
	# Without factions a tick is the one it always was: the archive lifts the whole crew, and nobody is a stranger.
	stamp += 30.0
	var plain := Colony.new(Profile.new("user://factions-none-%d.json" % OS.get_process_id()),null,func() -> float: return stamp - 30.0)
	plain.start()
	plain.clock = func() -> float: return stamp
	plain.catch_up()
	_need(colony.form_factions().get("ok",false) and _same(colony.view().crew,plain.view().crew) and colony.view().tick == 1,"The tick owed before the factions was run with them.")
	_need(profile.state.colony_sim.size() == 6 and profile.state.colony_factions.size() == 4,"The two are not saved apart.")
	_need(colony.form_factions().has("error"),"The factions were formed twice.")
	var before: Array = colony.view().crew.map(func(row: Dictionary) -> float: return row.mood)
	stamp += 30.0
	colony.catch_up()
	# June in the choir (-10 and 0 to the others), Kit in the lantern (-10 and 10), Moss in the tidewater (10 and 0); June's archive lifts June alone.
	var moved: Array = range(3).map(func(index: int) -> float: return colony.view().crew[index].mood - before[index])
	_need(_same(moved,[0.9,0.0,0.1]),"The moods moved by " + str(moved))
	_need(colony.join_faction("kit","nowhere").has("error") and colony.join_faction("ada","choir").has("error"),"Somebody joined nothing.")
	_need(colony.join_faction("kit","tidewater").get("ok",false) and colony.view().factions.members == {"june":"choir", "kit":"tidewater", "moss":"tidewater"},"Kit did not move.")
	for two: Array in [["choir","choir"],["choir","nowhere"]]: _need(colony.host_feast(two[0],two[1]).has("error"),"A feast was held for " + str(two))
	var left: float = colony.view().stock.rations
	_need(colony.host_feast("lantern","choir").get("ok",false) and is_equal_approx(colony.view().stock.rations,left - 10.0) and colony.view().factions.relations["choir|lantern"] == 5.0,"The feast went wrong.")
	_need(colony.view().events[-1].text == "You hosted a truce feast for Static Choir and Lantern Guild.","The feast is told as " + str(colony.view().events[-1]))
	while colony.view().stock.rations >= 10.0: colony.host_feast("lantern","choir")
	left = colony.view().stock.rations
	_need(colony.host_feast("lantern","choir").get("error") == "A truce feast needs 10 rations." and colony.view().stock.rations == left,"A feast was held without rations.")
	for wrong: Array in [["",""],["  ",""],["x".repeat(41),""],["static choir",""],["two\nlines",""],["unseen" + char(0x200B),""],["ember","m".repeat(81)]]:
		_need(colony.found_faction(wrong[0],wrong[1]).has("error"),"This was founded: " + str(wrong))
	for name: String in ["ember","glow","dusk"]: _need(colony.found_faction(name + " ","").get("ok",false),"Not founded: " + name)
	_need(colony.found_faction("late","").get("error") == "A colony holds up to 6 factions." and colony.view().factions.list.size() == 6 and colony.view().factions.relations.size() == 15,"There is no limit.")
	_need(_same(Colony.new(Profile.new(profile.path),null,colony.clock).view(),colony.view()),"The restart lost something.")
	# What cannot be saved is not shown as done, and neither half of it is kept.
	profile.read_only = true
	var kept := JSON.stringify(profile.state)
	_need(colony.join_faction("kit","choir").has("error") and JSON.stringify(profile.state) == kept,"An unsaved change is shown.")
	for path: String in [profile.path,plain._profile.path]: DirAccess.remove_absolute(ProjectSettings.globalize_path(path))

func _unreadable() -> void:
	var good := Factions.fresh()
	_need(_same(Factions.read(good),good) and _same(Factions.read({}),{}),"Good factions were not read.")
	var wrong := []
	for change: Callable in [func(f: Dictionary) -> void: f.version = 2, func(f: Dictionary) -> void: f.more = 1, func(f: Dictionary) -> void: f.list = [], func(f: Dictionary) -> void: f.list[0].id = "other",
			func(f: Dictionary) -> void: f.list[0].id = "f-1234567z", func(f: Dictionary) -> void: f.list[1].id = "lantern", func(f: Dictionary) -> void: f.list[1].name = "static CHOIR", func(f: Dictionary) -> void: f.list[1].name = " x",
			func(f: Dictionary) -> void: f.list[1].motto = 4, func(f: Dictionary) -> void: f.list[1].erase("motto"), func(f: Dictionary) -> void: f.members.june = "nowhere", func(f: Dictionary) -> void: f.members.erase("june"),
			func(f: Dictionary) -> void: f.relations["choir|lantern"] = 101.0, func(f: Dictionary) -> void: f.relations["choir|lantern"] = "1", func(f: Dictionary) -> void: f.relations.erase("choir|lantern"), func(f: Dictionary) -> void: f.relations["lantern|choir"] = 0.0]:
		var bad := good.duplicate(true)
		change.call(bad)
		wrong.append(bad)
	for bad: Variant in wrong + [[],"none"]: _need(Factions.read(bad) == null,"This was read: " + str(bad))
	var profile := Profile.new("user://factions-bad-%d.json" % OS.get_process_id())
	var colony := Colony.new(profile,null,func() -> float: return stamp)
	profile.state[Factions.SECTION] = good
	_need(colony.view().get("error") == Colony.UNREADABLE and colony.start().get("error") == Colony.UNREADABLE,"Factions without a colony were taken.")
	profile.state.erase(Factions.SECTION)
	colony.start()
	profile.state[Factions.SECTION] = wrong[0]
	_need(colony.catch_up().get("error") == Colony.UNREADABLE and profile.state[Factions.SECTION] == wrong[0],"Unreadable factions were changed.")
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

func _screen(station: Node) -> void:
	var panel: RefCounted = station.colony_panel
	panel.store.clock = func() -> float: return stamp
	panel.open(station)
	_need(not _items(station).any(func(item: Node) -> bool: return item is Button and item.text == "Open the factions"),"Factions are offered before the clock starts.")
	_press(station,"Start the colony clock")
	_press(station,"Open the factions")
	_need(_reads(station) == [panel.FACTIONS_HEADING,panel.FACTIONS_NONE] and not station.profile.state.has(Factions.SECTION),"The page shows " + str(_reads(station)))
	_press(station,"Form the first three factions")
	_need("Lantern Guild · We keep the lights on. · Kit" in _reads(station) and "Lantern Guild and Static Choir: -10" in _reads(station) and station.status.text == "The factions are formed (simulation).","The factions are told as " + str(_reads(station)))
	stamp += 61.0
	panel.factions(station)
	_need("Any change here runs the 2 owed ticks first." in _reads(station),"The owed ticks are not told: " + str(_reads(station)))
	var picker: OptionButton = _items(station).filter(func(item: Node) -> bool: return item is OptionButton)[1]
	_need(picker.accessibility_name == "Faction for Kit" and picker.get_item_text(picker.selected) == "Lantern Guild","Kit's list shows " + picker.get_item_text(picker.selected))
	picker.select(1)
	_press(station,"Save faction for Kit")
	_need("Tidewater Circle · Slow water carves stone. · Kit, Moss" in _reads(station) and "Lantern Guild · We keep the lights on. · nobody yet" in _reads(station) and panel.store.view().tick == 2,"After Kit's move: " + str(_reads(station)))
	_need(root.gui_get_focus_owner() != null and root.gui_get_focus_owner().text == "Save faction for Kit","The keyboard left its button.")
	var boxes: Array = _items(station).filter(func(item: Node) -> bool: return item is LineEdit)
	boxes[0].text = "Static Choir"
	boxes[1].text = "again"
	_press(station,"Found this faction")
	_need(station.status.text == "That faction already exists." and boxes[1].text == "again" and not boxes[1].is_queued_for_deletion(),"What was typed is gone.")
	boxes[0].text = "ember"
	_press(station,"Found this faction")
	_need("ember · again · nobody yet" in _reads(station),"The new faction is not told: " + str(_reads(station)))
	_press(station,"Back to the colony simulation")
	_need(_reads(station)[0] == panel.HEADING,"The way back is wrong.")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(station.profile.path))
	finished = true

## Travelers on staff join the colony when asked, work and rest there like the others, and are gone from
## it when they leave the staff. Nothing but the colony is changed.
func _guests() -> void:
	var path := "user://colony-guests-%d.json" % OS.get_process_id()
	stamp = 5000.0
	var clock := func() -> float: return stamp
	var profile := Profile.new(path)
	var colony := Colony.new(profile,null,clock)
	var roster := CustomCrew.new(profile)
	var ada: String = roster.hire("Ada","Kit").id
	var bo: String = roster.create("Bo").id
	_need(colony.view().waiting.is_empty() == false and not colony.invite(ada).ok,"Somebody joined before the clock was started.")
	var outside := profile.state.duplicate(true)
	_need(colony.start().ok and profile.state.colony_sim.version == 1 and colony.view().crew.size() == 3 and colony.view().waiting.map(func(row: Dictionary) -> String: return row.name) == ["Ada","Bo"],"A new colony is not June, Kit and Moss alone.")
	_need(colony.invite(ada).ok and colony.form_factions().ok and colony.invite(bo).ok and profile.state.colony_sim.version == 2,"They did not join.")
	_need(profile.state.colony_factions.members == {"june":"choir", "kit":"lantern", "moss":"tidewater", ada:"lantern", bo:"tidewater"},"They are in these factions: %s" % str(profile.state.colony_factions.members))
	for id: String in [ada,"june","crew-" + "0".repeat(32),""]: _need(colony.invite(id).get("error") == Colony.NO_GUEST,"This one joined: " + id)
	for id: String in ["june","crew-" + "0".repeat(32),""]: _need(colony.see_off(id).get("error") == Colony.NOBODY,"This one left: " + id)
	_need(colony.assign_job(ada,"generator").ok and colony.join_faction(ada,"choir").ok and colony.assign_job("nobody","generator").get("error") == Colony.NOBODY,"A guest has no job or faction.")
	stamp += 60.0
	var again := Colony.new(Profile.new(path),null,clock)
	_need(again.catch_up().get("ticks") == 2 and again.view().crew.map(func(row: Dictionary) -> String: return row.name) == ["June","Kit","Moss","Ada","Bo"] and again.view().crew[3].energy == 76.0 and again.view().crew[3].role == "Traveler","After a restart they are otherwise: %s" % str(again.view().crew))
	profile = Profile.new(path)
	colony = Colony.new(profile,null,clock)
	for part: String in outside:
		if part != "colony_sim": _need(_same(profile.state[part],outside[part]),"This was changed: " + part)
	# Whoever leaves the staff leaves the colony, and is forgotten there with the next change.
	for row: Dictionary in profile.state.custom_crew.members:
		if row.id == ada: row.active = false
	_need(colony.view().crew.size() == 4 and colony.see_off(bo).ok and profile.state.colony_sim.version == 1 and profile.state.colony_sim.crew.keys() == ["june","kit","moss"] and profile.state.colony_factions.members.size() == 3,"Those who left are still there.")
	# A colony with guests in another form, or whose staff cannot be read, is told and kept.
	_need(colony.invite(bo).ok,"Bo did not come back.")
	var good: Dictionary = profile.state.colony_sim.duplicate(true)
	for change: Callable in [func(data: Dictionary) -> void: data.version = 1, func(data: Dictionary) -> void: data.version = 3, func(data: Dictionary) -> void: data.crew.erase("kit"), func(data: Dictionary) -> void: data.crew["nova"] = data.crew[bo], func(data: Dictionary) -> void: data.crew[bo].erase("mood")]:
		profile.state.colony_sim = good.duplicate(true)
		change.call(profile.state.colony_sim)
		var kept: Dictionary = profile.state.colony_sim.duplicate(true)
		_need(colony.view().get("error") == Colony.UNREADABLE and colony.catch_up().get("error") == Colony.UNREADABLE and profile.state.colony_sim == kept,"This was read: " + str(kept).left(200))
	profile.state.colony_sim = good
	profile.state.custom_crew = {"version":9}
	_need(colony.view().get("error") == Colony.UNREADABLE and profile.state.colony_sim == good,"A guest was dropped because the staff cannot be read.")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
