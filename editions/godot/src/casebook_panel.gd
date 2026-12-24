extends RefCounted
## The casebook's screen, opened from the colony simulation. Opening it saves nothing. Every step
## can be taken here: a district is named where the story is set, and nobody has to travel to it.

const Store = preload("res://src/casebook.gd")
const HEADING := "The missing Platform 13 · an optional story"
const NOTE := "Fiction, kept apart from tasks and real work. The case reads none of your files, changes no clocks, shows no fake errors and runs no code. No task waits for it."
const TICKET := {"booth":"The ticket is still at the booth at 12 Hypernet Transit Hub. By the booth stands a card miniature of the mall, an alternate copy. It has one more platform than the printed directory.",
	"taken":"You carry the ticket. It has tomorrow’s date.",
	"placed":"The ticket lies over the directory at 01. The blank strip between Botanical and Hypernet has turned silver."}
const AGAIN := "Start the case over"
const SURE := "Erase the case’s progress"

var store: RefCounted

func _init(profile: RefCounted) -> void:
	store = Store.new(profile)

## `at` is the caption of the button used last, so that the keyboard stays with it where it is
## still there. `sure` is set once after the first press on starting over.
func open(ui: Control, back: Callable, at: String = "", sure: bool = false) -> void:
	ui._clear_details()
	ui.features.add_child(ui._label(HEADING,18))
	var now: Variant = store.row()
	var act := func(input: Dictionary, caption: String) -> void:
		var result: Dictionary = store.act(input)
		ui.status.text = str(result.said if result.ok else result.error)
		open(ui,back,caption)
	if now == null: ui.features.add_child(ui._label(Store.UNREADABLE))
	else:
		ui.features.add_child(ui._label(NOTE))
		if now.shelved:
			ui.features.add_child(ui._label("The case is put away. Nothing is lost."))
			ui._btn("Reopen the case",act.bind({"do":"reopen"},""))
		else: _case(ui,now,act)
		if now != Store.START:
			ui._btn(SURE if sure else AGAIN,func() -> void:
				if sure:
					act.call({"do":"reset"},"")
					return
				ui.status.text = "Starting over erases only the case. Press again to confirm."
				open(ui,back,SURE,true))
	ui._btn("Back to the colony simulation",back)
	var focus: Button = null
	for control: Node in ui.features.get_children():
		if control is Button and not control.is_queued_for_deletion() and (focus == null or control.text == at): focus = control
	focus.grab_focus()

func _case(ui: Control, now: Dictionary, act: Callable) -> void:
	ui.features.add_child(ui._label(TICKET[now.ticket]))
	for move: Dictionary in Store.open(now):
		ui.features.add_child(ui._label("%s %s. %s" % [move.n,move.place,move.prompt]))
		if move.options == null: ui._btn(move.label,act.bind({"do":"act", "at":move.at},move.label))
		else:
			ui.features.add_child(ui._label(move.label + ":"))
			for option: Dictionary in move.options: ui._btn(option.label,act.bind({"do":"act", "at":move.at, "pick":option.id},option.label))
	if now.rode:
		ui.features.add_child(ui._label("Closing time, replayed",18))
		for line: String in Store.scene(): ui.features.add_child(ui._label(line))
		ui.features.add_child(ui._label("Both endings keep every tool, and you can change your mind."))
		for id: String in Store.story().endings:
			var ending: Array = Store.story().endings[id]
			ui.features.add_child(ui._label(("Chosen: " if now.ending == id else "") + str(ending[1])))
			ui._btn(ending[0],act.bind({"do":"end", "choice":id},ending[0]))
	if now.ticket == "placed": _leads(ui,now)
	if now != Store.START: ui._btn("Put the case away",act.bind({"do":"shelve"},""))

func _leads(ui: Control, now: Dictionary) -> void:
	for lead: Dictionary in Store.story().leads:
		var solved: int = now["lead_" + lead.id]
		var done: bool = solved == lead.steps.size()
		ui.features.add_child(ui._label("%s · %s" % [lead.name,"solved" if done else "%d of %d" % [solved,lead.steps.size()]],18))
		for index in solved: ui.features.add_child(ui._label(lead.steps[index].found))
		if done: ui.features.add_child(ui._label("In the casebook: %s. %s" % lead.item))
