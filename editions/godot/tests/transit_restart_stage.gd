extends SceneTree
## Each stage runs in a different engine process with the same disposable profile.

const Profile = preload("res://src/profile.gd")
const Transit = preload("res://src/multiverse.gd")
const Registry = preload("res://src/world_registry.gd")
const Workbench = preload("res://src/workbench.gd")
const Desk = preload("res://src/rail_desk.gd")
const Memory = preload("res://src/crew_memory.gd")

func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() == 1 and _stage(args[0]):
		print("TRANSIT_RESTART_OK:" + args[0])
		quit()
	else:
		printerr("Transit continuity assertion failed: ", args)
		quit(1)

func _stage(stage: String) -> bool:
	var profile := Profile.new("user://transit-restart-fixture.json")
	var train := Transit.new(profile,Registry.new())
	var board := Workbench.new(profile)
	var desk := Desk.new(profile,train,board)
	var memory := Memory.new(profile)
	if stage == "depart":
		var created: Dictionary = train.roster.create("Night porter")
		if not created.get("ok",false): return false
		var id: String = created.id
		if not board.policy.set_permission(id,"offline_fixture",true).get("ok",false): return false
		if not board.add("Completed inspection","fixture",id).get("ok",false): return false
		if not board.run(1,board.preview(1).get("fingerprint","")).get("ok",false): return false
		if not board.add("Next inspection","fixture",id,"",1).get("ok",false): return false
		var plan := desk.preview_plan(id,"somnia")
		if plan.get("route") != ["mall","eternal-transit","somnia"] or not desk.save_plan(id,"somnia",plan.get("proof","")).get("ok",false): return false
		var stale := desk.preview_plan(id,"abyssal")
		if not train.board(id,"eternal-transit",1200.0,100).get("ok",false): return false
		if not desk.save_plan(id,"abyssal",stale.get("proof","")).has("error"): return false
		var unrelated: Dictionary = train.roster.create("Night conductor")
		if not unrelated.get("ok",false): return false
		if profile.set_value("notes","Transit decision","Reviewed synthetic travel decision.") != OK: return false
		var reviewed := memory.preview(id,"Transit decision","Decision")
		if not memory.remember(id,"Transit decision","Decision",reviewed.get("proof","")).get("ok",false): return false
		if not board.policy.set_permission(id,"local_model",true).get("ok",false): return false
		if not desk.save(id,"Research desk","Last train manifest",2,desk.desk(id).revision).get("ok",false): return false
		return train.roster.rename(id,"Night conductor").get("ok",false) and board.policy.set_permission(id,"offline_fixture",false).get("ok",false)

	var queued := board.task(2)
	var crew: String = queued.get("crew","")
	if crew.is_empty() or board.task(1).get("crew") != crew or not train.roster.has(crew): return false
	if train.rider_label(crew) != "Night conductor" or board.task(1).get("state") != "done": return false
	if queued.get("state") != "queued" or not board.preview(2).has("error"): return false
	if board.policy.rules(crew).get("offline_fixture",true) or board.eligible(crew,"fixture"): return false
	if not board.policy.rules(crew).get("local_model",false): return false
	var memories := memory.entries(crew)
	if memories.size() != 1 or memories[0].state != "current": return false
	var proof: String = memories[0].proof
	if not memory.verify_reference(crew,"Transit decision","Decision",proof).get("ok",false): return false
	var namesake := ""
	for other: Dictionary in train.roster.members():
		if other.id != crew and other.name == "Night conductor": namesake = other.id
	if namesake.is_empty() or not memory.entries(namesake).is_empty(): return false
	if not memory.verify_reference(namesake,"Transit decision","Decision",proof).has("error"): return false
	if desk.destination(crew) != "somnia" or not desk.destination(namesake).is_empty(): return false
	var route := desk.preview_plan(crew,"somnia")
	if route.get("route") != ["eternal-transit","somnia"] or route.get("riding") != (stage == "arrive"): return false
	var cabin := desk.desk(crew)
	if cabin.notes != "Last train manifest" or cabin.mode != "Research desk" or cabin.task != 2: return false
	if desk.task_for(crew,2).get("state") != "queued" or not desk.task_for("kit",2).is_empty(): return false
	var before := JSON.stringify([profile.state.workbench,profile.state.agent_policy])
	if stage == "arrive":
		var rider := train.visitor(crew)
		if rider.world != "mall" or rider.ride.get("to") != "eternal-transit": return false
		if train.reconcile(1225.0,50).get("arrived",[]) != [crew]: return false
	elif stage not in ["reopen","checkpoint","restored"]:
		return false
	if train.visitor(crew).world != "eternal-transit" or not train.visitor(crew).ride.is_empty(): return false
	if desk.preview_plan(crew,"somnia").get("riding") != false: return false
	if train.reconcile(1250.0,25050).get("arrived",[crew]) != []: return false
	var arrivals: Array = train.ledger.log.filter(func(row: Dictionary) -> bool: return row.rider == crew and row.name == "arrived")
	if arrivals.size() != 1 or not desk.accessible(crew) or before != JSON.stringify([profile.state.workbench,profile.state.agent_policy]): return false
	if stage == "checkpoint":
		return not board.board.paused and profile.save_recovery_copy().get("ok",false)
	if stage == "restored":
		return board.board.paused and profile.state.worker_handoff.is_empty()
	return not board.board.paused
