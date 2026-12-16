extends RefCounted

const INFO := {
	"ollama":{"label":"Ollama · local", "url":"http://127.0.0.1:11434/api/chat","key":""},
	"claude":{"label":"Claude · Anthropic API", "url":"https://api.anthropic.com/v1/messages","key":"ANTHROPIC_API_KEY"},
	"openai":{"label":"GPT · OpenAI API", "url":"https://api.openai.com/v1/chat/completions","key":"OPENAI_API_KEY"},
}

static func body(provider: String, model: String, system: String, user: String) -> Dictionary:
	var messages := [{"role":"system","content":system},{"role":"user","content":user}]
	match provider:
		"ollama":
			return {"model":model,"messages":messages,"stream":false,"think":false,
				"options":{"num_ctx":8192,"num_predict":512}}
		"claude":
			return {"model":model,"messages":[messages[1]],"system":system,"max_tokens":512,"stream":false}
		"openai":
			return {"model":model,"messages":messages,"max_completion_tokens":512,"stream":false,"store":false}
	return {}

static func headers(provider: String, key: String) -> PackedStringArray:
	var base := PackedStringArray(["Content-Type: application/json", "Accept: application/json"])
	if provider == "ollama":
		return base
	if key.is_empty() or key.length() > 2048:
		return []
	for unicode: int in range(key.length()):
		var codepoint := key.unicode_at(unicode)
		if codepoint <= 32 or codepoint >= 127: return []
	if provider == "claude":
		base.append("x-api-key: " + key)
		base.append("anthropic-version: 2023-06-01")
	elif provider == "openai":
		base.append("Authorization: Bearer " + key)
	else:
		return []
	return base

static func text(provider: String, value: Variant) -> String:
	if not value is Dictionary: return ""
	match provider:
		"ollama":
			if value.get("done") != true: return ""
			return _message(value.get("message"))
		"claude":
			if not value.get("content") is Array or value.get("stop_reason") not in ["end_turn","max_tokens","stop_sequence"]: return ""
			var output := PackedStringArray()
			for part: Variant in value.content:
				if not part is Dictionary: return ""
				if part.get("type") == "text" and part.get("text") is String: output.append(part.text)
				elif part.get("type") != "thinking" and part.get("type") != "redacted_thinking": return ""
			return "\n".join(output)
		"openai":
			if not value.get("choices") is Array or value.choices.size() != 1 or not value.choices[0] is Dictionary: return ""
			var choice: Dictionary = value.choices[0]
			if choice.get("finish_reason") not in ["stop","length"]: return ""
			return _message(choice.get("message"))
	return ""

static func _message(message: Variant) -> String:
	if not message is Dictionary or message.get("role") != "assistant" or not message.get("content") is String:
		return ""
	if (message.has("tool_calls") and message.tool_calls not in [null,[]]) or message.get("function_call") != null:
		return ""
	return message.content
