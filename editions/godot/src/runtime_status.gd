extends SceneTree
## Read-only CLI entry point. Never loads Main.tscn or acquires a writer lease.
func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() != 1 or args[0] not in ["--runtime-status","--worker-preflight","--core-summary"]:
		push_error("Choose exactly one of --runtime-status, --worker-preflight, or --core-summary.")
		quit(2)
