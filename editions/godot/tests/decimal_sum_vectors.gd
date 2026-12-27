extends SceneTree
const Sum=preload("res://src/decimal_sum.gd")
func _initialize()->void:
	var args:=OS.get_cmdline_user_args()
	if args.size()!=1:
		quit(2)
		return
	var fixtures:Variant=JSON.parse_string(FileAccess.get_file_as_string(args[0]))
	if not fixtures is Array or fixtures.size()>256:
		quit(2)
		return
	var results:=[]
	for row:Variant in fixtures: results.append(Sum.sum_values(row))
	print("DECIMAL_SUM_VECTORS:",JSON.stringify(results))
	quit()
