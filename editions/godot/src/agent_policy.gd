extends RefCounted
## Local deny switches, independent of the world, model defaults, and transient consent.

const AGENTS := ["June","Kit","Moss"]
const CONTROLS := ["ollama","claude","openai","archive_context"]
const LOG_LIMIT := 48
var profile: RefCounted

func _init(p: RefCounted) -> void: profile = p

func rules(agent: String) -> Dictionary:
	if agent not in AGENTS: return {}
	var raw: Variant = profile.state.agent_policy.get("rules")
	var user: Variant = raw.get(agent,{}) if raw is Dictionary else {}
	var result := {}
	for key: String in CONTROLS:
		# Existing provider eligibility is unchanged; eligibility never grants consent.
		# If explicitly present, only a Boolean true opens the gate.
		result[key] = not user.has(key) or (user[key] is bool and user[key]) if user is Dictionary else false
	return result

func check(agent: String, provider: String, uses_archive: bool) -> Dictionary:
	if agent not in AGENTS or provider not in ["ollama","claude","openai"]:
		return {"error":"Unknown agent or model provider."}
	var row := rules(agent)
	if not row[provider]:
		return {"error":"Provider disabled for this agent in Crew Permissions."}
	if uses_archive and not row.archive_context:
		return {"error":"Archive attachments disabled for this agent in Crew Permissions."}
	return {"ok":true}

func set_permission(agent: String, key: String, allow: bool) -> Dictionary:
	if agent not in AGENTS or key not in CONTROLS:
		return {"error":"Unknown agent or permission."}
	var old: Dictionary = profile.state.agent_policy
	var next := {"rules":old.rules.duplicate(true) if old.get("rules") is Dictionary else {},
		"audit":old.audit.duplicate(true) if old.get("audit") is Array else []}
	var user := rules(agent)
	if user[key] == allow: return {"ok":true}
	user[key] = allow
	next.rules[agent] = user
	next.audit.append({"agent":agent,"permission":key,"enabled":allow,"utc":Time.get_datetime_string_from_system(true)})
	while next.audit.size() > LOG_LIMIT:
		next.audit.pop_front()
	var err: Error = profile.set_value("agent_policy","",next)
	if err != OK: return {"error":"Could not save agent permissions: " + error_string(err)}
	return {"ok":true}

func audit() -> Array:
	var old: Variant = profile.state.agent_policy.get("audit",[])
	var safe := []
	if old is Array:
		for event: Variant in old.slice(-LOG_LIMIT):
			if event is Dictionary and event.get("agent") in AGENTS and event.get("permission") in CONTROLS and (
					event.get("enabled") is bool) and event.get("utc") is String and event.utc.length() <= 32:
				safe.append(event.duplicate(true))
	return safe
