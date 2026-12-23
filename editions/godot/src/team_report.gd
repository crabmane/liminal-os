extends RefCounted
## What each lead's team has on the task board, counted from the records of this profile.
## A read-only projection: nothing is estimated, nothing is sent, and a file is written only when
## the person using the app has reviewed its exact text.

const Exact = preload("res://src/exact_text.gd")
const LocalReport = preload("res://src/local_report.gd")
const Workbench = preload("res://src/workbench.gd")
const STATES := ["queued","running","done","failed","cancelled"]
const COVERAGE := "A task counts for whoever has it now. A team inside another team is counted in both, so add up only the teams of June, Kit and Moss and the last row. Chats are not tasks and are not here, nor are tasks that were cleared off the board."

var _profile: RefCounted
var _workbench: RefCounted
var _afterhours: RefCounted

func _init(profile: RefCounted, workbench: RefCounted, afterhours: RefCounted) -> void:
	_profile = profile
	_workbench = workbench
	_afterhours = afterhours

## Names as they are saved, with the last eight characters of an ID as the app shows it. No task
## title, note, prompt, answer or model.
func report() -> Dictionary:
	var roster: RefCounted = _workbench.policy.roster
	if not _profile.load_error.is_empty(): return _failure(_profile.load_error)
	if _workbench.unreadable: return _failure(Workbench.UNREADABLE)
	if roster.unreadable(): return _failure("The stored crew roster could not be read, so no report can be made from it.")
	if roster.teams_unreadable(): return _failure("The saved teams could not be read, so no report can be made from them.")
	var leads: Dictionary = roster.bosses()
	var names := {}
	for member: Dictionary in roster.members(): names[member.id] = "%s · %s" % [member.name,member.id.right(8)]
	var teams := []
	var heads: Array = roster.LEADS + leads.keys().filter(func(id: String) -> bool: return id in leads.values())
	var counted := {}
	for head: String in heads:
		var everyone: Array = [head] + (leads.keys().filter(func(id: String) -> bool: return _top(leads,id) == head) if head in roster.LEADS else roster.below(head))
		var members := []
		for id: String in leads:
			if leads[id] == head: members.append({"name":names[id],"work":_figures([id])})
		teams.append({"lead":names.get(head,head),"reports_to":names.get(leads[head],leads[head]) if leads.has(head) else "",
			"lead_work":_figures([head]),"members":members,"people":everyone.size(),"whole_team":_figures(everyone)})
		for id: String in everyone: counted[id] = true
	var others := {}
	for job: Dictionary in _workbench.tasks():
		for owner: String in [job.crew] + job.get("handed",[]):
			if not counted.has(owner): others[owner] = true
	return {"version":1,"scope":"whole local task board","teams":teams,
		"in_no_team":_figures(others.keys()),"coverage":COVERAGE,
		"expenses":"unavailable: this app sees token counts, not prices or bills"}

## Save only the report the person just reviewed.
func save(reviewed: String) -> Dictionary:
	var current := report()
	if current.has("error"): return current
	if Exact.json(current,"  ") != reviewed: return _failure("The records changed. Review a fresh report.")
	return LocalReport.save(_profile,"teams-report-","teams-report.json",reviewed)

func _top(leads: Dictionary, id: String) -> String:
	while leads.has(id): id = leads[id]
	return id

func _figures(crew: Array) -> Dictionary:
	var tasks := {}
	for state: String in STATES: tasks[state] = 0
	var jobs: Array[Dictionary] = []
	var passed := 0
	for job: Dictionary in _workbench.tasks():
		if job.crew in crew:
			tasks[job.state] += 1
			jobs.append(job)
		elif job.get("handed",[]).any(func(owner: String) -> bool: return owner in crew): passed += 1
	return {"tasks":tasks,"handed_to_others":passed,"completed_model_tasks":_afterhours.measured(jobs)}

func _failure(message: String) -> Dictionary:
	return {"ok":false, "error":message}
