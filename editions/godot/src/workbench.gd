extends RefCounted

const Demo = preload("res://src/demo_check.gd")
const Policy = preload("res://src/agent_policy.gd")
const Memory = preload("res://src/crew_memory.gd")
const CREW := {"June":"Archivist", "Kit":"Engineer", "Moss":"Reviewer"}
const RECIPES := {"note":"Count words in one Archive note", "fixture":"Run Arcade QA sample link check", "model":"Ask a crew member to review an Archive note", "local_model":"Ask a custom traveler (Ollama, text only)"}

const MODEL_RECIPES := ["model","local_model"]
const FINISHED := ["done","failed","cancelled"]
const TASK_LIMIT := 64
const UNREADABLE := "The saved task board uses a format this build cannot read. Nothing was changed."

var profile: RefCounted
var memory: RefCounted
var policy: RefCounted
var board: Dictionary
## True when the profile holds a task board this build could not validate. It is never saved over.
var unreadable := false

func _init(p: RefCounted, recover_on_open: bool = true) -> void:
	profile = p
	memory = Memory.new(p)
	policy = Policy.new(p)
	board = {"next": 1, "paused": false, "tasks": [], "events": []}
	var saved: Dictionary = p.state.workbench
	# An empty section is a new profile. Anything else must pass every check below to be kept.
	unreadable = not saved.is_empty()
	if saved.get("next") is float and saved.get("paused") is bool and saved.get("tasks") is Array and saved.get("events") is Array:
		var valid := true
		var known := {}
		for entry: Variant in saved.tasks:
			if not entry is Dictionary or not entry.get("id") is float or not entry.get("title") is String or not entry.get("recipe") in RECIPES or not _saved_owner(entry.get("crew"),entry.get("recipe")) or not entry.get("note") is String or not entry.get("after") is float or not entry.get("state") in ["queued","running","done","failed","cancelled"] or not entry.get("result") is Dictionary:
				valid = false
				break
			# One task, one number: with two of the same, an approval for one could run the other.
			if not _number(entry.id) or known.has(entry.id) or entry.id < 1 or entry.id >= saved.next or not _number(entry.after):
				valid = false
				break
			if entry.has("handed") and not _handed(entry.handed):
				valid = false
				break
			known[entry.id] = true
		if not _number(saved.next): valid = false
		for entry: Variant in saved.events:
			if not entry is Dictionary or not entry.get("action") is String or not entry.get("id") is float or not entry.get("time") is String:
				valid = false
				break
		if valid and saved.tasks.size() <= TASK_LIMIT and saved.events.size() <= 160:
			board = saved.duplicate(true)
			unreadable = false
			var interrupted := []
			for entry: Dictionary in board.tasks:
				if entry.state == "running": interrupted.append(int(entry.id))
			if recover_on_open:
				for id: int in interrupted:
					finish_model(id, {"error":"Interrupted by app close. No automatic retry."})

static func _number(value: float) -> bool:
	return value >= 0 and value <= 1000000 and value == floorf(value)

# Keep historical or orphaned fixture rows visible even if a roster entry
# cannot be resolved. Only a currently permitted identity may preview or run.
func _saved_owner(id: Variant, recipe: Variant) -> bool:
	if id is String and id in CREW: return recipe != "local_model"
	if recipe not in ["fixture","local_model"] or not id is String or id.length() != 37 or not id.begins_with("crew-"):
		return false
	for index in range(5,37):
		if not "0123456789abcdef".contains(id[index]): return false
	return true

# Who had a task before its owner, first to last.
const HANDED_LIMIT := 16
func _handed(owners: Variant) -> bool:
	if not owners is Array or owners.is_empty() or owners.size() > HANDED_LIMIT: return false
	return owners.all(func(owner: Variant) -> bool: return _saved_owner(owner,"fixture"))

func eligible(crew: String, recipe: String) -> bool:
	if crew in CREW: return recipe != "local_model"
	var rules: Dictionary = policy.rules(crew)
	return (recipe == "fixture" and rules.get("offline_fixture",false)) or (recipe == "local_model" and rules.get("local_model",false))

func tasks() -> Array:
	return board.tasks.duplicate(true)

func task(id: int) -> Dictionary:
	for item: Dictionary in board.tasks:
		if int(item.id) == id: return item.duplicate(true)
	return {}

func add(title: String, recipe: String, crew: String, note: String = "", after: int = 0,
		memory_ref: Dictionary = {}) -> Dictionary:
	var prepared := _prepare_add(title,recipe,crew,note,after,memory_ref)
	return prepared if prepared.has("error") else _store(prepared.next,prepared.id,"queued")

func _prepare_add(title: String, recipe: String, crew: String, note: String, after: int,
		memory_ref: Dictionary) -> Dictionary:
	title = title.strip_edges()
	if board.tasks.size() >= TASK_LIMIT:
		return {"error":"The board is full: %d tasks. Clear finished tasks off it first." % TASK_LIMIT}
	if title.is_empty() or title.length() > 80 or not RECIPES.has(recipe) or not eligible(crew,recipe):
		return {"error":"Use a title, a listed recipe and a crew member."}
	if recipe == "local_model" and not note.is_empty(): return {"error":"Local model tasks accept no Archive attachment."}
	if recipe in ["note","model"] and (not profile.state.notes.get(note) is String or note.is_empty()):
		return {"error":"Select an existing Archive note."}
	if after < 0 or (after != 0 and task(after).is_empty()):
		return {"error":"Select an existing predecessor or no dependency."}
	var reference := {}
	if not memory_ref.is_empty():
		if recipe != "model" or memory_ref.get("kind") is not String or memory_ref.get("proof") is not String:
			return {"error":"Invalid crew memory reference."}
		var allowed: Dictionary = memory.verify_reference(crew,note,memory_ref.kind,memory_ref.proof)
		if allowed.has("error"): return allowed
		reference = {"kind":memory_ref.kind,"proof":memory_ref.proof}
	var next: Dictionary = board.duplicate(true)
	var id := int(next.next)
	next.next = id + 1
	next.tasks.append({"id":id,"title":title,"recipe":recipe,"crew":crew,
		"note":note if recipe in ["note","model"] else "", "after":after,"state":"queued","result":{},"memory_ref":reference})
	return {"next":next,"id":id}

func preview(id: int) -> Dictionary:
	var job := task(id)
	if job.is_empty() or job.state != "queued": return {"error":"Only a queued task can run."}
	if board.paused: return {"error":"Dispatch is paused."}
	if not eligible(job.crew,job.recipe):
		return {"error":"This crew member cannot run this recipe. Check Crew Permissions."}
	if int(job.after) != 0 and task(int(job.after)).get("state") != "done":
		return {"error":"Waiting for task #%d to complete." % int(job.after)}
	var provenance: Variant = job.get("memory_ref",{})
	if provenance is not Dictionary:
		return {"error":"Invalid memory provenance."}
	if not provenance.is_empty():
		if job.recipe != "model" or provenance.get("kind") is not String or provenance.get("proof") is not String:
			return {"error":"Invalid memory provenance."}
		var current: Dictionary = memory.verify_reference(job.crew,job.note,provenance.kind,provenance.proof)
		if current.has("error"): return current
	var input: Variant = profile.state.notes.get(job.note) if job.recipe in ["note","model"] else ("" if job.recipe == "local_model" else Demo.approval())
	if not input is String:
		return {"error":"The selected Archive note is no longer available."}
	var fingerprint_parts := [int(job.id), job.title, job.recipe, job.crew, job.note, int(job.after), input]
	if not provenance.is_empty(): fingerprint_parts.append(provenance.proof)
	var fingerprint := JSON.stringify(fingerprint_parts).sha256_text()
	return {"title":job.title,"recipe":job.recipe,"crew":job.crew,"note":job.note,"input":input,"fingerprint":fingerprint}

func run(id: int, approved: String) -> Dictionary:
	if profile.state.worker_handoff.get("id",0) == id:
		return {"error":"Revoke the saved worker approval before running in the desktop."}
	var ready := preview(id)
	if ready.has("error"): return ready
	if approved.is_empty() or approved != ready.fingerprint:
		return {"error":"Approval does not match the current inputs. Preview this task again."}
	if ready.recipe in MODEL_RECIPES: return {"error":"Use the provider approval screen for a model task."}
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

func start_model(id: int, approval: String) -> Dictionary:
	var ready := preview(id)
	if ready.has("error"): return ready
	if ready.recipe not in MODEL_RECIPES or approval.is_empty() or approval != ready.fingerprint:
		return {"error":"Task or exact input has changed. Preview again."}
	var next: Dictionary = board.duplicate(true)
	for item: Dictionary in next.tasks:
		if int(item.id) == id:
			item.state = "running"
			break
	return _store(next, id, "model dispatch started")

func finish_model(id: int, result: Dictionary) -> Dictionary:
	var job := task(id)
	if job.get("state") != "running": return {"error":"No matching running task."}
	var next: Dictionary = board.duplicate(true)
	var outcome := "done"
	if result.has("error"):
		outcome = "cancelled" if result.get("cancelled",false) else "failed"
	for item: Dictionary in next.tasks:
		if int(item.id) == id:
			item.state = outcome
			item.result = result.duplicate(true)
			break
	return _store(next, id, outcome)

func cancel(id: int) -> Dictionary:
	if task(id).get("state") != "queued": return {"error":"Only queued tasks can be cancelled."}
	var next: Dictionary = board.duplicate(true)
	for item: Dictionary in next.tasks:
		if int(item.id) == id:
			item.state = "cancelled"
			break
	return _store(next, id, "cancelled")

# Internal step of hand_down.gd, which decides who may pass what to whom. The new owner is part of
# what an approval covers, so none given before still fits.
func hand_over(id: int, from: String, to: String) -> Dictionary:
	var job := task(id)
	if job.get("state") != "queued" or job.crew != from or to == from: return {"error":"Only a queued task can be handed down."}
	var next: Dictionary = board.duplicate(true)
	for item: Dictionary in next.tasks:
		if int(item.id) == id:
			item.crew = to
			item.handed = (item.get("handed",[]) + [from]).slice(-HANDED_LIMIT)
			break
	return _store(next,id,"handed down")

# Internal step of board_clearing.gd, which has saved a copy of these tasks before. The department
# ledger, if given, is saved together with the board. A number is never used again.
func clear(ids: Array, department: Dictionary) -> Dictionary:
	for job: Dictionary in board.tasks:
		if (int(job.id) in ids and job.state not in FINISHED) or (int(job.after) in ids and job.state not in FINISHED):
			return {"error":"Only finished tasks that no other waits for can be cleared."}
	var next: Dictionary = board.duplicate(true)
	next.tasks = next.tasks.filter(func(job: Dictionary) -> bool: return int(job.id) not in ids)
	return _store(next,0,"1 finished task cleared" if ids.size() == 1 else "%d finished tasks cleared" % ids.size(),department)

func pause(paused: bool) -> Dictionary:
	if board.paused == paused: return {"ok":true}
	var next: Dictionary = board.duplicate(true)
	next.paused = paused
	return _store(next, 0, "dispatch paused" if paused else "dispatch resumed")

# Internal transaction for the fixed department workflow. Both ledgers become visible together.
func queue_department_followup(title: String, crew: String, after: int, department: Dictionary, source_key: String) -> Dictionary:
	if board.paused: return {"error":"Dispatch is paused."}
	if str(after) != source_key or not department.get("handoffs") is Dictionary or not department.handoffs.get(source_key) is Dictionary or not department.get("links") is Array:
		return {"error":"The follow-up must reference an existing department handoff."}
	var prepared := _prepare_add(title,"fixture",crew,"",after,{})
	if prepared.has("error"): return prepared
	var updated := department.duplicate(true)
	updated.handoffs[source_key].followup = prepared.id
	updated.links.append(prepared.id)
	return _store(prepared.next,prepared.id,"queued",updated)

# Prepare a copy so HR can close the queue, permissions and employment in one save.
func without_queued_work(crew: String) -> Dictionary:
	var next := board.duplicate(true)
	for job: Dictionary in next.tasks:
		if job.crew == crew and job.state == "queued":
			job.state = "cancelled"
			_record(next,int(job.id),"cancelled")
	return next

func _record(next: Dictionary, id: int, action: String) -> void:
	next.events.append({"id":id,"action":action,"time":Time.get_datetime_string_from_system()})
	if next.events.size() > 160:
		next.events.pop_front()

func _store(next: Dictionary, id: int, action: String, department: Dictionary = {}) -> Dictionary:
	if unreadable: return {"error":UNREADABLE}
	_record(next,id,action)
	var error: Error = profile.set_value("workbench", "", next) if department.is_empty() else profile.set_values({
		"workbench":next,"afterhours":department})
	if error != OK:
		return {"error":"Could not save the task board: " + error_string(error)}
	board = next
	return {"ok":true,"id":id}
