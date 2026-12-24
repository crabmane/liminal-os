extends RefCounted

const INFO := {
	"ollama":{"label":"Ollama · local", "url":"http://127.0.0.1:11434/api/chat","key":""},
	"claude":{"label":"Claude · Anthropic API", "url":"https://api.anthropic.com/v1/messages","key":"ANTHROPIC_API_KEY"},
	"openai":{"label":"GPT · OpenAI API", "url":"https://api.openai.com/v1/chat/completions","key":"OPENAI_API_KEY"},
	"lmstudio":{"label":"LM Studio · local","url":"http://127.0.0.1:1234/v1/chat/completions","key":"LM_API_TOKEN"},
	"magnitude":{"label":"Magnitude · local","url":"http://127.0.0.1:10100/inference/v1/chat/completions","key":"MAGNITUDE_API_KEY"},
}

## Whether the provider is a server on this computer.
static func here(provider: String) -> bool:
	return str(INFO[provider].url).begins_with("http://127.0.0.1:")

## What is said when no connection could be made, so that nothing of the request left this app.
static func silent(provider: String) -> String:
	return "Nothing answered at %s, so nothing was sent. %s, then ask again." % [INFO[provider].label,"Start it" if here(provider) else "Check the connection"]

static func body(provider: String, model: String, system: String, user: String) -> Dictionary:
	var messages := [{"role":"system","content":system},{"role":"user","content":user}]
	match provider:
		"ollama":
			return {"model":model,"messages":messages,"stream":false,"think":false,
				"options":{"num_ctx":8192,"num_predict":512}}
		"claude":
			return {"model":model,"messages":[messages[1]],"system":system,"max_tokens":512,"stream":false}
		"lmstudio", "magnitude":
			return {"model":model,"messages":messages,"max_tokens":512,"stream":false}
		"openai":
			return {"model":model,"messages":messages,"max_completion_tokens":512,"stream":false,"store":false}
	return {}

static func headers(provider: String, key: String) -> PackedStringArray:
	var base := PackedStringArray(["Content-Type: application/json", "Accept: application/json"])
	if provider == "ollama" or (provider in ["lmstudio","magnitude"] and key.is_empty()):
		return base
	if key.is_empty() or key.length() > 2048:
		return []
	for unicode: int in range(key.length()):
		var codepoint := key.unicode_at(unicode)
		if codepoint <= 32 or codepoint >= 127: return []
	if provider == "claude":
		base.append("x-api-key: " + key)
		base.append("anthropic-version: 2023-06-01")
	elif provider in ["openai","lmstudio","magnitude"]:
		base.append("Authorization: Bearer " + key)
	else:
		return []
	return base

static func text(provider: String, value: Variant) -> String:
	if not value is Dictionary: return ""
	match provider:
		"ollama":
			if not value.get("done") is bool or not value.done: return ""
			return _message(value.get("message"))
		"claude":
			if not value.get("content") is Array or value.get("stop_reason") not in ["end_turn","max_tokens","stop_sequence"]: return ""
			var output := PackedStringArray()
			for part: Variant in value.content:
				if not part is Dictionary: return ""
				if _is(part.get("type"),"text") and part.get("text") is String: output.append(part.text)
				elif not _is(part.get("type"),"thinking") and not _is(part.get("type"),"redacted_thinking"): return ""
			return "\n".join(output)
		"openai", "lmstudio", "magnitude":
			if not value.get("choices") is Array or value.choices.size() != 1 or not value.choices[0] is Dictionary: return ""
			var choice: Dictionary = value.choices[0]
			if choice.get("finish_reason") not in ["stop","length"]: return ""
			return _message(choice.get("message"))
	return ""

## True when the provider says it stopped at the length limit rather than at the end of the reply.
static func cut_short(provider: String, value: Variant) -> bool:
	if not value is Dictionary: return false
	match provider:
		"ollama": return _is(value.get("done_reason"),"length")
		"claude": return _is(value.get("stop_reason"),"max_tokens")
		"openai", "lmstudio", "magnitude":
			return value.get("choices") is Array and value.choices.size() == 1 and value.choices[0] is Dictionary and _is(value.choices[0].get("finish_reason"),"length")
	return false

static func _is(value: Variant, word: String) -> bool:
	return value is String and value == word

static func _message(message: Variant) -> String:
	if not message is Dictionary or not _is(message.get("role"),"assistant") or not message.get("content") is String:
		return ""
	if (message.has("tool_calls") and message.tool_calls not in [null,[]]) or message.get("function_call") != null:
		return ""
	return message.content

static func usage(provider: String, payload: Variant) -> Dictionary:
	if not payload is Dictionary: return {}
	var usage_row: Variant = payload if provider == "ollama" else payload.get("usage")
	if not usage_row is Dictionary: return {}
	var input_key: String = {"ollama":"prompt_eval_count","claude":"input_tokens","openai":"prompt_tokens","lmstudio":"prompt_tokens","magnitude":"prompt_tokens"}.get(provider,"")
	var output_key: String = {"ollama":"eval_count","claude":"output_tokens","openai":"completion_tokens","lmstudio":"completion_tokens","magnitude":"completion_tokens"}.get(provider,"")
	if input_key.is_empty(): return {}
	var input := _reported_count(usage_row.get(input_key))
	var output := _reported_count(usage_row.get(output_key))
	if input < 0 or output < 0: return {}
	if provider == "claude":
		for key: String in ["cache_creation_input_tokens","cache_read_input_tokens"]:
			if usage_row.has(key):
				var cache := _reported_count(usage_row[key])
				if cache < 0: return {}
				input += cache
	return {"input":input,"output":output}

static func _reported_count(value: Variant) -> int:
	if value is not float and value is not int: return -1
	if not is_finite(float(value)) or value < 0 or value > 1000000 or float(int(value)) != float(value): return -1
	return int(value)
