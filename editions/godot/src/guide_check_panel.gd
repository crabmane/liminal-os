extends RefCounted
## The screen of the sample guide checks, opened from Arcade QA. Opening it saves nothing.

const Store = preload("res://src/guide_check.gd")
const NightPanel = preload("res://src/guide_night_panel.gd")
const FlowPanel = preload("res://src/guide_flow_panel.gd")
const HEADING := "Sample guide checks · fixed texts, no model"
const NOTE := "Three made-up storefronts each have a README with one link that leads nowhere. A check finds it and, when exactly one guide fits, shows a patch. It reads none of your files and changes nothing: a patch is only shown, copied, or saved as a new file."
const VERDICTS := {"review":"One guide fits. The patch below is for you to read; nothing was changed.", "choice":"Two guides fit, so no patch was made. The choice is yours.", "blocked":"No guide fits, so no patch was made."}
const EXAMPLES := "Run the Academy’s three examples"
const COPY := "Copy the patch of check %d"
const SAVE := "Save the patch of check %d as a file"
const CLEAR := "Clear the saved checks"
const NIGHT := "Night Shift for these checks"
const FLOW := "Workflows for these checks"
const SURE := "Erase every saved check"

var store: RefCounted
var night: RefCounted
var flow: RefCounted
## Whether the Academy's examples are shown, until the app closes.
var examples := false

func _init(profile: RefCounted, workbench: RefCounted) -> void:
	store = Store.new(profile,workbench)
	night = NightPanel.new(profile,workbench,store)
	flow = FlowPanel.new(profile,workbench,store)

## `at` is the caption of the button used last, so that the keyboard stays with it where it is still
## there. `sure` is set once after the first press on clearing.
func open(ui: Control, at: String = "", sure: bool = false) -> void:
	ui._clear_details()
	ui.features.add_child(ui._label(HEADING,18))
	var now: Dictionary = store.view()
	if not now.ok: ui.features.add_child(ui._label(str(now.error)))
	else:
		ui.features.add_child(ui._label(NOTE))
		for sample: String in Store.SAMPLES:
			var name: String = Store.SAMPLES[sample].label
			_act(ui,"Check " + name,store.run.bind(sample),"Checked %s. Nothing was changed." % name,"Check " + name)
		_examples(ui)
		for made: Dictionary in now.checks: _check(ui,made)
		if not now.checks.is_empty():
			ui._btn(SURE if sure else CLEAR,func() -> void:
				if sure:
					ui.status.text = str(store.clear(night.store.cleared().merged(flow.store.cleared())).get("error","The saved checks are cleared."))
					open(ui)
					return
				ui.status.text = "Clearing erases only these checks%s. Press again to confirm." % _also()
				open(ui,SURE,true))
		ui._btn(NIGHT,night.open.bind(ui,open.bind(ui,NIGHT)))
		ui._btn(FLOW,flow.enter.bind(ui,open.bind(ui,FLOW),FlowPanel.CHECKS))
	ui._btn("Back to Arcade QA",ui._open_shared_tool.bind(ui._sample))
	var focus: Button = null
	for control: Node in ui.features.get_children():
		if control is Button and not control.is_queued_for_deletion() and (focus == null or control.text == at): focus = control
	focus.grab_focus()

## What else is cleared with the checks, because it names them.
func _also() -> String:
	var others: Array = [night.also(),flow.also()].filter(func(words: String) -> bool: return not words.is_empty())
	if others.is_empty(): return ""
	return " and " + others[0] if others.size() == 1 else ", %s and %s" % others

## `then` is where the keyboard goes; "%d" in it stands for the check just saved.
func _act(ui: Control, caption: String, act: Callable, done: String, then: String) -> void:
	ui._btn(caption,func() -> void:
		var result: Dictionary = act.call()
		ui.status.text = str(result.get("error",done))
		open(ui,then.replace("%d",str(result.get("id",0)))))

func _examples(ui: Control) -> void:
	var results: Array = Store.holdouts()
	ui._btn(EXAMPLES,func() -> void:
		examples = true
		ui.status.text = "%d of %d examples came out as written down beforehand." % [results.filter(func(row: Dictionary) -> bool: return row.ok).size(),results.size()]
		open(ui,EXAMPLES))
	if examples:
		for row: Dictionary in results: ui.features.add_child(ui._label("%s: %s · %s" % [row.label,row.status,"as expected" if row.ok else "not as expected"]))

func _check(ui: Control, made: Dictionary) -> void:
	ui.features.add_child(ui._label("Check %d · %s" % [made.id,Store.SAMPLES[made.sample].label],18))
	if made.choice != null: ui.features.add_child(ui._label("You chose %s for check %d." % [made.choice,made.parent]))
	ui.features.add_child(ui._label(VERDICTS[made.status]))
	for link: Dictionary in made.before:
		ui.features.add_child(ui._label("Line %d leads to %s, which is %s." % [link.line,link.target,"there" if link.exists else "missing"]))
	if made.status == "choice":
		if made.chosen != null: ui.features.add_child(ui._label("Your choice is check %d." % made.chosen))
		else:
			for guide: String in made.candidates: _act(ui,"Choose %s for check %d" % [guide,made.id],store.choose.bind(made.id,guide),"Your choice is saved as a check of its own.",COPY)
	if made.patch != null:
		ui.features.add_child(ui._label(made.patch))
		ui._btn(COPY % made.id,func() -> void:
			if DisplayServer.get_name() == "headless": return
			DisplayServer.clipboard_set(made.patch)
			ui.status.text = "Patch copied.")
		ui._btn(SAVE % made.id,func() -> void:
			var result: Dictionary = store.save_patch(made.id,made.patch)
			ui.status.text = str(result.get("error","Patch saved as a file. Nothing was applied."))
			if result.ok: ui.info.text = "Saved to: " + str(result.path)).disabled = ui.profile.read_only
