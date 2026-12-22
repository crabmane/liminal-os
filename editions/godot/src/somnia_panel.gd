extends RefCounted

const Store = preload("res://src/somnia.gd")
const Transit = preload("res://src/multiverse.gd")
const Life = preload("res://src/somnia_life.gd")
var store: RefCounted
var life: RefCounted

func _init(profile: RefCounted) -> void:
	store = Store.new(profile)
	life = Life.new(profile,store)

func open(ui: Control) -> void:
	ui._clear_details()
	ui.title.text = "SOMNIA · Outpost Planner"
	ui.info.text = "Plan a local outpost using a world seed. Room assignments are plans, not an agent's actual location, tools, or task status."
	var world: Dictionary = store.layout()
	ui.features.add_child(ui._label("Active seed: " + str(world.get("seed","Unavailable"))))
	_show_layout(ui,world)
	var seed := LineEdit.new()
	seed.max_length = 64
	seed.placeholder_text = "New outpost seed"
	ui.features.add_child(seed)
	ui._btn("Preview seeded outpost",func() -> void:
		var preview: Dictionary = store.preview(seed.text)
		if preview.get("ok",false): _preview(ui,preview)
		else: ui.status.text = preview.get("error","Seed unavailable."))
	var assigned: Dictionary = store.assignments()
	var rooms: Array = world.get("rooms",[])
	if not rooms.is_empty():
		for agent: String in store.crew_ids():
			var label := _crew_label(ui,agent)
			var choices := OptionButton.new()
			choices.accessibility_name = "Room plan for " + label
			choices.add_item("No room")
			for room: Dictionary in rooms:
				choices.add_item(str(room.title) + " · " + _bay(room))
				if assigned.get(agent,"") == room.id: choices.select(choices.item_count-1)
			ui.features.add_child(ui._label(label))
			ui.features.add_child(choices)
			ui._btn("Save room assignment for " + label,func() -> void:
				var result: Dictionary = store.unassign(agent) if choices.selected == 0 else store.assign(agent,str(rooms[choices.selected-1].id))
				ui.status.text = result.get("error","Room assignment saved; real work is unchanged.")
				if result.get("ok",false): open(ui))
	ui._btn("Back to Field Station",ui._somnia)

func _crew_label(ui: Control, id: String) -> String:
	return Transit.CREW[id] if Transit.CREW.has(id) else ui._memory_name(id)

func _bay(room: Dictionary) -> String:
	return "Bay %d-%d" % [int(room.x)+1,int(room.y)+1]

func _show_layout(ui: Control, world: Dictionary) -> void:
	for room: Dictionary in world.get("rooms",[]):
		ui.features.add_child(ui._label(_bay(room) + " · " + str(room.title)))

func _preview(ui: Control, reviewed: Dictionary) -> void:
	ui._clear_details()
	ui.title.text = "SOMNIA · Review outpost"
	var world: Dictionary = reviewed.layout
	ui.info.text = "Seed: " + str(world.seed)
	if reviewed.get("clears_assignments",false):
		ui.features.add_child(ui._label("Applying this seed clears the previous room assignments. It does not change journeys or Workbench tasks."))
	_show_layout(ui,world)
	ui._btn("Replace layout and clear assignments" if reviewed.get("clears_assignments",false) else "Apply this layout",func() -> void:
		var result: Dictionary = store.regenerate(str(world.seed),reviewed.get("clears_assignments",false))
		ui.status.text = result.get("error","Outpost saved locally.")
		if result.get("ok",false):
			ui.world_window.outpost = store.layout()
			ui.world_window.queue_redraw()
			open(ui))
	ui._btn("Back without changes",open.bind(ui))

func collaboration(ui: Control) -> void:
	ui._clear_details()
	ui.title.text = "SOMNIA · Crew Collaboration"
	ui.info.text = "This board reads actual Workbench dependencies between two assigned crew members. Rooms are current plans, not where work happened. A dependency controls order; it does not send output to the next task."
	var pairs: Array = store.collaborations(ui.workbench)
	if pairs.is_empty():
		ui.features.add_child(ui._label("Assign rooms to two crew members, then queue a task in Command Mode that depends on the other crew member’s task."))
	for pair: Dictionary in pairs:
		var first := int(pair.first_id)
		var next := int(pair.next_id)
		ui.features.add_child(ui._label(
			"%s\n#%d %s · %s · %s\n#%d %s · %s · %s" % [
				"Both tasks completed" if pair.complete else "Not completed",
				first, _crew_label(ui,pair.first_crew), pair.first_room, pair.first_state,
				next, _crew_label(ui,pair.next_crew), pair.next_room, pair.next_state]))
		ui._btn("Open predecessor #%d" % first, ui._task_details.bind(first))
		ui._btn("Open follow-up #%d" % next, ui._task_details.bind(next))
	for source: Dictionary in store.followup_sources(ui.workbench):
		ui._btn("Prepare Arcade QA after #%d" % source.id, _choose_followup.bind(ui,source,"fixture"))
	var allowed := PackedStringArray()
	if not ui.workbench.board.paused:
		for id: String in store.assignments():
			if ui.workbench.eligible(id,"local_model"): allowed.append(id)
	for source: Dictionary in store.followup_sources(ui.workbench,"local_model"):
		# Only show a lane with a separately permitted and assigned recipient.
		if allowed.size() > 1 or (allowed.size() == 1 and allowed[0] != source.crew):
			ui._btn("Prepare local model after #%d" % source.id, _choose_followup.bind(ui,source,"local_model"))
	ui._btn("Open Command Mode", ui._task_board)
	ui._btn("Open outpost planner", open.bind(ui))
	ui._btn("Back to Field Station", ui._somnia)


## A made-up day at the outpost. `used` is the button just pressed, so the keyboard stays there.
const REPLACE := "Replace it with this outpost's first day"

func daily_life(ui: Control, used: String = "") -> void:
	ui._clear_details()
	ui.title.text = "SOMNIA · Outpost Life (made up)"
	ui.info.text = "A story about this outpost, not a record of work. No crew member, task, clock or model is behind it, and nothing here counts toward your projects. A day passes only when you ask."
	var locked: bool = ui.profile.read_only
	var today: Dictionary = life.view()
	if today.ok and locked:
		ui.features.add_child(ui._label("Read-only: this window read the routine when it started; another window may have changed it since."))
	if not today.ok:
		ui.features.add_child(ui._label(today.error))
	elif not str(today.elsewhere).is_empty():
		ui.features.add_child(ui._label("The saved routine belongs to the outpost “%s”, day %d. Starting one here replaces it." % [today.elsewhere,today.day]))
		ui._btn(REPLACE,func() -> void:
			ui.status.text = life.start_here().get("error","A new made-up routine is saved for this outpost.")
			daily_life(ui,REPLACE)).disabled = locked
	else:
		ui.features.add_child(ui._label("Day %d" % today.day if today.day > 0 else "Before the first day",18))
		for supply: String in Life.SUPPLIES:
			ui.features.add_child(ui._label("%s: %d of %d" % [Life.SUPPLIES[supply],today.stock[supply],Life.FULL]))
		for supply: String in Life.SUPPLIES:
			var caption := "Gather %s and let a day pass" % str(Life.SUPPLIES[supply]).to_lower()
			var button: Button = ui._btn(caption,func() -> void:
				ui.status.text = life.pass_day(supply).get("error","A made-up day passed. No real work changed.")
				daily_life(ui,caption))
			button.disabled = locked
			if caption == used or used == REPLACE:
				used = ""
				# After the page is laid out, so that it scrolls to where the button really is.
				ui.get_tree().process_frame.connect(button.grab_focus,CONNECT_ONE_SHOT)
		if today.day > 0:
			ui.features.add_child(ui._label("Gathered that morning: %s." % str(Life.SUPPLIES[today.gathered]).to_lower()))
		for room: Dictionary in today.rooms:
			ui.features.add_child(ui._label("%s · %s" % [room.title,room.line]))
	ui._btn("Back to Field Station",ui._somnia)

func _candidates(ui: Control, source_id: int, recipe: String) -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	for crew: String in store.crew_ids():
		var agent: String = Transit.CREW.get(crew,crew)
		var preview: Dictionary = store.preview_followup(ui.workbench,source_id,agent,recipe)
		if preview.get("ok",false): result.append(preview)
	return result

func _choose_followup(ui: Control, source: Dictionary, recipe: String) -> void:
	ui._clear_details()
	ui.title.text = "SOMNIA · Choose a coworker"
	ui.info.text = "Choose a different assigned crew member for a bundled offline Arcade QA check." if recipe == "fixture" else (
		"Choose a different assigned custom crew member with local model permission. Queueing sends nothing.")
	for preview: Dictionary in _candidates(ui,int(source.id),recipe):
		ui._btn(_crew_label(ui,str(preview.crew).to_lower()), _review_followup.bind(ui,preview))
	ui._btn("Back to Crew Collaboration", collaboration.bind(ui))

func _review_followup(ui: Control, preview: Dictionary) -> void:
	ui._clear_details()
	var offline: bool = preview.recipe == "fixture"
	ui.title.text = "SOMNIA · Review Arcade Follow-up" if offline else "SOMNIA · Review Local Model Follow-up"
	var kind := "an offline check" if offline else "a local Ollama task"
	ui.info.text = "Queue %s for %s after completed task #%d by %s. No predecessor output is copied. Running the task requires separate approval." % [kind,_crew_label(ui,str(preview.crew).to_lower()),preview.id,_crew_label(ui,str(preview.source_crew).to_lower())]
	ui.features.add_child(ui._label(str(preview.input)))
	ui._btn("Approve and queue Arcade follow-up" if offline else "Approve and queue local model follow-up",func() -> void:
		var result: Dictionary = store.queue_followup(ui.workbench,int(preview.id),str(preview.crew),str(preview.proof),str(preview.recipe))
		ui.status.text = result.get("error","Offline follow-up queued. Nothing ran." if offline else "Local model task queued. Nothing was sent.")
		if result.get("ok",false): ui._task_details(int(result.id)))
	ui._btn("Back without queueing", collaboration.bind(ui))
