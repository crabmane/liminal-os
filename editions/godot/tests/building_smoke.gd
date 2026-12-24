extends SceneTree
## Run with -- --hr-smoke to use an isolated profile. The buildings of the generated wings: what is
## put up, taken down and refused is held to fixtures/building-parity.json, as the Electron edition's
## is (test/construction.test.js); they are kept and read on the store; the Server Room's words are
## read for numbers given and not given; and all of it is used with the buttons of the real scene.
## No model, network, shell or user file.
const Station = preload("res://Main.tscn")
const Profile = preload("res://src/profile.gd")
const Buildings = preload("res://src/wing_buildings.gd")
const ServerRoom = preload("res://src/server_room.gd")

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
	_numbers()
	var station := Station.instantiate()
	root.add_child(station)
	_screen(station)
	# A script error ends the check early and says nothing by itself.
	if not finished: said.append("The check did not reach its end.")
	for problem in said: printerr(problem)
	print("GODOT_BUILDINGS_OK" if said.is_empty() else "GODOT_BUILDINGS_FAILED")
	quit(0 if said.is_empty() else 1)

func _need(what: bool, message: String) -> void:
	if not what: said.append(message)

func _parity() -> void:
	var fixture: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/building-parity.json"))
	_need(fixture.steps.size() == 288 and fixture.wings.size() == 64,"The evidence is not whole.")
	var labels := {}
	for kind: String in Buildings.KINDS: labels[kind] = Buildings.KINDS[kind].label
	_need(labels == fixture.labels and Buildings.ELSEWHERE == fixture.elsewhere,"The names are %s and %s." % [labels,Buildings.ELSEWHERE])
	var profile := Profile.new("user://buildings-parity-%d.json" % OS.get_process_id())
	var store := Buildings.new(profile)
	for index in fixture.steps.size():
		var step: Array = fixture.steps[index]
		var x := int(step[1])
		var y := int(step[2])
		var result: Dictionary = store.build(x,y,step[3]) if step[0] == "build" else store.demolish(x,y)
		_need(result.get("error") == step[4] and store.view(x,y).total == int(step[5]),"Step %d says %s with %s." % [index,result,store.view(x,y)])
	_need(profile.state[Buildings.SECTION] == {"seed":fixture.seed, "wings":fixture.wings},"After every step this stands: " + str(profile.state[Buildings.SECTION]))
	DirAccess.remove_absolute(ProjectSettings.globalize_path(profile.path))

func _store() -> void:
	var profile := Profile.new("user://buildings-%d.json" % OS.get_process_id())
	var store := Buildings.new(profile)
	_need(store.view(1,0) == {"ok":true, "kind":"", "total":0} and not profile.state.has(Buildings.SECTION),"Looking at a wing saved something.")
	_need(not store.build(0,0,"commons").ok and not store.demolish(1,0).ok and not profile.state.has(Buildings.SECTION) and not FileAccess.file_exists(profile.path),"A refused building saved something.")
	_need(store.build(1,0,"server_room").ok and Buildings.new(Profile.new(profile.path)).view(1,0) == {"ok":true, "kind":"server_room", "total":1},"A restart loses the building.")
	# What cannot be saved is not shown as done.
	profile.read_only = true
	_need(store.demolish(1,0).has("error") and store.view(1,0).kind == "server_room" and store.build(2,0,"commons").has("error") and store.view(2,0).kind == "","An unsaved change is shown.")
	profile.read_only = false
	var good: Dictionary = profile.state[Buildings.SECTION].duplicate(true)
	var many := {}
	for x in range(2,67): many["%d,0" % x] = "commons"
	for change: Callable in [func(s: Dictionary) -> void: s.more = 1, func(s: Dictionary) -> void: s.seed = "moonbean", func(s: Dictionary) -> void: s.seed = 1, func(s: Dictionary) -> void: s.wings = [], func(s: Dictionary) -> void: s.wings["1,0"] = "project_lab",
			func(s: Dictionary) -> void: s.wings["1,0"] = 3, func(s: Dictionary) -> void: s.wings["0,0"] = "commons", func(s: Dictionary) -> void: s.wings["-1,1"] = "commons", func(s: Dictionary) -> void: s.wings["01,0"] = "commons", func(s: Dictionary) -> void: s.erase("seed"),
			func(s: Dictionary) -> void: s.wings.merge(many)]:
		var bad := good.duplicate(true)
		change.call(bad)
		profile.state[Buildings.SECTION] = bad
		_need(store.view(1,0).get("error") == Buildings.UNREADABLE and store.build(3,0,"commons").get("error") == Buildings.UNREADABLE and store.demolish(1,0).get("error") == Buildings.UNREADABLE and profile.state[Buildings.SECTION] == bad,"This was read: " + str(bad).left(200))
	DirAccess.remove_absolute(ProjectSettings.globalize_path(profile.path))

func _numbers() -> void:
	var v := {"clock":"10:20:30", "system":"Linux", "machine":"x86_64", "threads":16, "total":34359738368, "free":8589934592, "open":125, "static":52428800, "video":1048576, "nodes":70,
		"tasks":2, "tokens":true, "day":"2026-12-23", "input":120, "output":30, "untold":0}
	_need(Array(ServerRoom.lines(v)) == ["Measured 10:20:30 on this device.","This machine · Linux · x86_64 · 16 processor threads","Memory in use: 24576 of 32768 MB (75%)","Load average: not measured in this edition.",
		"This app · open for 2 min 5 s · 70 parts on screen or waiting","Memory the engine holds: 50 MB","Memory for pictures: 1 MB","Crew tasks recorded: 2","Tokens on 2026-12-23 (UTC): 120 in · 30 out"],"The numbers read " + str(ServerRoom.lines(v)))
	var none := ServerRoom.lines(v.merged({"total":-1, "free":-1, "static":0, "video":0, "tasks":-1, "tokens":false},true))
	_need(none[2] == "Memory in use: not reported by this system." and none[5] == "Memory the engine holds: not reported by this build." and none[6] == "Memory for pictures: not reported here." and
		none[7] == "Crew tasks recorded: the saved task board cannot be read by this build." and none[8] == "Tokens: the saved usage record cannot be read by this build.","Numbers nobody gave read " + str(none))
	_need(ServerRoom.lines(v.merged({"free":-1},true))[2] == none[2] and ServerRoom.lines(v.merged({"free":34359738369},true))[2] == none[2],"Memory that cannot be so is told.")
	_need(ServerRoom.lines(v.merged({"untold":3},true))[8].ends_with(" · 3 requests without token data"),"Missing token data is not told.")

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

func _on(station: Node, caption: String) -> void:
	var owner: Control = station.get_viewport().gui_get_focus_owner()
	_need(owner is Button and owner.text == caption,"The keyboard is on %s, not on %s." % [owner.text if owner is Button else str(owner),caption])

func _list(station: Node) -> OptionButton:
	for item: Node in _items(station):
		if item is OptionButton and item.accessibility_name == "Building to put up": return item
	return null

func _put_up(station: Node, kind: String) -> void:
	var list := _list(station)
	var index: int = Buildings.KINDS.keys().find(kind)
	list.select(index)
	list.item_selected.emit(index)
	_need(Buildings.KINDS[kind].about in _reads(station),"The list does not say what a %s opens." % kind)
	_press(station,station.wings_panel.BUILD)
	_need(station.status.text == "Built a %s." % Buildings.KINDS[kind].label,"Building a %s says %s" % [kind,station.status.text])
	_on(station,"Open " + str(Buildings.KINDS[kind].label))

func _screen(station: Node) -> void:
	var panel: RefCounted = station.wings_panel
	station._select("backrooms")
	panel.open(station)
	_need(_list(station) == null and panel.PLOT not in _reads(station),"The hub has a plot.")
	_press(station,"Walk east")
	_need(panel.PLOT in _reads(station) and _list(station).item_count == 6 and not station.profile.state.has(Buildings.SECTION),"The wing reads " + str(_reads(station)))
	_need("Still in the Electron edition, because this one lacks what they open: Project Lab, Automation Plant, Engineering Lab, Plugin Store, Relay Tower." in _reads(station),"What is left out is not told.")
	# Every building opens the page it stands for, and the wing is where it was afterwards.
	var opens := {"command_office":"Command Mode · local recipes (not AI)", "approval_desk":"Command Mode · local recipes (not AI)", "hr_department":"Hire a sub-agent", "server_room":ServerRoom.HEADING,
		"workflow_hall":station.guide_check_panel.flow.HEADING, "commons":station.colony_panel.HEADING}
	var before: Dictionary = station.profile.state.duplicate(true)
	for kind: String in opens:
		_put_up(station,kind)
		var label: String = Buildings.KINDS[kind].label
		_need(_reads(station).any(func(line: String) -> bool: return line.begins_with("This wing has a " + label)) and _list(station) == null,"The %s is not told: %s" % [kind,_reads(station)])
		_press(station,"Open " + label)
		_need(_reads(station)[0] == opens[kind],"The %s opens %s" % [kind,_reads(station)[0]])
		if kind in ["server_room","workflow_hall"]:
			_press(station,ServerRoom.BACK)
			_on(station,"Open " + label)
		else: panel.open(station,true)
		_need(panel.at == Vector2i(1,0),"Opening a %s moved the walker." % kind)
		_press(station,panel.DEMOLISH)
		_need(station.status.text == "Demolished. The wing is back to how the seed made it.","Demolishing says " + station.status.text)
		_on(station,panel.BUILD)
	var left: Dictionary = station.profile.state.duplicate(true)
	_need(left[Buildings.SECTION] == {"seed":"after-hours", "wings":{}} and left.erase(Buildings.SECTION) and left == before,"Opening the pages saved more than the buildings.")
	# Opened from the sample checks, the workflows still lead back to them.
	station.guide_check_panel.open(station)
	_press(station,station.guide_check_panel.FLOW)
	_press(station,"Back to the sample checks")
	# The signs count what is saved.
	_need(panel.counted(station,"command_office") == "0 tasks · 0 running" and panel.counted(station,"approval_desk") == "0 waiting" and panel.counted(station,"hr_department") == "0 sub-agents on staff" and panel.counted(station,"commons") == "","The signs of an empty profile are wrong.")
	_need(station.workbench.add("Check the sample","fixture","Kit").get("ok",false) and station.multiverse.roster.hire("Wren","June").get("ok",false),"No task or no sub-agent.")
	_need(panel.counted(station,"command_office") == "1 task · 0 running" and panel.counted(station,"approval_desk") == "1 waiting" and panel.counted(station,"hr_department") == "1 sub-agent on staff","The signs read %s, %s and %s." % ["command_office","approval_desk","hr_department"].map(func(kind: String) -> String: return panel.counted(station,kind)))
	station.workbench.cancel(1)
	_need(panel.counted(station,"approval_desk") == "0 waiting" and panel.counted(station,"command_office") == "1 task · 0 running","A cancelled task still waits.")
	station.workbench.unreadable = true
	_need(panel.counted(station,"command_office") == "" and panel.counted(station,"approval_desk") == "","A board nobody can read is counted.")
	station.workbench.unreadable = false
	# A saved section of another form is told and left alone.
	station.profile.state[Buildings.SECTION] = {"seed":"after-hours", "wings":{"1,0":"casino"}}
	panel.open(station,true)
	_need(Buildings.UNREADABLE in _reads(station) and _list(station) == null,"A section of another form reads " + str(_reads(station)))
	DirAccess.remove_absolute(ProjectSettings.globalize_path(station.profile.path))
	finished = true
