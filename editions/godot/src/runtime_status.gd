extends SceneTree
## Source CLI entry point that never loads Main.tscn.
func _initialize() -> void:
	if "--runtime-status" not in OS.get_cmdline_user_args():
		push_error("Pass -- --runtime-status to request a read-only snapshot.")
		quit(2)
