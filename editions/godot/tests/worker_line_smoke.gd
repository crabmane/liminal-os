extends SceneTree
## The line a packaged app shows for its worker on each system, and which arguments are the worker's.
const WorkerRun = preload("res://src/worker_run.gd")
const TAIL := " --headless -- --worker-once"

func _initialize() -> void:
	var wrong: Array[String] = []
	for row: Array in [
		["Linux", "/home/a/LiminalOS.x86_64", "\"./LiminalOS.x86_64\"" + TAIL],
		["Linux", "/home/a/liminal.app/Contents/LiminalOS.x86_64", "\"./LiminalOS.x86_64\"" + TAIL],
		["macOS", "/Applications/LIMINAL OS Godot.app/Contents/MacOS/LIMINAL OS Godot", "\"./LIMINAL OS Godot.app/Contents/MacOS/LIMINAL OS Godot\"" + TAIL],
		["Windows", "C:/Users/a b/LiminalOS.exe", ".\\LiminalOS.exe" + TAIL],
		["Windows", "C:/a.app/Contents/LiminalOS.exe", ".\\LiminalOS.exe" + TAIL],
		["Windows", "C:/Users/a/LiminalOS (1).exe", "Give the program a name of letters and digits first, for example LiminalOS.exe."]]:
		var got := WorkerRun.line_for(row[0],row[1])
		if got != row[2]: wrong.append("%s: %s" % [row[1],got])
	for words: String in ["--worker-once", "--worker-stop", "--worker-onec", "--Worker-Once", "--worker-once=1", "--wait-until-due", "--headless --worker-once"]:
		if not WorkerRun.asked(words.split(" ")): wrong.append("not the worker's: " + words)
	for words: String in ["", "--smoke", "--worker-preflight", "--runtime-status", "worker-once"]:
		if WorkerRun.asked(words.split(" ")): wrong.append("the worker's: " + words)
	if WorkerRun.line() != "": wrong.append("a line outside a packaged app")
	for said: String in wrong: printerr(said)
	if wrong.is_empty(): print("GODOT_WORKER_LINE_OK")
	quit(0 if wrong.is_empty() else 1)
