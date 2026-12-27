extends SceneTree
const Estimator = preload("res://src/local_ai_estimator.gd")

func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() != 1:
		quit(2)
		return
	var cases: Variant = JSON.parse_string(FileAccess.get_file_as_string(args[0]))
	if not cases is Array or cases.size() > 512:
		quit(2)
		return
	var results := []
	for row: Variant in cases:
		results.append(Estimator.evaluate(row))
	print("LOCAL_AI_ESTIMATOR_RESULT:",JSON.stringify(results,"",true,true))
	quit()
