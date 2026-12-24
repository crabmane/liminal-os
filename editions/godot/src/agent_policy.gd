extends RefCounted
## Local deny switches, independent of the world, model defaults, and transient consent.

const CustomCrew = preload("res://src/custom_crew.gd")
const AGENTS := CustomCrew.LEADS
const CONTROLS := ["ollama","claude","openai","lmstudio","archive_context","offline_fixture","local_model","local_worker","magnitude"]
const LOG_LIMIT := 48
const UNREADABLE := "The saved crew permissions use a format this build cannot read. Nothing was changed."
var profile: RefCounted

var roster: RefCounted

func _init(p: RefCounted) -> void:
	profile = p
	roster = CustomCrew.new(p)

func is_custom(agent: String) -> bool:
	return agent not in AGENTS and roster.has(agent)

## True when the profile holds permissions in another layout. An empty section is a new profile.
## Such a record is never saved over, and every switch reads as off until it can be read.
func unreadable() -> bool:
	var saved: Dictionary = profile.state.agent_policy
	return not saved.is_empty() and (not saved.get("rules") is Dictionary or (saved.has("audit") and not saved.audit is Array))

func rules(agent: String) -> Dictionary:
	var custom := is_custom(agent)
	if agent not in AGENTS and not custom: return {}
	var closed: bool = unreadable() or (custom and not roster.on_staff(agent))
	var raw: Variant = profile.state.agent_policy.get("rules")
	var user: Variant = raw.get(agent,{}) if raw is Dictionary else {}
	var result := {}
	for key: String in CONTROLS:
		# Existing provider eligibility is unchanged; eligibility never grants consent.
		# If explicitly present, only a Boolean true opens the gate.
		result[key] = not user.has(key) or (user[key] is bool and user[key]) if user is Dictionary else false
		if key in ["lmstudio","magnitude"]: result[key] = user is Dictionary and user.get(key) is bool and user[key]
		if custom:
			result[key] = key in ["ollama","offline_fixture","local_model","local_worker"] and user is Dictionary and user.get(key) is bool and user[key]
		# Deny switches that cannot be read must not read as allowed.
		if closed: result[key] = false
	return result

func worker_epoch(agent: String) -> String:
	if not is_custom(agent) or not roster.on_staff(agent): return ""
	var stored: Variant = profile.state.agent_policy.get("rules")
	var row: Variant = stored.get(agent,{}) if stored is Dictionary else {}
	var epoch: Variant = row.get("worker_epoch") if row is Dictionary else null
	if not epoch is String or epoch.length() != 32: return ""
	return epoch

func check(agent: String, provider: String, uses_archive: bool) -> Dictionary:
	if (agent not in AGENTS and not is_custom(agent)) or provider not in ["ollama","claude","openai","lmstudio","magnitude"]:
		return {"error":"Unknown agent or model provider."}
	var row := rules(agent)
	if not row[provider]:
		return {"error":"Provider disabled for this agent in Crew Permissions."}
	if provider == "lmstudio" and uses_archive:
		return {"error":"LM Studio accepts desktop chat text only; Archive attachments are not sent."}
	if provider == "magnitude" and uses_archive:
		return {"error":"Magnitude accepts desktop chat text only; Archive attachments are not sent."}
	if uses_archive and not row.archive_context:
		return {"error":"Archive attachments disabled for this agent in Crew Permissions."}
	return {"ok":true}

func set_permission(agent: String, key: String, allow: bool) -> Dictionary:
	if key not in CONTROLS or (agent not in AGENTS and (not roster.on_staff(agent) or key not in ["ollama","offline_fixture","local_model","local_worker"])):
		return {"error":"Unknown agent or permission."}
	if unreadable(): return {"error":UNREADABLE}
	var old: Dictionary = profile.state.agent_policy
	var next := {"rules":old.rules.duplicate(true) if old.get("rules") is Dictionary else {},
		"audit":old.audit.duplicate(true) if old.get("audit") is Array else []}
	var user := rules(agent)
	if user[key] == allow: return {"ok":true}
	user[key] = allow
	if is_custom(agent):
		var epoch := worker_epoch(agent)
		if key in ["local_model","local_worker"]:
			epoch = Crypto.new().generate_random_bytes(16).hex_encode()
			if epoch.length() != 32: return {"error":"Could not update the local worker approval generation."}
		if not epoch.is_empty(): user.worker_epoch = epoch
	next.rules[agent] = user
	_log(next.audit,agent,key,allow)
	var err: Error
	if _invalidates_built_in_ticket(agent,key):
		# Save the permission change and approval removal together. This
		# also invalidates old staged tickets when re-enabling a permission.
		err = profile.set_values({"agent_policy":next,"worker_handoff":{}})
	else:
		err = profile.set_value("agent_policy","",next)
	if err != OK: return {"error":"Could not save agent permissions: " + error_string(err)}
	return {"ok":true}

## The saved record without one sub-agent's switches, for the core to save together with their staff
## file. Every switch that was on gets its line in the change log, as when it is turned off by hand.
func without(agent: String) -> Dictionary:
	var next: Dictionary = profile.state.agent_policy.duplicate(true)
	if not next.get("rules") is Dictionary: return next
	var open := rules(agent)
	next.rules.erase(agent)
	var lines: Array = next.audit if next.get("audit") is Array else []
	for key: String in CONTROLS:
		if open.get(key,false): _log(lines,agent,key,false)
	if not lines.is_empty(): next.audit = lines
	return next

func _log(lines: Array, agent: String, key: String, allow: bool) -> void:
	lines.append({"agent":agent,"permission":key,"enabled":allow,"utc":Time.get_datetime_string_from_system(true)})
	while lines.size() > LOG_LIMIT: lines.pop_front()

func _invalidates_built_in_ticket(agent: String, key: String) -> bool:
	if agent not in AGENTS: return false
	var ticket: Dictionary = profile.state.worker_handoff
	if ticket.get("version") not in [1,2,4]: return false
	if key != "archive_context" and key != ticket.get("provider"): return false
	var tasks: Variant = profile.state.workbench.get("tasks")
	if not tasks is Array: return false
	for row: Variant in tasks:
		if row is Dictionary and row.get("id") == ticket.get("id"):
			return row.get("crew") == agent and row.get("recipe") == "model"
	return false

func audit() -> Array:
	var old: Variant = profile.state.agent_policy.get("audit",[])
	var safe := []
	if old is Array:
		for event: Variant in old.slice(-LOG_LIMIT):
			if event is Dictionary and event.get("agent") is String and (event.agent in AGENTS or is_custom(event.agent)) and event.get("permission") in CONTROLS and (
					event.get("enabled") is bool) and event.get("utc") is String and event.utc.length() <= 32:
				safe.append(event.duplicate(true))
	return safe
