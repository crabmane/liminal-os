extends SceneTree
## Read-only CLI entry point. Never loads Main.tscn or acquires a writer lease.
func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	if (args.size() == 1 and args[0] in ["--runtime-status","--worker-preflight","--arcade-preflight","--core-summary"]) or (args.size() == 2 and args[0] == "--task-trace" and _valid_id(args[1])):
		return
	else:
		push_error("Choose exactly one of --runtime-status, --worker-preflight, --arcade-preflight, --core-summary, or --task-trace ID.")
		quit(2)


func _valid_id(value: String) -> bool:
	return value.length() <= 9 and int(value) > 0 and str(int(value)) == value
