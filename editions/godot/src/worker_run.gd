extends Node
## Runs one already-approved model task without a window, or asks a running worker to stop. No listener.
## worker_once.gd starts it from the source tree; LIMINAL CORE starts it in a packaged app, which
## runs no script named on the command line.

const OPTIONS := ["--worker-once","--worker-stop","--wait-until-due"]
## What else the app itself knows after the two dashes.
const OTHERS := ["--smoke","--hr-smoke","--crew-http-smoke","--core-http-smoke","--runtime-status",
	"--worker-preflight","--arcade-preflight","--core-summary","--task-trace","--pi-lightweight"]

var _core: Node
var _id := 0
var _stopping := false

## Whether a start of the app is the worker's. Its words count in any case, with other dashes or none,
## and before the two dashes too. Without a window any argument that the app does not know counts as
## well, so that a mistyped line is refused and does not start a desktop that nobody sees.
static func asked(engine: PackedStringArray, own: PackedStringArray, windowless: bool) -> bool:
	for option: String in engine:
		if _meant(option): return true
	for option: String in own:
		if option != "--worker-preflight" and _meant(option): return true
	return windowless and not "--task-trace" in own and Array(own).any(func(option: String) -> bool: return option not in OTHERS)

static func _meant(option: String) -> bool:
	var word := option.to_lower().lstrip("-\u2013\u2014\u2212")
	if word in ["worker-once","worker-stop","wait-until-due"]: return true
	return word != option.to_lower() and (word.begins_with("worker") or word.begins_with("wait-until-due"))

## What a person enters in a terminal, in the folder of a packaged app, to start it as the worker.
## Empty when this is no packaged app, or when a Windows program needs a plainer name. A Mac app is started by the program inside it.
static func line() -> String:
	if not OS.has_feature("template"): return ""
	return line_for(OS.get_name(),OS.get_executable_path())

static func line_for(system: String, path: String) -> String:
	var bundle := path.rfind(".app/Contents/") if system == "macOS" else -1
	var program := path.get_file() if bundle < 0 else path.substr(path.rfind("/",bundle) + 1)
	if system != "Windows": return "\"./" + program + "\" --headless -- --worker-once"
	# The two Windows shells quote a program's name in different ways, so it must need no quotes.
	var plain := RegEx.new()
	plain.compile("^[A-Za-z0-9._-]+$")
	if plain.search(program) == null: return ""
	return ".\\" + program + " --headless -- --worker-once"

func begin(core: Node) -> void:
	_core = core
	var options := OS.get_cmdline_user_args()
	var stop := "--worker-stop" in options
	if stop == ("--worker-once" in options) or Array(options).any(func(option: String) -> bool: return option not in OPTIONS):
		_print_error("Choose exactly one of --worker-once or --worker-stop. It goes after two dashes of its own.",2,line())
		return
	if DisplayServer.get_name() != "headless":
		_print_error("Start the worker with --headless before the two dashes.",2)
		return
	if stop:
		var requested: Error = _core.lease.request_worker_stop()
		if requested != OK:
			_print_error("No reachable headless worker to stop: " + error_string(requested),1)
		else:
			print(JSON.stringify({"version":1,"ok":true,"state":"stop_requested"}))
			get_tree().quit(0)
		return
	var exposed: Error = _core.lease.expose_worker_stop()
	if exposed != OK:
		_print_error("The headless worker does not own the profile. Close the app first. If it is not open, a start that was cut off left a writer lock. GODOT-PORT.md says how to remove it.",1)
		return
	# An observer may stop a waiting process or cancel an in-flight request.
	var monitor := Timer.new()
	monitor.wait_time = .20
	monitor.autostart = true
	monitor.timeout.connect(_maybe_stop)
	add_child(monitor)
	if _core.lease.worker_stop_requested():
		_stop_worker()
		return
	var result: Dictionary = _core.run_worker_once(Time.get_unix_time_from_system())
	if "--wait-until-due" in options:
		var deadline := Time.get_ticks_msec() + 301000
		while result.has("retry_after") and Time.get_ticks_msec() < deadline:
			await get_tree().create_timer(float(clampi(int(result.retry_after),1,5))).timeout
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
		get_tree().quit(0)
		return
	_id = result.id
	_core.job_settled.connect(_finished)
	# Ten seconds past the request's own reply limit: 130 for the default, more only for an approval that says so.
	get_tree().create_timer(float(maxi(int(_core.crew_chat.waiting),120)) + 10.0).timeout.connect(_timeout,CONNECT_ONE_SHOT)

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
	get_tree().quit(0)

func _finished(id: int, result: Dictionary) -> void:
	if id != _id: return
	if _stopping and result.get("cancelled",false):
		print(JSON.stringify({"version":1,"ok":true,"task":id,"state":"stopped"}))
		get_tree().quit(0)
		return
	if result.has("error"):
		_print_error(result.error,1)
		return
	print(JSON.stringify({"version":1,"ok":true,"task":id,"state":"done"}))
	get_tree().quit(0)

func _timeout() -> void:
	_stopping = true
	if _core.job_settled.is_connected(_finished): _core.job_settled.disconnect(_finished)
	_core.crew_chat.cancel()
	_print_error("Worker exceeded its execution window.",1)

func _print_error(message: String, code: int, enter: String = "") -> void:
	var said := {"version":1,"ok":false,"error":message}
	if not enter.is_empty(): said.line = enter
	print(JSON.stringify(said))
	get_tree().quit(code)
