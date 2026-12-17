extends SceneTree
## Read-only CLI entry point. Never loads Main.tscn or acquires a writer lease.
func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	if args != PackedStringArray(["--runtime-status"]) and args != PackedStringArray(["--worker-preflight"]):
		push_error("Choose exactly one of --runtime-status or --worker-preflight.")
		quit(2)
