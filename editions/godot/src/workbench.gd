extends RefCounted

const Demo = preload("res://src/demo_check.gd")
const CREW := {"June":"Archivist", "Kit":"Engineer", "Moss":"Reviewer"}
const RECIPES := {"note":"Count words in one Archive note", "fixture":"Run Arcade QA sample link check"}

var profile: RefCounted
var board: Dictionary

func _init(p: RefCounted) -> void:
	profile = p
	board = {"next": 1, "paused": false, "tasks": [], "events": []}
	var saved: Dictionary = p.state.workbench
	if saved.get("next") is float and saved.get("paused") is bool and saved.get("tasks") is Array and saved.get("events") is Array:
		var valid := true
		for entry: Variant in saved.tasks:
			if not entry is Dictionary or not entry.get("id") is float or not entry.get("title") is String or not entry.get("recipe") in RECIPES or not entry.get("crew") in CREW or not entry.get("note") is String or not entry.get("after") is float or not entry.get("state") in ["queued","done","cancelled"] or not entry.get("result") is Dictionary:
				valid = false
				break
		for entry: Variant in saved.events:
			if not entry is Dictionary or not entry.get("action") is String or not entry.get("id") is float or not entry.get("time") is String:
				valid = false
				break
		if valid and saved.tasks.size() <= 64 and saved.events.size() <= 160:
			board = saved.duplicate(true)

func tasks() -> Array:
	return board.tasks.duplicate(true)

func task(id: int) -> Dictionary:
	for item: Dictionary in board.tasks:
		if int(item.id) == id: return item.duplicate(true)
	return {}

func add(title: String, recipe: String, crew: String, note: String = "", after: int = 0) -> Dictionary:
	title = title.strip_edges()
	if title.is_empty() or title.length() > 80 or not RECIPES.has(recipe) or not CREW.has(crew) or board.tasks.size() >= 64:
		return {"error":"Use a title, a listed recipe and a crew member. Limit: 64 tasks."}
	if recipe == "note" and (not profile.state.notes.get(note) is String or note.is_empty()):
		return {"error":"Select an existing Archive note."}
	if after < 0 or (after != 0 and task(after).is_empty()):
		return {"error":"Select an existing predecessor or no dependency."}
	var next: Dictionary = board.duplicate(true)
	var id := int(next.next)
	next.next = id + 1
	next.tasks.append({"id":id,"title":title,"recipe":recipe,"crew":crew,
		"note":note if recipe == "note" else "", "after":after,"state":"queued","result":{}})
	return _store(next, id, "queued")

func preview(id: int) -> Dictionary:
	var job := task(id)
	if job.is_empty() or job.state != "queued": return {"error":"Only a queued task can run."}
	if board.paused: return {"error":"Dispatch is paused."}
	if int(job.after) != 0 and task(int(job.after)).get("state") != "done":
		return {"error":"Waiting for task #%d to complete." % int(job.after)}
	var input: Variant = profile.state.notes.get(job.note) if job.recipe == "note" else Demo.approval()
	if not input is String:
		return {"error":"The selected Archive note is no longer available."}
	var fingerprint := JSON.stringify([int(job.id), job.title, job.recipe, job.crew, job.note, int(job.after), input]).sha256_text()
	return {"title":job.title,"recipe":job.recipe,"crew":job.crew,"note":job.note,"input":input,"fingerprint":fingerprint}

func run(id: int, approved: String) -> Dictionary:
	var ready := preview(id)
	if ready.has("error"): return ready
	if approved.is_empty() or approved != ready.fingerprint:
		return {"error":"Approval does not match the current inputs. Preview this task again."}
	var result := {}
	if ready.recipe == "fixture":
		result = Demo.run(ready.input)
	else:
		var words := RegEx.new()
		words.compile("\\S+")
		result = {"note":ready.note,"characters":ready.input.length(),
			"words":words.search_all(ready.input).size(),"input_sha256":ready.input.sha256_text()}
	var next: Dictionary = board.duplicate(true)
	for item: Dictionary in next.tasks:
		if int(item.id) == id:
			item.state = "done"
			item.result = result
			break
	return _store(next, id, "completed")

func cancel(id: int) -> Dictionary:
	if task(id).get("state") != "queued": return {"error":"Only queued tasks can be cancelled."}
	var next: Dictionary = board.duplicate(true)
	for item: Dictionary in next.tasks:
		if int(item.id) == id:
			item.state = "cancelled"
			break
	return _store(next, id, "cancelled")

func pause(paused: bool) -> Dictionary:
	if board.paused == paused: return {"ok":true}
	var next: Dictionary = board.duplicate(true)
	next.paused = paused
	return _store(next, 0, "dispatch paused" if paused else "dispatch resumed")

func _store(next: Dictionary, id: int, action: String) -> Dictionary:
	next.events.append({"id":id,"action":action,"time":Time.get_datetime_string_from_system()})
	if next.events.size() > 160:
		next.events.pop_front()
	var error: Error = profile.set_value("workbench", "", next)
	if error != OK:
		return {"error":"Could not save the task board: " + error_string(error)}
	board = next
	return {"ok":true,"id":id}
