extends SceneTree

const Chat = preload("res://src/crew_chat.gd")
const ModelProviders = preload("res://src/providers.gd")

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var core := root.get_node("LiminalCore")
	var request := Chat.preview("June","fixture:gguf:q4","Test the local adapter",true,"magnitude")
	var ok: bool = request.get("url") == "http://127.0.0.1:10100/inference/v1/chat/completions"
	ok = ok and Chat.preview("June","fixture:gguf:q4","Test",false,"magnitude").has("error")
	ok = ok and Chat.preview("June","fixture:gguf:q4","Test",true,"magnitude","No attachment allowed").has("error")
	ok = ok and core.crew_chat.preview_chat("June","fixture:gguf:q4","Test",true,"magnitude","",1).has("error")
	ok = ok and not core.permissions.rules("June").magnitude
	ok = ok and core.send_chat("June","fixture:gguf:q4",request.prompt,true,request.fingerprint,"magnitude").has("error")
	ok = ok and ModelProviders.headers("magnitude","").size() == 2
	ok = ok and ModelProviders.headers("magnitude","bad\nheader").is_empty()
	ok = ok and ModelProviders.text("magnitude",{"choices":[{"finish_reason":"tool_calls","message":{"role":"assistant","content":"not a usable reply"}}]}).is_empty()
	ok = ok and core.permissions.set_permission("June","magnitude",true).get("ok",false)
	ok = ok and core.usage.set_limit("magnitude",1).get("ok",false)
	ok = ok and core.send_chat("June","fixture:gguf:q4","Edited text",true,request.fingerprint,"magnitude").has("error")
	ok = ok and core.send_chat("June","fixture:gguf:q4",request.prompt,true,request.fingerprint,"magnitude").get("ok",false)
	if ok:
		for tick in range(200):
			if core.crew_chat.running.is_empty(): break
			await create_timer(0.03).timeout
		var history: Array = core.crew_chat.history("June")
		var row: Dictionary = core.usage.snapshot(Time.get_date_string_from_system(true)).providers.magnitude
		ok = history.size() == 1 and history[0].get("answer") == "Local protocol receipt." and row.attempts == 1 and row.input == 8 and row.output == 3
		ok = ok and core.send_chat("June","fixture:gguf:q4",request.prompt,true,request.fingerprint,"magnitude").has("error")
	if ok: print("GODOT_MAGNITUDE_LOOPBACK_OK")
	else: printerr("Magnitude policy, transport or persistence failed.")
	quit(0 if ok else 1)
