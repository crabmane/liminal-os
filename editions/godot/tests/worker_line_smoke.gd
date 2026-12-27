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
		["Windows", "C:/Users/a/LiminalOS (1).exe", ""]]:
		var got := WorkerRun.line_for(row[0],row[1])
		if got != row[2]: wrong.append("%s: %s" % [row[1],got])
	# The engine's words, the app's own words, whether it has no window, whether the worker is meant.
	for row: Array in [
		["--headless", "--worker-once", true, true], ["--headless", "--worker-stop", true, true], ["", "--worker-once", false, true],
		["--headless --worker-once", "", true, true], ["--headless --worker-preflight", "", true, true], ["--headless worker-once", "", true, true],
		["", "worker-once", false, true], ["", "-worker-once", false, true], ["", "\u2014worker-once", false, true], ["", "--Worker-Once", false, true],
		["", "--worker-once=1", false, true], ["", "--wait-until-due", false, true], ["--headless", "--woker-once", true, true],
		["--headless", "--Worker-Preflight", true, true], ["--headless", "--smoke --more", true, true],
		["", "", false, false], ["--headless", "", true, false], ["--headless", "--smoke", true, false], ["--headless", "--worker-preflight", true, false],
		["--headless", "--runtime-status", true, false], ["--headless", "--task-trace 1", true, false], ["", "--woker-once", false, false],
		["--headless", "--pi-lightweight", true, false], ["", "--pi-lightweight", false, false],
		["--headless", "--pi-lightweight --woker-once", true, true], ["--headless", "--pi-lightweight --worker-once", true, true],
		["--headless", "--pi-lightweigh", true, true], ["--headless --path worker-app", "--smoke", true, false]]:
		if WorkerRun.asked(row[0].split(" ",false),row[1].split(" ",false),row[2]) != row[3]: wrong.append("wrong: " + str(row))
	if WorkerRun.line() != "": wrong.append("a line outside a packaged app")
	for said: String in wrong: printerr(said)
	if wrong.is_empty(): print("GODOT_WORKER_LINE_OK")
	quit(0 if wrong.is_empty() else 1)
