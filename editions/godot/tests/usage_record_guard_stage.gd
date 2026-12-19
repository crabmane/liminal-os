extends SceneTree
## One stage per engine process, all against the same disposable profile.
## Every stage loads the real desktop scene and uses the Usage and request limits screen's own controls.

const Station = preload("res://Main.tscn")
const Providers = preload("res://src/providers.gd")
const SAVED := "Daily request limit saved."
const NOTICE := "The saved usage record uses a format this build cannot read. Every limit is shown as zero, model requests are blocked and nothing will be saved over that record."
const REFUSED := "The saved usage record uses a format this build cannot read. Nothing was changed and no new request will start."
const HISTORY := "The saved usage record uses a format this build cannot read, so recorded usage cannot be shown here."
const NONE_RECORDED := "No recorded provider usage. Cost is unavailable, not zero."
const REACHED := "This provider’s daily request limit has been reached (UTC)."

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 3 or args[0] != "--usage-record-guard-stage" or core.profile.read_only:
		printerr("Usage record guard stage needs one stage name and one UTC day, and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		"limit": ok = _limit(station)
		"guarded": ok = _guarded(station,args[2])
		"readable": ok = _readable(station,args[2])
	if ok: print("USAGE_RECORD_GUARD_OK:" + args[1])
	else: printerr("Usage record guard stage failed: ", args[1], " | ", station.status.text)
	quit(0 if ok else 1)

# A fresh profile: no Claude requests at all, and three a day for OpenAI.
func _limit(station: Node) -> bool:
	if not _open(station) or _shows(station,NOTICE) or _box(station,"claude") != 10 or _box(station,"openai") != 10: return false
	if not _save(station,"claude",0) or station.status.text != SAVED: return false
	if not _save(station,"openai",3) or station.status.text != SAVED: return false
	return (_box(station,"claude") == 0 and _box(station,"openai") == 3 and _box(station,"ollama") == 50
		and station.core.usage.limit("claude") == 0 and station.core.usage.limit("openai") == 3)

# Opened on a usage record in another format. Report what the screen and the gate say, then save
# one unrelated limit whatever they say, so the orchestrator sees what a change does to the file.
func _guarded(station: Node, day: String) -> bool:
	if not _open(station): return false
	var seen := {
		"notice": _shows(station,NOTICE),
		"claude_box": _box(station,"claude"),
		"openai_box": _box(station,"openai"),
		"claude_limit": station.core.usage.limit("claude"),
		"openai_attempts": station.core.usage.snapshot(day).providers.openai.attempts,
	}
	# The gate every model request passes before anything is sent.
	seen["claude_request"] = station.core.usage.reserve("claude",day).get("error","started")
	seen["openai_request"] = station.core.usage.reserve("openai",day).get("error","started")
	seen["saved"] = _save(station,"ollama",5)
	seen["status"] = station.status.text
	# The recorded usage screen must not say that nothing was recorded.
	station._afterhours_usage()
	seen["history_notice"] = _shows(station,HISTORY) and not _shows(station,NONE_RECORDED)
	print("USAGE_RECORD_SEEN:" + JSON.stringify(seen))
	return (seen.notice and seen.claude_box == 0 and seen.openai_box == 0 and seen.claude_limit == 0
		and seen.claude_request == REFUSED and seen.openai_request == REFUSED
		and seen.saved and seen.status == REFUSED and seen.history_notice)

# The same record in the supported format is read as saved and a new limit is saved with it.
func _readable(station: Node, day: String) -> bool:
	if not _open(station) or _shows(station,NOTICE) or _box(station,"claude") != 0 or _box(station,"openai") != 3: return false
	var used: Dictionary = station.core.usage.snapshot(day).providers.openai
	if used.attempts != 3 or used.limit != 3: return false
	if station.core.usage.reserve("claude",day).get("error","") != REACHED: return false
	if station.core.usage.reserve("openai",day).get("error","") != REACHED: return false
	if not _save(station,"ollama",5) or station.status.text != SAVED: return false
	return _box(station,"ollama") == 5 and _box(station,"claude") == 0 and _box(station,"openai") == 3

func _open(station: Node) -> bool:
	station._task_board()
	return _press(station,"Usage and request limits")

# A provider's limit box sits right before its own save button.
func _find_box(station: Node, provider: String) -> SpinBox:
	var caption: String = "Save limit: " + str(Providers.INFO[provider].label)
	var before: Node = null
	for control: Node in station.features.get_children():
		if control is Button and control.text == caption: return before as SpinBox
		before = control
	return null

func _box(station: Node, provider: String) -> int:
	var control := _find_box(station,provider)
	return -1 if control == null else int(control.value)

func _save(station: Node, provider: String, capacity: int) -> bool:
	var control := _find_box(station,provider)
	if control == null: return false
	control.value = capacity
	return _press(station,"Save limit: " + str(Providers.INFO[provider].label))

func _press(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not control.disabled and control.text == caption:
			control.pressed.emit()
			return true
	return false

func _shows(station: Node, copy: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Label and control.text == copy: return true
	return false
