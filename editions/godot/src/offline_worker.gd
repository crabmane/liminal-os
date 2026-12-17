extends SceneTree
## Fixed operation for source clients. Never consumes model tickets or opens a listener.

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	if OS.get_cmdline_user_args() != PackedStringArray(["--arcade-worker"]):
		print(JSON.stringify({"version":1,"ok":false,"state":"invalid_options"}))
		quit(2)
		return
	var core := root.get_node("LiminalCore")
	var result: Dictionary = core.run_worker_once(Time.get_unix_time_from_system(),true)
	if result.get("done",false):
		print(JSON.stringify({"version":1,"ok":true,"task":result.id,"state":"done"}))
		quit(0)
	else:
		# Do not relay runtime errors or paths across the process boundary.
		print(JSON.stringify({"version":1,"ok":false,"state":"refused_or_unsaved"}))
		quit(1)
