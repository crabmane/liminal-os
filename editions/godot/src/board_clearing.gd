extends RefCounted
## Takes finished tasks off the board, which holds sixty-four. The person using the app chooses
## them, a copy of each is written first, and nothing is cleared unless that copy was saved.

const Exact = preload("res://src/exact_text.gd")
const LocalReport = preload("res://src/local_report.gd")
const Workbench = preload("res://src/workbench.gd")
const Somnia = preload("res://src/somnia.gd")

var _profile: RefCounted
var _workbench: RefCounted
var _afterhours: RefCounted

func _init(profile: RefCounted, workbench: RefCounted, afterhours: RefCounted) -> void:
	_profile = profile
	_workbench = workbench
	_afterhours = afterhours

## Every finished task, why it has to stay if it does, what goes with it if it does not, and the
## proof that a confirmation must bring back.
func review() -> Dictionary:
	if not _profile.load_error.is_empty(): return _failure(_profile.load_error)
	if _workbench.unreadable: return _failure(Workbench.UNREADABLE)
	if _afterhours.unreadable(): return _failure("The department ledger could not be read, so nothing can be cleared.")
	var waiting := {}
	for job: Dictionary in _workbench.tasks():
		if job.state not in Workbench.FINISHED: waiting[int(job.after)] = int(job.id)
	var rows := []
	for job: Dictionary in _workbench.tasks():
		if job.state not in Workbench.FINISHED: continue
		var id := int(job.id)
		var ties: Dictionary = _afterhours.ties(id)
		var stays := ""
		if waiting.has(id): stays = "Task #%d waits for it." % waiting[id]
		elif ties.handoff == "pending": stays = "Its department handoff is not acknowledged yet."
		var notes := []
		if ties.linked: notes.append("Its department link goes too.")
		if ties.open: notes.append("No follow-up can be prepared for its department handoff afterwards.")
		if job.title in [Somnia.FOLLOWUP_TITLE,Somnia.MODEL_FOLLOWUP_TITLE] and not _workbench.task(int(job.after)).is_empty():
			notes.append("SOMNIA can offer another follow-up to task #%d afterwards, if that one stays." % int(job.after))
		rows.append({"id":id,"title":job.title,"crew":job.crew,"state":job.state,"stays":stays,"notes":notes})
	return {"ok":true,"tasks":rows,
		"proof":JSON.stringify(["clear-v1",_workbench.tasks(),_profile.state.afterhours]).sha256_text()}

func confirm(ids: Array, proof: String) -> Dictionary:
	if _profile.read_only: return _failure("This instance is read-only.")
	var current := review()
	if current.has("error"): return current
	if proof.is_empty() or proof != current.proof: return _failure("The board changed. Review the finished tasks again.")
	var free: Array = current.tasks.filter(func(row: Dictionary) -> bool: return row.stays.is_empty()).map(func(row: Dictionary) -> int: return row.id)
	if ids.is_empty() or not ids.all(func(id: Variant) -> bool: return id in free): return _failure("Choose at least one of the listed tasks.")
	var saved := LocalReport.save(_profile,"cleared-tasks-","cleared-tasks.json",Exact.json(_copy(ids),"  "))
	if saved.has("error"): return _failure("The copy could not be saved, so nothing was cleared.")
	var ledger: Dictionary = _afterhours.without_links(ids)
	var cleared: Dictionary = _workbench.clear(ids,ledger)
	if cleared.has("error"):
		# A copy of tasks that are still on the board would say something untrue.
		DirAccess.remove_absolute(saved.path)
		DirAccess.remove_absolute(saved.path.get_base_dir())
		return _failure(cleared.error + " Nothing was cleared.")
	return {"ok":true,"path":saved.path}

## The tasks as they were saved, with their owner's name and what the activity log says of each.
func _copy(ids: Array) -> Dictionary:
	var names := {}
	for member: Dictionary in _workbench.policy.roster.members(): names[member.id] = member.name
	var rows := []
	for job: Dictionary in _workbench.tasks():
		if int(job.id) not in ids: continue
		var log: Array = _workbench.board.events.filter(func(event: Dictionary) -> bool: return int(event.id) == int(job.id))
		rows.append({"task":job,"owner":names.get(job.crew,job.crew),
			"activity":log.map(func(event: Dictionary) -> Dictionary: return {"action":event.action,"time":event.time})})
	return {"version":1,"scope":"finished tasks cleared off the local task board","tasks":rows}

func _failure(message: String) -> Dictionary:
	return {"ok":false, "error":message}
