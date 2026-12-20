extends SceneTree

const Station = preload("res://Main.tscn")
const EXPORT = preload("res://src/electron_memory.gd")
const TITLE := "Shared field note"
const BODY := "The current copy stays local."

func _initialize() -> void:
	_run.call_deferred()

func _press(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and control.text == caption:
			control.pressed.emit()
			return true
	return false

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var station := Station.instantiate()
	root.add_child(station)
	station._archive()
	var ok := false
	if args[0] == "reopen":
		ok = station.profile.state.notes == {TITLE: BODY}
		var previous := FileAccess.get_file_as_string(station.profile.path)
		station._confirm_read_archive_file(args[1].get_base_dir().path_join("replacement.json"), true)
		ok = ok and _press(station, "Read selected file") and _press(station, "1. " + TITLE)
		ok = ok and _press(station, "Save colony memory as new note") and station.status.text.contains("already exists")
		ok = ok and FileAccess.get_file_as_string(station.profile.path) == previous
	elif args[0] == "export":
		var before := FileAccess.get_file_as_string(station.profile.path)
		ok = not before.is_empty() and _press(station,TITLE) and _press(station,"Export selected saved note for Electron…")
		ok = ok and _press(station,"Back without saving") and _press(station,TITLE)
		ok = ok and _press(station,"Export selected saved note for Electron…") and _press(station,"Save Electron memory export")
		ok = ok and FileAccess.get_file_as_string(station.profile.path) == before
		ok = ok and EXPORT.preview_export("Long","😀".repeat(4001)).has("error")
	elif not station.profile.read_only:
		var before: Dictionary = station.profile.state.duplicate(true)
		station._confirm_read_archive_file(args[1], true)
		ok = _press(station, "Read selected file") and _press(station, "1. " + TITLE)
		var exact := false
		for control: Node in station.features.get_children():
			if control is Label and control.text == BODY: exact = true
		ok = ok and exact and _press(station, "Back without saving") and before == station.profile.state
		var dir := args[1].get_base_dir()
		for name: String in ["large.json", "many.json", "non-utf8.json", "malformed.json", "unknown.json", "scoped.json", ".hidden.json", "wrong-extension.txt"]:
			ok = ok and EXPORT.read_selected(dir.path_join(name)).has("error")
		var snapshot := dir.path_join("snapshot.json")
		station._confirm_read_archive_file(snapshot, true)
		ok = ok and _press(station, "Read selected file") and not _press(station, "2. Private project note") and _press(station, "2. Unselected note")
		ok = ok and _press(station, "Back without saving")
		station._confirm_read_archive_file(snapshot, true)
		ok = ok and _press(station, "Read selected file") and _press(station, "1. " + TITLE)
		var changed := FileAccess.open(snapshot, FileAccess.WRITE)
		ok = ok and changed != null
		if changed != null:
			changed.store_string(FileAccess.get_file_as_string(dir.path_join("replacement.json")))
			changed.close()
		ok = ok and _press(station, "Save colony memory as new note")
		before.notes[TITLE] = BODY
		ok = ok and before == station.profile.state
	if not ok: printerr("Electron memory scene rehearsal failed: ", station.status.text)
	quit(0 if ok else 1)
