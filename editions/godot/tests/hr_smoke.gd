extends SceneTree
## Run with -- --hr-smoke to use an isolated profile. Never sends a model request.
const Station = preload("res://Main.tscn")
const Profile = preload("res://src/profile.gd")
const Policy = preload("res://src/agent_policy.gd")
const Workbench = preload("res://src/workbench.gd")

func _initialize() -> void:
	_run.call_deferred()

func _press(station: Node, caption: String) -> bool:
	for button in station.features.get_children():
		if button is Button and button.text == caption and not button.disabled:
			button.pressed.emit()
			return true
	push_error("Missing action " + caption)
	return false

func _fields(station: Node) -> int:
	return station.features.get_children().filter(func(child: Node) -> bool: return child is LineEdit).size()

func _words(station: Node) -> Array:
	return station.features.get_children().filter(func(child: Node) -> bool: return child is Label or child is Button).map(func(child: Node) -> String: return child.text)

func status_line(station: Node, riding: bool) -> void:
	station.status.text = "Transit"
	station.status.accessibility_live = AccessibilityServer.LIVE_OFF if riding else AccessibilityServer.LIVE_POLITE

func _run() -> void:
	if not "--hr-smoke" in OS.get_cmdline_user_args():
		quit(1)
		return
	var station := Station.instantiate()
	root.add_child(station)
	var ok := _check(station)
	print("GODOT_HR_OK" if ok else "GODOT_HR_FAILED")
	quit(0 if ok else 1)

func _check(station: Node) -> bool:
	var core: Node = station.core
	var board: RefCounted = core.workbench
	var policy: RefCounted = core.permissions
	var roster: RefCounted = policy.roster
	if not core.profile.path.begins_with("user://smoke-") or not roster.members().is_empty(): return false
	var traveler: Dictionary = roster.create("Ren")
	if not traveler.ok or not core.review_staff(traveler.id).has("error"): return false
	if not core.review_staff("June").has("error") or roster.hire("Jo",traveler.id).ok: return false
	station._select("residential")
	if not _press(station,"HR Department"): return false
	for field in station.features.get_children():
		if field is LineEdit: field.text = "Ren"
		if field is OptionButton: field.select(1)
	if not _press(station,"Hire sub-agent") or roster.members().size() != 2: return false
	var agent: Dictionary = roster.members()[1]
	var id: String = agent.id
	if agent.lead != "Kit" or id == traveler.id or not roster.on_staff(id): return false
	if board.eligible(id,"fixture") or board.eligible(id,"local_model") or policy.rules(id).ollama: return false
	if not _press(station,"Fire sub-agent") or not _press(station,"Keep on staff"): return false
	if not roster.on_staff(id) or not policy.set_permission(id,"offline_fixture",true).get("ok"): return false
	if not board.add("Retain evidence","fixture",id).get("ok"): return false
	if not board.run(1,board.preview(1).fingerprint).get("ok"): return false
	var old: Dictionary = core.review_staff(id)
	if not board.add("Unfinished","fixture",id).get("ok"): return false
	if not core.change_staff(old).has("error"): return false
	if not policy.set_permission(id,"local_model",true).get("ok"): return false
	if not policy.set_permission(id,"local_worker",true).get("ok"): return false
	if not board.add("Local review","local_model",id).get("ok"): return false
	var request: Dictionary = core.crew_chat.preview_chat(id,"sample:local","Review",true,"ollama","",3)
	if request.has("error"): return false
	var staged: Dictionary = core.stage_worker(3,"sample:local","Review",true,"ollama",
		board.preview(3).fingerprint,request.fingerprint,Time.get_unix_time_from_system())
	if not staged.get("ok") or not board.add("Other work","fixture","Moss").get("ok"): return false
	var review: Dictionary = core.review_staff(id)
	if review.queued.size() != 2 or not review.approval: return false
	core.profile.read_only = true
	var refused: Dictionary = core.change_staff(review)
	core.profile.read_only = false
	if not refused.has("error") or core.profile.state.worker_handoff.is_empty(): return false
	# A queued task's model page that was drawn while another request ran is drawn again when that ends.
	core.crew_chat.running = id
	station._show_chat(id,"","ollama",3)
	if _fields(station) != 0: return false
	core.crew_chat.running = ""
	core.crew_chat.changed.emit()
	if _fields(station) != 1: return false
	# Somebody who has gone to another page meanwhile stays there.
	core.crew_chat.running = id
	station._show_chat(id,"","ollama",3)
	station._hr_department()
	core.crew_chat.running = ""
	core.crew_chat.changed.emit()
	if station.viewed_task != 0 or station.title.text != "07  HR Department": return false
	# How a chat ended is said at once, or after the stops of a ride across the colony.
	core.crew_chat.last[id] = "Provider returned HTTP 404."
	for riding: bool in [false,true]:
		core.crew_chat.running = id
		core.crew_chat.changed.emit()
		status_line(station,riding)
		core.crew_chat.running = ""
		core.crew_chat.changed.emit()
		if (station.status.text == "Provider returned HTTP 404.") == riding: return false
		if ("Provider returned HTTP 404." in station.arrivals) != riding: return false
	status_line(station,false)
	station.arrivals.clear()
	# A reply that is not saved yet is not left behind by a firing.
	core.crew_chat.held[id] = [{"prompt":"Tide","model":"sample:local","provider":"ollama","answer":"Low.","at":"2026-01-01T00:00:00"}]
	if not core.change_staff(review).has("error"): return false
	station._hr_department()
	if not _press(station,"Fire sub-agent") or not station.status.text.begins_with("Save their unsaved reply"): return false
	if not _press(station,"Save unsaved replies again") or core.crew_chat.history(id).size() != 1: return false
	if core.crew_chat.last[id] != "Reply received and saved.": return false
	# Another crew member's closed switch stays closed.
	if not policy.set_permission("June","claude",false).get("ok"): return false
	station._hr_department()
	if not _press(station,"Fire sub-agent") or not _press(station,"Confirm firing"): return false
	if policy.rules("June").claude: return false
	if not core.profile.state.worker_handoff.is_empty() or roster.on_staff(id): return false
	if not roster.on_staff(traveler.id) or id in station.afterhours.crew_ids(): return false
	if not policy.set_permission(id,"offline_fixture",true).has("error"): return false
	# The three switches that were on went with the place on staff, and the change log says so.
	var changes: Array = policy.audit()
	if changes.slice(-3).map(func(line: Dictionary) -> Array: return [line.agent,line.permission,line.enabled]) != [
			[id,"offline_fixture",false],[id,"local_model",false],[id,"local_worker",false]]: return false
	if changes[-4].agent != "June" or changes.size() != core.profile.state.agent_policy.audit.size(): return false
	# Off staff they keep their place on the map and board no train; nobody else is held back.
	var now := Time.get_unix_time_from_system()
	var stop: String = station.world_registry.connections("mall")[0]
	if station.multiverse.board(id,stop,now) != {"error":station.multiverse.OFF_STAFF} or not station.multiverse.visitor(id).ride.is_empty(): return false
	if not station.multiverse.may_board("you") or not station.multiverse.may_board("june") or not station.multiverse.may_board(traveler.id): return false
	station.traveler = id
	station._world_panel()
	var page := _words(station)
	if not station.multiverse.OFF_STAFF in page or not page.any(func(line: String) -> bool: return line.begins_with("Ren · off staff · At ")): return false
	if page.any(func(line: String) -> bool: return line.begins_with("Board to ")): return false
	station.traveler = "you"
	station._world_panel()
	page = _words(station)
	if station.multiverse.OFF_STAFF in page or not page.any(func(line: String) -> bool: return line.begins_with("Board to ")): return false
	station._hr_department()
	if not board.add("Denied","fixture",id).has("error"): return false
	var reopened := Profile.new(core.profile.path)
	var saved := Workbench.new(reopened)
	if saved.unreadable or saved.task(1).state != "done" or saved.task(4).state != "queued": return false
	if saved.task(2).state != "cancelled" or saved.task(3).state != "cancelled": return false
	if Policy.new(reopened).roster.on_staff(id) or not reopened.state.worker_handoff.is_empty(): return false
	# An unsaved reply of somebody who has left does not keep them out.
	core.crew_chat.held[id] = [{"prompt":"Tide","model":"sample:local","provider":"ollama","answer":"High.","at":"2026-01-01T00:00:00"}]
	if not _press(station,"Rehire sub-agent") or not _press(station,"Confirm rehire"): return false
	core.crew_chat.held.erase(id)
	if not roster.on_staff(id) or not core.change_staff(review).has("error"): return false
	# Coming back turns nothing on and nothing off, so the log has no new line; and they may ride again.
	if policy.audit() != changes or not station.multiverse.board(id,stop,now).get("ok",false): return false
	return not policy.rules(id).local_model and not policy.rules(id).local_worker and not policy.rules(id).offline_fixture and board.task(3).state == "cancelled"
