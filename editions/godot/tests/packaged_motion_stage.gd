extends "res://tests/packaged_somnia_stage.gd"
## The keyboard journey in fixtures/packaged-motion.json, on the real desktop scene: the SOMNIA
## stage with this journey's word. A headless Linux does not say whether the computer is set to
## reduce motion, so a stand-in says it: yes in the first run, no in the second.

var told := false

func _word() -> String:
	return "motion"

func _key(station: Node, name: String) -> void:
	if not told:
		told = true
		var asked := OS.get_cmdline_user_args()[1].trim_prefix("count:") == "first"
		station.system_still = func() -> bool: return asked
	super(station,name)
