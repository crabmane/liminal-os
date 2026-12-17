extends SceneTree

const Profile = preload("res://src/profile.gd")
const Registry = preload("res://src/world_registry.gd")
const Transit = preload("res://src/multiverse.gd")
var failed := false

func check(result: bool, label: String) -> void:
	if result: return
	printerr(label)
	failed = true

func _initialize() -> void:
	var path := "user://transit-clock-%d.json" % OS.get_process_id()
	var profile := Profile.new(path)
	var rail := Transit.new(profile,Registry.new())
	check(rail.board("you","eternal-transit",1200.0,100).ok,"Departure")
	check(is_equal_approx(rail.remaining("you",1500.0,3100),9.0),"Forward wall-clock correction does not skip a live ride.")
	check(rail.reconcile(1190.0,6100).arrived.is_empty() and is_equal_approx(rail.remaining("you",1190.0,6100),6.0),"Backward wall-clock correction does not reverse a live ride.")
	profile.read_only = true
	check(rail.cancel("you",1200.0,1190.0,6200).has("error") and not rail.visitor("you").ride.is_empty(),"Failed write retains the ride.")
	profile.read_only = false
	check(rail.cancel("you",1199.0,1190.0,6200).has("error"),"Stale cancellation refused.")
	check(rail.cancel("you",1200.0,1190.0,6200).ok and rail.visitor("you").world == "mall","Cancellation keeps the origin.")
	rail = Transit.new(Profile.new(path),Registry.new())
	check(rail.ledger.log.back().name == "cancelled" and rail.visitor("you").ride.is_empty(),"Cancellation persists.")
	check(rail.board("you","eternal-transit",1300.0,500).ok,"Another ride.")
	rail = Transit.new(Profile.new(path),Registry.new())
	check(is_equal_approx(rail.remaining("you",1309.0,101),3.0),"Reopen recovers elapsed wall time.")
	check(rail.cancel("you",1300.0,1305.0,3101).has("error"),"Due trip cannot be cancelled.")
	check(rail.reconcile(1305.0,3101).arrived == ["you"] and rail.reconcile(1330.0,5000).arrived.is_empty(),"Monotonic arrival settles exactly once.")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	if not failed: print("TRANSIT_CLOCK_SMOKE_OK")
	quit(int(failed))
