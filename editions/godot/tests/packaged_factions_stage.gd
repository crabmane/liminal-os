extends "res://tests/packaged_somnia_stage.gd"
## The keyboard journey in fixtures/packaged-factions.json, on the real desktop scene: the SOMNIA
## stage with this journey's word. Its second run waits first, so that at least one tick is owed.

const PAUSE_MSEC := 31000

func _initialize() -> void:
	if Array(OS.get_cmdline_user_args()).any(func(word: String) -> bool: return word.ends_with("restart")): OS.delay_msec(PAUSE_MSEC)
	super()

func _word() -> String:
	return "factions"
