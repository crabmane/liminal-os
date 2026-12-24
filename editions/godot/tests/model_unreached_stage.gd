extends SceneTree
## One approved chat message sent to the local model's address by the real core, for
## model_unreached_smoke.py. Prints how long the app waited, what it then says and what it keeps.

const Chat = preload("res://src/crew_chat.gd")
const QUESTION := "Is anybody there"

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var core := root.get_node_or_null("LiminalCore")
	if core == null or not "--model-unreached-stage" in OS.get_cmdline_user_args() or core.profile.read_only:
		printerr("Model unreached stage needs its argument and must own the profile.")
		quit(2)
		return
	var preview := Chat.preview("Moss","fixture-only:local",QUESTION,true)
	var started := Time.get_ticks_msec()
	var sent: Dictionary = core.send_chat("Moss","fixture-only:local",QUESTION,true,preview.get("fingerprint",""),"ollama")
	while not core.crew_chat.running.is_empty() and Time.get_ticks_msec() - started < 25000:
		await create_timer(.05).timeout
	print("MODEL_UNREACHED_SEEN:" + JSON.stringify({"sent":sent, "seconds":(Time.get_ticks_msec() - started) / 1000.0,
		"running":core.crew_chat.running, "said":core.crew_chat.last.get("Moss",""), "unanswered":core.crew_chat.unanswered.get("Moss",""),
		"answers":core.crew_chat.history("Moss").map(func(turn: Dictionary) -> String: return turn.answer)}))
	quit(0)
