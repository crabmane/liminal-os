extends RefCounted
## The Greenhouse screen for the colony simulation. Opening it saves nothing.

const Store = preload("res://src/colony.gd")
const Research = preload("res://src/research_panel.gd")
const HEADING := "Colony simulation · a game, not real work"
const NOTE := "Needs, jobs, stock and events are a game layered on June, Kit and Moss. Nothing here starts or changes real work, and nothing moves until you ask. Factions, colony chat and custom travelers are still in the Electron edition."
var store: RefCounted
var research: RefCounted

func _init(profile: RefCounted, board: RefCounted) -> void:
	store = Store.new(profile,board)
	research = Research.new(profile)

## `refocus` is set after a button on this screen was used, so the keyboard stays on it.
func open(ui: Control, refocus: bool = false) -> void:
	ui._clear_details()
	ui.features.add_child(ui._label(HEADING,18))
	var colony: Dictionary = store.view()
	if not colony.get("ok",false):
		ui.features.add_child(ui._label(str(colony.get("error","The colony is unavailable."))))
		_back(ui,refocus)
		return
	ui.features.add_child(ui._label(NOTE))
	var kept: Dictionary = colony.stock
	ui.features.add_child(ui._label("Tick %d · Rations %d · Power %d · Parts %d" % [int(colony.tick),floori(float(kept.rations)),floori(float(kept.power)),floori(float(kept.parts))]))
	if not colony.started:
		ui.features.add_child(ui._label("The colony clock has not started, so nothing is saved yet."))
		ui._btn("Start the colony clock",func() -> void:
			ui.status.text = str(store.start().get("error","Colony clock started (simulation)."))
			open(ui,true))
		_back(ui,refocus)
		return
	if colony.behind:
		ui.features.add_child(ui._label("This device's clock is behind the colony's last tick, so no ticks are owed."))
		ui._btn("Count from now",func() -> void:
			ui.status.text = str(store.catch_up().get("error","The colony counts from now (simulation)."))
			open(ui,true))
	elif int(colony.owed) > 0:
		var owed := "1 tick is owed since the last save." if int(colony.owed) == 1 else "%d ticks are owed since the last save." % int(colony.owed)
		if int(colony.dropped) > 0: owed += " %d more will be dropped: at most 120 are caught up after an absence." % int(colony.dropped)
		ui.features.add_child(ui._label(owed))
		ui._btn("Run the owed ticks",func() -> void:
			var ran: Dictionary = store.catch_up()
			ui.status.text = str(ran.get("error","Ran %d %s (simulation)." % [int(ran.get("ticks",0)),"tick" if int(ran.get("ticks",0)) == 1 else "ticks"]))
			open(ui,true))
	else:
		ui.features.add_child(ui._label("No ticks are owed. One is owed every 30 seconds, and at most 120 are caught up after an absence."))
	for member: Dictionary in colony.crew:
		var doing: String = Store.DUTIES[member.duty]
		if member.duty == "job": doing += " (%s)" % Store.JOBS[Store.job_of(member.id,member.job)]
		ui.features.add_child(ui._label("%s · %s · %s · Energy %d · Mood %d · Social %d" % [member.name,member.role,doing,roundi(float(member.energy)),roundi(float(member.mood)),roundi(float(member.social))]))
		var choices := OptionButton.new()
		choices.accessibility_name = "Colony job for " + str(member.name)
		choices.tooltip_text = "Colony job for " + str(member.name)
		var jobs: Array = Store.JOBS.keys()
		for job: String in jobs:
			choices.add_item(str(Store.JOBS[job]))
			if job == member.job: choices.select(choices.item_count - 1)
		ui.features.add_child(choices)
		var id: String = member.id
		var who: String = member.name
		ui._btn("Save job for " + who,func() -> void:
			var chosen: String = jobs[choices.selected]
			var result: Dictionary = store.assign_job(id,chosen)
			ui.status.text = str(result.get("error","%s now works %s (simulation)." % [who,Store.JOBS[chosen]]))
			open(ui,true))
	var events: Array = colony.events
	if not events.is_empty():
		ui.features.add_child(ui._label("Recent events (simulation)",18))
		for index in range(events.size() - 1,maxi(events.size() - 6,-1),-1):
			ui.features.add_child(ui._label("Tick %d · %s" % [int(events[index].tick),events[index].text]))
	_back(ui,refocus)

func _back(ui: Control, refocus: bool) -> void:
	ui._btn("Open the Research Lab",func() -> void: research.open(ui,open.bind(ui,true)))
	ui._btn("Back to district",ui._select.bind(ui.selected))
	if not refocus: return
	for control: Node in ui.features.get_children():
		if control is Button:
			control.grab_focus()
			return
