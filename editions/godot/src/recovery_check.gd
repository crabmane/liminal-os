extends RefCounted
## Selected-file inspection only. No lease, restore, task recovery, or display of private records.

const Exact = preload("res://src/exact_text.gd")
const Profile = preload("res://src/profile.gd")
const Workbench = preload("res://src/workbench.gd")

static func inspect_selected(path: String) -> Dictionary:
	if not path.is_absolute_path() or path.get_extension().to_lower() != "json" or not FileAccess.file_exists(path):
		return {"error":"Choose an existing local recovery JSON file."}
	if Exact.is_link(path): return {"error":"This is a link to another file. Choose the file itself."}
	var candidate := Profile.new(path)
	candidate.read_only = true
	if not candidate.load_error.is_empty():
		return {"error":"The file is unreadable, too large, or incompatible with this profile reader."}
	var saved: Dictionary = candidate.state.workbench
	if saved.get("paused") != true or not candidate.state.worker_handoff.is_empty():
		return {"error":"This is not a paused recovery copy without a saved worker approval."}
	var board := Workbench.new(candidate,false)
	if saved != board.board:
		return {"error":"The recovery copy's Workbench records could not be read."}
	var queued := 0
	var running := 0
	for job: Dictionary in board.tasks():
		if job.state == "queued": queued += 1
		if job.state == "running": running += 1
	return {"version":1,"ok":true,"notes":candidate.state.notes.size(),"tasks":board.board.tasks.size(),
		"queued":queued,"interrupted_on_reopen":running}
