extends SceneTree
## Explicitly run one already-approved model task outside the desktop, from the source tree. No listener.
## A packaged app does the same by itself; see worker_run.gd.

const WorkerRun = preload("res://src/worker_run.gd")

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var core := root.get_node_or_null("LiminalCore")
	if core == null:
		print(JSON.stringify({"version":1,"ok":false,"error":"LIMINAL CORE is not available."}))
		quit(2)
		return
	var worker := WorkerRun.new()
	root.add_child(worker)
	worker.begin(core)
