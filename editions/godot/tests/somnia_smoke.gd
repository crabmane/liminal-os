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
	profile.state.somnia = {"version":2}
	verify(camp.layout().is_empty() and not camp.regenerate("new").ok and profile.state.somnia.version == 2, "unsupported version preserved")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	if not failed: print("SOMNIA native assertions passed")
	quit(int(failed))
