extends RefCounted
## A lead passing a queued task to somebody who reports to them. The person using the app reviews
## and confirms each one; nothing is passed on by itself, and nothing runs because of it.

const RECIPES := ["fixture","local_model"]
var _workbench: RefCounted
var _afterhours: RefCounted

func _init(workbench: RefCounted, afterhours: RefCounted) -> void:
	_workbench = workbench
	_afterhours = afterhours

## Whether somebody on staff reports to this crew member directly, or might while the saved teams
## cannot be read; the review then says so.
func has_team(crew: String) -> bool:
	var roster: RefCounted = _workbench.policy.roster
	var leads: Dictionary = roster.bosses()
	return crew in leads.values() or (roster.teams_unreadable() and leads.has(crew))

## Who can take a task, why the others cannot, and the proof that a confirmation must bring back.
func review(id: int) -> Dictionary:
	var job: Dictionary = _workbench.task(id)
	if job.get("state") != "queued": return {"error":"Only a queued task can be handed down."}
	if not job.recipe in RECIPES: return {"error":"A sub-agent reads no Archive note, so this task stays with its owner."}
	if _workbench.profile.state.worker_handoff.get("id",0) == id: return {"error":"Revoke the saved worker approval before handing this task down."}
	var roster: RefCounted = _workbench.policy.roster
	if roster.unreadable() or _workbench.policy.unreadable(): return {"error":"The saved staff files or permissions could not be read, so nothing was handed down."}
	if roster.teams_unreadable(): return {"error":"The saved teams could not be read, so nothing was handed down."}
	if _afterhours.unreadable(): return {"error":"The department ledger could not be read, so nothing was handed down."}
	var home: String = _afterhours.assignment(job.crew)
	var linked: bool = _afterhours.tasks(home).any(func(row: Dictionary) -> bool: return row.id == id)
	var leads: Dictionary = roster.bosses()
	var team := []
	var seen := []
	for member: Dictionary in roster.staff():
		if leads.get(member.id) != job.crew: continue
		var reason := ""
		if not _workbench.eligible(member.id,job.recipe): reason = "is not allowed this kind of task in Crew Permissions"
		elif linked and _afterhours.assignment(member.id) != home: reason = "does not work in the department this task is linked to"
		team.append({"id":member.id,"reason":reason})
		seen.append([member.id,member.revision,reason])
	if team.is_empty(): return {"error":"Nobody on staff reports to this task's owner."}
	return {"id":id,"title":job.title,"recipe":job.recipe,"from":job.crew,"team":team,
		"proof":JSON.stringify(["hand-down-v1",id,job.title,job.recipe,job.crew,int(job.after),linked,home,seen]).sha256_text()}

func confirm(id: int, to: String, proof: String) -> Dictionary:
	var current := review(id)
	if current.has("error"): return current
	if proof.is_empty() or proof != current.proof: return {"error":"The task or the team changed. Review it again."}
	for member: Dictionary in current.team:
		if member.id == to and member.reason.is_empty(): return _workbench.hand_over(id,current.from,to)
	return {"error":"Choose somebody on the team who can take this task."}
