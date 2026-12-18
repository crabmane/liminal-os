extends SceneTree

const Chat = preload("res://src/crew_chat.gd")
const ModelProviders = preload("res://src/providers.gd")

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var core := root.get_node("LiminalCore")
	var request := Chat.preview("June","local-fixture","Test the local adapter",true,"lmstudio")
	var ok: bool = request.get("url") == "http://127.0.0.1:1234/v1/chat/completions"
	ok = ok and Chat.preview("June","local-fixture","Test",false,"lmstudio").has("error")
	ok = ok and Chat.preview("June","local-fixture","Test",true,"lmstudio","No attachment allowed").has("error")
	ok = ok and core.crew_chat.preview_chat("June","local-fixture","Test",true,"lmstudio","",1).has("error")
	ok = ok and not core.permissions.rules("June").lmstudio
	ok = ok and core.send_chat("June","local-fixture",request.prompt,true,request.fingerprint,"lmstudio").has("error")
	ok = ok and ModelProviders.headers("lmstudio","").size() == 2
	ok = ok and ModelProviders.headers("lmstudio","bad\nheader").is_empty()
	ok = ok and ModelProviders.text("lmstudio",{"choices":[{"finish_reason":"tool_calls","message":{"role":"assistant","content":"not a usable reply"}}]}).is_empty()
	ok = ok and core.permissions.set_permission("June","lmstudio",true).get("ok",false)
	ok = ok and core.usage.set_limit("lmstudio",1).get("ok",false)
	ok = ok and core.send_chat("June","local-fixture","Edited text",true,request.fingerprint,"lmstudio").has("error")
	ok = ok and core.send_chat("June","local-fixture",request.prompt,true,request.fingerprint,"lmstudio").get("ok",false)
	if ok:
		for tick in range(200):
			if core.crew_chat.running.is_empty(): break
			await create_timer(0.03).timeout
		var history: Array = core.crew_chat.history("June")
		var row: Dictionary = core.usage.snapshot(Time.get_date_string_from_system(true)).providers.lmstudio
		ok = history.size() == 1 and history[0].get("answer") == "Local protocol receipt." and row.attempts == 1 and row.input == 8 and row.output == 3
		ok = ok and core.send_chat("June","local-fixture",request.prompt,true,request.fingerprint,"lmstudio").has("error")
	if ok: print("GODOT_LMSTUDIO_LOOPBACK_OK")
	else: printerr("LM Studio policy, transport or persistence failed.")
	quit(0 if ok else 1)
