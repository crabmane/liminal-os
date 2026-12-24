extends SceneTree
## Run with -- --hr-smoke to use an isolated profile. The workflows for the sample guide checks: every
## recipe and run in fixtures/flow-parity.json comes out as in the Electron edition, whose own test holds
## it to the same file (test/workflow-graph.test.js); then the page is used with the buttons, ticks and
## lists of the real scene. No model, network, shell or user file.
const Station = preload("res://Main.tscn")
const Flow = preload("res://src/guide_flow.gd")
const Guides = preload("res://src/guide_check.gd")
const GuidePage = preload("res://src/guide_check_panel.gd")
const Page = preload("res://src/guide_flow_panel.gd")

var said := PackedStringArray()
var finished := false

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	if not "--hr-smoke" in OS.get_cmdline_user_args():
		quit(1)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	_parity()
	_page(station)
	_need(finished,"The page was not used to its end.")
	for line: String in said: printerr("GODOT_FLOW_WRONG " + line)
	if said.is_empty(): print("GODOT_FLOW_OK {\"recipes\":240,\"runs\":94,\"edits\":108}")
	quit(0 if said.is_empty() else 1)

func _need(right: bool, wrong: String) -> void:
	if not right and said.size() < 12: said.append(wrong)

func _parity() -> void:
	var data: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/flow-parity.json"))
	_need(data.recipes.size() == 240 and data.runs.size() == 94,"The fixture is not the whole one.")
	for row: Array in data.recipes:
		var given := JSON.stringify(row[0])
		var made: Variant = Flow.normalize(row[0])
		if made is String or row[1] is String:
			_need(str(made) == str(row[1]),"%s gives %s" % [given,made])
			continue
		var order: Array = made.steps.map(func(step: Dictionary) -> String: return step.id)
		_need([made.name,order,Flow.fingerprint(made)] == row[1].slice(0,3),"%s gives %s, %s, %s" % [given,made.name,order,Flow.fingerprint(made)])
		_need(Flow.normalize(made) == made and JSON.stringify(row[0]) == given,"Judged again it changes: " + given)
	_need(data.edits.size() == 12,"The fixture is not the whole one.")
	for walk: Array in data.edits:
		var steps: Array = Flow.TEMPLATE.steps.duplicate(true)
		for row: Array in walk:
			match row[0][0]:
				"add": Flow.add(steps,row[0][1])
				"remove": Flow.remove(steps,row[0][1])
				"turn": Flow.turn(steps,row[0][1],row[0][2])
			var ticks := []
			for step: Dictionary in steps:
				for earlier: String in Flow.choices(steps,step.id): ticks.append(("*" if earlier in step.after else "") + "%s after %s" % [step.id,earlier])
			var gone: Array = steps.filter(func(step: Dictionary) -> bool: return Flow.removable(steps,step.id)).map(func(step: Dictionary) -> String: return step.id)
			_need([steps,ticks,gone] == row.slice(1),"After %s: %s, %s, %s" % [row[0],steps,ticks,gone])
	for row: Array in data.runs:
		var recipe: Dictionary = Flow.normalize(data.recipes[int(row[0])][0])
		var made := Guides.stage(Guides.readme(row[1]),Guides.SAMPLES[row[1]].docs)
		var record := Flow.settle(recipe,made,int(row[3]),int(row[4]),row[2])
		var ids: Array = row[6].map(func(step: Array) -> String: return step[0])
		_need(record.keys() == ids and Flow.standing(recipe,record) == row[5],"Run %d stands %s with %s" % [row[4],Flow.standing(recipe,record),record.keys()])
		for step: Array in row[6]:
			var settled: Dictionary = record.get(step[0],{})
			_need(settled.get("status") == step[1] and (step[2] == null or settled.get("reason") == step[2]) and (not settled.has("markdown") or settled.markdown == row[7]),"Run %d, %s: %s" % [row[4],step[0],settled])

func _page(station: Node) -> void:
	var profile: RefCounted = station.profile
	var flows: RefCounted = station.guide_check_panel.flow.store
	_need(profile.path.begins_with("user://smoke-") and not profile.state.has(Flow.SECTION),"The profile is not a new one.")
	var before := JSON.stringify(profile.state,"",true,true)
	station._select("engineering")
	_press(station,"Open Arcade QA fixture")
	_press(station,"Open the sample guide checks")
	_press(station,GuidePage.FLOW)
	var ticks := ["verify-patch waits for check-links","verify-patch waits for review-scope","review-scope waits for check-links","review-scope waits for verify-patch","owner-review waits for check-links","owner-review waits for verify-patch","owner-review waits for review-scope",
		"handoff-draft waits for check-links","handoff-draft waits for verify-patch","handoff-draft waits for review-scope","handoff-draft waits for owner-review","outbox waits for check-links","outbox waits for verify-patch","outbox waits for review-scope","outbox waits for owner-review","outbox waits for handoff-draft"]
	_need(_boxes(station,false) == ticks and _boxes(station,true) == ["verify-patch waits for check-links","review-scope waits for check-links","owner-review waits for verify-patch","owner-review waits for review-scope","handoff-draft waits for owner-review","outbox waits for handoff-draft"],"The ticks: %s of %s" % [_boxes(station,true),_boxes(station,false)])
	_need(_buttons(station) == ["Remove review-scope",Page.ADD,Page.SAVE,"Back to the sample checks"] and _at() == "Recipe","The first page shows %s, with the keyboard on %s" % [_buttons(station),_at()])
	# A recipe that will not do is told, kept on the page and not saved.
	_tick(station,"handoff-draft waits for owner-review")
	_need(_at() == "handoff-draft waits for owner-review" and station.status.text == "Changed here only. Save the recipe to have it checked.","The tick: %s, %s" % [station.status.text,_at()])
	_press(station,Page.SAVE)
	_need(station.status.text == "Use one starting check, one owner review, and one terminal collect, with verification and drafting." and _at() == Page.SAVE and JSON.stringify(profile.state,"",true,true) == before,"The refusal: %s, %s" % [station.status.text,_at()])
	_tick(station,"handoff-draft waits for owner-review")
	_press(station,Page.SAVE)
	_need(station.status.text == "Saved as recipe 1. Nothing has run." and _at() == "Approve and run recipe 1" and not profile.state.has(Guides.SECTION),"The saving: %s, %s" % [station.status.text,_at()])
	_need(profile.state.guide_flows == {"last":0,"recipes":[{"parent":null,"name":"Documentation handoff","steps":Flow.TEMPLATE.steps}],"runs":[]},"Saved is " + str(profile.state.guide_flows))
	# Two guides fit: no patch, no review, no draft.
	_pick(station,"Sample to run it on",1)
	_press(station,"Approve and run recipe 1")
	_need(station.status.text == "Run 1 stopped: a step did not pass." and "Run 1 · recipe 1 · After Hours Annex · blocked" in _labels(station) and flows.start(1,"0".repeat(64),"two").error == "Preview and approve the exact workflow revision first.","The first run: " + station.status.text)
	# One fits: it waits, is approved, and its draft can be saved.
	_pick(station,"Sample to run it on",0)
	_press(station,"Approve and run recipe 1")
	_need(station.status.text == "Run 2 waits for your review." and _at() == "Approve the evidence of run 2" and "owner-review: waiting · " + Flow.REASONS.waiting in _labels(station),"The second run: %s, %s" % [station.status.text,_at()])
	_need(not flows.save_draft(2,"handoff-draft",str(flows.view().runs[0].record.get("handoff-draft"))).ok and not _buttons(station).any(func(text: String) -> bool: return text.ends_with(" as a file")),"A draft was there before the review.")
	station.workbench.board.paused = true
	_need(str(flows.decide(2,true).get("error")).begins_with("Dispatch is paused.") and str(flows.start(1,Flow.fingerprint(Flow.TEMPLATE),"single").get("error")).begins_with("Dispatch is paused."),"A step was approved while dispatch was paused.")
	station.workbench.board.paused = false
	_press(station,"Approve the evidence of run 2")
	_need(station.status.text == Flow.REASONS.approved and _at() == "Save handoff-draft of run 2 as a file" and flows.view().runs[0].standing == "complete","The approval: %s, %s" % [station.status.text,_at()])
	_need(flows.decide(2,false).error == "This review is no longer pending.","A run was decided twice.")
	_press(station,"Save handoff-draft of run 2 as a file")
	var path: String = station.info.text.trim_prefix("Saved to: ")
	_need(station.status.text == "Draft saved as a file. Nothing was sent." and path.ends_with("/workflow-2-handoff-draft.md") and FileAccess.get_file_as_string(path) == flows.view().runs[0].record["handoff-draft"].markdown,"The draft: %s, %s" % [station.status.text,path])
	DirAccess.remove_absolute(path)
	DirAccess.remove_absolute(path.get_base_dir())
	# A change is a revision of its own, and only a saved one runs.
	_press(station,Page.ADD)
	_need(station.status.text == "Added inspect. Save the recipe to have it checked." and _at() == Page.ADD and "Remove inspect" in _buttons(station),"The new step: " + station.status.text)
	_press(station,"Approve and run recipe 1")
	_need(station.status.text.begins_with("This recipe was changed on the page.") and flows.view().runs.size() == 2,"A changed recipe ran: " + station.status.text)
	_press(station,"Save as the next revision of recipe 1")
	_need(_at() == "Approve and run recipe 2" and flows.view().recipes[0].revision == 2 and flows.view().recipes[0].parent == 1 and flows.view().recipes[1].steps == Flow.normalize(Flow.TEMPLATE).steps,"The revision: " + str(flows.view().recipes[0]))
	_press(station,"Approve and run recipe 2")
	_press(station,"Decline run 3 and skip its draft")
	_need(station.status.text == Flow.REASONS.declined and flows.view().runs[0].standing == "blocked" and _at() == "Approve and run recipe 2","The refusal: %s, %s" % [station.status.text,_at()])
	_pick(station,"Recipe",2)
	_need(_at() == "Recipe" and "Save as the next revision of recipe 1" in _buttons(station) and not "Remove inspect" in _buttons(station),"Choosing the first recipe shows " + str(_buttons(station)))
	_press(station,"Remove review-scope")
	_need(_at() == "New step type" and station.guide_check_panel.flow.data.steps[2] == {"id":"owner-review","kind":"review","after":["verify-patch","check-links"]} and not _buttons(station).any(func(text: String) -> bool: return text.begins_with("Remove ")),"The removal: " + str(station.guide_check_panel.flow.data.steps))
	# A sample that changed before the review ends the run without a draft.
	_pick(station,"Recipe",1)
	_press(station,"Approve and run recipe 2")
	profile.state.guide_flows.runs[-1].digest = "0".repeat(64)
	_need(flows.decide(4,true).decision == "changed" and flows.view().runs[0].standing == "blocked" and flows.view().runs[0].record["owner-review"].status == "failed","A changed sample was approved.")
	# What was saved is read again after a restart, where every number is a float.
	var now: Dictionary = flows.view()
	profile.state.guide_flows = JSON.parse_string(JSON.stringify(profile.state.guide_flows))
	_need(flows.view() == now,"Read again it differs.")
	# Clearing the checks takes the runs, which name them, and leaves the recipes.
	_press(station,"Back to the sample checks")
	_need(_at() == GuidePage.FLOW,"The keyboard is on " + _at())
	_press(station,GuidePage.CLEAR)
	_need(station.status.text == "Clearing erases only these checks and the workflow runs. Press again to confirm.","The question: " + station.status.text)
	_press(station,GuidePage.SURE)
	_need(profile.state.guide_checks == {"checks":[]} and flows.view().runs.is_empty() and flows.view().recipes.size() == 2 and profile.state.guide_flows.last == 4,"After clearing: " + str(profile.state.guide_flows))
	_press(station,GuidePage.FLOW)
	_press(station,Page.CLEAR)
	_need(_at() == Page.SURE and flows.view().recipes.size() == 2,"One press cleared the recipes.")
	_press(station,Page.SURE)
	_need(flows.view().recipes.is_empty() and _buttons(station) == ["Remove review-scope",Page.ADD,Page.SAVE,"Back to the sample checks"],"After clearing the recipes: " + str(_buttons(station)))
	# The numbers of what can be kept.
	for turn in Flow.RECIPES: _need(flows.save(Flow.TEMPLATE,1 if turn > 0 else null).ok,"Recipe %d was not saved." % turn)
	_need(flows.save(Flow.TEMPLATE).error == "This world reached its graph version limit." and flows.view().recipes[0].revision == 2,"One recipe too many was saved.")
	for turn in Guides.LIMIT: _need(flows.start(1,Flow.fingerprint(Flow.TEMPLATE),"two").ok,"Run %d was not made." % turn)
	_need(flows.start(1,Flow.fingerprint(Flow.TEMPLATE),"two").error == Guides.FULL and flows.view().runs.size() == Guides.LIMIT,"One run too many was made.")
	# What cannot be read is told and left alone.
	var recipe := {"parent":null,"name":"Documentation handoff","steps":Flow.normalize(Flow.TEMPLATE).steps}
	var run := {"id":1,"recipe":1,"sample":"two","digest":"a".repeat(64),"check":1,"decision":null}
	var whole := {"last":1,"recipes":[recipe],"runs":[run]}
	profile.state.guide_flows = whole
	_need(flows.view().ok and flows.view().runs.size() == 1,"What the others are made from cannot be read.")
	var wrongs := [[],{},whole.merged({"more":1}),whole.merged({"last":0},true),whole.merged({"last":"1"},true),whole.merged({"runs":[run,run]},true),whole.merged({"runs":{}},true),whole.merged({"recipes":[]},true),whole.merged({"recipes":[1]},true)]
	for change: Dictionary in [{"id":0},{"recipe":2},{"recipe":0},{"sample":"four"},{"digest":"ab"},{"check":0},{"check":13},{"decision":"yes"},{"decision":true},{"more":1}]: wrongs.append(whole.merged({"runs":[run.merged(change,true)]},true))
	for change: Dictionary in [{"parent":1},{"parent":0},{"name":" Documentation handoff"},{"name":""},{"steps":[]},{"steps":Flow.TEMPLATE.steps.slice(1)},{"more":1}]: wrongs.append(whole.merged({"recipes":[recipe.merged(change,true)]},true))
	for wrong: Variant in wrongs:
		profile.state.guide_flows = wrong
		_need(flows.view().get("error") == Flow.UNREADABLE and flows.save(Flow.TEMPLATE).get("error") == Flow.UNREADABLE and flows.start(1,"","two").get("error") == Flow.UNREADABLE and flows.decide(1,true).get("error") == Flow.UNREADABLE
			and flows.clear().get("error") == Flow.UNREADABLE and flows.cleared().is_empty() and profile.state.guide_flows == wrong,"This was read or overwritten: " + str(wrong))
	station.guide_check_panel.flow.open(station,func() -> void: pass)
	_need(_buttons(station) == ["Back to the sample checks"] and Flow.UNREADABLE in _labels(station),"Unreadable workflows show " + str(_buttons(station)))
	for part: String in [Flow.SECTION,Guides.SECTION]: profile.state.erase(part)
	_need(JSON.stringify(profile.state,"",true,true) == before,"Another part of the profile changed.")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(profile.path))
	finished = true

func _live(station: Node) -> Array:
	return station.features.get_children().filter(func(control: Node) -> bool: return not control.is_queued_for_deletion())

func _boxes(station: Node, ticked: bool) -> Array:
	return _live(station).filter(func(control: Node) -> bool: return control is CheckBox and (control.button_pressed or not ticked)).map(func(control: CheckBox) -> String: return control.text)

func _buttons(station: Node) -> Array:
	return _live(station).filter(func(control: Node) -> bool: return control is Button and not control is OptionButton and not control is CheckBox).map(func(control: Button) -> String: return control.text)

func _labels(station: Node) -> Array:
	return _live(station).filter(func(control: Node) -> bool: return control is Label).map(func(control: Label) -> String: return control.text)

func _tick(station: Node, caption: String) -> void:
	for control: Node in _live(station):
		if control is CheckBox and control.text == caption:
			control.button_pressed = not control.button_pressed
			return
	_need(false,"There is no tick " + caption)

func _pick(station: Node, title: String, index: int) -> void:
	for control: Node in _live(station):
		if control is OptionButton and control.accessibility_name == title:
			control.select(index)
			control.item_selected.emit(index)
			return
	_need(false,"There is no list " + title)

func _press(station: Node, caption: String) -> void:
	for control: Node in _live(station):
		if control is Button and not control is OptionButton and control.text == caption and not control.disabled:
			control.pressed.emit()
			return
	_need(false,"There is no button %s among %s" % [caption,_buttons(station)])

func _at() -> String:
	var control := root.gui_get_focus_owner()
	return "nothing" if control == null else Page.name_of(control)
