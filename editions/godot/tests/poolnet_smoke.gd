extends SceneTree

const Profile := preload("res://src/profile.gd")
const Poolnet := preload("res://src/poolnet.gd")
var stamp := 1200
var failed := false

func check(pass_test: bool, what: String) -> void:
	if not pass_test:
		printerr("POOLNET FAIL: ", what)
		failed = true

func _initialize() -> void:
	var path := "user://poolnet-test-%s.json" % OS.get_process_id()
	var clock := func() -> int: return stamp
	var profile := Profile.new(path)
	var timer := Poolnet.new(profile, clock)
	check(timer.current().is_empty() and timer.history().is_empty(), "fresh")
	check(not timer.start(0).ok and not timer.start(181).ok, "bounds")
	profile.read_only = true
	check(not timer.start(1).ok and timer.current().is_empty(), "failed start rollback")
	profile.read_only = false
	check(timer.start(1).ok and not timer.start(1).ok, "one active")
	stamp = 1199
	check(timer.current().elapsed_seconds == 0 and not timer.stop().ok, "backwards clock")
	stamp = 1230
	check(not timer.complete().ok, "early complete")
	timer = Poolnet.new(Profile.new(path), clock)
	check(timer.current().remaining_seconds == 30, "reload active session")
	var opened := timer.desk()
	var before := timer.current()
	check(timer.save_desk("A local draft.",45,false,opened.revision).ok, "save preferences and draft")
	check(not timer.save_desk("Stale change",60,true,opened.revision).ok, "reject stale editor")
	var ready := Poolnet.new(Profile.new(path), clock)
	var saved := ready.desk()
	check(saved.draft == "A local draft." and saved.minutes == 45 and not saved.show_history, "desk persists after reopen")
	check(ready.current() == before and ready.history().is_empty(), "draft does not change the active timer or history")
	check(not ready.save_desk("é".repeat(4001),45,true,saved.revision).ok, "UTF-8 byte cap")

	stamp = 1300
	check(timer.current().due and not timer.stop().ok and timer.history().is_empty(), "explicit completion")
	check(timer.complete().ok and not timer.complete().ok, "complete once")
	profile = Profile.new(path)
	timer = Poolnet.new(profile, clock)
	var history := timer.history()
	check(history.size() == 1 and history[0].ended_at == 1260 and history[0].elapsed_seconds == 60, "persist deadline not late click")
	check(timer.start(1).ok, "another session")
	stamp += 8
	profile.read_only = true
	check(not timer.stop().ok and not timer.current().is_empty() and timer.history().size() == 1, "failed end rollback")
	profile.read_only = false
	check(timer.stop().ok and timer.history()[0].outcome == "stopped" and timer.history()[0].elapsed_seconds == 8, "stop")
	for i in range(31):
		stamp += 1
		check(timer.start(1).ok and timer.stop().ok, "rolling history")
	check(Poolnet.new(Profile.new(path), clock).history().size() == 30, "durable history cap")
	profile.state.poolnet.active = {"started_at":"malformed"}
	check(not timer.start(1).ok and profile.state.poolnet.active.started_at == "malformed", "corrupt profile not silently overwritten")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	if not failed: print("POOLNET smoke passed")
	quit(1 if failed else 0)
