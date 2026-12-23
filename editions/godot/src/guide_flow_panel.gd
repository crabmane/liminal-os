extends RefCounted
## The screen of the workflows for the sample guide checks: a recipe is put together from lists and
## ticks, saved, run once on a sample, and stopped at the person's own review. Opening it saves nothing,
## and a recipe that is still being changed is kept only until the app closes.

const Store = preload("res://src/guide_flow.gd")
const HEADING := "Workflows for these checks · no model"
const NOTE := "A recipe joins a link check, its verification, your review and a draft for a person to read. A step runs no command, uses no model or network and changes no file. Every draft waits for your review."
const LABELS := {"check":"Check links", "verify":"Verify evidence", "inspect":"Inspect scope", "review":"Owner review", "draft":"Draft handoff", "collect":"Collect artifacts"}
const NEW := "New recipe"
const ADDED := ["inspect","verify","draft"]
const ADD := "Add this step"
const SAVE := "Save as a new recipe"
const NEXT := "Save as the next revision of recipe %d"
const RUN := "Approve and run recipe %d"
const YES := "Approve the evidence of run %d"
const NO := "Decline run %d and skip its draft"
const EXPORT := "Save %s of run %d as a file"
const CLEAR := "Clear the recipes and their runs"
const SURE := "Erase every recipe and run"
const CHECKS := "Back to the sample checks"

var store: RefCounted
var _back: Callable
## What the way back is called: the page this one was opened from.
var _leave := CHECKS
## The recipe on the page, and the saved one it came from; 0 for none.
var data := {}
var picked := 0
var _kind := 0
var _sample := 0

func _init(profile: RefCounted, workbench: RefCounted, checks: RefCounted) -> void:
	store = Store.new(profile,workbench,checks)

## `at` names the control used last, so that the keyboard stays with it where it is still there.
## `sure` is set once after the first press on clearing.
func enter(ui: Control, back: Callable, leave: String) -> void:
	_leave = leave
	open(ui,back)

func open(ui: Control, back: Callable, at: String = "", sure: bool = false) -> void:
	_back = back
	ui._clear_details()
	ui.features.add_child(ui._label(HEADING,18))
	var now: Dictionary = store.view()
	if not now.ok: ui.features.add_child(ui._label(str(now.error)))
	else:
		ui.features.add_child(ui._label(NOTE))
		if data.is_empty(): _load(now,0 if now.recipes.is_empty() else now.recipes[0].id)
		_editor(ui,now)
		if picked > 0: _runner(ui,now)
		for run: Dictionary in now.runs: _run(ui,run)
		if not now.recipes.is_empty():
			_act(ui,SURE if sure else CLEAR,func() -> String:
				if not sure:
					ui.status.text = "Clearing erases every saved recipe and run, and leaves the checks. Press again to confirm."
					return SURE
				var result: Dictionary = store.clear()
				ui.status.text = str(result.get("error","The recipes and their runs are cleared."))
				if result.ok: data = {}
				return "")
	ui._btn(_leave,back)
	var focus: Control = null
	for control: Node in ui.features.get_children():
		if (control is Button or control is LineEdit) and not control.is_queued_for_deletion() and (focus == null or name_of(control) == at): focus = control
	focus.grab_focus()

## What the question before clearing the checks adds.
func also() -> String:
	var now: Dictionary = store.view()
	return "the workflow runs" if now.ok and not now.runs.is_empty() else ""

static func name_of(control: Control) -> String:
	return control.accessibility_name if control is OptionButton or control is LineEdit else str(control.get("text"))

func _load(now: Dictionary, id: int) -> void:
	picked = id
	data = Store.TEMPLATE.duplicate(true)
	for recipe: Dictionary in now.recipes:
		if recipe.id == id: data = {"name":recipe.name, "steps":recipe.steps.duplicate(true)}

## A button whose press says where the keyboard goes next.
func _act(ui: Control, caption: String, act: Callable) -> void:
	ui._btn(caption,func() -> void:
		var then: String = act.call()
		open(ui,_back,then,then == SURE))

func _list(ui: Control, title: String, items: Array, at: int, chosen: Callable) -> void:
	ui.features.add_child(ui._label(title))
	var list := OptionButton.new()
	list.accessibility_name = title
	list.tooltip_text = title
	for item: String in items: list.add_item(item)
	list.select(at)
	list.item_selected.connect(chosen)
	ui.features.add_child(list)

func _editor(ui: Control, now: Dictionary) -> void:
	var ids: Array = [0] + now.recipes.map(func(recipe: Dictionary) -> int: return recipe.id)
	_list(ui,"Recipe",[NEW] + now.recipes.map(func(recipe: Dictionary) -> String: return "%s · revision %d (recipe %d)" % [recipe.name,recipe.revision,recipe.id]),maxi(0,ids.find(picked)),func(index: int) -> void:
		_load(store.view(),ids[index])
		open(ui,_back,"Recipe"))
	ui.features.add_child(ui._label("Recipe name"))
	var name_field := LineEdit.new()
	name_field.accessibility_name = "Recipe name"
	name_field.tooltip_text = "Recipe name"
	name_field.max_length = 90
	name_field.text = data.name
	name_field.caret_column = data.name.length()
	name_field.text_changed.connect(func(text: String) -> void: data.name = text)
	ui.features.add_child(name_field)
	for step: Dictionary in data.steps: _step(ui,step)
	_list(ui,"New step type",ADDED.map(func(kind: String) -> String: return LABELS[kind]),_kind,func(index: int) -> void: _kind = index)
	_act(ui,ADD,func() -> String:
		var id: String = Store.add(data.steps,ADDED[_kind])
		ui.status.text = "No room for another step there. A recipe holds 12 steps, and a step waits for eight at most." if id.is_empty() else "Added %s. Save the recipe to have it checked." % id
		return ADD)
	_act(ui,SAVE,_save.bind(ui,null,SAVE))
	if picked > 0: _act(ui,NEXT % picked,_save.bind(ui,picked,NEXT % picked))

func _step(ui: Control, step: Dictionary) -> void:
	ui.features.add_child(ui._label("%s · %s%s" % [LABELS[step.kind],step.id," · the start" if step.kind == "check" else ""],18))
	for earlier: String in Store.choices(data.steps,step.id):
		var tick := CheckBox.new()
		tick.text = "%s waits for %s" % [step.id,earlier]
		tick.button_pressed = earlier in step.after
		tick.toggled.connect(func(_on: bool) -> void:
			var refused: String = Store.turn(data.steps,step.id,earlier)
			ui.status.text = "Changed here only. Save the recipe to have it checked." if refused.is_empty() else refused
			open(ui,_back,tick.text))
		ui.features.add_child(tick)
	if Store.removable(data.steps,step.id):
		_act(ui,"Remove " + step.id,func() -> String:
			Store.remove(data.steps,step.id)
			ui.status.text = "Removed %s. What waited for it now waits for what came before it." % step.id
			return "New step type")

func _save(ui: Control, parent: Variant, caption: String) -> String:
	var result: Dictionary = store.save(data,parent)
	ui.status.text = str(result.get("error","Saved as recipe %d. Nothing has run." % result.get("id",0)))
	if not result.ok: return caption
	_load(store.view(),result.id)
	return RUN % picked

func _runner(ui: Control, now: Dictionary) -> void:
	var recipe: Dictionary = now.recipes.filter(func(row: Dictionary) -> bool: return row.id == picked)[0]
	ui.features.add_child(ui._label("Run recipe %d · %s" % [picked,recipe.name],18))
	for step: Dictionary in recipe.steps: ui.features.add_child(ui._label("%s · %s%s" % [LABELS[step.kind],step.id," · after " + ", ".join(PackedStringArray(step.after)) if not step.after.is_empty() else " · the start"]))
	ui.features.add_child(ui._label("It reads the sample, saves one check, records your review and writes its drafts on this page."))
	var samples: Array = Store.Checks.SAMPLES.keys()
	_list(ui,"Sample to run it on",samples.map(func(sample: String) -> String: return Store.Checks.SAMPLES[sample].label),_sample,func(index: int) -> void: _sample = index)
	var reviewed: String = Store.fingerprint(recipe)
	_act(ui,RUN % picked,func() -> String:
		if data.name != recipe.name or data.steps != recipe.steps:
			ui.status.text = "This recipe was changed on the page. Save the change, or choose the saved recipe again."
			return RUN % picked
		var result: Dictionary = store.start(picked,reviewed,samples[_sample])
		if not result.ok:
			ui.status.text = str(result.error)
			return RUN % picked
		var waits: bool = store.view().runs[0].standing == "waiting"
		ui.status.text = "Run %d waits for your review." % result.id if waits else "Run %d stopped: a step did not pass." % result.id
		return YES % result.id if waits else RUN % picked)

func _run(ui: Control, run: Dictionary) -> void:
	ui.features.add_child(ui._label("Run %d · recipe %d · %s · %s" % [run.id,run.recipe,Store.Checks.SAMPLES[run.sample].label,run.standing],18))
	for id: String in run.record:
		var settled: Dictionary = run.record[id]
		ui.features.add_child(ui._label("%s: %s%s" % [id,settled.status,"" if settled.reason.is_empty() else " · " + settled.reason]))
	if run.standing == "waiting":
		ui.features.add_child(ui._label("Check %d found one missing link. This patch was not applied:" % run.check))
		ui.features.add_child(ui._label(run.made.patch))
		_act(ui,YES % run.id,_decide.bind(ui,run.id,true))
		_act(ui,NO % run.id,_decide.bind(ui,run.id,false))
	for id: String in run.record:
		var words: String = run.record[id].get("markdown","")
		if words.is_empty() or run.standing != "complete": continue
		ui.features.add_child(ui._label(words))
		ui._btn(EXPORT % [id,run.id],func() -> void:
			var result: Dictionary = store.save_draft(run.id,id,words)
			ui.status.text = str(result.get("error","Draft saved as a file. Nothing was sent."))
			if result.ok: ui.info.text = "Saved to: " + str(result.path)).disabled = ui.profile.read_only

func _decide(ui: Control, id: int, approved: bool) -> String:
	var result: Dictionary = store.decide(id,approved)
	ui.status.text = str(result.get("error",Store.REASONS.get(result.get("decision",""),"")))
	if not result.ok: return (YES if approved else NO) % id
	var run: Dictionary = store.view().runs.filter(func(row: Dictionary) -> bool: return row.id == id)[0]
	for step: String in run.record:
		if run.record[step].has("markdown"): return EXPORT % [step,id]
	return RUN % picked if picked > 0 else ""
