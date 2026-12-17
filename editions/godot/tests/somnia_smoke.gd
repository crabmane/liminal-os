extends SceneTree
const Profile = preload("res://src/profile.gd")
const Somnia = preload("res://src/somnia.gd")
const Workbench = preload("res://src/workbench.gd")
var failed := false

func verify(value: bool, name: String) -> void:
	if not value:
		failed = true
		printerr("FAILED: ", name)

func _initialize() -> void:
	var path := "user://somnia_%s.json" % Time.get_ticks_usec()
	var profile := Profile.new(path)
	var camp := Somnia.new(profile)
	var first := camp.layout()
	verify(first.seed == "somnia" and first.rooms.size() == 6, "default site")
	var tiles := {}
	var rooms := {}
	for room: Dictionary in first.rooms:
		tiles[Vector2i(room.x, room.y)] = true
		rooms[room.type] = true
	verify(tiles.size() == 6 and rooms.size() == 6 and rooms.has("housing") and rooms.has("commons"), "distinct sites and required types")
	verify(not camp.preview(" ").ok and not camp.preview("four\nseven").ok and not camp.preview("é".repeat(41)).ok, "bounded single-line seeds")
	verify(camp.preview(" somnia ").layout == first and profile.state.somnia.is_empty(), "deterministic nonmutating preview")
	verify(not camp.assign("June",first.rooms[0].id).ok and not camp.assign("you",first.rooms[0].id).ok, "only valid immutable crew ids")
	verify(not camp.assign("kit","unknown").ok and camp.assign("kit",first.rooms[0].id).ok, "valid room assignment")
	verify(camp.preview("beta").clears_assignments and not camp.regenerate("beta").ok, "clear requires explicit opt-in")
	verify(camp.regenerate("somnia").ok and camp.assignments().has("kit"), "same seed keeps assignments")
	profile = Profile.new(path)
	camp = Somnia.new(profile)
	verify(camp.layout() == first and camp.assignments().kit == first.rooms[0].id, "profile reopen")
	profile.read_only = true
	verify(not camp.unassign("kit").ok and camp.assignments().kit == first.rooms[0].id, "failed unassign rollback")
	verify(not camp.regenerate("beta",true).ok and camp.layout() == first and camp.assignments().has("kit"), "failed regeneration rollback")
	profile.read_only = false
	var second: Dictionary = camp.preview("beta").layout
	verify(camp.regenerate("beta",true).ok and camp.layout() == second and camp.assignments().is_empty(), "confirmed regeneration")
	verify(second.rooms[0].id != first.rooms[0].id and not camp.assign("kit",first.rooms[0].id).ok, "stale room ids rejected")
	verify(camp.assign("moss",second.rooms[0].id).ok and camp.unassign("moss").ok and camp.assignments().is_empty(), "unassign manually")
	verify(profile.state.workbench.is_empty() and profile.state.multiverse.is_empty(), "no workbench or transit edits")
	verify(camp.assign("kit",second.rooms[0].id).ok and camp.assign("june",second.rooms[1].id).ok, "assign distinct crew")
	verify(profile.set_value("notes","Fixture","local test words") == OK, "seed synthetic note")
	var board := Workbench.new(profile)
	verify(board.add("Count note","note","June","Fixture").ok and board.add("Check fixture afterward","fixture","Kit","",1).ok, "queue actual dependent tasks")
	verify(board.add("Same crew, not collaboration","fixture","June","",1).ok and board.add("Unrelated","fixture","Kit").ok, "add negative cases")
	var pending := camp.collaborations(board)
	verify(pending.size() == 1 and not pending[0].complete and not board.preview(2).has("fingerprint"), "dependent task cannot run early")
	verify(board.run(1,board.preview(1).fingerprint).ok and board.run(2,board.preview(2).fingerprint).ok, "approve and run both offline recipes")
	var persisted := Profile.new(path)
	var copy := Workbench.new(persisted)
	var snapshot := copy.tasks()
	var completed := Somnia.new(persisted).collaborations(copy)
	verify(completed.size() == 1 and completed[0].complete and completed[0].first_id == 1 and completed[0].next_id == 2 and copy.tasks() == snapshot, "completion comes from persisted board without writes")
	var review := camp.preview_followup(board,1,"Kit")
	verify(review.ok and not camp.preview_followup(board,1,"June").ok and not camp.preview_followup(board,3,"Kit").ok, "preview completed predecessor for distinct assigned crew only")
	verify(camp.assign("kit",second.rooms[2].id).ok and not camp.queue_followup(board,1,"Kit",review.proof).ok, "stale assignment invalidates preview")
	review = camp.preview_followup(board,1,"Kit")
	var before_failure := board.tasks()
	var profile_before := FileAccess.get_file_as_bytes(path)
	profile.read_only = true
	verify(camp.queue_followup(board,1,"Kit",review.proof).has("error") and board.tasks() == before_failure and FileAccess.get_file_as_bytes(path) == profile_before, "atomic failure leaves queue unchanged")
	profile.read_only = false
	var queued := camp.queue_followup(board,1,"Kit",review.proof)
	verify(queued.get("ok",false) and not camp.queue_followup(board,1,"Kit",review.proof).ok, "explicitly queue once, no replay")
	var follow := int(queued.get("id",0))
	var row := board.task(follow)
	verify(row.get("crew") == "Kit" and row.get("after") == 1 and row.get("state") == "queued" and row.get("note") == "" and row.get("result") == {}, "real queued offline task with no attachment or output")
	verify(board.run(follow,review.proof).has("error"), "queue approval cannot run check")
	var run_preview := board.preview(follow)
	verify(board.run(follow,str(run_preview.get("fingerprint",""))).get("ok",false), "separate run approval executes bundled sample")
	persisted = Profile.new(path)
	copy = Workbench.new(persisted)
	verify(copy.task(follow).get("result",{}).get("draft_passed") == true, "real repair check persisted")
	verify(Somnia.new(persisted).collaborations(copy).any(func(pair: Dictionary) -> bool: return pair.next_id == follow and pair.complete), "both tasks shown complete from persisted results")
	verify(not Somnia.new(persisted).preview_followup(copy,1,"Kit").ok, "reopen preserves replay refusal")
	profile.state.somnia = {"version":2}
	verify(camp.layout().is_empty() and not camp.regenerate("new").ok and profile.state.somnia.version == 2, "unsupported version preserved")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	if not failed: print("SOMNIA native assertions passed")
	quit(int(failed))
