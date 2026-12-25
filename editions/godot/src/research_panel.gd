extends RefCounted
## The Research Lab's screen, opened from the colony simulation. Opening it saves nothing.

const Store = preload("res://src/research.gd")
const HEADING := "Research Lab · fixed samples, not real work"
const NOTE := "Four experiments on made-up samples. Read the evidence before you keep a result. Nothing here gives a permission, starts a model or changes a task, and what you keep changes one thing here: with the transit layout kept, the Botanical District and Hypernet Transit Hub offer the garden shortcut to each other."
const DONE := {"run":"Research evidence is ready.", "keep":"Kept this result.", "discard":"Unkept result discarded.", "roll_back":"Kept result rolled back."}

var store: RefCounted
## The programs whose cases are shown, until the app closes.
var unfolded := {}

func _init(profile: RefCounted) -> void:
	store = Store.new(profile)

## `at` is the program whose button was used last, so that the keyboard stays with it. `back` draws
## the screen the lab was opened from.
func open(ui: Control, back: Callable, at: String = "") -> void:
	ui._clear_details()
	ui.features.add_child(ui._label(HEADING,18))
	var focus: Button = null
	var lab: Dictionary = store.view()
	if lab.get("ok",false):
		ui.features.add_child(ui._label(NOTE))
		for program: Dictionary in lab.programs:
			var button := _program(ui,program,back)
			if program.id == at or (at.is_empty() and focus == null): focus = button
	else:
		ui.features.add_child(ui._label(str(lab.error)))
	var leave: Button = ui._btn("Back to the colony simulation",back)
	(focus if focus != null else leave).grab_focus()

func _program(ui: Control, program: Dictionary, back: Callable) -> Button:
	var id: String = program.id
	var title: String = program.title
	var artifact: String = program.artifact
	var act := func(what: String, result: String) -> void:
		var answer: Dictionary = store.run(id) if what == "run" else store.call(what,id,result)
		ui.status.text = str(answer.get("error",DONE[what]))
		open(ui,back,id)
	ui.features.add_child(ui._label(title,18))
	ui.features.add_child(ui._label(str(program.scope)))
	var first: Button = ui._btn("Run " + title,act.bind("run",""))
	var report: Dictionary = program.report
	if not report.is_empty():
		ui.features.add_child(ui._label("%s: %d · %s: %d checks passed." % [report.baseline,report.baseline_passed,report.variant,report.variant_passed]))
		var open_now := unfolded.has(id)
		ui._btn(("Hide the evidence for " if open_now else "Show the evidence for ") + title,func() -> void:
			if open_now: unfolded.erase(id)
			else: unfolded[id] = true
			open(ui,back,id))
		if open_now:
			for case: Dictionary in report.cases: ui.features.add_child(ui._label(told(case)))
		# The line under these buttons says it when this very result is the kept one.
		if program.kept.get("id") != report.id: ui._btn("Keep " + artifact,act.bind("keep",report.id))
		ui._btn("Discard the result for " + title,act.bind("discard",report.id))
	if not program.kept.is_empty():
		ui.features.add_child(ui._label("Kept: %s · version %d" % [artifact,int(program.kept.version)]))
		if program.has("copy"): ui.features.add_child(ui._label(str(program.copy)))
		ui._btn("Roll back " + artifact,act.bind("roll_back",program.kept.id))
	return first

static func told(case: Dictionary) -> String:
	var line := "%s: %s → %s" % [case.label,_list(case.baseline),_list(case.variant)]
	if case.expected != null: line += " · Expected: " + str(case.expected)
	if case.source != null: line += " · Source: " + str(case.source)
	return line

static func _list(hits: Array) -> String:
	return "nothing" if hits.is_empty() else ", ".join(PackedStringArray(hits))
