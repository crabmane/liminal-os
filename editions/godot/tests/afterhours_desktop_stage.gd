extends SceneTree
## One stage per engine process, all against the same disposable profile.
## Every stage loads the real desktop scene and presses its own buttons: the Workbench form,
## the World Directory and the AFTERHOURS operations floor. Rides take their real twelve seconds.

const Station = preload("res://Main.tscn")
const Workbench = preload("res://src/workbench.gd")
const CUSTOM_TITLE := "Custom traveler provider fixture"
const TITLE := "Sample to hand across departments"
const FOLLOWUP := "Arcade follow-up for #1"
const RUN := "Approve exact input and run"
const RESULT := "Original passed: false\nDraft passed: true"
const FLOOR := "AFTERHOURS operations floor"
const DEPARTMENTS := "Back to departments"
const PREPARE := "Prepare handoff for #1…"
const CONFIRM := "Confirm local handoff"
const REVIEW := "Review linked result #1"
const ACK := "Acknowledge receipt #1"
const WITHDRAW := "Withdraw pending handoff #1"
const FOLLOW := "Prepare Arcade follow-up for #1…"
const OPEN_FOLLOWUP := "Open follow-up #2"
const ROUTE := "#1 Sample to hand across departments · Research → Engineering · "
const STALE := " · source changed or unlinked"
const TAKEN := "This completed task already has a handoff."

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 2 or args[0] != "--afterhours-desktop-stage" or core.profile.read_only:
		printerr("AFTERHOURS desktop stage needs one stage name and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		"prepare": ok = _prepare(station)
		"transfer": ok = _transfer(station)
		"link": ok = _link(station)
		"send": ok = _send(station)
		"move": ok = _move(station)
		"blocked": ok = _blocked(station)
		"withdraw": ok = _withdraw(station)
		"receive": ok = _receive(station)
		"followup": ok = _followup(station)
		"settled": ok = _settled(station)
		"custom-send": ok = _custom_send(station)
		"custom-receive": ok = _custom_receive(station)
		"custom-rename": ok = _custom_rename(station)
		"custom-followup": ok = _custom_followup(station)
	if ok: print("AFTERHOURS_DESKTOP_OK:" + args[1])
	else: printerr("AFTERHOURS desktop stage failed: ", args[1], " | ", station.title.text, " | ", station.status.text)
	quit(0 if ok else 1)

# Queue one offline sample for June, run it on the desktop, then board the first train.
func _prepare(station: Node) -> bool:
	if not station.workbench.tasks().is_empty() or not station.multiverse.ledger.log.is_empty(): return false
	station._task_board()
	if not _press(station,"Queue a new task"): return false
	var options: Array = []
	for control: Node in station.features.get_children():
		if control is LineEdit: control.text = TITLE
		elif control is OptionButton: options.append(control)
	# The form lists recipe, Archive note, crew and prerequisite, in that order.
	if options.size() != 4 or options[2].item_count < 3: return false
	options[0].select(0)
	options[2].select(0)
	options[3].select(0)
	if options[0].get_item_text(0) != Workbench.RECIPES.fixture or options[2].get_item_text(0) != "June": return false
	if not _press(station,"Queue task"): return false
	station._task_board()
	if not _press(station,"#1  %s · queued" % TITLE) or not _press(station,RUN): return false
	var job: Dictionary = station.workbench.task(1)
	if job.get("state") != "done" or job.get("crew") != "June" or not _shows(station,RESULT): return false
	# The operations floor is offered at the mall too.
	station._world_panel()
	if not _button(station,FLOOR) or not _press(station,"Board to " + _name(station,"eternal-transit")): return false
	return station.status.text == "Journey saved." and station.multiverse.visitor("you").ride.get("to") == "eternal-transit"

# Reopened at the station after the first ride: the operations floor is offered here too; board the second train.
func _transfer(station: Node) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	if you.world != "eternal-transit" or not you.ride.is_empty(): return false
	station._world_panel()
	if not _button(station,FLOOR) or not _press(station,"Board to " + _name(station,"afterhours")): return false
	return station.status.text == "Journey saved." and station.multiverse.visitor("you").ride.get("to") == "afterhours"

# Reopened in AFTERHOURS: the floor is offered here as it was at the mall. Link the finished sample to June's department.
func _link(station: Node) -> bool:
	if not _floor(station): return false
	for caption: String in ["Operations · 0 tracked · Moss","Engineering · 0 tracked · Kit",
			"Research · 0 tracked · June","Creative · 0 tracked · vacant"]:
		if not _button(station,caption): return false
	# Engineering cannot link June's task: it is not offered there.
	if not _press(station,"Engineering · 0 tracked · Kit") or _button(station,"Link existing task"): return false
	if not _press(station,DEPARTMENTS) or not _press(station,"Research · 0 tracked · June"): return false
	if station.title.text != "AFTERHOURS · Research" or not _shows(station,_counts(0,0,0)) or _button(station,PREPARE): return false
	var choices: Array = []
	for control: Node in station.features.get_children():
		if control is OptionButton: choices.append(control)
	if choices.size() != 1 or choices[0].item_count != 1 or choices[0].get_item_text(0) != "#1 " + TITLE: return false
	choices[0].select(0)
	if not _press(station,"Link existing task") or station.status.text != "Existing task linked. Nothing ran.": return false
	return (_shows(station,_counts(0,1,0)) and _button(station,"#1 %s · done" % TITLE) and _button(station,PREPARE)
		and _button(station,"Unlink #1 from department") and not _button(station,"Link existing task")
		and not _shows(station,"Local handoffs") and station.afterhours.handoffs("research").is_empty())

# Reopened: review a handoff to Engineering, back out once, then confirm it.
func _send(station: Node) -> bool:
	if not _floor(station) or not _press(station,"Research · 1 tracked · June"): return false
	if _shows(station,"Local handoffs") or not station.afterhours.handoffs("research").is_empty(): return false
	if not _press(station,PREPARE) or _button(station,"Research"): return false
	for caption: String in ["Operations","Engineering","Creative"]:
		if not _button(station,caption): return false
	if not _press(station,"Engineering") or not _shows(station,"Review this handoff"): return false
	if not _shows(station,"#1 %s\nResearch → Engineering\nOnly a local reference is shared. No task will start, change owner, or send anything outside this profile." % TITLE): return false
	if not _press(station,"Back without sending") or not station.afterhours.handoffs("research").is_empty(): return false
	if not _press(station,PREPARE) or not _press(station,"Engineering") or not _press(station,CONFIRM): return false
	if station.status.text != "Local handoff added to the receiving department.": return false
	if not (_shows(station,"Local handoffs") and _shows(station,ROUTE + "pending") and _button(station,REVIEW)
			and _button(station,WITHDRAW) and not _button(station,ACK)): return false
	# One handoff per finished task: a second review is refused and nothing is added.
	if not _press(station,PREPARE) or not _press(station,"Engineering") or station.status.text != TAKEN: return false
	return station.afterhours.handoffs("engineering").size() == 1 and station.workbench.tasks().size() == 1

# Reopened: move June to Creative on the assignment screen.
func _move(station: Node) -> bool:
	return _floor(station) and _assign(station,"creative") and station.afterhours.assignment("June") == "creative"

# Reopened with June moved: Engineering still sees the handoff but cannot acknowledge it. Move June back.
func _blocked(station: Node) -> bool:
	if station.afterhours.assignment("June") != "creative" or not _floor(station): return false
	if not _button(station,"Research · 0 tracked · vacant") or not _button(station,"Creative · 1 tracked · June"): return false
	if not _press(station,"Engineering · 0 tracked · Kit") or not _shows(station,_counts(0,0,1)): return false
	if not _shows(station,ROUTE + "pending" + STALE) or _button(station,ACK) or _button(station,REVIEW): return false
	if not _press(station,DEPARTMENTS) or not _assign(station,"research"): return false
	if not _press(station,DEPARTMENTS) or not _press(station,"Engineering · 0 tracked · Kit"): return false
	return (_shows(station,ROUTE + "pending") and _button(station,ACK) and _button(station,REVIEW)
		and station.afterhours.handoffs("engineering")[0].state == "pending")

# Reopened with June back in Research: the sending department takes the pending handoff back.
func _withdraw(station: Node) -> bool:
	if not _floor(station) or not _press(station,"Engineering · 0 tracked · Kit"): return false
	if not _shows(station,ROUTE + "pending") or not _button(station,ACK) or _button(station,WITHDRAW): return false
	if not _press(station,DEPARTMENTS) or not _press(station,"Research · 1 tracked · June"): return false
	if not _press(station,WITHDRAW) or station.status.text != "Pending handoff withdrawn.": return false
	return (not _shows(station,"Local handoffs") and not _button(station,WITHDRAW) and _button(station,PREPARE)
		and station.afterhours.handoffs("research").is_empty() and station.afterhours.metrics("engineering").inbox == 0)

# Reopened in the receiving department: read the linked result, then acknowledge the receipt.
func _receive(station: Node) -> bool:
	if not _floor(station) or not _press(station,"Engineering · 0 tracked · Kit"): return false
	if not _shows(station,_counts(0,0,1)) or not _press(station,REVIEW): return false
	if not _shows(station,TITLE) or not _shows(station,RESULT): return false
	if not _floor(station) or not _press(station,"Engineering · 0 tracked · Kit") or not _press(station,ACK): return false
	if station.status.text != "Receipt saved locally. No task was started or reassigned.": return false
	var row: Dictionary = station.afterhours.handoffs("engineering")[0]
	if row.state != "received" or str(row.received_utc).is_empty(): return false
	if not _shows(station,ROUTE + "received · " + str(row.received_utc) + " UTC"): return false
	if _button(station,ACK) or not _button(station,FOLLOW) or not _shows(station,_counts(0,0,0)): return false
	# The sender can no longer withdraw it or hand the same task off again.
	if not _press(station,DEPARTMENTS) or not _press(station,"Research · 1 tracked · June") or _button(station,WITHDRAW): return false
	if not _press(station,PREPARE) or not _press(station,"Engineering") or station.status.text != TAKEN: return false
	var job: Dictionary = station.workbench.task(1)
	return station.workbench.tasks().size() == 1 and job.get("state") == "done" and job.get("crew") == "June"

# Reopened: review an offline follow-up for Kit, back out once, then queue it. Nothing runs.
func _followup(station: Node) -> bool:
	if not _floor(station) or not _press(station,"Engineering · 0 tracked · Kit") or not _press(station,FOLLOW): return false
	if not _shows(station,"Choose a crew member for the offline follow-up") or _button(station,"June") or _button(station,"Moss"): return false
	if not _press(station,"Kit") or not _shows(station,"Review offline follow-up"): return false
	if not _press(station,"Back without queuing") or station.workbench.tasks().size() != 1: return false
	if not _press(station,FOLLOW) or not _press(station,"Kit") or not _press(station,"Confirm and queue offline follow-up"): return false
	if station.status.text != "Follow-up queued. Nothing ran.": return false
	var job: Dictionary = station.workbench.task(2)
	if not (job.get("title") == FOLLOWUP and job.get("recipe") == "fixture" and job.get("crew") == "Kit"
			and job.get("state") == "queued" and int(job.get("after",0)) == 1 and job.get("result") == {}): return false
	return (_shows(station,_counts(1,0,0)) and _button(station,"#2 %s · queued" % FOLLOWUP) and _button(station,OPEN_FOLLOWUP)
		and not _button(station,FOLLOW) and station.workbench.task(1).get("state") == "done"
		and station.profile.state.worker_handoff.is_empty())

# Reopened once more: the follow-up is linked and still only queued. Looking changes nothing.
func _settled(station: Node) -> bool:
	if not _floor(station) or not _button(station,"Research · 1 tracked · June"): return false
	if not _press(station,"Engineering · 1 tracked · Kit") or _button(station,FOLLOW) or _button(station,ACK): return false
	if not _shows(station,_counts(1,0,0)) or not _press(station,OPEN_FOLLOWUP): return false
	var job: Dictionary = station.workbench.task(2)
	return (_shows(station,FOLLOWUP) and _shows(station,"#2 · Kit · queued") and _shows(station,"Requires task #1 to finish.")
		and job.get("state") == "queued" and job.get("result") == {} and station.workbench.tasks().size() == 2)

# Open the same operations floor from the mall. A protocol result fixture enters through
# the real Workbench start/finish boundary; it does not contact a provider.
func _custom_send(station: Node) -> bool:
	var created: Dictionary = station.multiverse.roster.create("June")
	if not created.get("ok",false): return false
	var id: String = created.id
	var label: String = station._memory_name(id)
	if not station.afterhours.assignment(id).is_empty() or station.workbench.eligible(id,"local_model"): return false
	if not _mall_floor(station) or not _assign(station,"creative",label): return false
	if station.afterhours.assignment(id) != "creative" or station.afterhours.assignment("June") != "research": return false
	if station.workbench.eligible(id,"local_model") or station.workbench.eligible(id,"fixture"): return false
	if not station.workbench.policy.set_permission(id,"local_model",true).get("ok",false): return false
	if not station.workbench.add(CUSTOM_TITLE,"local_model",id).get("ok",false): return false
	if not station.workbench.start_model(1,station.workbench.preview(1).get("fingerprint","")).get("ok",false): return false
	if not station.workbench.finish_model(1,{"answer":"SYNTHETIC_PROTOCOL_RESULT","provider":"ollama","usage":{"input":19,"output":6}}).get("ok",false): return false
	if not _mall_floor(station) or not _press(station,"Creative · 0 tracked · " + label) or not _press(station,"Link existing task"): return false
	if not _press(station,"View linked model task usage"): return false
	if not _shows(station,"1 completed model tasks · 1 with token counts · 0 without counts"): return false
	if not _shows(station,"Ollama · local: 1 tasks · 19 input / 6 output tokens reported"): return false
	if not _press(station,"Back to department") or not _press(station,PREPARE) or not _press(station,"Engineering") or not _press(station,CONFIRM): return false
	return station.afterhours.handoffs("engineering").size() == 1 and station.workbench.tasks().size() == 1

func _custom_rename(station: Node) -> bool:
	var id: String = station.multiverse.roster.members()[0].id
	return station.multiverse.roster.rename(id,"Aster").get("ok",false)

func _custom_receive(station: Node) -> bool:
	var id: String = station.multiverse.roster.members()[0].id
	if station.multiverse.rider_label(id) != "Aster" or station.afterhours.assignment(id) != "creative": return false
	if not _mall_floor(station): return false
	if not _button(station,"Creative · 1 tracked · " + station._memory_name(id)): return false
	if not _press(station,"Engineering · 0 tracked · Kit") or not _press(station,ACK): return false
	var report: Dictionary = station.afterhours.linked_usage("creative")
	if report.completed != 1 or report.with_usage != 1 or report.without_usage != 0: return false
	if report.providers.get("ollama") != {"tasks":1,"input":19,"output":6}: return false
	if JSON.stringify(report).contains("SYNTHETIC_PROTOCOL_RESULT") or JSON.stringify(report).contains(id): return false
	if station.afterhours.linked_usage("engineering").completed != 0: return false
	return station.workbench.task(1).crew == id and station.afterhours.handoffs("engineering")[0].state == "received"

func _custom_followup(station: Node) -> bool:
	var next: Dictionary = station.multiverse.roster.create("Kit")
	if not next.get("ok",false): return false
	var id: String = next.id
	var label: String = station._memory_name(id)
	if not _mall_floor(station) or not _assign(station,"engineering",label): return false
	var open_receiving := func() -> bool:
		return _mall_floor(station) and _press(station,"Engineering · 0 tracked · Kit, " + label) and _press(station,FOLLOW)
	if not open_receiving.call() or _button(station,label): return false
	if not station.workbench.policy.set_permission(id,"offline_fixture",true).get("ok",false): return false
	if not open_receiving.call() or not _press(station,label): return false
	if not station.workbench.policy.set_permission(id,"offline_fixture",false).get("ok",false): return false
	if not _press(station,"Confirm and queue offline follow-up") or station.workbench.tasks().size() != 1: return false
	if not station.workbench.policy.set_permission(id,"offline_fixture",true).get("ok",false): return false
	if not open_receiving.call() or not _press(station,label) or not _press(station,"Confirm and queue offline follow-up"): return false
	var row: Dictionary = station.workbench.task(2)
	return row.get("crew") == id and row.get("after") == 1 and row.get("state") == "queued" and row.get("result") == {}

func _mall_floor(station: Node) -> bool:
	if station.multiverse.visitor("you").world != "mall": return false
	station._world_panel()
	return _press(station,FLOOR) and station.title.text == "AFTERHOURS · Operations Floor"

# From the World Directory in AFTERHOURS, press the floor button.
func _floor(station: Node) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	if you.world != "afterhours" or not you.ride.is_empty(): return false
	station._world_panel()
	return _press(station,FLOOR) and station.title.text == "AFTERHOURS · Operations Floor"

# On the floor, open the assignment screen and save a department for June.
func _assign(station: Node, department: String, label: String = "June") -> bool:
	if not _press(station,"Assign crew to departments"): return false
	var index: int = station.afterhours.departments().keys().find(department)
	var june := false
	for control: Node in station.features.get_children():
		if control is Label: june = control.text == label
		elif control is OptionButton and june:
			if index < 0 or index >= control.item_count: return false
			control.select(index)
			break
	if not june or not _press(station,"Save " + label + "’s department"): return false
	return station.status.text == "Crew assignment saved. Existing permissions are unchanged."

func _counts(queued: int, done: int, inbox: int) -> String:
	return "Linked work: %d queued · 0 running · %d done · 0 failed · 0 cancelled\nPending incoming handoffs: %d" % [queued,done,inbox]

func _name(station: Node, world: String) -> String:
	return str(station.world_registry.world(world).get("name",""))

func _press(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not control.disabled and control.text == caption:
			control.pressed.emit()
			return true
	return false

func _button(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and control.text == caption: return true
	return false

func _shows(station: Node, copy: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Label and control.text == copy: return true
	return false
