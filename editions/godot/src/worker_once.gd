extends SceneTree
## Explicitly run one already-approved model task outside the desktop. No listener.

var _core: Node
var _id := 0
var _stopping := false

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var options := OS.get_cmdline_user_args()
	var stop := "--worker-stop" in options
	if stop == ("--worker-once" in options) or "--runtime-status" in options or "--worker-preflight" in options or "--arcade-preflight" in options or "--core-summary" in options or "--task-trace" in options:
		_print_error("Choose exactly one of --worker-once or --worker-stop.", 2)
		return
	_core = root.get_node_or_null("LiminalCore")
	if _core == null:
		_print_error("LIMINAL CORE is not available.",2)
		return
	if stop:
		var requested: Error = _core.lease.request_worker_stop()
		if requested != OK:
			_print_error("No reachable headless worker to stop: " + error_string(requested),1)
		else:
			print(JSON.stringify({"version":1,"ok":true,"state":"stop_requested"}))
			quit(0)
		return
	var exposed: Error = _core.lease.expose_worker_stop()
	if exposed != OK:
		_print_error("The headless worker does not own the profile.",1)
		return
	# An observer may stop a waiting process or cancel an in-flight request.
	var monitor := Timer.new()
	monitor.wait_time = .20
	monitor.autostart = true
	monitor.timeout.connect(_maybe_stop)
	root.add_child(monitor)
	if _core.lease.worker_stop_requested():
		_stop_worker()
		return
	var result: Dictionary = _core.run_worker_once(Time.get_unix_time_from_system())
	if "--wait-until-due" in options:
		var deadline := Time.get_ticks_msec() + 301000
		while result.has("retry_after") and Time.get_ticks_msec() < deadline:
			await create_timer(float(clampi(int(result.retry_after),1,5))).timeout
			if _stopping: return
			if _core.lease.worker_stop_requested():
				_stop_worker()
				return
			result = _core.run_worker_once(Time.get_unix_time_from_system())
	if result.has("error"):
		_print_error(result.error,1)
		return
	if result.get("done",false):
		print(JSON.stringify({"version":1,"ok":true,"task":result.id,"state":"done"}))
		quit(0)
		return
	_id = result.id
	_core.job_settled.connect(_finished)
	# Ten seconds past the request's own reply limit: 130 for the default, more only for an approval that says so.
	create_timer(float(maxi(int(_core.crew_chat.waiting),120)) + 10.0).timeout.connect(_timeout,CONNECT_ONE_SHOT)

func _maybe_stop() -> void:
	if not _stopping and _core.lease.worker_stop_requested():
		_stop_worker()

func _stop_worker() -> void:
	_stopping = true
	if _id > 0:
		# Cancellation settles synchronously. Only the persisted result can confirm it.
		_core.crew_chat.cancel()
		return
	var cancelled: Dictionary = _core.revoke_worker()
	if cancelled.has("error"):
		_print_error(cancelled.error,1)
		return
	print(JSON.stringify({"version":1,"ok":true,"state":"stopped"}))
	quit(0)

func _finished(id: int, result: Dictionary) -> void:
	if id != _id: return
	if _stopping and result.get("cancelled",false):
		print(JSON.stringify({"version":1,"ok":true,"task":id,"state":"stopped"}))
		quit(0)
		return
	if result.has("error"):
		_print_error(result.error,1)
		return
	print(JSON.stringify({"version":1,"ok":true,"task":id,"state":"done"}))
	quit(0)

func _timeout() -> void:
	_stopping = true
	if _core.job_settled.is_connected(_finished): _core.job_settled.disconnect(_finished)
	_core.crew_chat.cancel()
	_print_error("Worker exceeded its execution window.",1)

func _print_error(message: String, code: int) -> void:
	print(JSON.stringify({"version":1,"ok":false,"error":message}))
	quit(code)
