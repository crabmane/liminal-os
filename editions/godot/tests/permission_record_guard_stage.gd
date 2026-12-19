extends SceneTree
## One stage per engine process, all against the same disposable profile.
## Every stage loads the real desktop scene and uses the Crew Permissions screen's own switches.

const Station = preload("res://Main.tscn")
const SAVED := "Crew permissions saved."
const NOTICE := "The saved crew permissions use a format this build cannot read. Every switch is shown off, model requests are blocked and nothing will be saved over that record."
const REFUSED := "The saved crew permissions use a format this build cannot read. Nothing was changed."

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 2 or args[0] != "--permission-record-guard-stage" or core.profile.read_only:
		printerr("Permission record guard stage needs one stage name and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		"deny": ok = _deny(station)
		"guarded": ok = _guarded(station)
		"readable": ok = _readable(station)
	if ok: print("PERMISSION_RECORD_GUARD_OK:" + args[1])
	else: printerr("Permission record guard stage failed: ", args[1], " | ", station.status.text)
	quit(0 if ok else 1)

# A fresh profile: turn Claude off for Moss and OpenAI off for June.
func _deny(station: Node) -> bool:
	station._crew_permissions()
	if _shows(station,NOTICE) or _switch(station,"Moss","Claude API") != 1 or _switch(station,"June","OpenAI GPT") != 1: return false
	if not _toggle(station,"Moss","Claude API",false) or station.status.text != SAVED: return false
	if not _toggle(station,"June","OpenAI GPT",false) or station.status.text != SAVED: return false
	return (not _allowed(station,"Moss","claude") and not _allowed(station,"June","openai")
		and _allowed(station,"Kit","claude") and _allowed(station,"Moss","ollama"))

# Opened on permissions in another format. Report what the screen and the gate say, then flip one
# unrelated switch whatever they say, so the orchestrator sees what a change does to the file.
func _guarded(station: Node) -> bool:
	station._crew_permissions()
	var seen := {
		"notice": _shows(station,NOTICE),
		"moss_claude_switch": _switch(station,"Moss","Claude API"),
		"june_openai_switch": _switch(station,"June","OpenAI GPT"),
		"moss_claude_allowed": _allowed(station,"Moss","claude"),
		"june_openai_allowed": _allowed(station,"June","openai"),
	}
	var other := _find_switch(station,"Kit","Ollama")
	var before := other != null and other.button_pressed
	if other != null: other.button_pressed = not before
	seen["status"] = station.status.text
	seen["switch_put_back"] = other != null and other.button_pressed == before
	print("PERMISSION_RECORD_SEEN:" + JSON.stringify(seen))
	return (seen.notice and seen.moss_claude_switch == 0 and seen.june_openai_switch == 0
		and not seen.moss_claude_allowed and not seen.june_openai_allowed
		and seen.status == REFUSED and seen.switch_put_back)

# The same permissions in the supported format are read as saved and a new change is saved.
func _readable(station: Node) -> bool:
	station._crew_permissions()
	if _shows(station,NOTICE) or _switch(station,"Moss","Claude API") != 0 or _switch(station,"June","OpenAI GPT") != 0: return false
	if _switch(station,"Kit","Claude API") != 1 or _allowed(station,"Moss","claude") or not _allowed(station,"Kit","ollama"): return false
	if not _toggle(station,"Kit","Ollama",false) or station.status.text != SAVED: return false
	return not _allowed(station,"Kit","ollama") and not _allowed(station,"Moss","claude") and not _allowed(station,"June","openai")

# The gate every model request passes, asked without an Archive attachment.
func _allowed(station: Node, agent: String, provider: String) -> bool:
	return station.core.permissions.check(agent,provider,false).get("ok",false)

# A built-in crew member's switches follow a label with the crew name.
func _find_switch(station: Node, who: String, permission: String) -> CheckButton:
	var section := ""
	for control: Node in station.features.get_children():
		if control is Label: section = control.text
		elif control is CheckButton and control.text == permission and section == who: return control
	return null

func _toggle(station: Node, who: String, permission: String, allowed: bool) -> bool:
	var control := _find_switch(station,who,permission)
	if control == null or control.disabled or control.button_pressed == allowed: return false
	control.button_pressed = allowed
	return control.button_pressed == allowed

func _switch(station: Node, who: String, permission: String) -> int:
	var control := _find_switch(station,who,permission)
	if control == null: return -1
	return 1 if control.button_pressed else 0

func _shows(station: Node, copy: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Label and control.text == copy: return true
	return false
