extends SceneTree
## Each stage runs in a different engine process with the same disposable profile.

const Profile = preload("res://src/profile.gd")
const Transit = preload("res://src/multiverse.gd")
const Registry = preload("res://src/world_registry.gd")
const Workbench = preload("res://src/workbench.gd")
const Desk = preload("res://src/rail_desk.gd")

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
	if stage == "depart":
		var created: Dictionary = train.roster.create("Night porter")
		if not created.get("ok",false): return false
		var id: String = created.id
		if not board.policy.set_permission(id,"offline_fixture",true).get("ok",false): return false
		if not board.add("Completed inspection","fixture",id).get("ok",false): return false
		if not board.run(1,board.preview(1).get("fingerprint","")).get("ok",false): return false
		if not board.add("Next inspection","fixture",id,"",1).get("ok",false): return false
		if not train.board(id,"eternal-transit",1200.0,100).get("ok",false): return false
		if not desk.save(id,"Research desk","Last train manifest",2,desk.desk(id).revision).get("ok",false): return false
		return train.roster.rename(id,"Night conductor").get("ok",false) and board.policy.set_permission(id,"offline_fixture",false).get("ok",false)

	var queued := board.task(2)
	var crew: String = queued.get("crew","")
	if crew.is_empty() or board.task(1).get("crew") != crew or not train.roster.has(crew): return false
	if train.rider_label(crew) != "Night conductor" or board.task(1).get("state") != "done": return false
	if queued.get("state") != "queued" or not board.preview(2).has("error"): return false
	if board.policy.rules(crew).get("offline_fixture",true): return false
	var cabin := desk.desk(crew)
	if cabin.notes != "Last train manifest" or cabin.mode != "Research desk" or cabin.task != 2: return false
	if desk.task_for(crew,2).get("state") != "queued" or not desk.task_for("kit",2).is_empty(): return false
	var before := JSON.stringify([profile.state.workbench,profile.state.agent_policy])
	if stage == "arrive":
		var rider := train.visitor(crew)
		if rider.world != "mall" or rider.ride.get("to") != "eternal-transit": return false
		if train.reconcile(1225.0,50).get("arrived",[]) != [crew]: return false
	elif stage != "reopen":
		return false
	if train.visitor(crew).world != "eternal-transit" or not train.visitor(crew).ride.is_empty(): return false
	if train.reconcile(1250.0,25050).get("arrived",[crew]) != []: return false
	var arrivals: Array = train.ledger.log.filter(func(row: Dictionary) -> bool: return row.rider == crew and row.name == "arrived")
	return arrivals.size() == 1 and desk.accessible(crew) and before == JSON.stringify([profile.state.workbench,profile.state.agent_policy])
