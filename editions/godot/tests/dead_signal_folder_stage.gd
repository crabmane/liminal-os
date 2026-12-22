extends SceneTree
## One stage per engine process. Every stage loads the real desktop scene, opens the DEAD SIGNAL
## terminal from the World Directory and presses its own buttons. The native folder chooser has no
## window headless, so its answer is given for it: a path from the command line. What the answer
## leads to, the listing and each read are still the screen's own. The driver watches the folders
## from outside the app and tells what was opened while each stage ran.

const Station = preload("res://Main.tscn")
const TERMINAL := "DEAD SIGNAL local review terminal"
const REVIEW := "DEAD SIGNAL · Local Review"
const CHOSEN := "DEAD SIGNAL · Review selected folder"
const LISTING := "DEAD SIGNAL · Folder Listing"
const FILE := "DEAD SIGNAL · Review selected source file"
const SNAPSHOT := "DEAD SIGNAL · Source Snapshot"
const APPROVE := "DEAD SIGNAL · Approve Snapshot"
const SET := "DEAD SIGNAL · Review Set"
const CHOOSE := "Choose one folder of source files"
const LIST := "List this folder's source files"
const READ := "Read selected file for local review"
const BACK := "Back to the folder listing"
const ADD := "Add to a review of several files"
const HELP := "No folder has been read. List only the names of the source files directly inside the selected folder. No file is opened, no subfolder is entered and no link is followed. Each file you then open is read and shown on its own before anything is counted."
const FILE_HELP := "No file has been read. Read only the selected file (up to 8 KiB) into this local preview. Use a pasted, sanitized snapshot instead if it contains sensitive text."
const LABEL_HELP := "Enter a relative source label such as src/app.gd. No hidden folders, spaces or absolute paths."
const KINDS := "Listed: gd, js, ts, py, md and txt files directly inside this folder. Hidden names are not looked at."
const MORE := "\n%s here than the 64 listed. Move the ones you need to a smaller folder, or choose them one at a time."
const NAMES := ["README.TXT","app.gd","big.py","empty.md","my notes.md","notes.md","tool.py","zero.txt"]
const LEFT := "\nLeft out: 2 subfolders, 3 links, 5 other names."
const TAIL := ["Forget this folder","Back to Local Review"]

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() < 2 or args.size() > 4 or args[0] != "--dead-signal-folder-stage" or core.profile.read_only:
		printerr("Dead signal folder stage needs one stage name, up to two paths, and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var path := args[2] if args.size() > 2 else ""
	var other := args[3] if args.size() > 3 else ""
	var ok := false
	match args[1]:
		"chosen": ok = _chosen(station,path)
		"listed": ok = _listed(station,path)
		"refused": ok = _refused(station,path)
		"opened": ok = _opened(station,path)
		"read": ok = _read(station,path)
		"swapped": ok = _swapped(station,path,other)
		"vanished": ok = _vanished(station,path)
		"count": ok = _count(station,path)
		"forgotten": ok = _forgotten(station)
	if ok: print("DEAD_SIGNAL_FOLDER_OK:" + args[1])
	else: printerr("Dead signal folder stage failed: %s at %s · %s · %s · %s" % [args[1],station.title.text,station.status.text,str(_labels(station)),str(_buttons(station))])
	quit(0 if ok else 1)

# Choosing a folder shows its path and stops there. The driver checks that the folder was not opened.
func _chosen(station: Node, folder: String) -> bool:
	if folder.is_empty() or not _terminal(station) or not _press(station,CHOOSE) or _chooser(station) == null: return false
	_chooser(station).canceled.emit()
	if station.title.text != REVIEW or not _pick(station,CHOOSE,folder + "/"): return false
	if station.title.text != CHOSEN or station.info.text != HELP or _labels(station) != [folder] or _buttons(station) != [LIST,"Back without listing"]: return false
	if not _press(station,"Back without listing") or station.title.text != REVIEW or _mentions(station,"List "): return false
	return _pick(station,CHOOSE,folder) and station.title.text == CHOSEN and _labels(station) == [folder]

# The chooser is offered beside the single-file one, cancelling it changes nothing, choosing a folder
# lists nothing until asked, and the folder is held only until it is forgotten.
func _listed(station: Node, folder: String) -> bool:
	if folder.is_empty() or not _terminal(station) or _mentions(station,"List "): return false
	var at := _buttons(station)
	if at.find(CHOOSE) != at.find("Choose one local source file") + 1 or at.find(CHOOSE) < 1: return false
	if not _press(station,CHOOSE) or _chooser(station) == null: return false
	_chooser(station).canceled.emit()
	if station.title.text != REVIEW or _mentions(station,"List "): return false
	# Some choosers give a folder with a slash at its end.
	if not _pick(station,CHOOSE,folder + "/"): return false
	if station.title.text != CHOSEN or station.info.text != HELP or _labels(station) != [folder] or _buttons(station) != [LIST,"Back without listing"]: return false
	if not _press(station,"Back without listing") or station.title.text != REVIEW or _mentions(station,"List "): return false
	if not _pick(station,CHOOSE,folder) or not _press(station,LIST) or not _listing(station,folder,NAMES,KINDS + LEFT): return false
	if not _press(station,"Back to Local Review") or station.title.text != REVIEW: return false
	var again := "List %s again" % folder.get_file()
	at = _buttons(station)
	if at.find(again) != at.find(CHOOSE) + 1: return false
	if not _press(station,again) or not _listing(station,folder,NAMES,KINDS + LEFT): return false
	station.status.text = ""
	if not _press(station,"Forget this folder"): return false
	return station.title.text == REVIEW and station.status.text == "Forgot the folder. Nothing in it was changed." and not _mentions(station,"List ")

# What is not one plain folder is refused with its reason and is not held. Then the two limits, each
# at its edge: 2,000 names looked at and 64 files listed.
func _refused(station: Node, work: String) -> bool:
	if work.is_empty() or not _terminal(station): return false
	var hidden := "Choose one non-hidden folder."
	var closed := "This folder could not be opened."
	var refusals := {"field site":hidden,"res://src":hidden,"user://":hidden,work.path_join(".cache"):hidden,
		work.path_join("missing"):closed,work.path_join("field site/app.gd"):closed,
		work.path_join("crowded"):"This folder holds more than 2,000 names. Choose a smaller folder."}
	for path: String in refusals:
		if not _pick(station,CHOOSE,path) or station.title.text != CHOSEN: return false
		station.status.text = ""
		if not _press(station,LIST) or station.status.text != refusals[path] or station.title.text != CHOSEN: return false
		if not _press(station,"Back without listing") or station.title.text != REVIEW or _mentions(station,"List "): return false
	var numbered: Array = []
	for number in 64: numbered.append("s%02d.gd" % number)
	var fits := [[work.path_join("crowd"),["a.gd","b.gd"],KINDS + "\nLeft out: 0 subfolders, 0 links, 1998 other names."],
		[work.path_join("many"),numbered,KINDS],
		[work.path_join("more"),numbered,KINDS + MORE % "1 more source file is"],
		[work.path_join("most"),numbered,KINDS + MORE % "3 more source files are"],
		[work.path_join("bare"),[],KINDS + "\nLeft out: 1 subfolder, 1 link, 1 other name."]]
	for fit: Array in fits:
		if not _pick(station,CHOOSE,fit[0]) or not _press(station,LIST) or not _listing(station,fit[0],fit[1],fit[2]): return false
		if not _press(station,"Forget this folder") or _mentions(station,"List "): return false
	return true

# A name on the list leads to the same question a single chosen file gets. Nothing is read by asking.
func _opened(station: Node, folder: String) -> bool:
	if not _list(station,folder) or not _press(station,"Open app.gd for review"): return false
	if station.title.text != FILE or station.info.text != FILE_HELP or _labels(station) != [folder.path_join("app.gd")] or _buttons(station) != [READ,BACK]: return false
	if not _press(station,BACK) or not _listing(station,folder,NAMES,KINDS + LEFT): return false
	return _press(station,"Open notes.md for review") and station.title.text == FILE and _labels(station) == [folder.path_join("notes.md")]

# A listed file is read under the single file's own rules, and its text is shown before anything else.
func _read(station: Node, folder: String) -> bool:
	if not _list(station,folder): return false
	var refusals := {"big.py":"This file is larger than the 8 KiB review limit.","zero.txt":"Choose a small UTF-8 text file.",
		"empty.md":"Choose a nonempty UTF-8 text file."}
	for name: String in refusals:
		if not _press(station,"Open %s for review" % name): return false
		station.status.text = ""
		if not _press(station,READ) or station.status.text != refusals[name] or station.title.text != FILE: return false
		if not _press(station,BACK) or station.title.text != LISTING: return false
	if not _press(station,"Open my notes.md for review") or not _press(station,READ) or station.title.text != SNAPSHOT: return false
	var label := _line(station)
	var captured := _text(station)
	if label == null or captured == null or label.text != "my notes.md" or captured.editable or captured.text != "# FOLDER_MARKER_15 spaced\n": return false
	station.status.text = ""
	if not _press(station,"Preview source review") or station.status.text != LABEL_HELP or station.title.text != SNAPSHOT: return false
	_line(station).text = "my-notes.md"
	if not _press(station,"Preview source review") or station.title.text != APPROVE: return false
	if not _shows(station,"Source label: my-notes.md\nSnapshot SHA-256: %s" % "# FOLDER_MARKER_15 spaced\n".sha256_text()): return false
	return _press(station,"Cancel and discard paste") and station.title.text == REVIEW and _button(station,"List %s again" % folder.get_file())

# Between the listing and the read a file became a link to a file outside, and another went away:
# neither is read, and the next listing tells the folder as it now is.
func _swapped(station: Node, folder: String, outside: String) -> bool:
	if outside.is_empty() or not _list(station,folder) or not _press(station,"Open tool.py for review") or station.title.text != FILE: return false
	var target := folder.path_join("tool.py")
	if DirAccess.remove_absolute(target) != OK or DirAccess.open(folder).create_link(outside.path_join("secret.gd"),target) != OK: return false
	station.status.text = ""
	if not _press(station,READ) or station.status.text != "This file could not be opened." or station.title.text != FILE: return false
	var names := NAMES.duplicate()
	names.erase("tool.py")
	if not _press(station,BACK) or not _listing(station,folder,names,KINDS + "\nLeft out: 2 subfolders, 4 links, 5 other names."): return false
	if not _press(station,"Open notes.md for review") or DirAccess.remove_absolute(folder.path_join("notes.md")) != OK: return false
	station.status.text = ""
	if not _press(station,READ) or station.status.text != "This file could not be opened." or station.title.text != FILE: return false
	names.erase("notes.md")
	return _press(station,BACK) and _listing(station,folder,names,KINDS + "\nLeft out: 2 subfolders, 4 links, 5 other names.")

# A held folder that can no longer be listed is forgotten, and says so.
func _vanished(station: Node, folder: String) -> bool:
	if not _list(station,folder,["only.gd"],KINDS) or not _press(station,"Back to Local Review"): return false
	if DirAccess.remove_absolute(folder.path_join("only.gd")) != OK or DirAccess.remove_absolute(folder) != OK: return false
	station.status.text = ""
	if not _press(station,"List %s again" % folder.get_file()): return false
	return station.title.text == REVIEW and station.status.text == "This folder could not be opened. The folder was forgotten." and not _mentions(station,"List ")

# Three files taken from the listing one at a time, each shown first, then counted by one approval.
func _count(station: Node, folder: String) -> bool:
	var again := "List %s again" % folder.get_file()
	if not _list(station,folder) or not _take(station,"app.gd","app.gd"): return false
	if station.title.text != SET or station.status.text != "Gathered app.gd. Nothing was counted or saved.": return false
	var at := _buttons(station)
	var add := at.find("Add a local source file")
	if add < 0 or at.slice(add + 1,add + 3) != ["Add files from one folder",again]: return false
	var held := KINDS + LEFT + "\nIn the review set under the same name: app.gd."
	var kept := ["Continue the review set (1 gathered)"] + TAIL
	if not _press(station,again) or not _listing(station,folder,NAMES,held,kept): return false
	# The same file a second time is refused by the set's own rule, and nothing is added.
	if not _press(station,"Open app.gd for review") or not _press(station,READ) or not _press(station,"Preview source review"): return false
	station.status.text = ""
	if not _press(station,ADD) or station.status.text != "Two files have the label app.gd. Give each its own." or station.title.text != APPROVE: return false
	if not _press(station,"Cancel and discard paste") or not _button(station,"Continue the review set (1 gathered)"): return false
	# Forgetting the folder keeps what was gathered, and the set offers the chooser again.
	if not _press(station,again) or not _press(station,"Forget this folder") or _mentions(station,"List "): return false
	if not _press(station,"Continue the review set (1 gathered)") or station.title.text != SET or _mentions(station,"List "): return false
	if not _pick(station,"Add files from one folder",folder) or station.title.text != CHOSEN or not _press(station,LIST) or not _listing(station,folder,NAMES,held,kept): return false
	if not _take(station,"notes.md","docs/notes.md") or station.status.text != "Gathered docs/notes.md. Nothing was counted or saved.": return false
	if not _press(station,again) or not _listing(station,folder,NAMES,held,["Continue the review set (2 gathered)"] + TAIL): return false
	if not _take(station,"README.TXT","README.TXT") or station.title.text != SET: return false
	if station.info.text != "3 of 8 files gathered. Their text is kept only while this window is open. One approval counts them all and checks each against the four fixed text patterns.": return false
	if not _press(station,"Approve these exact files and count (3)") or station.status.text != "Saved a redacted report of the gathered files.": return false
	return station.title.text == REVIEW and _button(station,again) and _shows(station,"docs/notes.md · 3 lines")

# After a restart the report is there and the folder is not.
func _forgotten(station: Node) -> bool:
	if not _terminal(station) or _mentions(station,"List ") or _mentions(station,"Continue the review set"): return false
	return _button(station,CHOOSE) and _shows(station,"app.gd · 4 lines") and _shows(station,"docs/notes.md · 3 lines") and _shows(station,"README.TXT · 2 lines")

# Open one listed file, see its text, give it a label and add it to the review set.
func _take(station: Node, name: String, label: String) -> bool:
	if not _press(station,"Open %s for review" % name) or not _press(station,READ) or station.title.text != SNAPSHOT: return false
	if _line(station).text != name or _text(station).editable or _text(station).text.is_empty(): return false
	_line(station).text = label
	return _press(station,"Preview source review") and station.title.text == APPROVE and _press(station,ADD)

func _list(station: Node, folder: String, names: Array = NAMES, rows: String = KINDS + LEFT) -> bool:
	return not folder.is_empty() and _terminal(station) and _pick(station,CHOOSE,folder) and _press(station,LIST) and _listing(station,folder,names,rows)

# The listing screen, whole: its title, its count, the folder, what was left out, and one button for
# each listed name in order, with nothing else that could be pressed.
func _listing(station: Node, folder: String, names: Array, rows: String, tail: Array = TAIL) -> bool:
	var info := "No gd, js, ts, py, md or txt file is directly inside this folder. Nothing has been opened."
	if not names.is_empty(): info = "%d source file%s listed by name. Nothing has been opened. Open one to read it (up to 8 KiB) and see its text before anything is counted." % [names.size(),"" if names.size() == 1 else "s"]
	var want: Array = []
	for name: String in names: want.append("Open %s for review" % name)
	return station.title.text == LISTING and station.info.text == info and _labels(station) == [folder,rows] and _buttons(station) == want + tail

func _terminal(station: Node) -> bool:
	station._world_panel()
	return _press(station,TERMINAL) and station.title.text == REVIEW

# Press a button that opens the folder chooser, and answer the chooser with this path.
func _pick(station: Node, caption: String, path: String) -> bool:
	if not _press(station,caption): return false
	var chooser := _chooser(station)
	if chooser == null: return false
	chooser.dir_selected.emit(path)
	return true

func _chooser(station: Node) -> FileDialog:
	for child: Node in station.get_children():
		if child is FileDialog and not child.is_queued_for_deletion():
			return child if child.file_mode == FileDialog.FILE_MODE_OPEN_DIR and child.access == FileDialog.ACCESS_FILESYSTEM and child.use_native_dialog else null
	return null

func _press(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not control.disabled and control.text == caption:
			control.pressed.emit()
			return true
	return false

func _buttons(station: Node) -> Array:
	var found: Array = []
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton): found.append(control.text)
	return found

func _labels(station: Node) -> Array:
	var found: Array = []
	for control: Node in station.features.get_children():
		if control is Label: found.append(control.text)
	return found

func _button(station: Node, caption: String) -> bool:
	return caption in _buttons(station)

func _shows(station: Node, copy: String) -> bool:
	return copy in _labels(station)

func _mentions(station: Node, start: String) -> bool:
	for caption: String in _buttons(station):
		if caption.begins_with(start): return true
	return false

func _line(station: Node) -> LineEdit:
	for control: Node in station.features.get_children():
		if control is LineEdit: return control
	return null

func _text(station: Node) -> TextEdit:
	for control: Node in station.features.get_children():
		if control is TextEdit: return control
	return null
