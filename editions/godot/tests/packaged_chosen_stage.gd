extends "res://tests/packaged_traveler_stage.gd"
## The keyboard journey in fixtures/packaged-chosen.json, on the real desktop scene. A headless
## engine has no system chooser and shows its own. This stage checks what the app asked it for and
## answers in its place, with a file of the run's folder or with a cancel. Anything wrong with a
## chooser is told where the focus would be, so the driver cannot miss it.

var _wrong := ""

func _word() -> String:
	return "chosen"

func _where(station: Node) -> String:
	return super(station) if _wrong.is_empty() else _wrong

func _chooser() -> FileDialog:
	for page: Node in root.get_children():
		for child: Node in page.get_children():
			if child is FileDialog and not child.is_queued_for_deletion(): return child
	return null

func _asked(step: Dictionary) -> void:
	var folder := OS.get_environment("LIMINAL_CHOSEN_FILES")
	var chooser := _chooser()
	if (chooser != null) != (step.has("asks") or step.key in ["choose","cancel"]):
		_wrong = "no chooser is open" if chooser == null else "a chooser is open"
	elif step.has("asks") and not (chooser.use_native_dialog and chooser.file_mode == (FileDialog.FILE_MODE_OPEN_DIR if step.asks == "a folder" else FileDialog.FILE_MODE_OPEN_FILE) and chooser.access == FileDialog.ACCESS_FILESYSTEM):
		_wrong = "the system was not asked for one existing file, or for one folder"
	elif step.key == "choose" and chooser.file_mode == FileDialog.FILE_MODE_OPEN_DIR: chooser.dir_selected.emit(folder.path_join(step.file))
	elif step.key == "choose": chooser.file_selected.emit(folder.path_join(step.file))
	elif step.key == "cancel": chooser.canceled.emit()
	for name: String in step.get("removes",[]):
		if DirAccess.remove_absolute(folder.path_join(name)) != OK: _wrong = name + " could not be deleted"
	for _frame in 3: await process_frame
	if step.key in ["choose","cancel"] and _chooser() != null: _wrong = "the chooser stayed"
