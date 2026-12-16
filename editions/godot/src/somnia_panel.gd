extends RefCounted

const Store = preload("res://src/somnia.gd")
const Transit = preload("res://src/multiverse.gd")
var store: RefCounted

func _init(profile: RefCounted) -> void:
	store = Store.new(profile)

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
		for agent: String in Transit.CREW:
			var label: String = Transit.CREW[agent]
			var choices := OptionButton.new()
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
