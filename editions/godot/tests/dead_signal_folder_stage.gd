extends SceneTree
## One stage per engine process. Every stage loads the real desktop scene, opens the DEAD SIGNAL
## terminal from the World Directory and presses its own buttons. The native folder chooser has no
## window headless, so its answer is given for it: a path from the command line. What the answer
## leads to, the listing, each step into a subfolder and each read are still the screen's own. The
## driver watches the folders from outside the app and tells what was opened while each stage ran.

const Station = preload("res://Main.tscn")
const ScopedText = preload("res://src/scoped_text.gd")
const TERMINAL := "DEAD SIGNAL local review terminal"
const REVIEW := "DEAD SIGNAL · Local Review"
const CHOSEN := "DEAD SIGNAL · Review selected folder"
const LISTING := "DEAD SIGNAL · Folder Listing"
const FILE := "DEAD SIGNAL · Review selected source file"
const SNAPSHOT := "DEAD SIGNAL · Source Snapshot"
const APPROVE := "DEAD SIGNAL · Approve Snapshot"
const SET := "DEAD SIGNAL · Review Set"
const SEEK := "Look for a word in every listed file"
const SEEK_ASK := "DEAD SIGNAL · Search whole folder"
const SEEK_TITLE := "DEAD SIGNAL · Whole Folder Search"
const SEEK_GO := "Open the listed files and look for this word"
const SEEK_AGAIN := "Look for another word"
const SEEK_SHOW := "Open the listed files again and show the lines that hold it"
const SEEK_NUMBERS := "Open the listed files again and show line numbers only"
const SEEK_GO_WORD := "Open the listed files and look for it as a whole word"
const SEEK_GO_PATTERN := "Open the listed files and look for it as a pattern"
const PATTERN_KINDS := "Read: the gd, js, ts, py, md and txt files in the selected folder and the folders below it, nearest first, each at most 64 KiB and at most 4 MiB in all. Upper and lower case count as the same, and in the typed pattern a ? stands for exactly one character and a * for any run of characters or none, and a ?, a * or a \\ with a \\ just before it is that character itself, anywhere in a line but for the spaces and control characters at its ends."
const LINES_HOW_PATTERN := "\nShown: each line without the spaces and control characters at its ends, a tab as one space, and a character that could start or reorder a row as a middle dot. A line over 120 characters is cut to the 120 around the first place the pattern starts, and says which those are."
const PATTERN_NONE := "Type a ? or a * in a pattern, or look for the word with one of the other buttons. Nothing was opened."
const PATTERN_FEW := "Type at least 2 characters besides ? and * in a pattern. Nothing was opened."
const SEEK_WHOLE := "Open the listed files again and count whole words only"
const SEEK_ANY := "Open the listed files again and count it anywhere in a line"
const LINES_WHOLE := "Open the listed files again and show whole-word lines only"
const LINES_ANY := "Open the listed files again and show lines that hold it anywhere"
const WORD_KINDS := "Read: the gd, js, ts, py, md and txt files in the selected folder and the folders below it, nearest first, each at most 64 KiB and at most 4 MiB in all. Upper and lower case count as the same, and a place counts only where the typed characters are not part of a longer word of letters, digits and underscores."
const LINES_HOW_WORD := "\nShown: each line without the spaces and control characters at its ends, a tab as one space, and a character that could start or reorder a row as a middle dot. A line over 120 characters is cut to the 120 around the first place it holds the typed characters as a whole word, and says which those are."
const LINES_TITLE := "DEAD SIGNAL · Whole Folder Search Lines"
const LINES_ONLY := " The lines are on this screen only, until it closes: none is kept or saved."
const LINES_HOW := "\nShown: each line without the spaces and control characters at its ends, a tab as one space, and a character that could start or reorder a row as a middle dot. A line over 120 characters is cut to the 120 around the first place it holds the typed characters, and says which those are."
const LINES_PAST := "Found and not shown, past the 64 lines one screen shows:\n"
const EVERY := "Open %s again and show every found line of it"
const EVERY_NOTE := "\nEvery line: a file with a found line that is cut or not here has a button that opens it again on its own and shows every found line of it, whole."
const EVERY_TITLE := "DEAD SIGNAL · Every Found Line"
const EVERY_ONLY := " The lines are on this screen only, until it closes: none is kept or saved."
const EVERY_HOW := "Shown: one row for each line, behind its number, however long the line is: the longest here has %d characters, and the box scrolls sideways. Each is without the spaces and control characters at its ends, a tab is one space, and a character that could start or reorder a row is a middle dot."
const EVERY_LARGE := "\nOver 8 KiB: this file is too large to open for a review."
const SEEK_BOX := "Word to look for"
const SEEK_HELP := "Nothing has been read. Type one word or short phrase, 2 to 40 characters, and a second one in the second box if a line that holds either of the two should count. Only file names, counts and line numbers are shown, and the lines themselves only if you then ask for them."
const SEEK_RULES := "One press then finds the source files in the selected folder and in every folder below it, at most 512 folders, 2,048 file names and 8 folders down, opens each one of at most 64 KiB, 4 MiB in all, and looks for the typed characters anywhere in a line, or only where they are not part of a longer word, or as a pattern in which a ? stands for exactly one character and a * for any run of characters, as you choose, with upper and lower case taken as the same. The list under the boxes says where in a line to look: anywhere, or only at its start or only at its end, once the spaces and control characters there are left out. In a pattern, a \\ typed just before a ?, a * or another \\ looks for that character itself. No line of a file is kept or saved."
const SEEK_KINDS := "Read: the gd, js, ts, py, md and txt files in the selected folder and the folders below it, nearest first, each at most 64 KiB and at most 4 MiB in all. Upper and lower case count as the same, and the typed characters may be anywhere in a line."
const SEEK_HITS := "Lines that hold it, by file, with line numbers in brackets:\n"
const MARK := ", over 8 KiB"
const LARGE := "\nOver 8 KiB: a file marked so was looked through here, but it is too large to open for a review."
const FAR := ", past the 64 listed"
const FAR_NOTE := "\nPast the 64 listed: a file marked so was looked through here, but its folder, listed on its own, names only its first 64 files. To review it, choose it as a local source file."
const SEEK_KEPT := " No line of a file is shown or kept."
const SEEK_OPEN := " List a folder on its own to open a file from it."
const SEEK_WORD := "Type 2 to 40 characters to look for. Nothing was opened."
const SEEK_LINE := "Type the word on one line. Nothing was opened."
const SEEK_OTHER := "Second word, or leave empty"
const SEEK_WHERE := "Where in a line to look"
const SEEK_PLACES := ["Anywhere in a line","Only at the start of a line","Only at the end of a line"]
const PLACES := ["","start","end"]
const WHERE := "\nWhere: only what is at the %s of a line counts, once the spaces and control characters there are left out."
const WHERE_RUN := " A pattern that %s with a * fits at the %s of any line it fits in."
const EITHER := "\nEither: a line counts when it holds either of the two, each looked for the same way, and once when it holds both."
const SEEK_HITS_EITHER := "Lines that hold either, by file, with line numbers in brackets:\n"
const SEEK_SHOW_EITHER := "Open the listed files again and show the lines that hold either"
const SEEK_ANY_EITHER := "Open the listed files again and count either anywhere in a line"
const LINES_ANY_EITHER := "Open the listed files again and show lines that hold either anywhere"
const LINES_HOW_EITHER := "\nShown: each line without the spaces and control characters at its ends, a tab as one space, and a character that could start or reorder a row as a middle dot. A line over 120 characters is cut to the 120 around the first place it holds either of the two, and says which those are."
const LINES_HOW_WORD_EITHER := "\nShown: each line without the spaces and control characters at its ends, a tab as one space, and a character that could start or reorder a row as a middle dot. A line over 120 characters is cut to the 120 around the first place it holds either of the two as a whole word, and says which those are."
const LINES_HOW_PATTERN_EITHER := "\nShown: each line without the spaces and control characters at its ends, a tab as one space, and a character that could start or reorder a row as a middle dot. A line over 120 characters is cut to the 120 around the first place either pattern starts, and says which those are."
const OTHER_LINE := "Type the second word on one line, or leave its box empty. Nothing was opened."
const OTHER_WORD := "Type 2 to 40 characters in the second box, or leave it empty. Nothing was opened."
const OTHER_PATTERN := "The second box has to hold a pattern too, with a ? or a * and at least 2 other characters, or nothing. Nothing was opened."
const OTHER_SAME := "The second box holds the same as the first. Type something else in it, or leave it empty. Nothing was opened."
const LITERAL_STRAY := "In a pattern a \\ goes just before a ?, a * or another \\, to look for that character itself. Nothing was opened."
const LITERAL_NONE := "No ? or * in this pattern stands for other characters. Type one with no \\ before it, or look for the characters as they are with one of the other buttons, where a \\ is only itself. Nothing was opened."
const LITERAL_FEW := "Type at least 2 characters besides the ? and * that stand for other characters. A ?, a * or a \\ with a \\ before it counts as one. Nothing was opened."
const LITERAL_OTHER := "The second box has to hold a pattern too, or nothing. "
const EMPTY := "Choose a nonempty UTF-8 text file."
const CHOOSE := "Choose one folder of source files"
const LIST := "List this folder's source files"
const READ := "Read selected file for local review"
const BACK := "Back to the folder listing"
const ADD := "Add to a review of several files"
const HELP := "No folder has been read. List only the names of the source files and subfolders directly inside the selected folder. No file is opened, no link is followed, and a subfolder is entered only when you ask for its listing. Each file you then open is read and shown on its own before anything is counted."
const FILE_HELP := "No file has been read. Read only the selected file (up to 8 KiB) into this local preview. Use a pasted, sanitized snapshot instead if it contains sensitive text."
const LABEL_HELP := "Enter a relative source label such as src/app.gd. No hidden folders, spaces or absolute paths."
const KINDS := "Listed: gd, js, ts, py, md and txt files directly inside this folder. Hidden names are not looked at."
const MORE := "\n%s here than the 64 listed. Move the ones you need to a smaller folder, or choose them one at a time."
const NAMES := ["README.TXT","app.gd","big.py","empty.md","my notes.md","notes.md","tool.py","zero.txt"]
const SUBS := ["pkg.gd","sub"]
const ONE := "\n1 subfolder is offered by name. This listing did not enter it."
const SOME := "\n%d subfolders are offered by name. This listing did not enter them."
const INSIDE := "\nThis is the subfolder %s of the selected folder."
const OVER := "\n%s here than the 24 offered. Choose one of those as its own folder."
const TOO_DEEP := "\n1 subfolder here is not offered: a listing goes 8 folders below the selected one and no further. Choose one as its own folder to go on."
const SITE := KINDS + "\n2 subfolders are offered by name. This listing did not enter them.\nLeft out: 3 links, 7 other names."
const SUB := KINDS + "\nThis is the subfolder sub of the selected folder." + ONE + "\nLeft out: 1 link, 1 other name."
const DEEPER := KINDS + "\nThis is the subfolder sub/deeper of the selected folder."
const CLOSED := "This folder could not be opened."
const UNREAD := "This file could not be opened."
const TAIL := ["Forget this folder","Back to Local Review"]
const WHOLE := "List every folder below it in one step"
const ASK := "DEAD SIGNAL · List whole folder"
const TREE := "DEAD SIGNAL · Whole Folder Listing"
const WALK := "List the names in this folder and below"
const ASK_BACK := "Back to the selected folder"
const OWN := "List the selected folder on its own"
const TREE_HELP := "Nothing has been read. List the names of the source files in the selected folder and in every folder below it, in one step: at most 64 folders, 256 file names and 8 folders down. No file is opened, no link is followed and hidden names are not looked at. A file is read only later, on its own, from the listing of its own folder."
const TREE_KINDS := "Listed: gd, js, ts, py, md and txt files in the selected folder and the folders below it, nearest first. Hidden names are not looked at."
const ALL := "\nEvery subfolder these listings offer was entered."
const SEEK_ALL := "\nEvery subfolder found was entered."
const SEEK_NONE := "\nNo subfolder was found, so only the selected folder was looked through."
const NONE := "\nNo subfolder was offered, so only the selected folder is listed."
const OVER_NAMES := "This folder holds more than 2,000 names. Choose a smaller folder."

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
		"stepped": ok = _stepped(station,path)
		"guarded": ok = _guarded(path)
		"below": ok = _taken_below(station,path)
		"deep": ok = _deep(station,path)
		"turned": ok = _turned(station,path,other)
		"forgotten": ok = _forgotten(station)
		"tree_asked": ok = _tree_asked(station,path)
		"tree": ok = _tree_site(station,path)
		"tree_deep": ok = _tree_deep(station,path)
		"tree_edges": ok = _tree_edges(station,path)
		"tree_refused": ok = _tree_refused(station,path)
		"search_asked": ok = _search_asked(station,path)
		"search_site": ok = _search_site(station,path)
		"search_deep": ok = _search_deep(station,path)
		"search_edges": ok = _search_edges(station,path)
		"search_refused": ok = _search_refused(station,path)
		"lines_site": ok = _lines_site(station,path)
		"lines_edges": ok = _lines_edges(station,path)
		"lines_changed": ok = _lines_changed(station,path)
		"word_site": ok = _word_site(station,path)
		"word_edges": ok = _word_edges(station,path)
		"pattern_site": ok = _pattern_site(station,path)
		"pattern_edges": ok = _pattern_edges(station,path)
		"pattern_refused": ok = _pattern_refused(station,path)
		"either_site": ok = _either_site(station,path)
		"either_edges": ok = _either_edges(station,path)
		"either_refused": ok = _either_refused(station,path)
		"literal_site": ok = _literal_site(station,path)
		"literal_edges": ok = _literal_edges(station,path)
		"literal_refused": ok = _literal_refused(station,path)
		"place_site": ok = _place_site(station,path)
		"place_edges": ok = _place_edges(station,path)
		"large_site": ok = _large_site(station,path)
		"large_edges": ok = _large_edges(station,path)
		"wide_site": ok = _wide_site(station,path)
		"wide_edges": ok = _wide_edges(station,path)
		"every_site": ok = _every_site(station,path)
		"every_ways": ok = _every_ways(station,path)
		"every_alone": ok = _every_alone(station,path)
		"every_refused": ok = _every_refused(station,path)
		"every_caps": ok = _every_caps(station,path)
		"every_changed": ok = _every_changed(station,path,args[3])
	if ok: print("DEAD_SIGNAL_FOLDER_OK:" + args[1])
	else: printerr("Dead signal folder stage failed: %s at %s · %s · %s · %s" % [args[1],station.title.text,station.status.text,str(_labels(station)),str(_buttons(station))])
	quit(0 if ok else 1)

# Choosing a folder shows its path and stops there. The driver checks that the folder was not opened.
func _chosen(station: Node, folder: String) -> bool:
	if folder.is_empty() or not _terminal(station) or not _press(station,CHOOSE) or _chooser(station) == null: return false
	_chooser(station).canceled.emit()
	if station.title.text != REVIEW or not _pick(station,CHOOSE,folder + "/"): return false
	if station.title.text != CHOSEN or station.info.text != HELP or _labels(station) != [folder] or _buttons(station) != [LIST,WHOLE,SEEK,"Back without listing"]: return false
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
	if station.title.text != CHOSEN or station.info.text != HELP or _labels(station) != [folder] or _buttons(station) != [LIST,WHOLE,SEEK,"Back without listing"]: return false
	if not _press(station,"Back without listing") or station.title.text != REVIEW or _mentions(station,"List "): return false
	if not _pick(station,CHOOSE,folder) or not _press(station,LIST) or not _listing(station,folder,NAMES,SITE): return false
	if not _press(station,"Back to Local Review") or station.title.text != REVIEW: return false
	var again := "List %s again" % folder.get_file()
	at = _buttons(station)
	if at.find(again) != at.find(CHOOSE) + 1: return false
	if not _press(station,again) or not _listing(station,folder,NAMES,SITE): return false
	station.status.text = ""
	if not _press(station,"Forget this folder"): return false
	return station.title.text == REVIEW and station.status.text == "Forgot the folder. Nothing in it was changed." and not _mentions(station,"List ")

# What is not one plain folder is refused with its reason and is not held. Then the two limits, each
# at its edge: 2,000 names looked at, 64 files listed and 24 subfolders offered.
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
	var wide: Array = []
	for number in 24: wide.append("w%02d" % number)
	var fits := [[work.path_join("crowd"),["a.gd","b.gd"],KINDS + "\nLeft out: 0 links, 1998 other names.",[]],
		[work.path_join("many"),numbered,KINDS,[]],
		[work.path_join("more"),numbered,KINDS + MORE % "1 more source file is",[]],
		[work.path_join("most"),numbered,KINDS + MORE % "3 more source files are",[]],
		[work.path_join("bare"),[],KINDS + ONE + "\nLeft out: 1 link, 1 other name.",["sub"]],
		[work.path_join("wide24"),["top.gd"],KINDS + SOME % 24,wide],
		[work.path_join("wide25"),["top.gd"],KINDS + SOME % 24 + OVER % "1 more subfolder is",wide],
		[work.path_join("wide27"),["top.gd"],KINDS + SOME % 24 + OVER % "3 more subfolders are",wide]]
	for fit: Array in fits:
		if not _pick(station,CHOOSE,fit[0]) or not _press(station,LIST) or not _listing(station,fit[0],fit[1],fit[2],fit[3]): return false
		if not _press(station,"Forget this folder") or _mentions(station,"List "): return false
	return true

# A name on the list leads to the same question a single chosen file gets. Nothing is read by asking.
func _opened(station: Node, folder: String) -> bool:
	if not _list(station,folder) or not _press(station,"Open app.gd for review"): return false
	if station.title.text != FILE or station.info.text != FILE_HELP or _labels(station) != [folder.path_join("app.gd")] or _buttons(station) != [READ,BACK]: return false
	if not _press(station,BACK) or not _listing(station,folder,NAMES,SITE): return false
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
	if not _press(station,BACK) or not _listing(station,folder,names,KINDS + SOME % 2 + "\nLeft out: 4 links, 7 other names."): return false
	if not _press(station,"Open notes.md for review") or DirAccess.remove_absolute(folder.path_join("notes.md")) != OK: return false
	station.status.text = ""
	if not _press(station,READ) or station.status.text != "This file could not be opened." or station.title.text != FILE: return false
	names.erase("notes.md")
	return _press(station,BACK) and _listing(station,folder,names,KINDS + SOME % 2 + "\nLeft out: 4 links, 7 other names.")

# A subfolder that can no longer be listed gives way to the selected folder, which says why. A
# selected folder that can no longer be listed is forgotten, and says so.
func _vanished(station: Node, folder: String) -> bool:
	var inner := folder.path_join("in")
	if not _list(station,folder,["only.gd"],KINDS + ONE,["in"]) or not _press(station,"List subfolder in"): return false
	if not _listing(station,inner,["x.gd"],KINDS + INSIDE % "in",[],TAIL,folder.get_file()) or not _press(station,"Back to Local Review"): return false
	if DirAccess.remove_absolute(inner.path_join("x.gd")) != OK or DirAccess.remove_absolute(inner) != OK: return false
	station.status.text = ""
	if not _press(station,"List %s/in again" % folder.get_file()) or station.status.text != "in: " + CLOSED + " This is the selected folder instead.": return false
	if not _listing(station,folder,["only.gd"],KINDS,[]) or not _press(station,"Back to Local Review"): return false
	if DirAccess.remove_absolute(folder.path_join("only.gd")) != OK or DirAccess.remove_absolute(folder) != OK: return false
	station.status.text = ""
	if not _press(station,"List %s again" % folder.get_file()): return false
	return station.title.text == REVIEW and station.status.text == CLOSED + " The folder was forgotten." and not _mentions(station,"List ")

# Three files taken from the listing one at a time, each shown first, then counted by one approval.
func _count(station: Node, folder: String) -> bool:
	var again := "List %s again" % folder.get_file()
	if not _list(station,folder) or not _take(station,"app.gd","app.gd"): return false
	if station.title.text != SET or station.status.text != "Gathered app.gd. Nothing was counted or saved.": return false
	var at := _buttons(station)
	var add := at.find("Add a local source file")
	if add < 0 or at.slice(add + 1,add + 3) != ["Add files from one folder",again]: return false
	var held := SITE + "\nIn the review set under the same name: app.gd."
	var kept := ["Continue the review set (1 gathered)"] + TAIL
	if not _press(station,again) or not _listing(station,folder,NAMES,held,SUBS,kept): return false
	# The same file a second time is refused by the set's own rule, and nothing is added.
	if not _press(station,"Open app.gd for review") or not _press(station,READ) or not _press(station,"Preview source review"): return false
	station.status.text = ""
	if not _press(station,ADD) or station.status.text != "Two files have the label app.gd. Give each its own." or station.title.text != APPROVE: return false
	if not _press(station,"Cancel and discard paste") or not _button(station,"Continue the review set (1 gathered)"): return false
	# Forgetting the folder keeps what was gathered, and the set offers the chooser again.
	if not _press(station,again) or not _press(station,"Forget this folder") or _mentions(station,"List "): return false
	if not _press(station,"Continue the review set (1 gathered)") or station.title.text != SET or _mentions(station,"List "): return false
	if not _pick(station,"Add files from one folder",folder) or station.title.text != CHOSEN or not _press(station,LIST) or not _listing(station,folder,NAMES,held,SUBS,kept): return false
	if not _take(station,"notes.md","docs/notes.md") or station.status.text != "Gathered docs/notes.md. Nothing was counted or saved.": return false
	if not _press(station,again) or not _listing(station,folder,NAMES,held,SUBS,["Continue the review set (2 gathered)"] + TAIL): return false
	if not _take(station,"README.TXT","README.TXT") or station.title.text != SET: return false
	if station.info.text != "3 of 8 files gathered. Their text is kept only while this window is open. One approval counts them all and checks each against the four fixed text patterns.": return false
	if not _press(station,"Approve these exact files and count (3)") or station.status.text != "Saved a redacted report of the gathered files.": return false
	return station.title.text == REVIEW and _button(station,again) and _shows(station,"docs/notes.md · 3 lines")

# After a restart the report is there and the folder is not.
func _forgotten(station: Node) -> bool:
	if not _terminal(station) or _mentions(station,"List ") or _mentions(station,"Continue the review set"): return false
	return _button(station,CHOOSE) and _shows(station,"app.gd · 4 lines") and _shows(station,"docs/notes.md · 3 lines") and _shows(station,"README.TXT · 2 lines")

# One press lists one subfolder by name; nothing below it is entered until asked, and the way back up
# is one press per folder. Opening a name below asks the same question a file at the top gets.
func _stepped(station: Node, folder: String) -> bool:
	var root := folder.get_file()
	var sub := folder.path_join("sub")
	if not _list(station,folder) or not _press(station,"List subfolder sub") or not _listing(station,sub,["inner.gd"],SUB,["deeper"],TAIL,root): return false
	if not _press(station,"Back to Local Review") or station.title.text != REVIEW: return false
	var again := "List %s/sub again" % root
	var at := _buttons(station)
	if at.find(again) < 0 or at.find(again) != at.find(CHOOSE) + 1: return false
	if not _press(station,again) or not _listing(station,sub,["inner.gd"],SUB,["deeper"],TAIL,root): return false
	if not _press(station,"Open inner.gd for review") or station.title.text != FILE or station.info.text != FILE_HELP: return false
	if _labels(station) != [sub.path_join("inner.gd")] or _buttons(station) != [READ,BACK]: return false
	if not _press(station,BACK) or not _listing(station,sub,["inner.gd"],SUB,["deeper"],TAIL,root): return false
	if not _press(station,"List subfolder deeper") or not _listing(station,sub.path_join("deeper"),["leaf.md"],DEEPER,[],TAIL,"sub"): return false
	if not _press(station,"Back up to sub") or not _listing(station,sub,["inner.gd"],SUB,["deeper"],TAIL,root): return false
	if not _press(station,"Back up to %s" % root) or not _listing(station,folder,NAMES,SITE): return false
	return _press(station,"List subfolder pkg.gd") and _listing(station,folder.path_join("pkg.gd"),["inner.gd"],KINDS + INSIDE % "pkg.gd",[],TAIL,root)

# The two readers asked directly for what no listing offers: a way up or out, a hidden step, a name
# with a backslash, a link, a place too deep. Each is refused with one sentence; the driver's watches
# on the folders outside say nothing there was opened. Three plain asks show the stage can pass.
func _guarded(folder: String) -> bool:
	if folder.is_empty(): return false
	for inside: String in ["..","sub/..","sub/../..","sub/../../outside","../outside","sub/.secret","sub\\..","sub\\deeper",
			"sub\\..\\..\\outside","sub//deeper","/sub","sub/","sub/deeper/","missing","app.gd","linkdir","sub/out.gd","a/b/c/d/e/f/g/h/i"]:
		if not _refusal(ScopedText.list_selected_folder(folder,inside),CLOSED): return false
		if not _refusal(ScopedText.read_listed_source(folder,inside,"inner.gd"),UNREAD): return false
	for name: String in ["","..",".env",".hidden.gd","sub/inner.gd","../outside/secret.gd","sub\\inner.gd",
			"sub\\..\\..\\outside\\secret.gd","link.gd","dangling.md","missing.gd","pipe.gd","sub"]:
		if not _refusal(ScopedText.read_listed_source(folder,"",name),UNREAD): return false
	if not _refusal(ScopedText.read_listed_source(folder,"","data.json"),"Choose one non-hidden file with a supported text extension."): return false
	if not _refusal(ScopedText.read_listed_source(folder,"sub","out.gd"),UNREAD): return false
	var inner := ScopedText.read_listed_source(folder,"sub","inner.gd")
	if inner.get("name") != "sub/inner.gd" or inner.get("text") != "# FOLDER_MARKER_15 inner\n": return false
	if ScopedText.read_listed_source(folder,"sub/deeper","leaf.md").get("name") != "sub/deeper/leaf.md": return false
	var listed := ScopedText.list_selected_folder(folder,"sub")
	return Array(listed.get("files",[])) == ["inner.gd"] and Array(listed.get("folders",[])) == ["deeper"]

# Files taken from two folders below the selected one and from a folder named like a file: each is
# offered under its path below the selected folder, so two files of one name keep apart.
func _taken_below(station: Node, folder: String) -> bool:
	var root := folder.get_file()
	var sub := folder.path_join("sub")
	var same := "\nIn the review set under the same name: %s."
	if not _list(station,folder) or not _press(station,"List subfolder sub") or not _take(station,"inner.gd","sub/inner.gd","sub/inner.gd"): return false
	if station.title.text != SET or station.status.text != "Gathered sub/inner.gd. Nothing was counted or saved.": return false
	var one: Array = ["Continue the review set (1 gathered)"] + TAIL
	var two: Array = ["Continue the review set (2 gathered)"] + TAIL
	if not _press(station,"List %s/sub again" % root) or not _listing(station,sub,["inner.gd"],SUB + same % "sub/inner.gd",["deeper"],one,root): return false
	if not _press(station,"List subfolder deeper") or not _take(station,"leaf.md","sub/deeper/leaf.md","sub/deeper/leaf.md"): return false
	if station.status.text != "Gathered sub/deeper/leaf.md. Nothing was counted or saved.": return false
	if not _press(station,"List %s/sub/deeper again" % root) or not _listing(station,sub.path_join("deeper"),["leaf.md"],DEEPER + same % "sub/deeper/leaf.md",[],two,"sub"): return false
	if not _press(station,"Back up to sub") or not _listing(station,sub,["inner.gd"],SUB + same % "sub/inner.gd",["deeper"],two,root): return false
	if not _press(station,"Back up to %s" % root) or not _listing(station,folder,NAMES,SITE,SUBS,two): return false
	if not _press(station,"List subfolder pkg.gd") or not _take(station,"inner.gd","pkg.gd/inner.gd","pkg.gd/inner.gd") or station.title.text != SET: return false
	if station.info.text != "3 of 8 files gathered. Their text is kept only while this window is open. One approval counts them all and checks each against the four fixed text patterns.": return false
	if not _press(station,"Approve these exact files and count (3)") or station.status.text != "Saved a redacted report of the gathered files.": return false
	return station.title.text == REVIEW and _shows(station,"sub/inner.gd · 2 lines") and _shows(station,"sub/deeper/leaf.md · 2 lines") and _shows(station,"pkg.gd/inner.gd · 3 lines")

# Eight folders down is as far as a listing goes. The ninth is told of, not offered and not entered,
# and choosing the eighth as its own folder is the way on.
func _deep(station: Node, chain: String) -> bool:
	if not _list(station,chain,["top.gd"],KINDS + ONE,["d1"]): return false
	var inside := ""
	for n in range(1,9):
		inside = "d%d" % n if n == 1 else "%s/d%d" % [inside,n]
		var folders: Array = ["d%d" % (n + 1)] if n < 8 else []
		var rows: String = KINDS + INSIDE % inside + (ONE if n < 8 else TOO_DEEP)
		if not _press(station,"List subfolder d%d" % n): return false
		if not _listing(station,chain.path_join(inside),["f%d.gd" % n],rows,folders,TAIL,chain.get_file() if n == 1 else "d%d" % (n - 1)): return false
	var deepest := chain.path_join(inside)
	if not _press(station,"Open f8.gd for review") or station.title.text != FILE or _labels(station) != [deepest.path_join("f8.gd")] or _buttons(station) != [READ,BACK]: return false
	if not _press(station,READ) or station.title.text != SNAPSHOT or _line(station).text != inside + "/f8.gd": return false
	if _text(station).editable or _text(station).text != "# FOLDER_MARKER_15 f8\n": return false
	if not _press(station,"Preview source review") or station.title.text != APPROVE: return false
	if not _press(station,"Cancel and discard paste") or station.title.text != REVIEW or not _button(station,"List %s/%s again" % [chain.get_file(),inside]): return false
	if not _refusal(ScopedText.list_selected_folder(chain,inside + "/d9"),CLOSED): return false
	if not _refusal(ScopedText.read_listed_source(chain,inside + "/d9","f9.gd"),UNREAD): return false
	return _pick(station,CHOOSE,deepest) and station.title.text == CHOSEN and _press(station,LIST) and _listing(station,deepest,["f8.gd"],KINDS + ONE,["d9"])

# A folder the listing offered becomes a link to a folder outside before it is entered, and a folder
# already entered is swapped for such a link before a file below it is read. Neither is followed:
# each is refused, and the listing falls back to the selected folder and says why.
func _turned(station: Node, turn: String, outside: String) -> bool:
	if outside.is_empty() or not _list(station,turn,["top.gd"],KINDS + SOME % 2,["in","side"]): return false
	var far := outside.path_join("dir")
	var side := turn.path_join("side")
	if DirAccess.remove_absolute(side.path_join("s.gd")) != OK or DirAccess.remove_absolute(side) != OK or DirAccess.open(turn).create_link(far,side) != OK: return false
	station.status.text = ""
	if not _press(station,"List subfolder side") or station.status.text != "side: " + CLOSED: return false
	if not _listing(station,turn,["top.gd"],KINDS + ONE + "\nLeft out: 1 link, 0 other names.",["in"]): return false
	var inner := turn.path_join("in")
	if not _press(station,"List subfolder in") or not _listing(station,inner,["x.gd"],KINDS + INSIDE % "in" + ONE,["deep"],TAIL,turn.get_file()): return false
	if not _press(station,"List subfolder deep") or not _listing(station,inner.path_join("deep"),["y.gd"],KINDS + INSIDE % "in/deep",[],TAIL,"in"): return false
	if not _press(station,"Open y.gd for review") or station.title.text != FILE or _labels(station) != [inner.path_join("deep/y.gd")]: return false
	if DirAccess.rename_absolute(inner,turn.path_join("was")) != OK or DirAccess.open(turn).create_link(far,inner) != OK: return false
	station.status.text = ""
	if not _press(station,READ) or station.status.text != UNREAD or station.title.text != FILE: return false
	if not _press(station,BACK) or station.status.text != "in/deep: " + CLOSED + " This is the selected folder instead.": return false
	return _listing(station,turn,["top.gd"],KINDS + ONE + "\nLeft out: 2 links, 0 other names.",["was"])

# Asking for the whole folder is a screen of its own: it says what one press will do and lists
# nothing. Both ways back leave the folder as it was, and it is not held. The driver checks that
# nothing at all was opened.
func _tree_asked(station: Node, folder: String) -> bool:
	if folder.is_empty() or not _terminal(station) or not _pick(station,CHOOSE,folder): return false
	if station.title.text != CHOSEN or _buttons(station) != [LIST,WHOLE,SEEK,"Back without listing"] or not _press(station,WHOLE): return false
	if station.title.text != ASK or station.info.text != TREE_HELP or _labels(station) != [folder] or _buttons(station) != [WALK,ASK_BACK]: return false
	if not _press(station,ASK_BACK) or station.title.text != CHOSEN or station.info.text != HELP or _labels(station) != [folder]: return false
	if not _press(station,WHOLE) or station.title.text != ASK or not _press(station,ASK_BACK): return false
	return _press(station,"Back without listing") and station.title.text == REVIEW and not _mentions(station,"List ")

# One press lists the chosen folder and the three folders below it, names only, and says what was
# left out of all four. Each folder then has a button to its own ordinary listing, which is where a
# file is opened. The folder is held as after any listing, and a review set is offered from here too.
func _tree_site(station: Node, folder: String) -> bool:
	var again := "List %s again" % folder.get_file()
	var notes := ALL + "\nLeft out: 4 links, 8 other names."
	var lines := ["Selected folder: " + ", ".join(PackedStringArray(NAMES)),"pkg.gd: inner.gd","sub: inner.gd","sub/deeper: leaf.md"]
	var own := ["","pkg.gd","sub","sub/deeper"]
	if not _walk(station,folder) or not _tree(station,folder,11,4,notes,lines,own): return false
	if not _press(station,"Back to Local Review") or station.title.text != REVIEW: return false
	var at := _buttons(station)
	if at.find(again) != at.find(CHOOSE) + 1 or at.find(CHOOSE) < 1: return false
	if not _walk(station,folder) or not _press(station,"List sub/deeper on its own"): return false
	if not _listing(station,folder.path_join("sub/deeper"),["leaf.md"],DEEPER,[],TAIL,"sub"): return false
	if not _walk(station,folder) or not _press(station,OWN) or not _listing(station,folder,NAMES,SITE): return false
	if not _walk(station,folder) or not _press(station,"List pkg.gd on its own"): return false
	if not _listing(station,folder.path_join("pkg.gd"),["inner.gd"],KINDS + INSIDE % "pkg.gd",[],TAIL,folder.get_file()): return false
	# One file taken from the selected folder's own listing: the whole listing then offers the set.
	if not _press(station,"Back up to %s" % folder.get_file()) or not _listing(station,folder,NAMES,SITE): return false
	if not _take(station,"app.gd","app.gd") or station.title.text != SET: return false
	if not _pick(station,"Add files from one folder",folder) or station.title.text != CHOSEN or not _press(station,WHOLE) or not _press(station,WALK): return false
	if not _tree(station,folder,11,4,notes,lines,own,["Continue the review set (1 gathered)"] + TAIL): return false
	# Forgetting the folder from here keeps what was gathered and holds no folder.
	station.status.text = ""
	if not _press(station,"Forget this folder") or station.title.text != REVIEW or station.status.text != "Forgot the folder. Nothing in it was changed.": return false
	return not _mentions(station,"List ") and _button(station,"Continue the review set (1 gathered)")

# Eight folders down is listed by the same press. The ninth is counted and not entered.
func _tree_deep(station: Node, folder: String) -> bool:
	var lines := ["Selected folder: top.gd"]
	var own := [""]
	var inside := ""
	for number in range(1,9):
		inside = "d%d" % number if inside.is_empty() else "%s/d%d" % [inside,number]
		lines.append("%s: f%d.gd" % [inside,number])
		own.append(inside)
	return _walk(station,folder) and _tree(station,folder,9,9,"\n1 subfolder more than 8 folders down was not entered.",lines,own)

# Each limit of the one press, from both sides of its edge: 64 folders, the 24 subfolders one
# listing offers, 256 file names and the 64 names one folder lists. Then a folder with no source
# file anywhere, and one whose subfolder cannot be listed: that one says why beside its name, has no
# button, and the rest is still listed. A link to a folder outside, one folder down, is counted and
# not entered.
func _tree_edges(station: Node, work: String) -> bool:
	if work.is_empty(): return false
	var names: Array = []
	for number in 64: names.append("s%02d.gd" % number)
	var all := ", ".join(PackedStringArray(names))
	for name: String in ["f64","f65"]:
		var lines := ["Selected folder: top.gd","a: no source file","b: no source file","c: no source file"]
		var own := ["","a","b","c"]
		for parent: String in ["a","b","c"]:
			for number in (12 if parent == "c" else 24):
				lines.append("%s/x%02d: no source file" % [parent,number])
				own.append("%s/x%02d" % [parent,number])
		var notes := ALL if name == "f64" else "\nStopped at 64 folders: 1 more folder was found and not entered."
		if not _walk(station,work.path_join(name)) or not _tree(station,work.path_join(name),1,64,notes,lines,own): return false
	var past := {24:ALL,25:"\n1 subfolder beyond the 24 a listing offers was not entered.",27:"\n3 subfolders beyond the 24 a listing offers were not entered."}
	for count: int in past:
		var lines := ["Selected folder: top.gd"]
		var own := [""]
		for number in 24:
			lines.append("w%02d: no source file" % number)
			own.append("w%02d" % number)
		var folder := work.path_join("wide%d" % count)
		if not _walk(station,folder) or not _tree(station,folder,1,25,past[count],lines,own): return false
	var three := ["p1: " + all,"p2: " + all,"p3: " + all]
	var five := ["","p1","p2","p3","p4"]
	var more := "\n%s in these folders than the names listed here: a folder lists 64 names and the whole listing 256."
	var folder := work.path_join("f256")
	if not _walk(station,folder) or not _tree(station,folder,256,5,ALL,["Selected folder: no source file"] + three + ["p4: " + all],five): return false
	folder = work.path_join("f257")
	var short := ", ".join(PackedStringArray(names.slice(0,63)))
	if not _walk(station,folder) or not _tree(station,folder,256,5,ALL + more % "1 more source file is",["Selected folder: top.gd"] + three + ["p4: " + short],five): return false
	folder = work.path_join("f300")
	var stopped := "\nStopped at 256 file names: 1 more folder was found and not entered."
	if not _walk(station,folder) or not _tree(station,folder,256,5,stopped,["Selected folder: no source file"] + three + ["p4: " + all],five): return false
	folder = work.path_join("most")
	if not _walk(station,folder) or not _tree(station,folder,64,1,NONE + more % "3 more source files are",["Selected folder: " + all],[""]): return false
	folder = work.path_join("bare")
	if not _walk(station,folder) or not _tree(station,folder,0,2,ALL + "\nLeft out: 1 link, 1 other name.",["Selected folder: no source file","sub: no source file"],["","sub"]): return false
	folder = work.path_join("mixed")
	var unlisted := "\n1 folder could not be listed. The reason is beside its name.\nLeft out: 1 link, 0 other names."
	return _walk(station,folder) and _tree(station,folder,2,2,unlisted,["Selected folder: top.gd","big: " + OVER_NAMES,"ok: x.gd"],["","ok"])

# What is not one plain folder is refused by the whole listing too, with the same reason. The ask
# stays on screen and no folder is held.
func _tree_refused(station: Node, work: String) -> bool:
	if work.is_empty() or not _terminal(station): return false
	var hidden := "Choose one non-hidden folder."
	var refusals := {"field site":hidden,"res://src":hidden,"user://":hidden,work.path_join(".cache"):hidden,
		work.path_join("missing"):CLOSED,work.path_join("field site/app.gd"):CLOSED,work.path_join("crowded"):OVER_NAMES}
	for path: String in refusals:
		if not _refusal(ScopedText.list_selected_tree(path),refusals[path]): return false
		if not _pick(station,CHOOSE,path) or station.title.text != CHOSEN or not _press(station,WHOLE) or station.title.text != ASK: return false
		station.status.text = ""
		if not _press(station,WALK) or station.status.text != refusals[path] or station.title.text != ASK or _buttons(station) != [WALK,ASK_BACK]: return false
		if not _press(station,ASK_BACK) or not _press(station,"Back without listing") or station.title.text != REVIEW or _mentions(station,"List "): return false
	return true

# Asked to search the whole folder, the app says what one press would open and offers one box for the
# word. Nothing is looked at. The box takes 40 characters and no more, a word typed and left is gone,
# and both ways back leave the folder as it was, not held. The driver checks that nothing was opened.
func _search_asked(station: Node, folder: String) -> bool:
	if not _seek_ask(station,folder): return false
	if not _press(station,ASK_BACK) or station.title.text != CHOSEN or station.info.text != HELP or _labels(station) != [folder] or _buttons(station) != [LIST,WHOLE,SEEK,"Back without listing"]: return false
	if not _press(station,SEEK) or station.title.text != SEEK_ASK: return false
	_line(station).text = "x".repeat(41)
	if _line(station).text != "x".repeat(40): return false
	if not _press(station,ASK_BACK) or not _press(station,SEEK) or _line(station).text != "" or _labels(station) != [folder,SEEK_RULES]: return false
	return _press(station,ASK_BACK) and _press(station,"Back without listing") and station.title.text == REVIEW and not _mentions(station,"List ")

# One typed word and one press: every file the whole listing names is opened and looked through, and
# the screen shows names, counts and line numbers. No line of a file is on it. The three files a
# single read would refuse are named with the same reason. A folder with a match is one press from
# its own listing, the folder is held as after any listing, and a review set is offered from here too.
func _search_site(station: Node, folder: String) -> bool:
	var again := "List %s again" % folder.get_file()
	var notes := "\n3 listed files were not read. The reasons are beside their names." + SEEK_ALL + "\nLeft out: 4 links, 8 other names."
	var unread := ["big.py: This file is larger than the 64 KiB search limit.","empty.md: " + EMPTY,"zero.txt: Choose a small UTF-8 text file."]
	var hits := ["app.gd: 1 line (2)","my notes.md: 1 line (1)","pkg.gd/inner.gd: 1 line (1)","sub/inner.gd: 1 line (1)","sub/deeper/leaf.md: 1 line (1)"]
	var read := "the 8 files read in 4 folders."
	# Typed in lower case with spaces around it; the files hold it in upper case.
	if not _seek(station,folder,"  folder_marker_15 "): return false
	if not _found(station,folder,"\"folder_marker_15\" is on 5 lines, in 5 of " + read + SEEK_KEPT + SEEK_OPEN,notes,hits,unread,["","pkg.gd","sub","sub/deeper"]): return false
	if not _press(station,"Back to Local Review") or station.title.text != REVIEW: return false
	var at := _buttons(station)
	if at.find(again) != at.find(CHOOSE) + 1 or at.find(CHOOSE) < 1: return false
	# A phrase no line holds: the same files are read or named as not read, and no folder has a button.
	if not _seek(station,folder,"zebra crossing") or not _found(station,folder,"No line holds \"zebra crossing\" in " + read + SEEK_KEPT,notes,[],unread,[]): return false
	# Another word is asked for from the result, in an empty box.
	if not _press(station,SEEK_AGAIN) or station.title.text != SEEK_ASK or _line(station).text != "" or _labels(station) != [folder,SEEK_RULES] or _buttons(station) != [SEEK_GO,SEEK_GO_WORD,SEEK_GO_PATTERN,ASK_BACK]: return false
	_line(station).text = "marker_15 leaf"
	if not _press(station,SEEK_GO) or not _found(station,folder,"\"marker_15 leaf\" is on 1 line, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,notes,["sub/deeper/leaf.md: 1 line (1)"],unread,["sub/deeper"]): return false
	if not _press(station,"List sub/deeper on its own") or not _listing(station,folder.path_join("sub/deeper"),["leaf.md"],DEEPER,[],TAIL,"sub"): return false
	# One file taken from the selected folder's own listing: the search then offers the set.
	if not _seek(station,folder,"FIXME") or not _found(station,folder,"\"FIXME\" is on 1 line, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,notes,["notes.md: 1 line (2)"],unread,[""]): return false
	if not _press(station,OWN) or not _listing(station,folder,NAMES,SITE) or not _take(station,"notes.md","notes.md") or station.title.text != SET: return false
	if not _pick(station,"Add files from one folder",folder) or station.title.text != CHOSEN or not _press(station,SEEK) or station.title.text != SEEK_ASK: return false
	_line(station).text = "fixme"
	if not _press(station,SEEK_GO) or not _found(station,folder,"\"fixme\" is on 1 line, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,notes,["notes.md: 1 line (2)"],unread,[""],["Continue the review set (1 gathered)"] + TAIL): return false
	station.status.text = ""
	if not _press(station,"Forget this folder") or station.title.text != REVIEW or station.status.text != "Forgot the folder. Nothing in it was changed.": return false
	return not _mentions(station,"List ") and _button(station,"Continue the review set (1 gathered)")

# Eight folders down is read by the same press. The ninth is counted and not entered.
func _search_deep(station: Node, folder: String) -> bool:
	var hits := ["top.gd: 1 line (1)"]
	var own := [""]
	var inside := ""
	for number in range(1,9):
		inside = "d%d" % number if inside.is_empty() else "%s/d%d" % [inside,number]
		hits.append("%s/f%d.gd: 1 line (1)" % [inside,number])
		own.append(inside)
	var info := "\"Marker_15\" is on 9 lines, in 9 of the 9 files read in 9 folders." + SEEK_KEPT + SEEK_OPEN
	return _seek(station,folder,"Marker_15") and _found(station,folder,info,"\n1 subfolder more than 8 folders down was not entered.",hits,[],own)

# What a match is: the typed characters anywhere in a line, in either case, counted once for a line
# however often the line holds them. A file shows its first eight line numbers and says so. A phrase
# is matched whole. Then a folder where no listed file can be read, beside one that cannot be listed.
func _search_edges(station: Node, work: String) -> bool:
	var folder := work.path_join("seek")
	var notes := "\n2 listed files were not read. The reasons are beside their names." + SEEK_ALL + "\nLeft out: 0 links, 1 other name."
	var read := "the 5 files read in 2 folders."
	# A file over the limit and one that is not text hold the word on every line and are not looked through.
	var skipped := ["huge.txt: This file is larger than the 64 KiB search limit.","nul.md: Choose a small UTF-8 text file."]
	var hits := ["Mixed.md: 2 lines (1, 3)","long.gd: 12 lines (first 8: 1, 2, 3, 4, 5, 6, 7, 8)","part.txt: 1 line (1)","low/deep.py: 1 line (2)"]
	if not _seek(station,folder,"needle") or not _found(station,folder,"\"needle\" is on 16 lines, in 4 of " + read + SEEK_KEPT + SEEK_OPEN,notes,hits,skipped,["","low"]): return false
	if not _seek(station,folder,"The Needle") or not _found(station,folder,"\"The Needle\" is on 1 line, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,notes,["low/deep.py: 1 line (2)"],skipped,["low"]): return false
	# Each word is in the same file, on different lines: a phrase is looked for whole, in one line.
	if not _seek(station,folder,"first again") or not _found(station,folder,"No line holds \"first again\" in " + read + SEEK_KEPT,notes,[],skipped,[]): return false
	# The shortest and the longest word that may be used are both looked for.
	if not _seek(station,folder,"ne") or not _found(station,folder,"\"ne\" is on 16 lines, in 4 of " + read + SEEK_KEPT + SEEK_OPEN,notes,hits,skipped,["","low"]): return false
	var longest := "x".repeat(40)
	if not _seek(station,folder,longest) or not _found(station,folder,"No line holds \"%s\" in " % longest + read + SEEK_KEPT,notes,[],skipped,[]): return false
	# One file read and one not, in a folder with nothing below it: each sentence in the singular.
	var lone := work.path_join("lone")
	if not _seek(station,lone,"needle") or not _found(station,lone,"\"needle\" is on 1 line, in 1 of the 1 file read in 1 folder." + SEEK_KEPT + SEEK_OPEN,"\n1 listed file was not read. The reason is beside its name." + SEEK_NONE,["kept.md: 1 line (1)"],["void.md: " + EMPTY],[""]): return false
	folder = work.path_join("mixed")
	notes = "\n2 listed files were not read. The reasons are beside their names.\n1 folder could not be listed. The reason is beside its name.\nLeft out: 1 link, 0 other names."
	var unread := ["top.gd: " + EMPTY,"big: " + OVER_NAMES,"ok/x.gd: " + EMPTY]
	return _seek(station,folder,"needle") and _found(station,folder,"No file was read in 2 folders, so nothing was looked for." + SEEK_KEPT,notes,[],unread,[])

# A word that may not be used opens nothing, and neither does a place that is not one plain folder,
# which is refused with the listing's own reason. The ask stays on screen and no folder is held.
func _search_refused(station: Node, work: String) -> bool:
	if work.is_empty() or not _terminal(station): return false
	var site := work.path_join("field site")
	var words := {"":SEEK_WORD,"  ":SEEK_WORD,"a":SEEK_WORD," b ":SEEK_WORD,"x".repeat(41):SEEK_WORD,"two\nlines":SEEK_LINE,"two\rlines":SEEK_LINE}
	for word: String in words:
		if not _refusal(ScopedText.search_selected_tree(site,word),words[word]): return false
	if not _seek_ask(station,site): return false
	for word: String in [""," ","a"," b "]:
		_line(station).text = word
		station.status.text = ""
		if not _press(station,SEEK_GO) or station.status.text != SEEK_WORD or station.title.text != SEEK_ASK or _labels(station) != [site,SEEK_RULES] or _buttons(station) != [SEEK_GO,SEEK_GO_WORD,SEEK_GO_PATTERN,ASK_BACK]: return false
	if not _press(station,ASK_BACK) or not _press(station,"Back without listing") or station.title.text != REVIEW or _mentions(station,"List "): return false
	var hidden := "Choose one non-hidden folder."
	var refusals := {"field site":hidden,"res://src":hidden,"user://":hidden,work.path_join(".cache"):hidden,
		work.path_join("missing"):CLOSED,work.path_join("field site/app.gd"):CLOSED,work.path_join("crowded"):OVER_NAMES}
	for path: String in refusals:
		if not _refusal(ScopedText.search_selected_tree(path,"needle"),refusals[path]): return false
		if not _pick(station,CHOOSE,path) or station.title.text != CHOSEN or not _press(station,SEEK) or station.title.text != SEEK_ASK: return false
		_line(station).text = "needle"
		station.status.text = ""
		if not _press(station,SEEK_GO) or station.status.text != refusals[path] or station.title.text != SEEK_ASK or _buttons(station) != [SEEK_GO,SEEK_GO_WORD,SEEK_GO_PATTERN,ASK_BACK]: return false
		if not _press(station,ASK_BACK) or not _press(station,"Back without listing") or station.title.text != REVIEW or _mentions(station,"List "): return false
	return true

# A second press on the search screen opens the same files again and shows the lines that hold the
# word, each under its file's name and behind its own line number. The files hold what they held, in
# their own upper and lower case. Each way back reads afresh, another word is asked for in an empty
# box, and a folder with a shown line is one press from its own listing.
func _lines_site(station: Node, folder: String) -> bool:
	var notes := "\n3 listed files were not read. The reasons are beside their names." + SEEK_ALL + "\nLeft out: 4 links, 8 other names."
	var unread := ["big.py: This file is larger than the 64 KiB search limit.","empty.md: " + EMPTY,"zero.txt: Choose a small UTF-8 text file."]
	var hits := ["app.gd: 1 line (2)","my notes.md: 1 line (1)","pkg.gd/inner.gd: 1 line (1)","sub/inner.gd: 1 line (1)","sub/deeper/leaf.md: 1 line (1)"]
	var files := ["app.gd: 1 line\nline 2: # TODO FOLDER_MARKER_15 wire the door","my notes.md: 1 line\nline 1: # FOLDER_MARKER_15 spaced","pkg.gd/inner.gd: 1 line\nline 1: # FOLDER_MARKER_15 pkg",
		"sub/inner.gd: 1 line\nline 1: # FOLDER_MARKER_15 inner","sub/deeper/leaf.md: 1 line\nline 1: # FOLDER_MARKER_15 leaf"]
	var own := ["","pkg.gd","sub","sub/deeper"]
	var read := "the 8 files read in 4 folders."
	var said := "\"folder_marker_15\" is on 5 lines, in 5 of " + read
	if not _seek(station,folder,"  folder_marker_15 "): return false
	for round in 2:
		if not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,hits,unread,own) or not _press(station,SEEK_SHOW): return false
		if not _shown(station,folder,said + " All 5 are shown below." + LINES_ONLY + SEEK_OPEN,notes,files,[],unread,own): return false
		if round == 0 and not _press(station,SEEK_NUMBERS): return false
	if not _press(station,SEEK_AGAIN) or station.title.text != SEEK_ASK or _line(station).text != "" or _labels(station) != [folder,SEEK_RULES] or _buttons(station) != [SEEK_GO,SEEK_GO_WORD,SEEK_GO_PATTERN,ASK_BACK]: return false
	# Typed in upper case: the one line is shown as the file holds it, and said in the singular.
	_line(station).text = "marker_15 LEAF"
	said = "\"marker_15 LEAF\" is on 1 line, in 1 of " + read
	if not _press(station,SEEK_GO) or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,["sub/deeper/leaf.md: 1 line (1)"],unread,["sub/deeper"]): return false
	if not _press(station,SEEK_SHOW) or not _shown(station,folder,said + " It is shown below." + LINES_ONLY + SEEK_OPEN,notes,["sub/deeper/leaf.md: 1 line\nline 1: # FOLDER_MARKER_15 leaf"],[],unread,["sub/deeper"]): return false
	if not _press(station,"List sub/deeper on its own") or not _listing(station,folder.path_join("sub/deeper"),["leaf.md"],DEEPER,[],TAIL,"sub"): return false
	station.status.text = ""
	if not _press(station,"Forget this folder") or station.title.text != REVIEW or station.status.text != "Forgot the folder. Nothing in it was changed.": return false
	return not _mentions(station,"List ")

# What a shown line is, one line at a time and then on the screen: the spaces and control characters
# at its ends gone, a tab one space, every character that could start or reorder a row a middle dot,
# and a line over 120 characters cut to the 120 around the first place it holds the word. Then the
# two limits: the first eight found lines of one file, and 64 lines on one screen, with every file
# past them still named.
func _lines_edges(station: Node, work: String) -> bool:
	var wide := "a".repeat(200) + " PIN " + "b".repeat(195)
	var cuts := [["  \tpin\twith tab  \r","pin with tab",1,12,12],[wide,"a".repeat(29) + " PIN " + "b".repeat(86),172,291,400],
		["pin" + "c".repeat(150),"pin" + "c".repeat(117),1,120,153],["d".repeat(150) + "pin","d".repeat(117) + "pin",34,153,153],
		["e".repeat(117) + "pin","e".repeat(117) + "pin",1,120,120],["f".repeat(118) + "pin","f".repeat(117) + "pin",2,121,121],
		["x".repeat(140) + "Pin" + "y".repeat(140) + "pin","x".repeat(30) + "Pin" + "y".repeat(87),111,230,286]]
	for cut: Array in cuts:
		var made := ScopedText.found_line(cut[0],"pin")
		if made.size() != 5 or made.text != cut[1] or made.first != cut[2] or made.last != cut[3] or made.of != cut[4] or made.swapped != 0: return false
	# A phrase of 40 characters at the end of a long line is whole inside the cut.
	var phrase := "the longest phrase a search may be given"
	var long := ScopedText.found_line("z".repeat(300) + phrase.to_upper(),phrase)
	if phrase.length() != 40 or long.text != "z".repeat(80) + phrase.to_upper() or long.first != 221 or long.last != 340 or long.of != 340: return false
	for code: int in [1,8,10,11,12,13,27,31,127,133,159,0x61C,0x200E,0x200F,0x2028,0x2029,0x202A,0x202B,0x202C,0x202D,0x202E,0x2066,0x2067,0x2068,0x2069]:
		var made := ScopedText.found_line("pin" + String.chr(code) + "end","pin")
		if made.text != "pin·end" or made.swapped != 1 or made.of != 7: return false
	for code: int in [32,126,160,0xB7,0x61B,0x61D,0x200B,0x200D,0x2010,0x2027,0x202F,0x2065,0x206A,0x5D0,0x1F600]:
		var kept := "pin" + String.chr(code) + "end"
		var made := ScopedText.found_line(kept,"pin")
		if made.text != kept or made.swapped != 0: return false
	if ScopedText.found_line("pin\tend","pin").text != "pin end" or ScopedText.found_line("pin\tend","pin").swapped != 0: return false
	# Asked for without the lines, the search gives none; a word that may not be used opens nothing either way.
	var folder := work.path_join("shown")
	var plain := ScopedText.search_selected_tree(folder,"pin")
	if plain.has("error") or plain.has("shown") or plain.lines != 26 or plain.rows[0].hits[0].has("shown"): return false
	var full := ScopedText.search_selected_tree(folder,"PIN",true)
	if full.has("error") or full.shown != 22 or full.lines != 26 or full.rows[0].hits[3].shown.size() != 8 or full.rows[0].hits[3].at.size() != 8 or full.rows[0].hits[3].lines != 12: return false
	# The word is looked for in a line as the search holds it, in lower case, however it was typed.
	if full.rows[0].hits[1].shown[0].first != 172 or full.rows[0].hits[1].shown[0].last != 291 or full.rows[0].hits[1].shown[0].text != cuts[1][1]: return false
	if not _refusal(ScopedText.search_selected_tree(folder,"a",true),SEEK_WORD) or not _refusal(ScopedText.search_selected_tree(work.path_join("missing"),"pin",true),CLOSED): return false
	var hits := ["crlf.py: 2 lines (2, 3)","cut.txt: 5 lines (1, 2, 3, 4, 5)","forge.md: 2 lines (1, 2)","many.gd: 12 lines (first 8: 1, 2, 3, 4, 5, 6, 7, 8)","marks.md: 4 lines (1, 2, 3, 4)","low/deep.md: 1 line (1)"]
	var many := PackedStringArray(["many.gd: 12 lines, the first 8 shown"])
	for number in range(1,9): many.append("line %d: # pin %d" % [number,number])
	var files := ["crlf.py: 2 lines\nline 2: # a PIN here\nline 3: Pin = 2",
		"cut.txt: 5 lines\nline 1, characters 172 to 291 of 400: %s\nline 2, characters 1 to 120 of 153: %s\nline 3, characters 34 to 153 of 153: %s\nline 4: %s\nline 5, characters 2 to 121 of 121: %s" % [cuts[1][1],cuts[2][1],cuts[3][1],cuts[4][1],cuts[5][1]],
		"forge.md: 2 lines\nline 1: pin·notes.md: 3 lines\nline 2: pin·line 9: forged","\n".join(many),
		"marks.md: 4 lines\nline 1: pin with tab\nline 2: pin ·[31mred·" + " ·".repeat(10) + " end\nline 3: pin··mid\nline 4: pin lead·","low/deep.md: 1 line\nline 1: deep pin"]
	var said := "\"pin\" is on 26 lines, in 6 of the 6 files read in 2 folders."
	if not _seek(station,folder,"pin") or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,SEEK_ALL,hits,[],["","low"]) or not _press(station,SEEK_SHOW): return false
	if not _shown(station,folder,said + " 22 of them are shown below: at most 8 from one file and 64 in all." + LINES_ONLY + SEEK_OPEN,SEEK_ALL,files,[],[],["","low"],17): return false
	# 74 found lines in eleven files: 64 are shown, the file the limit falls in says how many, and the rest are named.
	folder = work.path_join("flood")
	files = []
	for number in range(1,9):
		var name := "c" if number == 8 else "b%d" % number
		var count := 7 if number == 8 else 8
		var rows := PackedStringArray(["%s.md: %d lines" % [name,count]])
		for line in range(1,count + 1): rows.append("line %d: pin %s %d" % [line,name,line])
		files.append("\n".join(rows))
	files.append("d.md: 8 lines, the first shown\nline 1: pin d 1")
	said = "\"pin\" is on 74 lines, in 11 of the 11 files read in 2 folders. 64 of them are shown below: at most 8 from one file and 64 in all."
	if not _seek(station,folder,"pin") or not _press(station,SEEK_SHOW): return false
	return _shown(station,folder,said + LINES_ONLY + SEEK_OPEN,SEEK_ALL,files,["e.md: 2 lines","under/u.md: 1 line"],[],["","under"])

# The files are read again at each press, so the screen shows what they hold then. A file that went
# away between the two presses is not shown; when no line holds the word any more the first screen
# says so; and a folder that went away leaves the screen up with the reason.
func _lines_changed(station: Node, work: String) -> bool:
	var folder := work.path_join("fade")
	if not _seek(station,folder,"pin") or not _found(station,folder,"\"pin\" is on 2 lines, in 2 of the 2 files read in 1 folder." + SEEK_KEPT + SEEK_OPEN,SEEK_NONE,["also.md: 1 line (1)","gone.md: 1 line (1)"],[],[""]): return false
	if not _press(station,SEEK_SHOW) or not _shown(station,folder,"\"pin\" is on 2 lines, in 2 of the 2 files read in 1 folder. Both are shown below." + LINES_ONLY + SEEK_OPEN,SEEK_NONE,["also.md: 1 line\nline 1: pin also","gone.md: 1 line\nline 1: pin·gone"],[],[],[""],1): return false
	if not _press(station,SEEK_NUMBERS) or DirAccess.remove_absolute(folder.path_join("gone.md")) != OK or not _press(station,SEEK_SHOW): return false
	var one := "\"pin\" is on 1 line, in 1 of the 1 file read in 1 folder."
	if not _shown(station,folder,one + " It is shown below." + LINES_ONLY + SEEK_OPEN,SEEK_NONE,["also.md: 1 line\nline 1: pin also"],[],[],[""]) or not _press(station,SEEK_NUMBERS): return false
	if not _found(station,folder,one + SEEK_KEPT + SEEK_OPEN,SEEK_NONE,["also.md: 1 line (1)"],[],[""]): return false
	if DirAccess.remove_absolute(folder.path_join("also.md")) != OK or DirAccess.remove_absolute(folder) != OK: return false
	station.status.text = ""
	if not _press(station,SEEK_SHOW) or station.status.text != CLOSED or not _found(station,folder,one + SEEK_KEPT + SEEK_OPEN,SEEK_NONE,["also.md: 1 line (1)"],[],[""]): return false
	folder = work.path_join("fade2")
	if not _seek(station,folder,"pin") or not _found(station,folder,"\"pin\" is on 1 line, in 1 of the 2 files read in 1 folder." + SEEK_KEPT + SEEK_OPEN,SEEK_NONE,["one.md: 1 line (1)"],[],[""]): return false
	if DirAccess.remove_absolute(folder.path_join("one.md")) != OK or not _press(station,SEEK_SHOW): return false
	return _found(station,folder,"No line holds \"pin\" in the 1 file read in 1 folder." + SEEK_KEPT,SEEK_NONE,[],[],[])

# One more button on the ask looks for the word only where it is not part of a longer one. The
# screen says which way it counted, one more press counts the other way with the same word in the
# same files, lines stay up where lines were up, and a word that may not be used opens nothing.
func _word_site(station: Node, work: String) -> bool:
	var folder := work.path_join("seek")
	var notes := "\n2 listed files were not read. The reasons are beside their names." + SEEK_ALL + "\nLeft out: 0 links, 1 other name."
	var read := "the 5 files read in 2 folders."
	var skipped := ["huge.txt: This file is larger than the 64 KiB search limit.","nul.md: Choose a small UTF-8 text file."]
	var any := ["Mixed.md: 2 lines (1, 3)","long.gd: 12 lines (first 8: 1, 2, 3, 4, 5, 6, 7, 8)","part.txt: 1 line (1)","low/deep.py: 1 line (2)"]
	var whole := [any[0],any[1],any[3]]
	var own := ["","low"]
	var said := "\"needle\" is a whole word on 15 lines, in 3 of " + read
	var said_any := "\"needle\" is on 16 lines, in 4 of " + read
	# "needless to say" holds the letters and not the word: one line and one file fewer.
	if not _seek(station,folder,"needle",true): return false
	for round in 2:
		if not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,whole,skipped,own,TAIL,true) or not _press(station,SEEK_ANY): return false
		if not _found(station,folder,said_any + SEEK_KEPT + SEEK_OPEN,notes,any,skipped,own) or not _press(station,SEEK_WHOLE): return false
	# The lines come up the way the counts were made, and stay up when the other way is asked for.
	var mixed := "Mixed.md: 2 lines\nline 1: Needle first\nline 3: NEEDLE and needle again"
	var long := PackedStringArray(["long.gd: 12 lines, the first 8 shown"])
	for number in range(1,9): long.append("line %d: # needle %d" % [number,number])
	var deep := "low/deep.py: 1 line\nline 2: # the needle is low"
	var files := [mixed,"\n".join(long),deep]
	var files_any := [mixed,"\n".join(long),"part.txt: 1 line\nline 1: needless to say",deep]
	var part := " %d of them are shown below: at most 8 from one file and 64 in all."
	if not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,whole,skipped,own,TAIL,true) or not _press(station,SEEK_SHOW): return false
	for round in 2:
		if not _shown(station,folder,said + part % 11 + LINES_ONLY + SEEK_OPEN,notes,files,[],skipped,own,0,TAIL,true) or not _press(station,LINES_ANY): return false
		if not _shown(station,folder,said_any + part % 12 + LINES_ONLY + SEEK_OPEN,notes,files_any,[],skipped,own) or not _press(station,LINES_WHOLE): return false
	# Line numbers only keeps the way of counting.
	if not _shown(station,folder,said + part % 11 + LINES_ONLY + SEEK_OPEN,notes,files,[],skipped,own,0,TAIL,true) or not _press(station,SEEK_NUMBERS): return false
	if not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,whole,skipped,own,TAIL,true): return false
	# Another word starts from an empty box with both ways offered. A word that stands alone on no
	# line says so, and is one press from the lines that hold its letters.
	if not _press(station,SEEK_AGAIN) or station.title.text != SEEK_ASK or _line(station).text != "" or _labels(station) != [folder,SEEK_RULES] or _buttons(station) != [SEEK_GO,SEEK_GO_WORD,SEEK_GO_PATTERN,ASK_BACK]: return false
	_line(station).text = " NE "
	var none := "No line holds \"NE\" as a whole word in " + read + SEEK_KEPT
	for round in 2:
		if not _press(station,SEEK_GO_WORD if round == 0 else SEEK_WHOLE) or not _found(station,folder,none,notes,[],skipped,[],TAIL,true): return false
		if not _press(station,SEEK_ANY) or not _found(station,folder,"\"NE\" is on 16 lines, in 4 of " + read + SEEK_KEPT + SEEK_OPEN,notes,any,skipped,own): return false
	# A phrase counts where neither of its ends is inside a longer word: "needle 1" and not "needle 10".
	if not _seek(station,folder,"needle 1",true) or not _found(station,folder,"\"needle 1\" is a whole word on 1 line, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,notes,["long.gd: 1 line (1)"],skipped,[""],TAIL,true): return false
	if not _press(station,SEEK_ANY) or not _found(station,folder,"\"needle 1\" is on 4 lines, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,notes,["long.gd: 4 lines (1, 10, 11, 12)"],skipped,[""]): return false
	if not _seek(station,folder,"The Needle",true) or not _found(station,folder,"\"The Needle\" is a whole word on 1 line, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,notes,["low/deep.py: 1 line (2)"],skipped,["low"],TAIL,true): return false
	# A word that may not be used opens nothing by this button either, and the ask stays up.
	if not _seek_ask(station,folder): return false
	for word: String in [""," ","a"," b "]:
		_line(station).text = word
		station.status.text = ""
		if not _press(station,SEEK_GO_WORD) or station.status.text != SEEK_WORD or station.title.text != SEEK_ASK or _labels(station) != [folder,SEEK_RULES] or _buttons(station) != [SEEK_GO,SEEK_GO_WORD,SEEK_GO_PATTERN,ASK_BACK]: return false
	var words := {"":SEEK_WORD,"a":SEEK_WORD,"x".repeat(41):SEEK_WORD,"two\nlines":SEEK_LINE}
	for word: String in words:
		if not _refusal(ScopedText.search_selected_tree(folder,word,false,true),words[word]) or not _refusal(ScopedText.search_selected_tree(folder,word,true,true),words[word]): return false
	if not _refusal(ScopedText.search_selected_tree(work.path_join("missing"),"needle",false,true),CLOSED) or not _refusal(ScopedText.search_selected_tree(work.path_join(".cache"),"needle",true,true),"Choose one non-hidden folder."): return false
	# Where no file could be read there is nothing to count the other way, and no button for it.
	folder = work.path_join("mixed")
	notes = "\n2 listed files were not read. The reasons are beside their names.\n1 folder could not be listed. The reason is beside its name.\nLeft out: 1 link, 0 other names."
	return _seek(station,folder,"needle",true) and _found(station,folder,"No file was read in 2 folders, so nothing was looked for." + SEEK_KEPT,notes,[],["top.gd: " + EMPTY,"big: " + OVER_NAMES,"ok/x.gd: " + EMPTY],[],TAIL,true)

# What a whole word is, one line at a time and then on the screen. A place counts when no word
# character touches a word character at either end of it: a letter or digit of any script, the
# underscore, or a mark joined to one. A later place in the same line still counts, a word that
# begins or ends with a mark is held to a word's edge only at its letter end, and a long line is
# cut around the first place the word stands alone.
func _word_edges(station: Node, work: String) -> bool:
	var places := [["art","art",0],["the art.","art",4],["start","art",-1],["arts","art",-1],["art_2","art",-1],["art9","art",-1],["9art","art",-1],["_art","art",-1],
		["art-house","art",0],["(art)","art",1],["start art","art",6],["cart art_ art","art",10],["\u00e9art","art",-1],["art\u00e9","art",-1],["art\u4e2d","art",-1],
		["\u4e2d art \u4e2d","art",2],["cafe\u0301 art","art",6],["art\u0301","art",-1],["art\u2019s","art",0],["art's","art",0],["art\U01F600","art",0],["\U01F600art","art",1],
		["f(x)","f(",0],["of(x)","f(",-1],["y = f(x)","f(",4],["of(f(x))","f(",3],["a.md",".md",1],["a.mdx",".md",-1],["a.mdx a.md",".md",7],["a--b","--",1],
		["the needle is","the needle",0],["bathe needle","the needle",-1],["the needles","the needle",-1],["ar","art",-1],["","art",-1],["art","",-1],
		# A place that counts may overlap one that does not: the look goes on from the next character, not from past the whole place.
		["ba-a-a","a-a",3],["21.1.1","1.1",3],["v21.1.1 and 1.1","1.1",4]]
	for place: Array in places:
		if ScopedText.whole_word_at(place[0],place[1]) != place[2]: return false
	for code: int in [0x30,0x39,0x41,0x5A,0x61,0x7A,0x5F,0xE9,0x3A3,0x5D0,0x661,0x4E2D,0x301]:
		if not ScopedText.word_character(code): return false
	for code: int in [9,10,0x20,0x27,0x28,0x2D,0x2E,0x2F,0x3A,0x40,0x5B,0x60,0x7B,0x7F,0xA0,0x2019,0x2028,0x1F600]:
		if ScopedText.word_character(code): return false
	# The cut of a long line is around the first place the word stands alone, not where its letters first are.
	var wide := "pinned " + "q".repeat(200) + " PIN " + "r".repeat(100)
	var alone := ScopedText.found_line(wide,"pin",true)
	var first := ScopedText.found_line(wide,"pin")
	if alone.text != "q".repeat(29) + " PIN " + "r".repeat(86) or alone.first != 179 or alone.last != 298 or alone.of != 312 or alone.swapped != 0: return false
	if first.text != "pinned " + "q".repeat(113) or first.first != 1 or first.last != 120 or first.of != 312: return false
	# The search says which way it counted, and counts one line once however many places it holds.
	var folder := work.path_join("word")
	var counted := ScopedText.search_selected_tree(folder,"ART",false,true)
	var plain := ScopedText.search_selected_tree(folder,"ART")
	if counted.has("error") or counted.as_word != true or counted.lines != 11 or counted.matched != 3 or counted.read != 4 or counted.has("shown"): return false
	if plain.has("error") or plain.as_word != false or plain.lines != 16 or plain.matched != 3 or plain.read != 4: return false
	var lines := ScopedText.search_selected_tree(folder,"art",true,true)
	if lines.has("error") or lines.as_word != true or lines.shown != 11 or lines.rows[0].hits[2].shown[1].number != 4 or lines.rows[0].hits[2].shown[1].text != "cafe\u0301 art": return false
	var read := "the 4 files read in 2 folders."
	var hits := ["edges.md: 4 lines (1, 2, 4, 5)","later.txt: 4 lines (1, 2, 4, 5)","scripts.md: 3 lines (3, 4, 6)"]
	var hits_any := ["edges.md: 5 lines (1, 2, 3, 4, 5)","later.txt: 5 lines (1, 2, 3, 4, 5)","scripts.md: 6 lines (1, 2, 3, 4, 5, 6)"]
	var said := "\"art\" is a whole word on 11 lines, in 3 of " + read
	var said_any := "\"art\" is on 16 lines, in 3 of " + read
	if not _seek(station,folder,"art",true) or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,SEEK_ALL,hits,[],[""],TAIL,true): return false
	if not _press(station,SEEK_ANY) or not _found(station,folder,said_any + SEEK_KEPT + SEEK_OPEN,SEEK_ALL,hits_any,[],[""]): return false
	if not _press(station,SEEK_WHOLE) or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,SEEK_ALL,hits,[],[""],TAIL,true) or not _press(station,SEEK_SHOW): return false
	var files := ["edges.md: 4 lines\nline 1: art\nline 2: The art.\nline 4: art-house (art)\nline 5: ART",
		"later.txt: 4 lines\nline 1: cart art\nline 2: artful, smart: art!\nline 4: art's own\nline 5, characters 129 to 248 of 312: " + "z".repeat(29) + " art " + "y".repeat(86),
		"scripts.md: 3 lines\nline 3: \u4e2d art \u4e2d\nline 4: cafe\u0301 art\nline 6: art\u2019s"]
	var files_any := ["edges.md: 5 lines\nline 1: art\nline 2: The art.\nline 3: start art_2 arts art9 9art\nline 4: art-house (art)\nline 5: ART",
		"later.txt: 5 lines\nline 1: cart art\nline 2: artful, smart: art!\nline 3: partial\nline 4: art's own\nline 5, characters 1 to 120 of 312: partly " + "z".repeat(113),
		"scripts.md: 6 lines\nline 1: \u00e9art art\u00e9\nline 2: art\u4e2d\nline 3: \u4e2d art \u4e2d\nline 4: cafe\u0301 art\nline 5: art\u0301\nline 6: art\u2019s"]
	if not _shown(station,folder,said + " All 11 are shown below." + LINES_ONLY + SEEK_OPEN,SEEK_ALL,files,[],[],[""],0,TAIL,true) or not _press(station,LINES_ANY): return false
	if not _shown(station,folder,said_any + " All 16 are shown below." + LINES_ONLY + SEEK_OPEN,SEEK_ALL,files_any,[],[],[""]) or not _press(station,LINES_WHOLE): return false
	if not _shown(station,folder,said + " All 11 are shown below." + LINES_ONLY + SEEK_OPEN,SEEK_ALL,files,[],[],[""],0,TAIL,true): return false
	# A word that begins or ends with a mark: "f(" is in "f(x)" and not in "of(x)", ".md" is in "a.md" and not in "a.mdx".
	if not _seek(station,folder,"f(",true) or not _found(station,folder,"\"f(\" is a whole word on 1 line, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,SEEK_ALL,["low/code.py: 1 line (1)"],[],["low"],TAIL,true): return false
	if not _press(station,SEEK_ANY) or not _found(station,folder,"\"f(\" is on 2 lines, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,SEEK_ALL,["low/code.py: 2 lines (1, 2)"],[],["low"]): return false
	said = "\".MD\" is a whole word on 1 line, in 1 of " + read
	if not _seek(station,folder,".MD",true) or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,SEEK_ALL,["low/code.py: 1 line (3)"],[],["low"],TAIL,true) or not _press(station,SEEK_SHOW): return false
	if not _shown(station,folder,said + " It is shown below." + LINES_ONLY + SEEK_OPEN,SEEK_ALL,["low/code.py: 1 line\nline 3: open('a.md')"],[],[],["low"],0,TAIL,true) or not _press(station,LINES_ANY): return false
	return _shown(station,folder,"\".MD\" is on 2 lines, in 1 of " + read + " Both are shown below." + LINES_ONLY + SEEK_OPEN,SEEK_ALL,["low/code.py: 2 lines\nline 3: open('a.md')\nline 4: open('a.mdx')"],[],[],["low"])

# One typed pattern looked for in every listed file of a chosen folder: a ? for exactly one
# character and a * for any run of them, or none. The counts, the lines on a second press and line
# numbers again keep the pattern, a pattern has no other way of counting to offer, and the first
# two buttons still look for a ? or a * as typed. Typed characters that are not a pattern, or are
# too little of one, open nothing.
func _pattern_site(station: Node, work: String) -> bool:
	var folder := work.path_join("glob")
	var notes := "\n1 listed file was not read. The reason is beside its name." + SEEK_ALL + "\nLeft out: 0 links, 1 other name."
	var read := "the 4 files read in 2 folders."
	var skipped := ["big.md: This file is larger than the 64 KiB search limit."]
	var own := ["","low"]
	var one := ["shapes.md: 5 lines (1, 2, 5, 6, 7)","low/crlf.py: 1 line (1)","low/notes.txt: 1 line (1)"]
	var said := "\"c?t\" matches as a pattern on 7 lines, in 3 of " + read
	if not _seek(station,folder,"c?t",false,true) or not _matched(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,one,skipped,own): return false
	# The lines come up for the same pattern, and line numbers again keep it.
	var files := ["shapes.md: 5 lines\nline 1: cat\nline 2: cut\nline 5: The CAT sat.\nline 6: concat(a, b)\nline 7: c t",
		"low/crlf.py: 1 line\nline 1: x = cat","low/notes.txt: 1 line\nline 1: typed c?t as it is"]
	for round in 2:
		if not _press(station,SEEK_SHOW) or not _matched_lines(station,folder,said + " All 7 are shown below." + LINES_ONLY + SEEK_OPEN,notes,files,skipped,own): return false
		if not _press(station,SEEK_NUMBERS) or not _matched(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,one,skipped,own): return false
	# A * stands for any run of characters and for none: "coat" and "ct" count too.
	var run := ["shapes.md: 7 lines (1, 2, 3, 4, 5, 6, 7)","low/crlf.py: 1 line (1)","low/notes.txt: 3 lines (1, 3, 4)"]
	if not _seek(station,folder,"C*T",false,true) or not _matched(station,folder,"\"C*T\" matches as a pattern on 11 lines, in 3 of " + read + SEEK_KEPT + SEEK_OPEN,notes,run,skipped,own): return false
	# What is typed after a * has to come after it in the line: "door_open" is not "open*door".
	said = "\"open*door\" matches as a pattern on 2 lines, in 1 of " + read
	if not _seek(station,folder,"open*door",false,true) or not _matched(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,["code.gd: 2 lines (1, 3)"],skipped,[""]) or not _press(station,SEEK_SHOW): return false
	if not _matched_lines(station,folder,said + " Both are shown below." + LINES_ONLY + SEEK_OPEN,notes,["code.gd: 2 lines\nline 1: func open_door(key):\nline 3: # opened the door"],skipped,[""]): return false
	# Another word starts from an empty box with all three ways offered. A pattern no line matches says so.
	if not _press(station,SEEK_AGAIN) or station.title.text != SEEK_ASK or station.info.text != SEEK_HELP or _line(station).text != "" or _labels(station) != [folder,SEEK_RULES] or _buttons(station) != [SEEK_GO,SEEK_GO_WORD,SEEK_GO_PATTERN,ASK_BACK]: return false
	_line(station).text = " q?z*q "
	if not _press(station,SEEK_GO_PATTERN) or not _matched(station,folder,"No line matches \"q?z*q\" as a pattern in " + read + SEEK_KEPT,notes,[],skipped,[]): return false
	# The other two buttons look for a ? or a * as typed: one line holds "c?t" itself.
	var typed := ["low/notes.txt: 1 line (1)"]
	if not _seek(station,folder,"c?t") or not _found(station,folder,"\"c?t\" is on 1 line, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,notes,typed,skipped,["low"]): return false
	if not _seek(station,folder,"c?t",true) or not _found(station,folder,"\"c?t\" is a whole word on 1 line, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,notes,typed,skipped,["low"],TAIL,true): return false
	# Typed characters that are not a pattern, or are too little of one, open nothing, and the ask stays up.
	if not _seek_ask(station,folder): return false
	var refused := {"":SEEK_WORD,"a":SEEK_WORD,"cat":PATTERN_NONE," needle ":PATTERN_NONE,"?*":PATTERN_FEW,"a*":PATTERN_FEW,"*a?":PATTERN_FEW,"??":PATTERN_FEW,"? ?":PATTERN_FEW}
	for word: String in refused:
		_line(station).text = word
		station.status.text = ""
		if not _press(station,SEEK_GO_PATTERN) or station.status.text != refused[word] or station.title.text != SEEK_ASK or _labels(station) != [folder,SEEK_RULES] or _buttons(station) != [SEEK_GO,SEEK_GO_WORD,SEEK_GO_PATTERN,ASK_BACK]: return false
	var faults := {"":SEEK_WORD,"a":SEEK_WORD,"x?".repeat(20) + "x":SEEK_WORD,"two\nli?es":SEEK_LINE,"needle":PATTERN_NONE,"?*":PATTERN_FEW,"a*":PATTERN_FEW,"**a??":PATTERN_FEW}
	for word: String in faults:
		for show: bool in [false,true]:
			if not _refusal(ScopedText.search_selected_tree(folder,word,show,false,true),faults[word]): return false
	if not _refusal(ScopedText.search_selected_tree(work.path_join("missing"),"c?t",false,false,true),CLOSED) or not _refusal(ScopedText.search_selected_tree(work.path_join(".cache"),"c?t",true,false,true),"Choose one non-hidden folder."): return false
	# Where no file could be read there is nothing to match.
	folder = work.path_join("mixed")
	notes = "\n2 listed files were not read. The reasons are beside their names.\n1 folder could not be listed. The reason is beside its name.\nLeft out: 1 link, 0 other names."
	return _seek(station,folder,"n?edle",false,true) and _matched(station,folder,"No file was read in 2 folders, so nothing was looked for." + SEEK_KEPT,notes,[],["top.gd: " + EMPTY,"big: " + OVER_NAMES,"ok/x.gd: " + EMPTY],[])

# What a pattern matches, one line at a time and then on the screen. The pattern is cut at its
# stars into pieces; each piece has to fit after the one before it, a ? in a piece fits any one
# character and never none, and the pattern starts where its first piece first fits. Nothing is
# tried again further back, so a long line of near matches is still read once. The spaces and the
# line end after a line's last word are not characters a ? or a * can stand for, and a long line
# is cut around the place the pattern starts.
# A pattern that may not be used opens nothing: not the folder, and no name in it. Every refusal is
# asked for here with nothing else pressed, so the kernel's account of this stage has to be empty.
func _pattern_refused(station: Node, work: String) -> bool:
	if work.is_empty() or not _terminal(station): return false
	var folder := work.path_join("glob")
	var typed := {"":SEEK_WORD,"a":SEEK_WORD,"x?".repeat(20) + "x":SEEK_WORD,"two\nli?es":SEEK_LINE,"two\rli*es":SEEK_LINE,
		"cat":PATTERN_NONE," needle ":PATTERN_NONE,"?*":PATTERN_FEW,"a*":PATTERN_FEW,"**a??":PATTERN_FEW,"? ?":PATTERN_FEW}
	for word: String in typed:
		for show: bool in [false,true]:
			for as_word: bool in [false,true]:
				if not _refusal(ScopedText.search_selected_tree(folder,word,show,as_word,true),typed[word]): return false
	if not _seek_ask(station,folder): return false
	var pressed := {"":SEEK_WORD," ":SEEK_WORD,"a":SEEK_WORD,"cat":PATTERN_NONE," needle ":PATTERN_NONE,"?*":PATTERN_FEW,"a*":PATTERN_FEW,
		"*a?":PATTERN_FEW,"??":PATTERN_FEW,"? ?":PATTERN_FEW}
	for word: String in pressed:
		_line(station).text = word
		station.status.text = ""
		if not _press(station,SEEK_GO_PATTERN) or station.status.text != pressed[word] or station.title.text != SEEK_ASK or _labels(station) != [folder,SEEK_RULES] or _buttons(station) != [SEEK_GO,SEEK_GO_WORD,SEEK_GO_PATTERN,ASK_BACK]: return false
	if not _press(station,ASK_BACK) or not _press(station,"Back without listing") or station.title.text != REVIEW or _mentions(station,"List "): return false
	var refusals := {work.path_join(".cache"):"Choose one non-hidden folder.",work.path_join("missing"):CLOSED}
	for path: String in refusals:
		if not _refusal(ScopedText.search_selected_tree(path,"c?t",false,false,true),refusals[path]): return false
		if not _pick(station,CHOOSE,path) or station.title.text != CHOSEN or not _press(station,SEEK) or station.title.text != SEEK_ASK: return false
		_line(station).text = "c?t"
		station.status.text = ""
		if not _press(station,SEEK_GO_PATTERN) or station.status.text != refusals[path] or station.title.text != SEEK_ASK or _buttons(station) != [SEEK_GO,SEEK_GO_WORD,SEEK_GO_PATTERN,ASK_BACK]: return false
		if not _press(station,ASK_BACK) or not _press(station,"Back without listing") or station.title.text != REVIEW or _mentions(station,"List "): return false
	return true

func _pattern_edges(station: Node, work: String) -> bool:
	var places := [["cat","c?t",0],["ct","c?t",-1],["coat","c?t",-1],["a cat","c?t",2],["cart","c??t",0],["cat","c??t",-1],
		["cat","?at",0],["at","?at",-1],[" at","?at",0],["cat","ca?",0],["ca","ca?",-1],["aab","a?b",0],["aaab","a?b",1],
		["abcabd","ab?d",-1],["abcabxd","ab?d",3],["coat","c*t",0],["ct","c*t",0],["tac","c*t",-1],["cat","*cat",0],
		["a cat","*cat",2],["cat","cat*",0],["cat","c**t",0],["cat","*c*a*t*",0],["xaxbxaxc","a*c",1],["ab ab","b*a",1],
		["ba","a*b",-1],["aba","ab*ba",-1],["abba","ab*ba",0],["key = 12","key*1?",0],["key = 1","key*1?",-1],
		["caf\u00e9","caf?",0],["cafe\u0301","cafe?",0],["\u4e2d\u6587\u5b57","\u4e2d?\u5b57",0],["a?b","a?b",0],
		["bxa","a*b?",-1],["bxab","a*b?",-1],["bxabx","a*b?",2],["what*ever","what*ever",0],["whatever","what*ever",0],["what","what*ever",-1],["","c?t",-1],["cat","*",-1],["cat","**",-1],
		["a".repeat(8000),"a*".repeat(19) + "b",-1],["a".repeat(8000) + "b","a?".repeat(19) + "b",7962]]
	for place: Array in places:
		if ScopedText.pattern_at(place[0],place[1]) != place[2]: return false
	var faults := {"c?t":"","c*t":"","ab*":"","?ab":"","a?b*c":"","cat":PATTERN_NONE,"":PATTERN_NONE,"?":PATTERN_FEW,"*":PATTERN_FEW,"a?":PATTERN_FEW,"*a*":PATTERN_FEW,"?*?*":PATTERN_FEW}
	for typed: String in faults:
		if ScopedText.pattern_fault(typed) != faults[typed]: return false
	# A long line is cut around where the pattern starts, however far a * then runs.
	var cut := ScopedText.found_line("partly " + "z".repeat(150) + " a1b " + "y".repeat(150),"a?b",false,true)
	if cut.text != "z".repeat(29) + " a1b " + "y".repeat(86) or cut.first != 129 or cut.last != 248 or cut.of != 312 or cut.swapped != 0: return false
	var late := ScopedText.found_line("x".repeat(200) + "open the door","open*door",false,true)
	if late.text != "x".repeat(107) + "open the door" or late.first != 94 or late.last != 213 or late.of != 213: return false
	# Asked for both ways at once, the cut is around the pattern too.
	var twice := ScopedText.found_line("partly " + "z".repeat(150) + " a1b " + "y".repeat(150),"a?b",true,true)
	if twice.text != cut.text or twice.first != 129 or twice.last != 248 or twice.of != 312: return false
	# The search says which way it looked. Asked for both ways at once it looks for the pattern, and
	# without the pattern asked for a ? is only a question mark.
	var folder := work.path_join("glob")
	var counted := ScopedText.search_selected_tree(folder,"C?T",false,false,true)
	if counted.has("error") or counted.as_pattern != true or counted.as_word != false or counted.word != "C?T" or counted.lines != 7 or counted.matched != 3 or counted.read != 4 or counted.unread != 1 or counted.has("shown"): return false
	var both := ScopedText.search_selected_tree(folder,"c?t",true,true,true)
	if both.has("error") or both.as_pattern != true or both.as_word != false or both.lines != 7 or both.shown != 7 or both.rows[0].hits[0].shown[3].number != 6 or both.rows[0].hits[0].shown[3].text != "concat(a, b)": return false
	var plain := ScopedText.search_selected_tree(folder,"c?t")
	if plain.has("error") or plain.as_pattern != false or plain.as_word != false or plain.lines != 1 or plain.matched != 1: return false
	var notes := "\n1 listed file was not read. The reason is beside its name." + SEEK_ALL + "\nLeft out: 0 links, 1 other name."
	var read := "the 4 files read in 2 folders."
	var skipped := ["big.md: This file is larger than the 64 KiB search limit."]
	# A ? is not the spaces after "at the end", nor the line end after "x = cat" in a file with CRLF line ends.
	var said := "\"end?\" matches as a pattern on 1 line, in 1 of " + read
	if not _seek(station,folder,"end?",false,true) or not _matched(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,["shapes.md: 1 line (9)"],skipped,[""]) or not _press(station,SEEK_SHOW): return false
	if not _matched_lines(station,folder,said + " It is shown below." + LINES_ONLY + SEEK_OPEN,notes,["shapes.md: 1 line\nline 9: the end."],skipped,[""]): return false
	said = "\"end*\" matches as a pattern on 2 lines, in 1 of " + read
	if not _seek(station,folder,"end*",false,true) or not _matched(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,["shapes.md: 2 lines (8, 9)"],skipped,[""]) or not _press(station,SEEK_SHOW): return false
	if not _matched_lines(station,folder,said + " Both are shown below." + LINES_ONLY + SEEK_OPEN,notes,["shapes.md: 2 lines\nline 8: at the end\nline 9: the end."],skipped,[""]): return false
	if not _seek(station,folder,"ca??",false,true) or not _matched(station,folder,"\"ca??\" matches as a pattern on 2 lines, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,notes,["shapes.md: 2 lines (5, 6)"],skipped,[""]): return false
	# A ? fits a question mark too, and a long line says which of its characters are shown.
	said = "\"a?b\" matches as a pattern on 2 lines, in 1 of " + read
	if not _seek(station,folder,"a?b",false,true) or not _matched(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,["low/notes.txt: 2 lines (5, 6)"],skipped,["low"]) or not _press(station,SEEK_SHOW): return false
	if not _matched_lines(station,folder,said + " Both are shown below." + LINES_ONLY + SEEK_OPEN,notes,["low/notes.txt: 2 lines\nline 5, characters 129 to 248 of 312: " + "z".repeat(29) + " a1b " + "y".repeat(86) + "\nline 6: a?b was typed"],skipped,["low"]): return false
	# Upper and lower case count as the same, a * fits a star, and a ? fits a digit.
	if not _seek(station,folder,"WHAT*EVER",false,true) or not _matched(station,folder,"\"WHAT*EVER\" matches as a pattern on 1 line, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,notes,["low/notes.txt: 1 line (2)"],skipped,["low"]): return false
	return _seek(station,folder,"1? to 2?",false,true) and _matched(station,folder,"\"1? to 2?\" matches as a pattern on 1 line, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,notes,["low/notes.txt: 1 line (3)"],skipped,["low"])

# A second word in the second box: a line counts when it holds either of the two, and once when it
# holds both. Each of the two is looked for the way the pressed button says, and every button a
# result offers keeps both words.
func _either_site(station: Node, work: String) -> bool:
	var folder := work.path_join("glob")
	var notes := "\n1 listed file was not read. The reason is beside its name." + SEEK_ALL + "\nLeft out: 0 links, 1 other name."
	var read := "the 4 files read in 2 folders."
	var skipped := ["big.md: This file is larger than the 64 KiB search limit."]
	var own := ["","low"]
	var any := ["code.gd: 3 lines (1, 2, 3)","shapes.md: 3 lines (1, 5, 6)","low/crlf.py: 1 line (1)"]
	var said := "\"cat\" or \"door\" is on 7 lines, in 3 of " + read
	if not _seek(station,folder,"cat",false,false,"door") or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,any,skipped,own,TAIL,false,false,true): return false
	# Neither word is put in the status line, on this screen or with the lines up.
	if station.status.text != "": return false
	# The lines come up for both words, and line numbers again keep both.
	var files := ["code.gd: 3 lines\nline 1: func open_door(key):\nline 2: door_open = true\nline 3: # opened the door",
		"shapes.md: 3 lines\nline 1: cat\nline 5: The CAT sat.\nline 6: concat(a, b)","low/crlf.py: 1 line\nline 1: x = cat"]
	for round in 2:
		if not _press(station,SEEK_SHOW_EITHER) or not _shown(station,folder,said + " All 7 are shown below." + LINES_ONLY + SEEK_OPEN,notes,files,[],skipped,own,0,TAIL,false,false,true) or station.status.text != "": return false
		if not _press(station,SEEK_NUMBERS) or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,any,skipped,own,TAIL,false,false,true) or station.status.text != "": return false
	# As whole words each of the two has to stand alone: "concat", "open_door" and "door_open" drop out.
	var whole := ["code.gd: 1 line (3)","shapes.md: 2 lines (1, 5)","low/crlf.py: 1 line (1)"]
	var stood := "\"cat\" or \"door\" is a whole word on 4 lines, in 3 of " + read
	var stand := ["code.gd: 1 line\nline 3: # opened the door","shapes.md: 2 lines\nline 1: cat\nline 5: The CAT sat.","low/crlf.py: 1 line\nline 1: x = cat"]
	if not _press(station,SEEK_WHOLE) or not _found(station,folder,stood + SEEK_KEPT + SEEK_OPEN,notes,whole,skipped,own,TAIL,true,false,true): return false
	if not _press(station,SEEK_ANY_EITHER) or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,any,skipped,own,TAIL,false,false,true): return false
	# With the lines up, the other way of counting keeps them up, for both words.
	if not _press(station,SEEK_SHOW_EITHER) or not _press(station,LINES_WHOLE) or not _shown(station,folder,stood + " All 4 are shown below." + LINES_ONLY + SEEK_OPEN,notes,stand,[],skipped,own,0,TAIL,true,false,true): return false
	if not _press(station,LINES_ANY_EITHER) or not _shown(station,folder,said + " All 7 are shown below." + LINES_ONLY + SEEK_OPEN,notes,files,[],skipped,own,0,TAIL,false,false,true): return false
	# The whole-word button on the ask takes both words as well.
	if not _seek(station,folder,"cat",true,false,"door") or not _found(station,folder,stood + SEEK_KEPT + SEEK_OPEN,notes,whole,skipped,own,TAIL,true,false,true): return false
	# A line that holds both counts once: line 5 of shapes.md holds "CAT" and "The".
	var once := ["code.gd: 1 line (3)","shapes.md: 5 lines (1, 5, 6, 8, 9)","low/crlf.py: 1 line (1)"]
	said = "\"cat\" or \"the\" is on 7 lines, in 3 of " + read
	if not _seek(station,folder,"cat",false,false,"the") or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,once,skipped,own,TAIL,false,false,true) or not _press(station,SEEK_SHOW_EITHER): return false
	if not _shown(station,folder,said + " All 7 are shown below." + LINES_ONLY + SEEK_OPEN,notes,["code.gd: 1 line\nline 3: # opened the door",
		"shapes.md: 5 lines\nline 1: cat\nline 5: The CAT sat.\nline 6: concat(a, b)\nline 8: at the end\nline 9: the end.","low/crlf.py: 1 line\nline 1: x = cat"],[],skipped,own,0,TAIL,false,false,true): return false
	# Both are named as typed, without the spaces around them, and upper and lower case count as the same.
	said = "\"CAT\" or \"Door\" is on 7 lines, in 3 of " + read
	if not _seek(station,folder," CAT ",false,false," Door ") or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,any,skipped,own,TAIL,false,false,true): return false
	# As patterns both are patterns: "d??r" brings the three door lines to the seven of "c?t".
	var fit := ["code.gd: 3 lines (1, 2, 3)","shapes.md: 5 lines (1, 2, 5, 6, 7)","low/crlf.py: 1 line (1)","low/notes.txt: 1 line (1)"]
	said = "\"c?t\" or \"d??r\" matches as a pattern on 10 lines, in 4 of " + read
	if not _seek(station,folder,"c?t",false,true,"d??r") or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,fit,skipped,own,TAIL,false,true,true) or not _press(station,SEEK_SHOW_EITHER): return false
	if not _shown(station,folder,said + " All 10 are shown below." + LINES_ONLY + SEEK_OPEN,notes,["code.gd: 3 lines\nline 1: func open_door(key):\nline 2: door_open = true\nline 3: # opened the door",
		"shapes.md: 5 lines\nline 1: cat\nline 2: cut\nline 5: The CAT sat.\nline 6: concat(a, b)\nline 7: c t","low/crlf.py: 1 line\nline 1: x = cat","low/notes.txt: 1 line\nline 1: typed c?t as it is"],[],skipped,own,0,TAIL,false,true,true): return false
	if not _press(station,SEEK_NUMBERS) or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,fit,skipped,own,TAIL,false,true,true): return false
	# A word that is nowhere takes nothing from the other, and both are still named.
	var alone := ["shapes.md: 3 lines (1, 5, 6)","low/crlf.py: 1 line (1)"]
	if not _seek(station,folder,"qzq",false,false,"cat") or not _found(station,folder,"\"qzq\" or \"cat\" is on 4 lines, in 2 of " + read + SEEK_KEPT + SEEK_OPEN,notes,alone,skipped,own,TAIL,false,false,true): return false
	# Another word starts from two empty boxes. Two words that are nowhere say so, each way.
	if not _press(station,SEEK_AGAIN) or station.title.text != SEEK_ASK or station.info.text != SEEK_HELP or _lines(station).size() != 2 or _lines(station)[0].text != "" or _lines(station)[1].text != "": return false
	if _labels(station) != [folder,SEEK_RULES] or _buttons(station) != [SEEK_GO,SEEK_GO_WORD,SEEK_GO_PATTERN,ASK_BACK]: return false
	_lines(station)[0].text = "qzq"
	_lines(station)[1].text = "zqz"
	if not _press(station,SEEK_GO) or not _found(station,folder,"No line holds \"qzq\" or \"zqz\" in " + read + SEEK_KEPT,notes,[],skipped,[],TAIL,false,false,true): return false
	if not _seek(station,folder,"qzq",true,false,"zqz") or not _found(station,folder,"No line holds \"qzq\" or \"zqz\" as a whole word in " + read + SEEK_KEPT,notes,[],skipped,[],TAIL,true,false,true): return false
	if not _seek(station,folder,"q?z",false,true,"z*q") or not _found(station,folder,"No line matches \"q?z\" or \"z*q\" as a pattern in " + read + SEEK_KEPT,notes,[],skipped,[],TAIL,false,true,true): return false
	# A second word alone, or a second box of spaces, is one word looked for: the screen of one word, whole.
	said = "\"cat\" is on 4 lines, in 2 of " + read
	if not _seek(station,folder,"",false,false,"cat") or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,alone,skipped,own) or not _press(station,SEEK_SHOW): return false
	if not _shown(station,folder,said + " All 4 are shown below." + LINES_ONLY + SEEK_OPEN,notes,["shapes.md: 3 lines\nline 1: cat\nline 5: The CAT sat.\nline 6: concat(a, b)","low/crlf.py: 1 line\nline 1: x = cat"],[],skipped,own): return false
	# Its buttons carry on with that one word: nothing of the second box comes back with them.
	var single := ["shapes.md: 2 lines (1, 5)","low/crlf.py: 1 line (1)"]
	var single_said := "\"cat\" is a whole word on 3 lines, in 2 of " + read
	if not _press(station,SEEK_NUMBERS) or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,alone,skipped,own): return false
	if not _press(station,SEEK_WHOLE) or not _found(station,folder,single_said + SEEK_KEPT + SEEK_OPEN,notes,single,skipped,own,TAIL,true): return false
	if not _press(station,SEEK_ANY) or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,alone,skipped,own): return false
	# Asked for straight from the first screen of that one word, the other way of counting is of that word alone too.
	if not _seek(station,folder,"",false,false,"cat") or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,alone,skipped,own): return false
	if not _press(station,SEEK_WHOLE) or not _found(station,folder,single_said + SEEK_KEPT + SEEK_OPEN,notes,single,skipped,own,TAIL,true): return false
	if not _seek(station,folder,"",true,false,"cat") or not _found(station,folder,single_said + SEEK_KEPT + SEEK_OPEN,notes,single,skipped,own,TAIL,true): return false
	if not _press(station,SEEK_ANY) or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,alone,skipped,own): return false
	if not _seek(station,folder,"cat",false,false,"   ") or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,alone,skipped,own): return false
	# Where no file could be read there is nothing to look for, with two words as with one.
	folder = work.path_join("mixed")
	notes = "\n2 listed files were not read. The reasons are beside their names.\n1 folder could not be listed. The reason is beside its name.\nLeft out: 1 link, 0 other names."
	return _seek(station,folder,"cat",true,false,"door") and _found(station,folder,"No file was read in 2 folders, so nothing was looked for." + SEEK_KEPT,notes,[],["top.gd: " + EMPTY,"big: " + OVER_NAMES,"ok/x.gd: " + EMPTY],[],TAIL,true,false,true)

# Either of two, one line at a time and then on the screen. The place a line holds either is the
# earlier of the two places, whichever box the word came from, a word that is nowhere changes
# nothing, and a long line is cut around that earlier place.
func _either_edges(station: Node, work: String) -> bool:
	var folder := work.path_join("glob")
	# [line, first, second, as whole words, as patterns, place]
	var places := [["a cat and a dog","dog","cat",false,false,2],["a cat and a dog","cat","dog",false,false,2],["a cat and a dog","dog","",false,false,12],
		["a cat and a dog","cow","dog",false,false,12],["a cat and a dog","dog","cow",false,false,12],["a cat and a dog","cow","pig",false,false,-1],
		["concat","cat","con",false,false,0],["concat","cat","con",true,false,-1],["concat cat","cat","con",true,false,7],["concat cat","con","cat",true,false,7],
		["a cat and a dog","d?g","c?t",false,true,2],["a cat and a dog","d*g","x?z",false,true,8],["a cat and a dog","x?z","q*q",false,true,-1],
		["a cat and a dog","dog","c?t",false,false,12],["concat","c?t","",true,true,3],["concat","qzq","c?t",true,true,3]]
	for row: Array in places:
		if ScopedText.either_at(row[0],row[1],row[2],row[3],row[4]) != row[5]: return false
	var wide := "partly " + "z".repeat(150) + " a1b " + "y".repeat(150)
	var near := "z".repeat(29) + " a1b " + "y".repeat(86)
	for pair: Array in [["yyyy","a1b",false,false],["a1b","yyyy",false,false],["y??y","a?b",false,true],["yyyy","a1b",true,false],["a1b","qzq",false,false]]:
		var cut := ScopedText.found_line(wide,pair[0],pair[2],pair[3],pair[1])
		if cut.text != near or cut.first != 129 or cut.last != 248 or cut.of != 312 or cut.swapped != 0: return false
	var far := ScopedText.found_line(wide,"yyyy")
	if far.text != "z".repeat(25) + " a1b " + "y".repeat(90) or far.first != 133 or far.last != 252 or far.of != 312: return false
	# What the kernel answers: both words as typed without the spaces around them, and one word where the other box is empty.
	var both := ScopedText.search_selected_tree(folder," Cat ",false,false,false," DOOR ")
	if both.has("error") or both.as_pattern != false or both.as_word != false or both.word != "Cat" or both.other != "DOOR" or both.lines != 7 or both.matched != 3 or both.read != 4 or both.unread != 1 or both.has("shown"): return false
	var lone := ScopedText.search_selected_tree(folder,"",false,false,false,"cat")
	if lone.has("error") or lone.word != "cat" or lone.other != "" or lone.lines != 4 or lone.matched != 2: return false
	var blank := ScopedText.search_selected_tree(folder,"cat",false,false,false," \t ")
	if blank.has("error") or blank.word != "cat" or blank.other != "" or blank.lines != 4 or blank.matched != 2: return false
	var single := ScopedText.search_selected_tree(folder,"cat")
	if single.has("error") or single.other != "" or single.lines != 4 or single.matched != 2: return false
	# A second word of the 40 characters allowed, or of the 2, is looked for like any other.
	var full := ScopedText.search_selected_tree(folder,"cat",false,false,false,"q".repeat(40))
	if full.has("error") or full.other != "q".repeat(40) or full.lines != 4 or full.matched != 2: return false
	var brief := ScopedText.search_selected_tree(folder,"cat",false,false,false,"qz")
	if brief.has("error") or brief.other != "qz" or brief.lines != 4 or brief.matched != 2: return false
	var stood := ScopedText.search_selected_tree(folder,"cat",true,true,false,"door")
	if stood.has("error") or stood.as_word != true or stood.other != "door" or stood.lines != 4 or stood.shown != 4 or stood.rows[0].hits[0].shown[0].number != 3 or stood.rows[0].hits[0].shown[0].text != "# opened the door": return false
	var fits := ScopedText.search_selected_tree(folder,"c?t",true,false,true,"d??r")
	if fits.has("error") or fits.as_pattern != true or fits.other != "d??r" or fits.lines != 10 or fits.matched != 4 or fits.shown != 10: return false
	# On the screen a long line is cut around the earlier of the two, here the one from the second box.
	var notes := "\n1 listed file was not read. The reason is beside its name." + SEEK_ALL + "\nLeft out: 0 links, 1 other name."
	var read := "the 4 files read in 2 folders."
	var skipped := ["big.md: This file is larger than the 64 KiB search limit."]
	var said := "\"yyyy\" or \"a1b\" is on 1 line, in 1 of " + read
	if not _seek(station,folder,"yyyy",false,false,"a1b") or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,["low/notes.txt: 1 line (5)"],skipped,["low"],TAIL,false,false,true) or not _press(station,SEEK_SHOW_EITHER): return false
	if not _shown(station,folder,said + " It is shown below." + LINES_ONLY + SEEK_OPEN,notes,["low/notes.txt: 1 line\nline 5, characters 129 to 248 of 312: " + near],[],skipped,["low"],0,TAIL,false,false,true): return false
	# Typed in capitals, the second word is still the earlier place the line is cut around.
	said = "\"yyyy\" or \"A1B\" is on 1 line, in 1 of " + read
	if not _seek(station,folder,"yyyy",false,false,"A1B") or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,["low/notes.txt: 1 line (5)"],skipped,["low"],TAIL,false,false,true) or not _press(station,SEEK_SHOW_EITHER): return false
	if not _shown(station,folder,said + " It is shown below." + LINES_ONLY + SEEK_OPEN,notes,["low/notes.txt: 1 line\nline 5, characters 129 to 248 of 312: " + near],[],skipped,["low"],0,TAIL,false,false,true): return false
	# Alone, the later word is the place.
	said = "\"yyyy\" is on 1 line, in 1 of " + read
	if not _seek(station,folder,"yyyy") or not _press(station,SEEK_SHOW): return false
	return _shown(station,folder,said + " It is shown below." + LINES_ONLY + SEEK_OPEN,notes,["low/notes.txt: 1 line\nline 5, characters 133 to 252 of 312: " + "z".repeat(25) + " a1b " + "y".repeat(90)],[],skipped,["low"])

# A second word that may not be used opens nothing: not the folder, and no name in it. What is wrong
# with the first word is said first, and an empty first box makes the second the only word. Every
# refusal is asked for here with nothing else pressed, so the kernel's account of this stage has to be empty.
func _either_refused(station: Node, work: String) -> bool:
	if work.is_empty() or not _terminal(station): return false
	var folder := work.path_join("glob")
	# [first, second, what is said], whichever of the two plain ways is asked for
	var typed := [["cat","cat",OTHER_SAME],["cat"," CAT ",OTHER_SAME],["Open Door","open door",OTHER_SAME],["cat","a",OTHER_WORD],["cat","x".repeat(41),OTHER_WORD],
		["cat","two\nlines",OTHER_LINE],["cat","two\rlines",OTHER_LINE],["a","door",SEEK_WORD],["a","b",SEEK_WORD],["x".repeat(41),"door",SEEK_WORD],
		["two\nlines","door",SEEK_LINE],["","a",SEEK_WORD],[""," ",SEEK_WORD],["","two\nlines",SEEK_LINE]]
	for row: Array in typed:
		for show: bool in [false,true]:
			for as_word: bool in [false,true]:
				if not _refusal(ScopedText.search_selected_tree(folder,row[0],show,as_word,false,row[1]),row[2]): return false
	# As patterns both have to be patterns.
	var fitted := [["c?t","dog",OTHER_PATTERN],["c?t","a*",OTHER_PATTERN],["c?t","**",OTHER_PATTERN],["c?t"," C?T ",OTHER_SAME],["c?t","a",OTHER_WORD],["c?t","d?g\nx",OTHER_LINE],
		["cat","d?g",PATTERN_NONE],["?*","d?g",PATTERN_FEW],["a","d?g",SEEK_WORD],["","dog",PATTERN_NONE],["","a*",PATTERN_FEW],
		# A first box that is no pattern is what gets said, whatever is wrong with the second.
		["cat","a",PATTERN_NONE],["cat","cat",PATTERN_NONE],["cat","dog",PATTERN_NONE],["?*","a",PATTERN_FEW],["?*","?*",PATTERN_FEW]]
	for row: Array in fitted:
		for show: bool in [false,true]:
			for as_word: bool in [false,true]:
				if not _refusal(ScopedText.search_selected_tree(folder,row[0],show,as_word,true,row[1]),row[2]): return false
	if not _seek_ask(station,folder): return false
	# [first, second, button, what the status line says]
	var pressed := [["cat","cat",SEEK_GO,OTHER_SAME],["cat"," CAT ",SEEK_GO_WORD,OTHER_SAME],["cat","a",SEEK_GO,OTHER_WORD],["cat","a",SEEK_GO_WORD,OTHER_WORD],
		["a","door",SEEK_GO,SEEK_WORD],["","a",SEEK_GO_WORD,SEEK_WORD],["c?t","dog",SEEK_GO_PATTERN,OTHER_PATTERN],["c?t","a*",SEEK_GO_PATTERN,OTHER_PATTERN],
		["c?t","C?T",SEEK_GO_PATTERN,OTHER_SAME],["c?t","a",SEEK_GO_PATTERN,OTHER_WORD],["cat","d?g",SEEK_GO_PATTERN,PATTERN_NONE],["","dog",SEEK_GO_PATTERN,PATTERN_NONE],["cat","a",SEEK_GO_PATTERN,PATTERN_NONE]]
	for row: Array in pressed:
		var boxes := _lines(station)
		if boxes.size() != 2: return false
		boxes[0].text = row[0]
		boxes[1].text = row[1]
		station.status.text = ""
		if not _press(station,row[2]) or station.status.text != row[3] or station.title.text != SEEK_ASK or _labels(station) != [folder,SEEK_RULES] or _buttons(station) != [SEEK_GO,SEEK_GO_WORD,SEEK_GO_PATTERN,ASK_BACK]: return false
		# What was typed stays in both boxes for the next try.
		if _lines(station).size() != 2 or _lines(station)[0].text != row[0] or _lines(station)[1].text != row[1]: return false
	if not _press(station,ASK_BACK) or not _press(station,"Back without listing") or station.title.text != REVIEW or _mentions(station,"List "): return false
	# A folder that may not be opened says so with two good words too.
	var refusals := {work.path_join(".cache"):"Choose one non-hidden folder.",work.path_join("missing"):CLOSED}
	for path: String in refusals:
		if not _refusal(ScopedText.search_selected_tree(path,"cat",false,false,false,"door"),refusals[path]): return false
		if not _pick(station,CHOOSE,path) or station.title.text != CHOSEN or not _press(station,SEEK) or station.title.text != SEEK_ASK or _lines(station).size() != 2: return false
		_lines(station)[0].text = "cat"
		_lines(station)[1].text = "door"
		station.status.text = ""
		if not _press(station,SEEK_GO) or station.status.text != refusals[path] or station.title.text != SEEK_ASK or _buttons(station) != [SEEK_GO,SEEK_GO_WORD,SEEK_GO_PATTERN,ASK_BACK]: return false
		if not _press(station,ASK_BACK) or not _press(station,"Back without listing") or station.title.text != REVIEW or _mentions(station,"List "): return false
	return true

# A backslash typed just before a ?, a * or another backslash in a pattern looks for that character
# itself: the mark no longer stands for anything else, and the backslash is not looked for. What a
# pattern did without one it still does, so the same pattern is counted here with and without it,
# and the other two buttons go on looking for a backslash as the character it is.
func _literal_site(station: Node, work: String) -> bool:
	var folder := work.path_join("marks")
	var notes := "\n1 listed file was not read. The reason is beside its name." + SEEK_ALL + "\nLeft out: 0 links, 1 other name."
	var read := "the 4 files read in 2 folders."
	var skipped := ["big.md: This file is larger than the 64 KiB search limit."]
	var own := ["","low"]
	# A question mark as itself: the lines that hold c?t, and not the ones that hold cat.
	var one := ["ask.md: 2 lines (1, 3)","low/crlf.py: 1 line (1)"]
	var said := "\"c\\?t*\" matches as a pattern on 3 lines, in 2 of " + read
	if not _seek(station,folder,"c\\?t*",false,true) or not _matched(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,one,skipped,own): return false
	var files := ["ask.md: 2 lines\nline 1: c?t\nline 3: Is it a C?T or a cat?","low/crlf.py: 1 line\nline 1: q = 'c?t'"]
	for round in 2:
		if not _press(station,SEEK_SHOW) or not _matched_lines(station,folder,said + " All 3 are shown below." + LINES_ONLY + SEEK_OPEN,notes,files,skipped,own): return false
		if not _press(station,SEEK_NUMBERS) or not _matched(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,one,skipped,own): return false
	# The same pattern without the backslash takes the question mark for any one character, so cat counts too.
	if not _seek(station,folder,"c?t*",false,true) or not _matched(station,folder,"\"c?t*\" matches as a pattern on 5 lines, in 2 of " + read + SEEK_KEPT + SEEK_OPEN,notes,["ask.md: 3 lines (1, 2, 3)","low/crlf.py: 2 lines (1, 2)"],skipped,own): return false
	# Upper and lower case still count as the same, and the pattern is named as it was typed.
	if not _seek(station,folder,"C\\?T*",false,true) or not _matched(station,folder,"\"C\\?T*\" matches as a pattern on 3 lines, in 2 of " + read + SEEK_KEPT + SEEK_OPEN,notes,one,skipped,own): return false
	# A star as itself, beside a question mark that still stands for one character.
	said = "\"what\\*e?er\" matches as a pattern on 1 line, in 1 of " + read
	if not _seek(station,folder,"what\\*e?er",false,true) or not _matched(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,["ask.md: 1 line (4)"],skipped,[""]) or not _press(station,SEEK_SHOW): return false
	if not _matched_lines(station,folder,said + " It is shown below." + LINES_ONLY + SEEK_OPEN,notes,["ask.md: 1 line\nline 4: what*ever"],skipped,[""]): return false
	if not _seek(station,folder,"what*e?er",false,true) or not _matched(station,folder,"\"what*e?er\" matches as a pattern on 2 lines, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,notes,["ask.md: 2 lines (4, 5)"],skipped,[""]): return false
	# A backslash as itself: two are typed for each one looked for, and the line with a slash the other way does not count.
	said = "\"c:\\\\w*\" matches as a pattern on 1 line, in 1 of " + read
	if not _seek(station,folder,"c:\\\\w*",false,true) or not _matched(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,["paths.txt: 1 line (1)"],skipped,[""]) or not _press(station,SEEK_SHOW): return false
	if not _matched_lines(station,folder,said + " It is shown below." + LINES_ONLY + SEEK_OPEN,notes,["paths.txt: 1 line\nline 1: C:\\work\\notes"],skipped,[""]): return false
	if not _seek(station,folder,"a\\\\\\\\b*",false,true) or not _matched(station,folder,"\"a\\\\\\\\b*\" matches as a pattern on 1 line, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,notes,["paths.txt: 1 line (4)"],skipped,[""]): return false
	# Two backslashes and then a question mark: the pair is one backslash, and the question mark after it still stands for a character.
	if not _seek(station,folder,"a\\\\?b*",false,true) or not _matched(station,folder,"\"a\\\\?b*\" matches as a pattern on 1 line, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,notes,["paths.txt: 1 line (4)"],skipped,[""]): return false
	# Three and then a question mark: a backslash and a question mark, both as themselves.
	if not _seek(station,folder,"\\\\\\?*",false,true) or not _matched(station,folder,"\"\\\\\\?*\" matches as a pattern on 1 line, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,notes,["paths.txt: 1 line (5)"],skipped,[""]): return false
	# Two question marks as themselves with anything between them: one question mark in a line is not enough.
	if not _seek(station,folder,"\\?*\\?",false,true) or not _matched(station,folder,"\"\\?*\\?\" matches as a pattern on 1 line, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,notes,["ask.md: 1 line (3)"],skipped,[""]): return false
	# A long line is cut around the place the typed question mark is, and the line that has a digit there does not count.
	said = "\"a\\?b*\" matches as a pattern on 2 lines, in 1 of " + read
	if not _seek(station,folder,"a\\?b*",false,true) or not _matched(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,["low/long.txt: 2 lines (1, 3)"],skipped,["low"]) or not _press(station,SEEK_SHOW): return false
	if not _matched_lines(station,folder,said + " Both are shown below." + LINES_ONLY + SEEK_OPEN,notes,["low/long.txt: 2 lines\nline 1, characters 129 to 248 of 312: " + "z".repeat(29) + " a?b " + "y".repeat(86) + "\nline 3: a?b was typed"],skipped,["low"]): return false
	if not _seek(station,folder,"a?b",false,true) or not _matched(station,folder,"\"a?b\" matches as a pattern on 4 lines, in 2 of " + read + SEEK_KEPT + SEEK_OPEN,notes,["paths.txt: 1 line (3)","low/long.txt: 3 lines (1, 2, 3)"],skipped,own): return false
	# Either of two patterns, each with its own mark looked for as itself; a line counts once.
	var any := ["ask.md: 3 lines (1, 3, 4)","low/crlf.py: 1 line (1)"]
	said = "\"c\\?t*\" or \"what\\*e*\" matches as a pattern on 4 lines, in 2 of " + read
	if not _seek(station,folder,"c\\?t*",false,true,"what\\*e*") or not _found(station,folder,said + SEEK_KEPT + SEEK_OPEN,notes,any,skipped,own,TAIL,false,true,true) or not _press(station,SEEK_SHOW_EITHER): return false
	if not _shown(station,folder,said + " All 4 are shown below." + LINES_ONLY + SEEK_OPEN,notes,["ask.md: 3 lines\nline 1: c?t\nline 3: Is it a C?T or a cat?\nline 4: what*ever","low/crlf.py: 1 line\nline 1: q = 'c?t'"],[],skipped,own,0,TAIL,false,true,true): return false
	# The other two buttons look for a backslash as the character it is, as they always did.
	var typed := ["paths.txt: 1 line (3)"]
	if not _seek(station,folder,"a\\b") or not _found(station,folder,"\"a\\b\" is on 1 line, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,notes,typed,skipped,[""]): return false
	if not _seek(station,folder,"a\\b",true) or not _found(station,folder,"\"a\\b\" is a whole word on 1 line, in 1 of " + read + SEEK_KEPT + SEEK_OPEN,notes,typed,skipped,[""],TAIL,true): return false
	if not _seek(station,folder,"c\\?t") or not _found(station,folder,"No line holds \"c\\?t\" in " + read + SEEK_KEPT,notes,[],skipped,[]): return false
	# And a pattern nothing matches says so, named as it was typed.
	return _seek(station,folder,"q\\?z*",false,true) and _matched(station,folder,"No line matches \"q\\?z*\" as a pattern in " + read + SEEK_KEPT,notes,[],skipped,[])

# The pattern reader itself, a line at a time. The pairs are read from the left, so of three
# backslashes before a question mark the first two are one backslash and the third makes the
# question mark itself; a mark with a backslash before it is one character of the line and never
# none; and a pattern with no backslash is read exactly as before.
func _literal_edges(station: Node, work: String) -> bool:
	var folder := work.path_join("marks")
	# [line in lower case, pattern, place]
	var places := [["c?t","c\\?t*",0],["cat","c\\?t*",-1],["a cat, a c?t","c\\?t*",9],["what*ever","what\\*e?er",0],["whatever","what\\*e?er",-1],
		["a\\b","a\\\\?*",0],["a\\","a\\\\?*",-1],["a\\b","a\\\\b*",0],["a/b","a\\\\b*",-1],["a\\\\b","a\\\\\\\\b*",0],["a\\b","a\\\\\\\\b*",-1],
		["a\\\\b","a\\\\?b",0],["a\\b","a\\\\?b",-1],["\\?","\\\\\\?*",0],["\\x","\\\\\\?*",-1],["1? to 2?","\\?*\\?",1],["1? to 2","\\?*\\?",-1],
		["**","\\*\\*?",-1],["**!","\\*\\*?",0],["x*y","?\\*?",0],["xyz","?\\*?",-1],["a?b?c","\\?*\\?*c",1],["?=x","\\?=?",0],["x=x","\\?=?",-1],["?=","\\?=?",-1],
		["c?t","c?t",0],["cat","c?t",0],["what*ever","what*ever",0],["whatever","what*ever",0]]
	for place: Array in places:
		if ScopedText.pattern_at(place[0],place[1]) != place[2]: return false
	# What may be typed, and which of three things is wrong with what may not.
	var faults := {"c\\?t*":"","\\?\\?*":"","a\\\\?":"","a\\\\?b*":"","\\\\\\?*":"","x?\\*?":"","c?t":"","a*b":"",
		"a\\b*":LITERAL_STRAY,"ab*\\":LITERAL_STRAY,"\\a?b":LITERAL_STRAY,"c\\?t\\":LITERAL_STRAY,"a\\\\\\b*":LITERAL_STRAY,
		"c\\?t":LITERAL_NONE,"a\\\\b":LITERAL_NONE,"\\*\\*":LITERAL_NONE,"\\\\":LITERAL_NONE,
		"\\?*":LITERAL_FEW,"?\\*":LITERAL_FEW,"\\\\*":LITERAL_FEW,"*\\?*":LITERAL_FEW,"?\\*?":LITERAL_FEW,
		"cat":PATTERN_NONE,"a*":PATTERN_FEW,"??":PATTERN_FEW}
	for typed: String in faults:
		if ScopedText.pattern_fault(typed) != faults[typed]: return false
	# What the reader makes of a pattern: the text a piece looks for, and which of its places still stand for any character.
	var marked := ScopedText.pattern_marked("a\\\\\\?b?\\*")
	if ScopedText.piece_text(marked) != "a\\?b?*" or ScopedText.piece_shape(marked) != "a==b?=": return false
	if ScopedText.pattern_marked("c?t*") != "c?t*" or ScopedText.piece_text("c?t") != "c?t" or ScopedText.piece_shape("c?t") != "c?t": return false
	# A long line is cut around the place the typed question mark is; with a digit there the pattern is nowhere, and the line is shown from its start.
	var wide := "partly " + "z".repeat(150) + " a?b " + "y".repeat(150)
	var cut := ScopedText.found_line(wide,"a\\?b*",false,true)
	if cut.text != "z".repeat(29) + " a?b " + "y".repeat(86) or cut.first != 129 or cut.last != 248 or cut.of != 312 or cut.swapped != 0: return false
	var miss := ScopedText.found_line(wide.replace("a?b","a1b"),"a\\?b*",false,true)
	if miss.first != 1 or miss.last != 120 or miss.of != 312: return false
	# [line, first, second, place]: either of two patterns, the earlier place.
	for row: Array in [["a cat and a c?t","c\\?t*","d\\?g*",12],["a d?g and a c?t","c\\?t*","d\\?g*",2],["a dog and a cat","c\\?t*","d\\?g*",-1],["a dog and a c?t","d?g","c\\?t*",2]]:
		if ScopedText.either_at(row[0],row[1],row[2],false,true) != row[3]: return false
	# The whole folder, asked without the screen: the pattern comes back as it was typed but for the spaces at its ends.
	var found := ScopedText.search_selected_tree(folder," C\\?T* ",false,false,true)
	if found.has("error") or found.word != "C\\?T*" or not found.as_pattern or found.lines != 3 or found.matched != 2 or found.read != 4 or found.has("shown"): return false
	var both := ScopedText.search_selected_tree(folder,"c\\?t*",true,false,true,"what\\*e*")
	if both.has("error") or both.word != "c\\?t*" or both.other != "what\\*e*" or both.lines != 4 or both.matched != 2 or both.shown != 4: return false
	var plain := ScopedText.search_selected_tree(folder,"c?t*",false,false,true)
	if plain.has("error") or plain.lines != 5 or plain.matched != 2: return false
	# On the screen too: the line that ends in a typed star, found by its two marks as themselves and a star after them that stands for nothing.
	return _seek(station,folder,"sure\\?\\**",false,true) and _matched(station,folder,"\"sure\\?\\**\" matches as a pattern on 1 line, in 1 of the 4 files read in 2 folders." + SEEK_KEPT + SEEK_OPEN,"\n1 listed file was not read. The reason is beside its name." + SEEK_ALL + "\nLeft out: 0 links, 1 other name.",["paths.txt: 1 line (6)"],["big.md: This file is larger than the 64 KiB search limit."],[""])

# A pattern with a backslash that may not be used opens nothing, like any other refusal, and says
# which of three things is wrong with it: a backslash before a character it cannot keep, no ? or *
# left to stand for anything, or too few characters besides those. Every refusal is asked for here
# with nothing else pressed, so the kernel's account of this stage has to be empty.
func _literal_refused(station: Node, work: String) -> bool:
	if work.is_empty() or not _terminal(station): return false
	var folder := work.path_join("marks")
	var typed := {"a\\b*":LITERAL_STRAY,"ab*\\":LITERAL_STRAY," \\a?b ":LITERAL_STRAY,"a\\\\\\b*":LITERAL_STRAY,"c\\?t":LITERAL_NONE,"a\\\\b":LITERAL_NONE,"\\*\\*":LITERAL_NONE,"\\\\":LITERAL_NONE,
		"\\?*":LITERAL_FEW,"?\\*":LITERAL_FEW,"\\\\*":LITERAL_FEW,"?\\*?":LITERAL_FEW,"\\":SEEK_WORD,"\\?".repeat(20) + "*":SEEK_WORD,"c\\?t\n*":SEEK_LINE,"c\\?t\r*":SEEK_LINE}
	for word: String in typed:
		for show: bool in [false,true]:
			for as_word: bool in [false,true]:
				if not _refusal(ScopedText.search_selected_tree(folder,word,show,as_word,true),typed[word]): return false
	# [first, second, message]: the second box is read the same way, and the message says which box it is.
	var pairs := [["c\\?t*","a\\b*",LITERAL_OTHER + LITERAL_STRAY],["c\\?t*","c\\?t",LITERAL_OTHER + LITERAL_NONE],["c\\?t*","\\?*",LITERAL_OTHER + LITERAL_FEW],
		["c\\?t*","cat",OTHER_PATTERN],["c?t","a\\b*",LITERAL_OTHER + LITERAL_STRAY],["a\\b*","c\\?t*",LITERAL_STRAY],["c\\?t","c\\?t*",LITERAL_NONE],["\\?*","what\\*e*",LITERAL_FEW],
		["c\\?t*","C\\?T*",OTHER_SAME],["c\\?t*","\\",OTHER_WORD],["c\\?t*","what\\*e\n*",OTHER_LINE]]
	for row: Array in pairs:
		for show: bool in [false,true]:
			if not _refusal(ScopedText.search_selected_tree(folder,row[0],show,false,true,row[1]),row[2]): return false
	if not _seek_ask(station,folder): return false
	# [first, second, button, status]: each press leaves the screen as it was, with what was typed still in both boxes.
	var pressed := [["a\\b*","",SEEK_GO_PATTERN,LITERAL_STRAY],["c\\?t","",SEEK_GO_PATTERN,LITERAL_NONE],["\\?*","",SEEK_GO_PATTERN,LITERAL_FEW],["\\\\","",SEEK_GO_PATTERN,LITERAL_NONE],
		["c\\?t*","a\\b*",SEEK_GO_PATTERN,LITERAL_OTHER + LITERAL_STRAY],["c\\?t*","c\\?t",SEEK_GO_PATTERN,LITERAL_OTHER + LITERAL_NONE],["c\\?t*","\\?*",SEEK_GO_PATTERN,LITERAL_OTHER + LITERAL_FEW],
		["\\","",SEEK_GO,SEEK_WORD],["\\","",SEEK_GO_WORD,SEEK_WORD]]
	for row: Array in pressed:
		var boxes := _lines(station)
		if boxes.size() != 2: return false
		boxes[0].text = row[0]
		boxes[1].text = row[1]
		station.status.text = ""
		if not _press(station,row[2]) or station.status.text != row[3] or station.title.text != SEEK_ASK or _labels(station) != [folder,SEEK_RULES] or _buttons(station) != [SEEK_GO,SEEK_GO_WORD,SEEK_GO_PATTERN,ASK_BACK]: return false
		boxes = _lines(station)
		if boxes.size() != 2 or boxes[0].text != row[0] or boxes[1].text != row[1]: return false
	return _press(station,ASK_BACK) and _press(station,"Back without listing") and station.title.text == REVIEW and not _mentions(station,"List ")

# The search screen and the lines screen of a pattern, each checked whole.
# A search kept to the start or the end of a line, on the screen: the choice in the list, the counts,
# the lines on a second press, and every other press there keeping the place that was asked for.
func _place_site(station: Node, work: String) -> bool:
	var folder := work.path_join("ends")
	var notes := "\n1 listed file was not read. The reason is beside its name." + SEEK_ALL + "\nLeft out: 0 links, 1 other name."
	var read := "the 3 files read in 2 folders."
	var skipped := ["big.md: This file is larger than the 64 KiB search limit."]
	var own := ["","low"]
	var numbers := SEEK_KEPT + SEEK_OPEN
	# At the start: as a part of a longer word too, and then as a whole word only.
	var said := "\"lamp\" is at the start of 9 lines, in 3 of " + read
	var hits := ["edge.md: 7 lines (1, 2, 5, 7, 9, 13, 14)","low/crlf.py: 1 line (1)","low/long.txt: 1 line (1)"]
	var word := "\"lamp\" is a whole word at the start of 7 lines, in 3 of " + read
	var word_hits := ["edge.md: 5 lines (1, 2, 7, 9, 14)","low/crlf.py: 1 line (1)","low/long.txt: 1 line (1)"]
	var long := "low/long.txt: 1 line\nline 1, characters 1 to 120 of 160: lamp " + "z".repeat(115)
	var files := ["edge.md: 7 lines\nline 1: lamp by the door\nline 2: lamp, indented\nline 5: lamps in a row\nline 7: lamp\nline 9: LAMP and Lamp\nline 13: lamplight, then a lamp by it\nline 14: lamp on a headlamp","low/crlf.py: 1 line\nline 1: lamp = 1",long]
	var word_files := ["edge.md: 5 lines\nline 1: lamp by the door\nline 2: lamp, indented\nline 7: lamp\nline 9: LAMP and Lamp\nline 14: lamp on a headlamp","low/crlf.py: 1 line\nline 1: lamp = 1",long]
	if not _seek(station,folder,"lamp",false,false,"","start") or not _found(station,folder,said + numbers,notes,hits,skipped,own,TAIL,false,false,false,"start"): return false
	if not _press(station,SEEK_SHOW + " at the start") or not _shown(station,folder,said + " All 9 are shown below." + LINES_ONLY + SEEK_OPEN,notes,files,[],skipped,own,0,TAIL,false,false,false,"start"): return false
	if not _press(station,LINES_WHOLE) or not _shown(station,folder,word + " All 7 are shown below." + LINES_ONLY + SEEK_OPEN,notes,word_files,[],skipped,own,0,TAIL,true,false,false,"start"): return false
	if not _press(station,"Open the listed files again and show lines that hold it at the start, inside a longer word too") or not _shown(station,folder,said + " All 9 are shown below." + LINES_ONLY + SEEK_OPEN,notes,files,[],skipped,own,0,TAIL,false,false,false,"start"): return false
	if not _press(station,SEEK_NUMBERS) or not _found(station,folder,said + numbers,notes,hits,skipped,own,TAIL,false,false,false,"start"): return false
	if not _press(station,SEEK_WHOLE) or not _found(station,folder,word + numbers,notes,word_hits,skipped,own,TAIL,true,false,false,"start"): return false
	if not _press(station,"Open the listed files again and count it at the start of a line, inside a longer word too") or not _found(station,folder,said + numbers,notes,hits,skipped,own,TAIL,false,false,false,"start"): return false
	# At the end, as a whole word: the spaces, the tab and the escape after it are left out, and a long line is cut to the place that counts.
	word = "\"lamp\" is a whole word at the end of 7 lines, in 3 of " + read
	word_hits = ["edge.md: 4 lines (3, 4, 7, 9)","low/crlf.py: 1 line (2)","low/long.txt: 2 lines (1, 2)"]
	word_files = ["edge.md: 4 lines\nline 3: the old lamp\nline 4: the old lamp\nline 7: lamp\nline 9: LAMP and Lamp","low/crlf.py: 1 line\nline 2: # a lamp",
		"low/long.txt: 2 lines\nline 1, characters 41 to 160 of 160: " + "z".repeat(115) + " lamp\nline 2, characters 74 to 193 of 193: " + "y".repeat(77) + " lamp " + "y".repeat(30) + " a lamp"]
	if not _seek(station,folder,"lamp",true,false,"","end") or not _found(station,folder,word + numbers,notes,word_hits,skipped,own,TAIL,true,false,false,"end"): return false
	if not _press(station,SEEK_SHOW + " at the end") or not _shown(station,folder,word + " All 7 are shown below." + LINES_ONLY + SEEK_OPEN,notes,word_files,[],skipped,own,0,TAIL,true,false,false,"end"): return false
	# Either of two words at the end, each one looked for there.
	said = "\"door\" or \"lamp\" is at the end of 10 lines, in 3 of " + read
	if not _seek(station,folder,"door",false,false,"lamp","end") or not _found(station,folder,said + numbers,notes,["edge.md: 7 lines (1, 3, 4, 6, 7, 9, 14)","low/crlf.py: 1 line (2)","low/long.txt: 2 lines (1, 2)"],skipped,own,TAIL,false,false,true,"end"): return false
	if not _press(station,SEEK_WHOLE): return false
	said = "\"door\" or \"lamp\" is a whole word at the end of 8 lines, in 3 of " + read
	if not _found(station,folder,said + numbers,notes,["edge.md: 5 lines (1, 3, 4, 7, 9)","low/crlf.py: 1 line (2)","low/long.txt: 2 lines (1, 2)"],skipped,own,TAIL,true,false,true,"end"): return false
	# A pattern at the start, with a place kept when its lines are shown and when they are counted again.
	said = "\"l?mp*o\" matches as a pattern at the start of 3 lines, in 1 of " + read
	hits = ["edge.md: 3 lines (1, 5, 14)"]
	if not _seek(station,folder,"l?mp*o",false,true,"","start") or not _found(station,folder,said + numbers,notes,hits,skipped,[""],TAIL,false,true,false,"start"): return false
	files = ["edge.md: 3 lines\nline 1: lamp by the door\nline 5: lamps in a row\nline 14: lamp on a headlamp"]
	if not _press(station,SEEK_SHOW + " at the start") or not _shown(station,folder,said + " All 3 are shown below." + LINES_ONLY + SEEK_OPEN,notes,files,[],skipped,[""],0,TAIL,false,true,false,"start"): return false
	if not _press(station,SEEK_NUMBERS) or not _found(station,folder,said + numbers,notes,hits,skipped,[""],TAIL,false,true,false,"start"): return false
	# The next ask starts from anywhere again: no place is kept from one search to the next.
	if not _press(station,SEEK_AGAIN) or _lists(station).size() != 1 or _lists(station)[0].selected != 0: return false
	# Nowhere: the three ways of saying so name the place.
	if not _seek(station,folder,"door",false,false,"","start") or not _found(station,folder,"No line holds \"door\" at its start in " + read + SEEK_KEPT,notes,[],skipped,[],TAIL,false,false,false,"start"): return false
	if not _seek(station,folder,"headl",true,false,"","end") or not _found(station,folder,"No line holds \"headl\" as a whole word at its end in " + read + SEEK_KEPT,notes,[],skipped,[],TAIL,true,false,false,"end"): return false
	return _seek(station,folder,"b?*door*x",false,true,"","end") and _found(station,folder,"No line matches \"b?*door*x\" as a pattern at its end in " + read + SEEK_KEPT,notes,[],skipped,[],TAIL,false,true,false,"end")

# Where a word, a whole word and a pattern count when only a line's start or its end does.
func _place_edges(station: Node, work: String) -> bool:
	# [line in lower case, needle, whole word, at the start, at the end]: the place that counts, or -1.
	for row: Array in [["lamp","lamp",false,0,0],["lamps","lamp",false,0,-1],["headlamp","lamp",false,-1,4],["a lamp b","lamp",false,-1,-1],["lam","lamp",false,-1,-1],["","lamp",false,-1,-1],
		["lamplamp","lamp",false,0,4],["lamp","lamp",true,0,0],["lamps lamp","lamp",true,-1,6],["lamp headlamp","lamp",true,0,-1],["headlamp","lamp",true,-1,-1],["a lamp.","lamp.",true,-1,2],[".lamp x",".lamp",true,0,-1],
		["aaa","aa",false,0,1],["aa aaa","aa",true,0,-1]]:
		for place: String in ["start","end"]:
			if ScopedText.sought_at(row[0],row[1],row[2],false,place) != row[3 if place == "start" else 4]: return false
	# [line in lower case, pattern, at the start, at the end]: a * at the side that counts lets it fit in any line.
	for row: Array in [["cat","c?t",0,0],["a cat","c?t",-1,2],["cats","c?t",0,-1],["cat cot","c?t",0,4],["cat and dog","c?t*dog",0,0],["a cat and dog","c?t*dog",-1,2],["cat dog x","c?t*dog",0,-1],["cat dog x dog","c?t*dog",0,0],
		["a cat x","*c?t",2,-1],["a cat x","c?t*",-1,2],["a cat","*c?t",2,2],["cat a","c?t*",0,0],["abcab","ab*ab",0,0],["abab","ab*ab",0,0],["aba","ab*ba",-1,-1],["ab","?b",0,0],["b","?b",-1,-1],
		["what? a?","\\?*a\\?",-1,4],["a?b","a\\?*",0,0],["x a?","*a\\?",2,2],["x a?.","*a\\?",2,-1],["x a* b","x?a\\*",0,-1],["b x a*","x?a\\*",-1,2]]:
		for place: String in ["start","end"]:
			if ScopedText.pattern_at(row[0],row[1],place) != row[2 if place == "start" else 3]: return false
	# Either of two: the earlier of the places that count, and nothing where neither is at that side.
	if ScopedText.either_at("lamp by the door","door","lamp",false,false,"start") != 0 or ScopedText.either_at("lamp by the door","door","lamp",false,false,"end") != 12: return false
	if ScopedText.either_at("a lamp by the door","or","door",false,false,"end") != 14 or ScopedText.either_at("a lamp by a door.","door","lamp",false,false,"end") != -1: return false
	# A long line is cut around the place that counts, and the same line around its first place when any counts.
	var line := "lamp " + "z".repeat(150) + " lamp"
	var cut := ScopedText.found_line(line,"lamp",true,false,"","end")
	if cut.first != 41 or cut.last != 160 or cut.of != 160 or not str(cut.text).ends_with("z lamp"): return false
	if ScopedText.found_line(line,"lamp",true).first != 1 or ScopedText.found_line(line,"lamp",false,false,"","start").first != 1: return false
	# The whole folder, asked without the screen: the place comes back as it was asked for, and with none the same word counts anywhere.
	var folder := work.path_join("ends")
	for row: Array in [["",16],["start",9],["end",9]]:
		var found := ScopedText.search_selected_tree(folder,"lamp",false,false,false,"",row[0])
		if found.has("error") or found.place != row[0] or found.lines != row[1] or found.matched != 3 or found.read != 3: return false
	# A word that may not be looked for is refused at either end just as it is anywhere.
	return _refusal(ScopedText.search_selected_tree(folder,"l",false,false,false,"","end"),SEEK_WORD) and _refusal(ScopedText.search_selected_tree(folder,"lamp",false,false,true,"","start"),PATTERN_NONE)


# A search looks through a longer file than a review opens. Of files one byte apart on each side of
# both limits, the one of 8 KiB is read and not marked, the next is read and marked, the one of 64 KiB
# is read to its last line, and the next is not read. A character of two bytes counts as two. What is
# not text is refused wherever in the file it stands. The note is there only when a marked file is.
func _large_site(station: Node, work: String) -> bool:
	var folder := work.path_join("large")
	var held := "\n3 listed files were not read. The reasons are beside their names."
	var read := "the 6 files read in 2 folders."
	var skipped := ["d_past.md: This file is larger than the 64 KiB search limit.","e_nul.gd: Choose a small UTF-8 text file.","f_bad.py: Choose a nonempty UTF-8 text file."]
	var info := "\"beacon\" is on 7 lines, in 6 of " + read
	var hits := ["a_fit.md: 1 line (1024)","b_over.md: 1 line (1024)" + MARK,"c_full.txt: 2 lines (1, 8192)" + MARK,"g_wide.md: 1 line (2)" + MARK,"low/deep.js: 1 line (1)","low/over.ts: 1 line (3)" + MARK]
	if not _seek(station,folder,"beacon") or not _found(station,folder,info + SEEK_KEPT + SEEK_OPEN,held + LARGE + SEEK_ALL,hits,skipped,["","low"]): return false
	var files := ["a_fit.md: 1 line\nline 1024: beacon","b_over.md: 1 line" + MARK + "\nline 1024: beacon by","c_full.txt: 2 lines" + MARK + "\nline 1: beacon\nline 8192: beacon by","g_wide.md: 1 line" + MARK + "\nline 2: beacon",
		"low/deep.js: 1 line\nline 1: a beacon","low/over.ts: 1 line" + MARK + "\nline 3, characters 8872 to 8991 of 9108: " + "w".repeat(29) + " beacon " + "v".repeat(83)]
	if not _press(station,SEEK_SHOW) or not _shown(station,folder,info + " All 7 are shown below." + LINES_ONLY + SEEK_OPEN,held + LARGE + SEEK_ALL,files,[],skipped,["","low"]): return false
	# Matches only in files a review opens too: nothing is marked, and no note says so.
	if not _seek(station,folder,"short") or not _found(station,folder,"\"short\" is on 2 lines, in 2 of " + read + SEEK_KEPT + SEEK_OPEN,held + SEEK_ALL,["a_fit.md: 1 line (1)","low/deep.js: 1 line (2)"],skipped,["","low"]): return false
	# From its own listing the marked file is still refused, with the review's own limit, and the other opens.
	if not _press(station,OWN) or station.title.text != LISTING: return false
	station.status.text = ""
	if not _press(station,"Open b_over.md for review") or not _press(station,READ) or station.status.text != "This file is larger than the 8 KiB review limit.": return false
	if not _refusal(ScopedText.read_listed_source(folder,"","b_over.md"),"This file is larger than the 8 KiB review limit."): return false
	return ScopedText.read_listed_source(folder,"","a_fit.md").get("text","").length() == 8192

# One search reads 4 MiB in all, in the order of the listing, and a file that was read and then refused
# counts. With as much left as one file may hold, a longer file is over the limit for one file. With
# less left, a file that does not fit is not read and says why, and a later one that fits still is.
func _large_edges(station: Node, work: String) -> bool:
	var folder := work.path_join("heap")
	var left := "This file is larger than what is left of the 4 MiB one search reads."
	var hits: Array = []
	for at in range(2,40): hits.append("a/h%02d.md: 1 line (2)" % at + MARK)
	for at in range(40,63): hits.append("b/h%02d.md: 1 line (2)" % at + MARK)
	hits.append_array(["b/m_most.md: 1 line (2)" + MARK,"b/o_fits.md: 1 line (2)"])
	var skipped := ["a/h00.md: Choose a small UTF-8 text file.","a/h01.md: Choose a nonempty UTF-8 text file.","b/i_past.md: This file is larger than the 64 KiB search limit.",
		"b/n_over.md: " + left,"b/p_tiny.md: " + left,"b/q_void.md: " + EMPTY,"b/r_past.md: " + left]
	var notes := "\n7 listed files were not read. The reasons are beside their names." + LARGE + SEEK_ALL
	var info := " on 63 lines, in 63 of the 63 files read in 3 folders." + SEEK_KEPT + SEEK_OPEN
	if not _seek(station,folder,"beacon") or not _found(station,folder,"\"beacon\" is" + info,notes,hits,skipped,["a","b"]): return false
	# Asked again, the count starts again: the same files are read and the same are not.
	if not _press(station,SEEK_WHOLE) or not _found(station,folder,"\"beacon\" is a whole word" + info,notes,hits,skipped,["a","b"],TAIL,true): return false
	# Three lines of every file, so the 64 one screen shows end inside a marked file: that one, the
	# ones shown whole and the ones past the 64 are all marked, and the one a review would open is not.
	var files: Array = []
	var past: Array = []
	for at in range(2,63):
		var row := "%s/h%02d.md: 3 lines" % ["a" if at < 40 else "b",at] + MARK
		if at > 23: past.append(row)
		elif at == 23: files.append(row + ", the first shown\nline 1: padding")
		else: files.append(row + "\nline 1: padding\nline 2: beacon\nline 3, characters 1 to 120 of 65521: " + "x".repeat(120))
	past.append_array(["b/m_most.md: 3 lines" + MARK,"b/o_fits.md: 3 lines"])
	info = "\"a*n\" or \"x?x\" matches as a pattern on 189 lines, in 63 of the 63 files read in 3 folders. 64 of them are shown below: at most 8 from one file and 64 in all."
	return _seek(station,folder,"a*n",false,true,"x?x") and _press(station,SEEK_SHOW_EITHER) and _shown(station,folder,info + LINES_ONLY + SEEK_OPEN,notes,files,past,skipped,["a","b"],0,TAIL,false,true,true)

# A search goes to every source file and every subfolder of each folder it enters, where the listing
# by name takes the first 64 and 24 of them and 64 folders in all. A file that the listing of its own
# folder does not name is marked, by its place among the names and not among the files read (f01.md is
# empty and is not read), and that listing is as short as it was.
func _wide_site(station: Node, work: String) -> bool:
	var folder := work.path_join("broad")
	var read := "the 347 files read in 73 folders."
	var over := "\n1 listed file was not read. The reason is beside its name." + LARGE + FAR_NOTE + SEEK_ALL
	var skipped := ["a_many/f01.md: Choose a nonempty UTF-8 text file."]
	var info := "\"harbor\" is on 7 lines, in 7 of " + read
	var hits := ["top.gd: 1 line (1)","a_many/f00.md: 1 line (1)" + MARK,"a_many/f63.md: 1 line (1)","a_many/f64.md: 1 line (1)" + FAR,"a_many/f65.md: 1 line (1)" + MARK + FAR,"d69/x3.md: 1 line (1)","d69/low/deep.md: 1 line (1)"]
	var own := ["","a_many","d69","d69/low"]
	if not _seek(station,folder,"harbor") or not _found(station,folder,info + SEEK_KEPT + SEEK_OPEN,over,hits,skipped,own): return false
	var files := ["top.gd: 1 line\nline 1: harbor","a_many/f00.md: 1 line" + MARK + "\nline 1: harbor","a_many/f63.md: 1 line\nline 1: harbor","a_many/f64.md: 1 line" + FAR + "\nline 1: harbor",
		"a_many/f65.md: 1 line" + MARK + FAR + "\nline 1: harbor","d69/x3.md: 1 line\nline 1: harbor","d69/low/deep.md: 1 line\nline 1: a harbor"]
	if not _press(station,SEEK_SHOW) or not _shown(station,folder,info + " All 7 are shown below." + LINES_ONLY + SEEK_OPEN,over,files,[],skipped,own): return false
	# From its own listing the marked files are missing, and the one before them is there.
	if not _press(station,"List a_many on its own") or station.title.text != LISTING: return false
	var offered := _buttons(station).filter(func(said: String) -> bool: return said.begins_with("Open "))
	if offered.size() != 64 or offered[0] != "Open f00.md for review" or offered[63] != "Open f63.md for review": return false
	# The listing by name of the same folder still stops where it did.
	var many: Array = []
	for at in 64: many.append("f%02d.md" % at)
	var lines := ["Selected folder: top.gd","a_many: " + ", ".join(PackedStringArray(many))]
	var named := ["","a_many"]
	for at in 23:
		lines.append("d%02d: x0.md, x1.md, x2.md, x3.md" % at)
		named.append("d%02d" % at)
	return _walk(station,folder) and _tree(station,folder,157,25,"\n47 subfolders beyond the 24 a listing offers were not entered.\n2 more source files are in these folders than the names listed here: a folder lists 64 names and the whole listing 256.",lines,named)

# One search enters 512 folders and takes 2,048 names. At the limit nothing is said to be missing, one
# past it the screen says what was left, and a screen names 256 files and offers 64 folders at most.
func _wide_edges(station: Node, work: String) -> bool:
	var reach := work.path_join("reach")
	var hits: Array = []
	var own: Array = []
	for at in 64:
		hits.append("g%03d/m.md: 1 line (1)" % at)
		own.append("g%03d" % at)
	var last := "\nThe first 64 of the 65 folders with such a line have a button here."
	for count: int in [512,513]:
		var folder := reach.path_join("e%d" % count)
		var held := SEEK_ALL if count == 512 else "\nStopped at 512 folders: 1 more folder was found and not entered."
		if not _seek(station,folder,"east") or not _found(station,folder,"\"east\" is on 64 lines, in 64 of the 511 files read in 512 folders." + SEEK_KEPT + SEEK_OPEN,held,hits,[],own): return false
		if not _seek(station,folder,"west") or not _found(station,folder,"\"west\" is on 65 lines, in 65 of the 511 files read in 512 folders." + SEEK_KEPT + SEEK_OPEN,held + last,hits + ["g064/m.md: 1 line (1)"],[],own): return false
	var named: Array = []
	var files: Array = []
	var past: Array = []
	for at in 256:
		var said := "a/f%04d.md: 1 line" % at
		named.append(said + " (1)" + (FAR if at >= 64 else ""))
		if at < 64: files.append(said + "\nline 1: north south")
		else: past.append(said + FAR)
	var held := {"n2048":SEEK_ALL,"n2049":SEEK_ALL + "\n1 more source file is in these folders and not looked through: one search takes 2,048 file names.",
		"n2050":"\nStopped at 2,048 file names: 1 more folder was found and not entered."}
	var full := "\nThe first 256 of the 257 files with such a line are named here."
	for name: String in held:
		var folder := reach.path_join(name)
		var read := " of the 2048 files read in 3 folders."
		if not _seek(station,folder,"north") or not _found(station,folder,"\"north\" is on 256 lines, in 256" + read + SEEK_KEPT + SEEK_OPEN,FAR_NOTE + held[name],named,[],["a"]): return false
		if name != "n2048": continue
		var some := " 64 of them are shown below: at most 8 from one file and 64 in all." + LINES_ONLY + SEEK_OPEN
		if not _press(station,SEEK_SHOW) or not _shown(station,folder,"\"north\" is on 256 lines, in 256" + read + some,FAR_NOTE + held[name],files,past,[],["a"]): return false
		if not _seek(station,folder,"south") or not _found(station,folder,"\"south\" is on 257 lines, in 257" + read + SEEK_KEPT + SEEK_OPEN,FAR_NOTE + held[name] + full,named,[],["a"]): return false
		if not _press(station,SEEK_SHOW) or not _shown(station,folder,"\"south\" is on 257 lines, in 257" + read + some,FAR_NOTE + held[name] + full,files,past,[],["a"]): return false
	var skipped: Array = []
	for at in 256: skipped.append("v%03d.md: %s" % [at,EMPTY])
	for count: int in [256,257]:
		var folder := reach.path_join("u%d" % count)
		var notes := "\n%d listed files were not read. The reasons are beside their names." % count + SEEK_NONE
		if count == 257: notes += "\nThe first 256 of the 257 names that were not read are here."
		if not _seek(station,folder,"north") or not _found(station,folder,"\"north\" is on 1 line, in 1 of the 1 file read in 1 folder." + SEEK_KEPT + SEEK_OPEN,notes,["a_kept.md: 1 line (1)"],skipped,[""]): return false
	return true

func _matched(station: Node, here: String, info: String, notes: String, hits: Array, unread: Array, own: Array) -> bool:
	return _found(station,here,info,notes,hits,unread,own,TAIL,false,true)

func _matched_lines(station: Node, here: String, info: String, notes: String, files: Array, unread: Array, own: Array) -> bool:
	return _shown(station,here,info,notes,files,[],unread,own,0,TAIL,false,true)

# From the terminal to the search ask of one chosen folder: the chooser, then the ask, checked whole.
func _seek_ask(station: Node, folder: String) -> bool:
	if folder.is_empty() or not _terminal(station) or not _pick(station,CHOOSE,folder) or station.title.text != CHOSEN or not _press(station,SEEK): return false
	# Two boxes, the word first and the second word after it, both empty and both named for a screen reader.
	var boxes := _lines(station)
	if boxes.size() != 2: return false
	var names := [SEEK_BOX,SEEK_OTHER]
	for at in 2:
		var box: LineEdit = boxes[at]
		if box.text != "" or box.placeholder_text != names[at] or box.accessibility_name != names[at] or box.max_length != 40: return false
	# One list under them, for where in a line to look, named too and set to anywhere.
	var lists := _lists(station)
	if lists.size() != 1 or lists[0].accessibility_name != SEEK_WHERE or lists[0].selected != 0 or lists[0].item_count != SEEK_PLACES.size(): return false
	for at in SEEK_PLACES.size():
		if lists[0].get_item_text(at) != SEEK_PLACES[at]: return false
	return station.title.text == SEEK_ASK and station.info.text == SEEK_HELP and _labels(station) == [folder,SEEK_RULES] and _buttons(station) == [SEEK_GO,SEEK_GO_WORD,SEEK_GO_PATTERN,ASK_BACK]

# The same, then the typed word and the one press: anywhere in a line, as a whole word, or as a pattern.
func _seek(station: Node, folder: String, word: String, as_word: bool = false, as_pattern: bool = false, other: String = "", place: String = "") -> bool:
	if not _seek_ask(station,folder): return false
	_lists(station)[0].select(PLACES.find(place))
	_line(station).text = word
	_lines(station)[1].text = other
	station.status.text = ""
	return _press(station,SEEK_GO_PATTERN if as_pattern else SEEK_GO_WORD if as_word else SEEK_GO)

# The search screen, whole: its title, its counts, the folder, what was read and held back, the
# matches by file, what was not read and why, one button for each folder with a match and, when a
# line was found, the one that shows the lines, with nothing else that could be pressed and no box
# left on the screen. One more button counts the other way: whole words only where a line was found
# anywhere, and anywhere in a line wherever a file was read as whole words. A pattern has no
# other way of counting, and no button for one.
func _found(station: Node, here: String, info: String, notes: String, hits: Array, unread: Array, own: Array, tail: Array = TAIL, as_word: bool = false, as_pattern: bool = false, two: bool = false, place: String = "") -> bool:
	var labels: Array = [here,_kinds(as_word,as_pattern,two,place) + notes]
	var other: Array = [] if as_pattern else ([] if info.begins_with("No file was read") else [(SEEK_ANY_EITHER if two else SEEK_ANY) if place.is_empty() else "Open the listed files again and count %s at the %s of a line, inside a longer word too" % ["either" if two else "it",place]]) if as_word else ([] if hits.is_empty() else [SEEK_WHOLE])
	if not hits.is_empty(): labels.append((SEEK_HITS_EITHER if two else SEEK_HITS).replace(", by file",_at(place) + ", by file") + "\n".join(PackedStringArray(hits)))
	if not unread.is_empty(): labels.append("Not read:\n" + "\n".join(PackedStringArray(unread)))
	var want: Array = []
	for inside: String in own: want.append(OWN if inside.is_empty() else "List %s on its own" % inside)
	return station.title.text == SEEK_TITLE and station.info.text == info and _labels(station) == labels and _buttons(station) == want + ([] if hits.is_empty() else [(SEEK_SHOW_EITHER if two else SEEK_SHOW) + _at(place)]) + other + [SEEK_AGAIN] + tail and _line(station) == null

# The files, by path below the folder, that have a found line the lines screen cuts or leaves out:
# read off the rows it is to show, in their order, and then every file past its limit.
func _partly(files: Array, past: Array) -> Array:
	var head := RegEx.create_from_string("^(.*): \\d+ lines?(, .*)?$")
	var cut := RegEx.create_from_string("^line \\d+, characters \\d+ to \\d+ of \\d+: ")
	var names: Array = []
	for said: String in files:
		var rows := said.split("\n")
		var left := rows[0].ends_with(" shown")
		for row: String in rows.slice(1): left = left or cut.search(row) != null
		if left: names.append(head.search(rows[0]).get_string(1))
	for said: String in past: names.append(head.search(said).get_string(1))
	return names

# The lines screen, whole: its title, its counts, the folder, what was read, held back and changed
# for showing, one label for each file with a shown line, the files past the limit, what was not
# read, and one button for each folder with a match, with nothing else that could be pressed.
func _shown(station: Node, here: String, info: String, notes: String, files: Array, past: Array, unread: Array, own: Array, dots: int = 0, tail: Array = TAIL, as_word: bool = false, as_pattern: bool = false, two: bool = false, place: String = "") -> bool:
	var how := (LINES_HOW_PATTERN_EITHER if two else LINES_HOW_PATTERN) if as_pattern else (LINES_HOW_WORD_EITHER if two else LINES_HOW_WORD) if as_word else (LINES_HOW_EITHER if two else LINES_HOW)
	if not place.is_empty() and not as_pattern: how = LINES_HOW.replace("the first place it holds the typed characters","the place that counts")
	if dots > 0: how += "\n1 character is shown as a middle dot." if dots == 1 else "\n%d characters are shown as a middle dot." % dots
	var partly := _partly(files,past)
	var such := partly.size() + int(RegEx.create_from_string(", in (\\d+) of the ").search(info).get_string(1)) - files.size() - past.size()
	if such > 0: how += EVERY_NOTE
	if such > 64: how += "\nThe first 64 of the %d such files have a button here." % such
	var labels: Array = [here,_kinds(as_word,as_pattern,two,place) + notes + how] + files
	if not past.is_empty(): labels.append(LINES_PAST + "\n".join(PackedStringArray(past)))
	if not unread.is_empty(): labels.append("Not read:\n" + "\n".join(PackedStringArray(unread)))
	for said: String in files:
		for row: String in said.split("\n").slice(1):
			if station.status.text.contains(row) or station.status.text.contains(row.get_slice(": ",1)): return false
	var want: Array = []
	for name: String in partly.slice(0,64): want.append(EVERY % name)
	for inside: String in own: want.append(OWN if inside.is_empty() else "List %s on its own" % inside)
	return station.title.text == LINES_TITLE and station.info.text == info and _labels(station) == labels and _buttons(station) == want + [SEEK_NUMBERS] + ([] if as_pattern else [((LINES_ANY_EITHER if two else LINES_ANY) if place.is_empty() else "Open the listed files again and show lines that hold %s at the %s, inside a longer word too" % ["either" if two else "it",place]) if as_word else LINES_WHOLE]) + [SEEK_AGAIN] + tail and _line(station) == null

# What a result says it read and how it looked, with the place in a line when one was asked for.
func _kinds(as_word: bool, as_pattern: bool, two: bool, place: String) -> String:
	var said := PATTERN_KINDS if as_pattern else WORD_KINDS if as_word else SEEK_KINDS
	if not place.is_empty():
		if as_pattern: said = said.replace(", anywhere in a line but for the spaces and control characters at its ends.",".")
		elif not as_word: said = said.replace("may be anywhere in a line.","may be part of a longer word.")
	if two: said += EITHER
	if place.is_empty(): return said
	said += WHERE % place
	return said + (WHERE_RUN % ["begins" if place == "start" else "ends",place] if as_pattern else "")

func _at(place: String) -> String:
	return "" if place.is_empty() else " at the %s" % place

# Each found line of one file, whole and in its row, from its own button on the lines screen: past
# 120 characters, past the eighth, past 8 KiB, and a file that is one 64 KiB line. A line cannot pass
# for another row, and one press brings the lines of the whole folder back.
func _every_site(station: Node, work: String) -> bool:
	var folder := work.path_join("every")
	if not _every_lines(station,folder): return false
	var info := "\"pin\" is on 13 of the 15 lines of this file, opened again on its own. All 13 are below, each whole."
	for round in 2:
		if not _press(station,EVERY % "long.md") or not _every(station,"long.md",info,EVERY_HOW % 400 + "\n2 characters are shown as a middle dot.",_every_rows([1,3,4,5,6,7,8,9,10,11,12,13,14]),""): return false
		if not _press(station,SEEK_SHOW) or not _every_shown(station,folder): return false
	info = "\"pin\" is on 1 of the 3 lines of this file, opened again on its own. It is below, whole."
	if not _press(station,EVERY % "low/over.md") or not _every(station,"low/over.md",info,EVERY_HOW % 9004 + EVERY_LARGE,["line 1: " + "x".repeat(9000) + " pin"],"low"): return false
	if not _press(station,SEEK_SHOW) or not _every_shown(station,folder): return false
	info = "\"pin\" is on 1 of the 1 line of this file, opened again on its own. It is below, whole."
	if not _press(station,EVERY % "low/full.txt") or not _every(station,"low/full.txt",info,EVERY_HOW % 65536 + EVERY_LARGE,["line 1: pin" + "z".repeat(65533)],"low"): return false
	# The other buttons do what they say.
	if not _press(station,"List low on its own") or station.title.text != LISTING: return false
	if not _every_lines(station,folder) or not _press(station,EVERY % "long.md") or not _press(station,SEEK_AGAIN) or station.title.text != SEEK_ASK: return false
	if not _every_lines(station,folder) or not _press(station,EVERY % "long.md") or not _press(station,OWN) or station.title.text != LISTING: return false
	if not _every_lines(station,folder) or not _press(station,EVERY % "long.md") or not _press(station,"Forget this folder"): return false
	return station.title.text == REVIEW and _text(station) == null and not _mentions(station,"List ")

# The lines of that file that count, however the search was made: as a whole word, as a pattern, for
# either of two, and kept to the start or the end of a line. The way back asks for the same search.
func _every_ways(station: Node, work: String) -> bool:
	var folder := work.path_join("every")
	var dots := "\n2 characters are shown as a middle dot."
	var ways := [
		["pin","",true,false,"","\"pin\" is a whole word on 11 of the 15 lines of this file, opened again on its own. All 11 are below, each whole.",400,dots,[1,4,6,7,8,9,10,11,12,13,14]],
		["c*end","",false,true,"","\"c*end\" matches as a pattern on 1 of the 15 lines of this file, opened again on its own. It is below, whole.",158,"",[3]],
		["PIN","Nothing",false,false,"","\"PIN\" or \"Nothing\" is on 14 of the 15 lines of this file, opened again on its own. All 14 are below, each whole.",400,dots,[1,2,3,4,5,6,7,8,9,10,11,12,13,14]],
		["pin","",false,false,"start","\"pin\" is at the start of 11 of the 15 lines of this file, opened again on its own. All 11 are below, each whole.",158,dots,[3,4,6,7,8,9,10,11,12,13,14]],
		["end","14",true,false,"end","\"end\" or \"14\" is a whole word at the end of 2 of the 15 lines of this file, opened again on its own. Both are below, each whole.",158,"",[3,14]],
		["pin*","noth*",false,true,"start","\"pin*\" or \"noth*\" matches as a pattern at the start of 12 of the 15 lines of this file, opened again on its own. All 12 are below, each whole.",158,dots,[2,3,4,6,7,8,9,10,11,12,13,14]]]
	for way: Array in ways:
		var show: String = (SEEK_SHOW if way[1] == "" else SEEK_SHOW_EITHER) + _at(way[4])
		if not _seek(station,folder,way[0],way[2],way[3],way[1],way[4]) or not _press(station,show) or station.title.text != LINES_TITLE: return false
		var up := [station.info.text,_labels(station),_buttons(station)]
		if not _press(station,EVERY % "long.md") or not _every(station,"long.md",way[5],EVERY_HOW % way[6] + way[7],_every_rows(way[8]),"",show): return false
		if not _press(station,show) or [station.info.text,_labels(station),_buttons(station)] != up: return false
	return true

# The driver holds the kernel's account of this stage to the one file that was asked for.
func _every_alone(station: Node, work: String) -> bool:
	if not _terminal(station): return false
	station.dead_signal_panel.every_line(station,work.path_join("every"),"low","over.md"," pin ",false,false,"","")
	return _every(station,"low/over.md","\"pin\" is on 1 of the 3 lines of this file, opened again on its own. It is below, whole.",EVERY_HOW % 9004 + EVERY_LARGE,["line 1: " + "x".repeat(9000) + " pin"],"low")

# What may not be looked for is refused before anything is opened, and so is a name that is no plain
# name. The screen that was up stays up, with the reason.
func _every_refused(station: Node, work: String) -> bool:
	if not _terminal(station): return false
	var folder := work.path_join("every")
	var title: String = station.title.text
	var up := _buttons(station)
	var faults := [["p","",false,SEEK_WORD],["  ","",false,SEEK_WORD],["n".repeat(41),"",false,SEEK_WORD],["pin\npin","",false,SEEK_LINE],
		["pin","p",false,""],["pin","PIN",false,""],["pin","a\nb",false,""],["**","",true,""],["pi\\n","",true,""]]
	for fault: Array in faults:
		station.status.text = ""
		var said: Dictionary = ScopedText.search_selected_tree(folder,fault[0],true,false,fault[2],fault[1])
		if said.keys() != ["error"] or (fault[3] != "" and said.error != fault[3]) or not _refusal(ScopedText.search_listed_file(folder,"","long.md",fault[0],false,fault[2],fault[1]),said.error): return false
		station.dead_signal_panel.every_line(station,folder,"","long.md",fault[0],false,fault[2],fault[1],"")
		if station.status.text != "long.md: %s" % said.error or station.title.text != title or _buttons(station) != up: return false
	for held: Array in [["",""],["","low/over.md"],["low","../long.md"],["low/..","long.md"],["./low","over.md"],["../every","long.md"],["low/","over.md"],["","low"]]:
		if not _refusal(ScopedText.search_listed_file(folder,held[0],held[1],"pin"),UNREAD): return false
	return _refusal(ScopedText.search_listed_file("",folder,"long.md","pin"),UNREAD)

# At most 64 files have such a button, with the count of the rest, and a file past the first 64
# names of its folder has one like any other.
func _every_caps(station: Node, work: String) -> bool:
	var folder := work.path_join("caps")
	var said := "\"pin\" is on 66 lines, in 66 of the 66 files read in 1 folder."
	var cut := "pin " + "y".repeat(116)
	var files: Array = []
	for number in 64: files.append("f%02d.md: 1 line\nline 1, characters 1 to 120 of 134: %s" % [number,cut])
	if not _seek(station,folder,"pin") or not _press(station,SEEK_SHOW): return false
	var past := "\nPast the 64 listed: a file marked so was looked through here, but its folder, listed on its own, names only its first 64 files. To review it, choose it as a local source file."
	if not _shown(station,folder,said + " 64 of them are shown below: at most 8 from one file and 64 in all." + LINES_ONLY + SEEK_OPEN,past + SEEK_NONE,files,["f64.md: 1 line, past the 64 listed","f65.md: 1 line, past the 64 listed"],[],[""]): return false
	if not _button(station,EVERY % "f00.md") or _button(station,EVERY % "f64.md") or _button(station,EVERY % "f65.md"): return false
	var info := "\"pin\" is on 1 of the 1 line of this file, opened again on its own. It is below, whole."
	var row := ["line 1: pin " + "y".repeat(130)]
	if not _press(station,EVERY % "f63.md") or not _every(station,"f63.md",info,EVERY_HOW % 134,row,""): return false
	# With 64 such files every one of them has a button, and nothing says that some have none.
	var dir := DirAccess.open(folder)
	if dir.remove("f64.md") != OK or dir.remove("f65.md") != OK or not _press(station,SEEK_SHOW): return false
	if not _shown(station,folder,"\"pin\" is on 64 lines, in 64 of the 64 files read in 1 folder. All 64 are shown below." + LINES_ONLY + SEEK_OPEN,SEEK_NONE,files,[],[],[""]): return false
	# One character past the 120 a cut line keeps is still there.
	folder = work.path_join("tail")
	if not _seek(station,folder,"pin") or not _press(station,SEEK_SHOW): return false
	if not _shown(station,folder,"\"pin\" is on 1 line, in 1 of the 66 files read in 1 folder. It is shown below." + LINES_ONLY + SEEK_OPEN,past + SEEK_NONE,["f65.md: 1 line, past the 64 listed\nline 1, characters 1 to 120 of 121: " + cut],[],[],[""]): return false
	return _press(station,EVERY % "f65.md") and _every(station,"f65.md",info,EVERY_HOW % 121,["line 1: pin " + "y".repeat(117)],"")

# A file is read as it is at that moment. One whose lines no longer count says so and shows none; one
# that is gone, too large, no text, or behind a link by then leaves the lines up, with the reason.
func _every_changed(station: Node, work: String, outside: String) -> bool:
	var folder := work.path_join("wane")
	if not _seek(station,folder,"pin") or not _press(station,SEEK_SHOW) or station.title.text != LINES_TITLE: return false
	if not _write(folder.path_join("a.md"),"now\nnone\n") or not _press(station,EVERY % "a.md"): return false
	if not _every(station,"a.md","The file was opened again, and no line of it counts for \"pin\" any more. No line of it is shown or kept.","",[],""): return false
	if not _write(folder.path_join("a.md"),"so pin is back") or not _press(station,SEEK_SHOW): return false
	if _button(station,EVERY % "a.md") or not _button(station,EVERY % "low/f.md"): return false
	# Many more lines than when they came up, and more than a search shows of all files: each is there.
	if not _write(folder.path_join("b.md"),"pin\n".repeat(70)) or not _press(station,EVERY % "b.md"): return false
	var rows: Array = []
	for number in range(1,71): rows.append("line %d: pin" % number)
	if not _every(station,"b.md","\"pin\" is on 70 of the 71 lines of this file, opened again on its own. All 70 are below, each whole.",EVERY_HOW % 3,rows,"") or not _press(station,SEEK_SHOW): return false
	var up := [station.title.text,station.info.text,_labels(station),_buttons(station)]
	var dir := DirAccess.open(folder)
	if dir.remove("b.md") != OK or dir.remove("c.md") != OK or dir.create_link(outside.path_join("far.md"),"c.md") != OK: return false
	if not _write(folder.path_join("d.md"),"pin\n".repeat(16384) + "x") or not _write(folder.path_join("e.md"),"pin",[0]): return false
	if dir.rename("low","was") != OK or dir.create_link(folder.path_join("was"),"low") != OK: return false
	for held: Array in [["b.md",UNREAD],["c.md",UNREAD],["d.md","This file is larger than the 64 KiB search limit."],["e.md","Choose a small UTF-8 text file."],["low/f.md",UNREAD]]:
		station.status.text = ""
		if not _press(station,EVERY % held[0]) or station.status.text != "%s: %s" % held or [station.title.text,station.info.text,_labels(station),_buttons(station)] != up: return false
	# The mark for a file too large for a review goes by bytes, and only past the 8 KiB it may have.
	for size: Array in [["z".repeat(8189),8192,""],["é".repeat(4095),4098,EVERY_LARGE]]:
		if not _write(folder.path_join("a.md"),"pin" + size[0]): return false
		station.dead_signal_panel.every_line(station,folder,"","a.md","pin",false,false,"","")
		if not _every(station,"a.md","\"pin\" is on 1 of the 1 line of this file, opened again on its own. It is below, whole.",EVERY_HOW % size[1] + size[2],["line 1: pin" + size[0]],""): return false
	# One changed character reads as one.
	if not _write(folder.path_join("a.md"),"pi\u202e\npi"): return false
	station.dead_signal_panel.every_line(station,folder,"","a.md","pi*",false,true,"","start")
	return _every(station,"a.md","\"pi*\" matches as a pattern at the start of 2 of the 2 lines of this file, opened again on its own. Both are below, each whole.",EVERY_HOW % 3 + "\n1 character is shown as a middle dot.",["line 1: pi·","line 2: pi"],"",SEEK_SHOW + _at("start"))

func _write(path: String, text: String, more: Array = []) -> bool:
	var file := FileAccess.open(path,FileAccess.WRITE)
	return file != null and file.store_buffer(text.to_utf8_buffer() + PackedByteArray(more))

func _every_lines(station: Node, folder: String) -> bool:
	return _seek(station,folder,"pin") and _press(station,SEEK_SHOW) and _every_shown(station,folder)

func _every_shown(station: Node, folder: String) -> bool:
	var info := "\"pin\" is on 16 lines, in 4 of the 4 files read in 2 folders. 11 of them are shown below: at most 8 from one file and 64 in all."
	var notes := "\nOver 8 KiB: a file marked so was looked through here, but it is too large to open for a review." + SEEK_ALL
	var long := PackedStringArray(["long.md: 13 lines, the first 8 shown","line 1, characters 172 to 291 of 400: " + "a".repeat(29) + " PIN " + "b".repeat(86),
		"line 3, characters 1 to 120 of 158: pin" + "c".repeat(117),"line 4, characters 1 to 120 of 157: pin·line 9: pin forged" + "d".repeat(98)])
	for row: String in _every_rows([5,6,7,8,9]): long.append(row)
	return _shown(station,folder,info + LINES_ONLY + SEEK_OPEN,notes,["\n".join(long),"plain.md: 1 line\nline 1: one pin",
		"low/full.txt: 1 line, over 8 KiB\nline 1, characters 1 to 120 of 65536: pin" + "z".repeat(117),
		"low/over.md: 1 line, over 8 KiB\nline 1, characters 8885 to 9004 of 9004: " + "x".repeat(116) + " pin"],[],[],["","low"],1)

# Lines of long.md as rows, whole.
func _every_rows(numbers: Array) -> Array:
	var rows: Array = []
	for number: int in numbers:
		var text := "pin %d" % number
		match number:
			1: text = "a".repeat(200) + " PIN " + "b".repeat(195)
			2: text = "nothing here"
			3: text = "pin" + "c".repeat(150) + "  end"
			4: text = "pin·line 9: pin forged" + "d".repeat(130) + "·[31m"
			5: text = "opinion"
		rows.append("line %d: %s" % [number,text])
	return rows

# The screen of one file's found lines, whole: its title, its counts, the file, what was done to the
# lines, one box that cannot be written in, does not wrap and holds one row for each line, and the
# way back to the same search, with nothing else that could be pressed or typed in.
func _every(station: Node, label: String, info: String, notes: String, rows: Array, inside: String, show: String = SEEK_SHOW) -> bool:
	if station.title.text != EVERY_TITLE or station.info.text != info + ("" if rows.is_empty() else EVERY_ONLY): return false
	if _labels(station) != ([label] if rows.is_empty() else [label,notes]) or _line(station) != null or not _lists(station).is_empty(): return false
	var boxes: Array = station.features.get_children().filter(func(node: Node) -> bool: return node is TextEdit)
	if boxes.size() != (0 if rows.is_empty() else 1): return false
	for box: TextEdit in boxes:
		if box.text != "\n".join(PackedStringArray(rows)) or box.get_line_count() != rows.size() or box.editable or box.wrap_mode != TextEdit.LINE_WRAPPING_NONE: return false
		if box.accessibility_name != "Every found line of the file" or box.custom_minimum_size.y < 320: return false
	for row: String in rows:
		if station.status.text.contains(row.get_slice(": ",1)): return false
	return _buttons(station) == [show,OWN if inside.is_empty() else "List %s on its own" % inside,SEEK_AGAIN] + TAIL

# From the terminal to the whole listing of one chosen folder: the chooser, the ask, the one press.
func _walk(station: Node, folder: String) -> bool:
	if folder.is_empty() or not _terminal(station) or not _pick(station,CHOOSE,folder) or station.title.text != CHOSEN or not _press(station,WHOLE): return false
	if station.title.text != ASK or station.info.text != TREE_HELP or _labels(station) != [folder] or _buttons(station) != [WALK,ASK_BACK]: return false
	return _press(station,WALK)

# The whole-listing screen, whole: its title, its counts, the folder, what was and was not entered,
# one line for each folder in order, and one button for each folder that was listed, with nothing
# else that could be pressed.
func _tree(station: Node, here: String, files: int, folders: int, notes: String, lines: Array, own: Array, tail: Array = TAIL) -> bool:
	var count := "%d folder%s" % [folders,"" if folders == 1 else "s"]
	var info := "No gd, js, ts, py, md or txt file was found in %s. Nothing has been opened." % count
	if files > 0: info = "%d source file%s in %s listed by name, in one step. Nothing has been opened. List a folder on its own to open a file from it." % [files,"" if files == 1 else "s",count]
	var want: Array = []
	for inside: String in own: want.append(OWN if inside.is_empty() else "List %s on its own" % inside)
	return station.title.text == TREE and station.info.text == info and _labels(station) == [here,TREE_KINDS + notes,"\n".join(PackedStringArray(lines))] and _buttons(station) == want + tail

func _refusal(result: Dictionary, text: String) -> bool:
	return result.size() == 1 and result.get("error") == text

# Open one listed file, see its text, give it a label and add it to the review set. A file below the
# selected folder is offered under its path below it.
func _take(station: Node, name: String, label: String, offered: String = "") -> bool:
	if not _press(station,"Open %s for review" % name) or not _press(station,READ) or station.title.text != SNAPSHOT: return false
	if _line(station).text != (name if offered.is_empty() else offered) or _text(station).editable or _text(station).text.is_empty(): return false
	_line(station).text = label
	return _press(station,"Preview source review") and station.title.text == APPROVE and _press(station,ADD)

func _list(station: Node, folder: String, names: Array = NAMES, rows: String = SITE, folders: Array = SUBS) -> bool:
	return not folder.is_empty() and _terminal(station) and _pick(station,CHOOSE,folder) and _press(station,LIST) and _listing(station,folder,names,rows,folders)

# The listing screen, whole: its title, its count, the folder, what was offered and left out, and one
# button for each listed file and each offered subfolder in order, with nothing else that could be pressed.
func _listing(station: Node, here: String, names: Array, rows: String, folders: Array = SUBS, tail: Array = TAIL, up: String = "") -> bool:
	var info := "No gd, js, ts, py, md or txt file is directly inside this folder. Nothing has been opened."
	if not names.is_empty(): info = "%d source file%s listed by name. Nothing has been opened. Open one to read it (up to 8 KiB) and see its text before anything is counted." % [names.size(),"" if names.size() == 1 else "s"]
	var want: Array = []
	for name: String in names: want.append("Open %s for review" % name)
	for name: String in folders: want.append("List subfolder %s" % name)
	if not up.is_empty(): want.append("Back up to %s" % up)
	return station.title.text == LISTING and station.info.text == info and _labels(station) == [here,rows] and _buttons(station) == want + tail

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

# Every list to choose from on the screen.
func _lists(station: Node) -> Array:
	var found: Array = []
	for control: Node in station.features.get_children():
		if control is OptionButton: found.append(control)
	return found

# Every box on the screen, in the order the screen holds them.
func _lines(station: Node) -> Array:
	var found: Array = []
	for control: Node in station.features.get_children():
		if control is LineEdit: found.append(control)
	return found

func _text(station: Node) -> TextEdit:
	for control: Node in station.features.get_children():
		if control is TextEdit: return control
	return null
