extends SceneTree
## Explicitly run one already-approved model task outside the desktop. No listener.

var _core: Node
var _id := 0

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	if not "--worker-once" in OS.get_cmdline_user_args():
		_print_error("Pass -- --worker-once to run exactly one approved local handoff.", 2)
		return
	_core = root.get_node_or_null("LiminalCore")
	if _core == null:
		_print_error("LIMINAL CORE is not available.",2)
		return
	var result: Dictionary = _core.run_worker_once(Time.get_unix_time_from_system())
	if "--wait-until-due" in OS.get_cmdline_user_args():
		# Only this user-started process waits; there is no timer service or unattended retry.
		var deadline := Time.get_ticks_msec() + 301000
		while result.has("retry_after") and Time.get_ticks_msec() < deadline:
			await create_timer(float(clampi(int(result.retry_after),1,5))).timeout
			result = _core.run_worker_once(Time.get_unix_time_from_system())
	if result.has("error"):
		_print_error(result.error,1)
		return
	_id = result.id
	_core.job_settled.connect(_finished)
	create_timer(130.0).timeout.connect(_timeout,CONNECT_ONE_SHOT)

func _finished(id: int, result: Dictionary) -> void:
	if id != _id: return
	if result.has("error"):
		_print_error(result.error,1)
		return
	print(JSON.stringify({"version":1,"ok":true,"task":id,"state":"done"}))
	quit(0)

func _timeout() -> void:
	if _core.job_settled.is_connected(_finished): _core.job_settled.disconnect(_finished)
	_core.crew_chat.cancel()
	_print_error("Worker exceeded its execution window.",1)

func _print_error(message: String, code: int) -> void:
	print(JSON.stringify({"version":1,"ok":false,"error":message}))
	quit(code)
