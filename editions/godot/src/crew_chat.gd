extends Node

signal changed
const ENDPOINT := "http://127.0.0.1:11434/api/chat"
const ROLES := {
	"June": "Archivist. Organize the supplied text and distinguish evidence from assumptions.",
	"Kit": "Engineer. Explain practical approaches and call out limitations or tests.",
	"Moss": "Sentinel and reviewer. Review the supplied text for mistakes, missing evidence, and risks.",
}
const MODELS := "^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,79}$"
const LIMIT := 5
var profile: RefCounted
var running := ""
var last := {}
var _http: HTTPRequest
var _epoch := 0

static func preview(agent: String, model: String, prompt: String, offline: bool) -> Dictionary:
	if not offline:
		return {"error":"Confirm that you disabled cloud features in your local Ollama daemon."}
	if not ROLES.has(agent):
		return {"error":"Choose a crew member from this roster."}
	var pattern := RegEx.new()
	pattern.compile(MODELS)
	model = model.strip_edges()
	if pattern.search(model) == null or model.to_lower().contains("cloud") or ".." in model or "://" in model:
		return {"error":"Enter the name of an installed local model, not a URL or cloud model."}
	prompt = prompt.strip_edges()
	if prompt.is_empty() or prompt.length() > 2400:
		return {"error":"Enter a message of 1–2,400 characters."}
	var system := "You are %s, %s Reply using only the current message. You are advisory: no tools, files, commands, network, or other agents are available. Say when information is missing." % [agent, ROLES[agent]]
	var body := JSON.stringify({"model":model, "stream":false, "think":false, "options":{"num_ctx":4096,"num_predict":512},
		"messages":[{"role":"system","content":system},{"role":"user","content":prompt}]})
	return {"body":body, "system":system, "prompt":prompt, "model":model,
		"fingerprint":(ENDPOINT + "\n" + body).sha256_text()}

func send(agent: String, model: String, prompt: String, offline: bool, expected: String) -> Dictionary:
	if _http != null:
		return {"error":"One crew request is already in progress."}
	var outgoing := preview(agent, model, prompt, offline)
	if outgoing.has("error"): return outgoing
	if expected.is_empty() or expected != outgoing.fingerprint:
		return {"error":"The approved preview has changed. Preview it again."}
	var http := HTTPRequest.new()
	http.max_redirects = 0
	http.timeout = 120.0
	http.body_size_limit = 65536
	http.accept_gzip = false
	add_child(http)
	_epoch += 1
	var ticket := _epoch
	http.request_completed.connect(_complete.bind(ticket, agent, outgoing), CONNECT_ONE_SHOT)
	var err := http.request(ENDPOINT, ["Content-Type: application/json", "Accept: application/json"],
		HTTPClient.METHOD_POST, outgoing.body)
	if err != OK:
		http.queue_free()
		return {"error":"Could not start a local request: " + error_string(err)}
	_http = http
	running = agent
	last[agent] = "Waiting for the local model."
	changed.emit()
	return {"ok":true}

func cancel() -> void:
	if _http == null: return
	_epoch += 1
	last[running] = "Cancelled. Ollama may take time to stop its computation."
	_http.cancel_request()
	_http.queue_free()
	_http = null
	running = ""
	changed.emit()

func history(agent: String) -> Array:
	var result: Array = []
	var saved: Variant = profile.state.crew_chat.get(agent, [])
	if saved is Array:
		for entry: Variant in saved.slice(-LIMIT):
			if entry is Dictionary and entry.get("prompt") is String and entry.get("answer") is String and entry.get("model") is String and entry.get("at") is String:
				result.append(entry.duplicate(true))
	return result

static func decode(result: int, code: int, payload: PackedByteArray) -> Dictionary:
	if result != HTTPRequest.RESULT_SUCCESS:
		return {"error":"Local request failed or timed out. Check that Ollama is running."}
	if code != 200:
		return {"error":"Ollama returned HTTP %d. Check the installed model name and your local settings." % code}
	if payload.size() > 65536:
		return {"error":"The local response exceeded the size limit."}
	var body: Variant = JSON.parse_string(payload.get_string_from_utf8())
	if not body is Dictionary or body.get("done") != true or not body.get("message") is Dictionary:
		return {"error":"The local response was not a finished chat reply."}
	var message: Dictionary = body.message
	var answer: Variant = message.get("content")
	if message.get("role") != "assistant" or not answer is String or answer.strip_edges().is_empty() or (message.has("tool_calls") and message.tool_calls != []):
		return {"error":"The local response did not contain a plain-text assistant reply."}
	return {"answer":answer.strip_edges().left(5000)}

func _complete(result: int, code: int, _headers: PackedStringArray, payload: PackedByteArray, ticket: int, agent: String, outgoing: Dictionary) -> void:
	if _http == null or _epoch != ticket:
		return
	_http.queue_free()
	_http = null
	running = ""
	var reply := decode(result, code, payload)
	if reply.has("error"):
		last[agent] = reply.error
	else:
		var stored := history(agent)
		stored.append({"prompt":outgoing.prompt,"model":outgoing.model,"answer":reply.answer,
			"at":Time.get_datetime_string_from_system()})
		if stored.size() > LIMIT: stored.pop_front()
		var saved: Error = profile.set_value("crew_chat", agent, stored)
		last[agent] = "Reply received and saved." if saved == OK else "Received but could not save:\n" + str(reply.answer)
	changed.emit()
