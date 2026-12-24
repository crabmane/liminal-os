extends RefCounted
## The crew's story, opened from the colony simulation. Opening it saves nothing, and nothing chosen
## here reaches a task, a permission or the colony's own numbers.

const Store = preload("res://src/crew_life.gd")
const HEADING := "Crew life · a simulation, not real work"
const NOTE := "Friendships, scenes at home, decorations and what somebody does off duty are fiction, kept apart from tasks. They never start, delay, change or approve work, and you can change any choice later."
const WHO := ["First of the two", "Second of the two"]
const OFFER := "Offer them a shared scene"

var store: RefCounted

func _init(profile: RefCounted, workbench: RefCounted) -> void:
	store = Store.new(profile,workbench)

## `at` is the caption of the button used last, so that the keyboard stays with it, or with the same
## pair where it is gone. `pair` is the pair it belonged to.
func open(ui: Control, back: Callable, at: String = "", pair: String = "") -> void:
	ui._clear_details()
	ui.features.add_child(ui._label(HEADING,18))
	var now: Dictionary = store.view()
	var nearest := {}
	if not now.ok: ui.features.add_child(ui._label(now.error))
	else:
		ui.features.add_child(ui._label(NOTE))
		for member: Dictionary in now.crew:
			ui.features.add_child(ui._label("%s · %s" % [member.name,"Off duty (simulation): %s." % member.doing if member.job == null else "At work on a saved task."]))
		_offer(ui,back,now.crew)
		for bond: Dictionary in now.bonds: nearest[bond.names] = _bond(ui,back,bond)
		if now.unknown > 0: ui.features.add_child(ui._label("Friendships kept with somebody who is no longer on the crew: %d." % now.unknown))
	ui._btn("Back to the colony simulation",back)
	var focus: Button = null
	for control: Node in ui.features.get_children():
		if control is Button and not control is OptionButton and not control.is_queued_for_deletion() and (focus == null or control.text == at): focus = control
	if focus.text != at and nearest.has(pair): focus = nearest[pair]
	focus.grab_focus()

func _offer(ui: Control, back: Callable, crew: Array) -> void:
	var lists: Array[OptionButton] = []
	for index in 2:
		var choices := OptionButton.new()
		choices.accessibility_name = WHO[index]
		choices.tooltip_text = WHO[index]
		for member: Dictionary in crew: choices.add_item(str(member.name))
		choices.select(index)
		ui.features.add_child(choices)
		lists.append(choices)
	ui._btn(OFFER,func() -> void:
		var a: Dictionary = crew[lists[0].selected]
		var b: Dictionary = crew[lists[1].selected]
		var result: Dictionary = store.choose({"do":"offer", "a":a.id, "b":b.id})
		ui.status.text = "A shared scene at home is on offer for %s and %s (simulation)." % [a.name,b.name] if result.ok else str(result.error)
		open(ui,back,OFFER))

## One friendship and what can still be chosen in it. Returns its first button.
func _bond(ui: Control, back: Callable, bond: Dictionary) -> Button:
	var story: Dictionary = bond.story
	var from: int = ui.features.get_child_count()
	var tell := func(words: String) -> void: ui.features.add_child(ui._label(words))
	var ask := func(caption: String, input: Dictionary, done: String) -> void:
		ui._btn(caption,func() -> void:
			var result: Dictionary = store.choose(input.merged({"a":bond.a, "b":bond.b}))
			ui.status.text = done if result.ok else str(result.error)
			open(ui,back,caption,bond.names))
	ui.features.add_child(ui._label("%s · at home (simulation) · %s" % [bond.names,story.title],18))
	match bond.scene:
		"offered": tell.call("A shared scene is on offer. It is cosmetic and can be skipped.")
		"skipped": tell.call("Scene skipped.")
		"watched": for line: String in story.lines: tell.call(line)
	if bond.scene != "watched": ask.call("Watch the scene of " + bond.names,{"do":"choose", "part":"scene", "to":"watched"},"Scene watched (simulation).")
	if bond.scene == "offered": ask.call("Skip the scene of " + bond.names,{"do":"choose", "part":"scene", "to":"skipped"},"Scene skipped (simulation).")
	var thing: String = story.decoration[0]
	match bond.decoration:
		"offered": tell.call("New room decoration on offer: %s." % thing)
		"placed": tell.call("At home: %s. %s" % [thing,story.decoration[1]])
		"stored": tell.call("In storage: %s." % thing)
	if bond.decoration != "placed": ask.call("Place the decoration of %s at home" % bond.names,{"do":"choose", "part":"decoration", "to":"placed"},thing + " placed at home (simulation).")
	if bond.decoration != "stored": ask.call("Keep the decoration of %s in storage" % bond.names,{"do":"choose", "part":"decoration", "to":"stored"},thing + " put in storage (simulation).")
	match bond.bench:
		"offered": tell.call("Optional debrief in the Botanical District: a shared story and a bench to return to.")
		"held": tell.call("Botanical District: %s. %s" % story.bench)
		"skipped": tell.call("Debrief skipped.")
	if bond.bench != "held": ask.call("Hold the debrief of " + bond.names,{"do":"choose", "part":"bench", "to":"held"},"Debrief held (simulation).")
	if bond.bench == "offered": ask.call("Skip the debrief of " + bond.names,{"do":"choose", "part":"bench", "to":"skipped"},"Debrief skipped (simulation).")
	ask.call("Forget the friendship of " + bond.names,{"do":"forget"},"Friendship of %s forgotten (simulation)." % bond.names)
	for index in range(from,ui.features.get_child_count()):
		if ui.features.get_child(index) is Button: return ui.features.get_child(index)
	return null
