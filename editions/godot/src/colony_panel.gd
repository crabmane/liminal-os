extends RefCounted
## The Greenhouse screen for the colony simulation. Opening it saves nothing.

const Store = preload("res://src/colony.gd")
const Research = preload("res://src/research_panel.gd")
const Casebook = preload("res://src/casebook_panel.gd")
const Factions = preload("res://src/factions.gd")
const CrewLife = preload("res://src/crew_life_panel.gd")
const HEADING := "Colony simulation · a game, not real work"
const NOTE := "Needs, jobs, stock and events are a game layered on June, Kit and Moss. Nothing here starts or changes real work, and nothing moves until you ask. A real task that one of them finishes lifts a mood here, and one that fails lowers it. A reply they give you in Crew chat is company for them here."
const FACTIONS_HEADING := "Factions · a game, not real work"
const FACTIONS_NONE := "This colony has no factions. With them, the company of others lifts or lowers a mood, factions on bad terms may quarrel, and those on good terms may share a meal. They give nobody a permission and touch no task."
const FACTIONS_NOTE := "Who is in which faction changes moods and events in the simulation, and nothing else."
var store: RefCounted
var research: RefCounted
var casebook: RefCounted
var crew_life: RefCounted

func _init(profile: RefCounted, board: RefCounted) -> void:
	store = Store.new(profile,board)
	research = Research.new(profile)
	casebook = Casebook.new(profile)
	crew_life = CrewLife.new(profile,board)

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
		if member.guest: ui._btn("Let %s leave the colony" % who,func() -> void:
			ui.status.text = str(store.see_off(id).get("error","%s left the colony (simulation)." % who))
			open(ui,true))
	for row: Dictionary in colony.waiting:
		ui._btn("Let %s join the colony" % row.name,func() -> void:
			ui.status.text = str(store.invite(row.id).get("error","%s joined the colony (simulation)." % row.name))
			open(ui,true))
	var events: Array = colony.events
	if not events.is_empty():
		ui.features.add_child(ui._label("Recent events (simulation)",18))
		for index in range(events.size() - 1,maxi(events.size() - 6,-1),-1):
			ui.features.add_child(ui._label("Tick %d · %s" % [int(events[index].tick),events[index].text]))
	_back(ui,refocus)

func _back(ui: Control, refocus: bool) -> void:
	if store.view().get("started",false): ui._btn("Open the factions",factions.bind(ui))
	ui._btn("Open the Research Lab",func() -> void: research.open(ui,open.bind(ui,true)))
	ui._btn("Open the casebook",func() -> void: casebook.open(ui,open.bind(ui,true)))
	ui._btn("Open crew life",func() -> void: crew_life.open(ui,open.bind(ui,true)))
	ui._btn("Back to district",ui._select.bind(ui.selected))
	if not refocus: return
	for control: Node in ui.features.get_children():
		if control is Button:
			control.grab_focus()
			return

## The factions' own screen. `at` is the button used last, so that the keyboard stays with it.
func factions(ui: Control, at: String = "") -> void:
	ui._clear_details()
	ui.features.add_child(ui._label(FACTIONS_HEADING,18))
	var colony: Dictionary = store.view()
	if not colony.get("ok",false): ui.features.add_child(ui._label(str(colony.error)))
	elif colony.factions.is_empty():
		ui.features.add_child(ui._label(FACTIONS_NONE))
		_act(ui,"Form the first three factions",store.form_factions,"The factions are formed (simulation).")
	else: _formed(ui,colony)
	ui._btn("Back to the colony simulation",open.bind(ui,true))
	var focus: Button = null
	for control: Node in ui.features.get_children():
		if control is Button and not control is OptionButton and not control.is_queued_for_deletion() and (focus == null or control.text == at): focus = control
	focus.grab_focus()

func _formed(ui: Control, colony: Dictionary) -> void:
	var factions_now: Dictionary = colony.factions
	var owed := int(colony.owed)
	ui.features.add_child(ui._label(FACTIONS_NOTE))
	if owed > 0: ui.features.add_child(ui._label("Any change here runs the %d owed %s first." % [owed,"tick" if owed == 1 else "ticks"]))
	var ids: Array = factions_now.list.map(func(row: Dictionary) -> String: return row.id)
	for row: Dictionary in factions_now.list:
		var with := []
		for member: Dictionary in colony.crew:
			if factions_now.members[member.id] == row.id: with.append(member.name)
		var line := str(row.name)
		if not row.motto.is_empty(): line += " · " + str(row.motto)
		ui.features.add_child(ui._label(line + " · " + ("nobody yet" if with.is_empty() else ", ".join(PackedStringArray(with)))))
	for member: Dictionary in colony.crew:
		var id: String = member.id
		var who: String = member.name
		var choices := OptionButton.new()
		choices.accessibility_name = "Faction for " + who
		choices.tooltip_text = "Faction for " + who
		for row: Dictionary in factions_now.list: choices.add_item(str(row.name))
		choices.select(ids.find(factions_now.members[id]))
		ui.features.add_child(choices)
		_act(ui,"Save faction for " + who,func() -> Dictionary: return store.join_faction(id,ids[choices.selected]),"%s changed company (simulation)." % who)
	ui.features.add_child(ui._label("How they stand, from -100 to 100",18))
	for index in ids.size():
		for other in range(index + 1,ids.size()):
			var a: String = ids[index]
			var b: String = ids[other]
			var two := "%s and %s" % [factions_now.list[index].name,factions_now.list[other].name]
			ui.features.add_child(ui._label("%s: %d" % [two,roundi(Factions.standing(factions_now,a,b))]))
			_act(ui,"Host a feast for %s (10 rations)" % two,store.host_feast.bind(a,b),"The feast was held (simulation).")
	var name := LineEdit.new()
	name.placeholder_text = "New faction"
	name.max_length = Factions.NAME_LIMIT
	ui.features.add_child(name)
	var motto := LineEdit.new()
	motto.placeholder_text = "Its motto, or nothing"
	motto.max_length = Factions.MOTTO_LIMIT
	ui.features.add_child(motto)
	ui._btn("Found this faction",func() -> void:
		var result: Dictionary = store.found_faction(name.text,motto.text)
		ui.status.text = str(result.get("error","The faction is founded (simulation)."))
		# What was typed stays when it was refused.
		if result.get("ok",false): factions(ui,"Found this faction"))

func _act(ui: Control, caption: String, act: Callable, done: String) -> void:
	ui._btn(caption,func() -> void:
		ui.status.text = str(act.call().get("error",done))
		factions(ui,caption))
