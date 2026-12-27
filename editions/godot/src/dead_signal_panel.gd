extends RefCounted
## DEAD SIGNAL screens for a review of several files, for where each thing was counted, for
## checking a file against a report, and for taking files from one chosen folder. Gathered text is
## held in memory only, until it is counted, discarded or the window closes. A chosen folder is
## held the same way, as a path: its listing is names only, and nothing in it is opened until a
## person opens one listed file and presses read, or types a word and asks for every listed file
## to be searched for it, anywhere in a line, only as a whole word, or as a pattern of ? and *, where a \ before one of them looks for it as typed. That search shows names,
## counts and line numbers, and the lines themselves only on a second press. It keeps nothing.

const Store = preload("res://src/dead_signal.gd")
const ScopedText = preload("res://src/scoped_text.gd")
const Exact = preload("res://src/exact_text.gd")
const LocalReport = preload("res://src/local_report.gd")
const CHECKED := "Each file was checked against four fixed text patterns, one line at a time. A line number is a place for a person to read, not a confirmed problem, and no match is not proof that a file is safe."
const UNCHECKED := "This report was saved before a set of files was checked against the four fixed text patterns. Review the files again to check them."
const NAMES := {"headings":"Headings", "todos":"TODO", "fixmes":"FIXME", "long_lines":"Long lines", "assignment_lines":"Assignment-like lines"}

const FOLDER_HELP := "No folder has been read. List only the names of the source files and subfolders directly inside the selected folder. No file is opened, no link is followed, and a subfolder is entered only when you ask for its listing. Each file you then open is read and shown on its own before anything is counted."
const SEARCH_HELP := "Nothing has been read. Type one word or short phrase, 2 to 40 characters, and a second one in the second box if a line that holds either of the two should count. Only file names, counts and line numbers are shown, and the lines themselves only if you then ask for them."
## What one press does, in full. It stands in the scrolled part of the panel: above it, at the largest
## reading size, it was taller than the window and pushed the boxes and buttons out of it.
const SEARCH_RULES := "One press then finds the source files in the selected folder and in every folder below it, at most 512 folders, 2,048 file names and 8 folders down, opens each one of at most 64 KiB, 4 MiB in all, and looks for the typed characters anywhere in a line, or only where they are not part of a longer word, or as a pattern in which a ? stands for exactly one character and a * for any run of characters, as you choose, with upper and lower case taken as the same. The list under the boxes says where in a line to look: anywhere, or only at its start or only at its end, once the spaces and control characters there are left out. In a pattern, a \\ typed just before a ?, a * or another \\ looks for that character itself. No line of a file is kept or saved."
const SEARCH_FILES_NAMED := 256
const SEARCH_FOLDERS_OFFERED := 64
const SEARCH_FILES_OFFERED := 64
const SEARCH_PLACES := {"":"Anywhere in a line", "start":"Only at the start of a line", "end":"Only at the end of a line"}
const TREE_HELP := "Nothing has been read. List the names of the source files in the selected folder and in every folder below it, in one step: at most 64 folders, 256 file names and 8 folders down. No file is opened, no link is followed and hidden names are not looked at. A file is read only later, on its own, from the listing of its own folder."

var store: RefCounted
var gathered: Array[Dictionary] = []
## The one folder whose names may be listed again, and the subfolder of it that was listed last
## ("" for the folder itself). Held in memory only, never saved.
var folder_path := ""
var folder_inside := ""
var _profile: RefCounted

func _init(profile: RefCounted, dead_signal: RefCounted) -> void:
	_profile = profile
	store = dead_signal

## Where the counted things are, for one text. An older report counted without saying where.
func places(ui: Control, counted: Dictionary) -> void:
	if not counted.has("lines"): return
	var rows := PackedStringArray()
	for key: String in NAMES:
		var lines: Array = counted.lines[key]
		if lines.is_empty(): continue
		var more := " (at most %d are kept)" % Store.LINES_KEPT if lines.size() == Store.LINES_KEPT else ""
		rows.append("%s · line%s %s%s" % [NAMES[key],"" if lines.size() == 1 else "s",", ".join(PackedStringArray(lines.map(str))),more])
	ui.features.add_child(ui._label("Nothing counted here." if rows.is_empty() else "\n".join(rows)))

func files(ui: Control, report: Dictionary) -> void:
	# Every file of a set has the pattern checks or none has: the store refuses anything else.
	var checked: bool = report.files[0].has("checks")
	ui.features.add_child(ui._label(CHECKED if checked else UNCHECKED))
	for counted: Dictionary in report.files:
		ui.features.add_child(ui._label("%s · %d lines" % [counted.source_label,counted.line_count],18))
		ui.features.add_child(ui._label("Snapshot SHA-256: " + str(counted.source_sha256)))
		places(ui,counted)
		if checked: ui.features.add_child(ui._label(matches(ui,counted)))

## The patterns that match in one file of a set, one to a row. The four are named once above the files.
func matches(ui: Control, counted: Dictionary) -> String:
	var rows := PackedStringArray()
	for id: String in Store.CHECKS:
		if counted.checks[id].count > 0: rows.append("%s: %s" % [Store.CHECK_NAMES[id],ui._dead_signal_lines(counted.checks[id])])
	return "No line matches the four patterns." if rows.is_empty() else "\n".join(rows)

func gather(ui: Control, label: String, body: String) -> void:
	var refused: Dictionary = store.preview_set(gathered + [{"label":label,"body":body}])
	if not refused.ok:
		ui.status.text = refused.error
		return
	gathered.append({"label":label,"body":body})
	ui.status.text = "Gathered %s. Nothing was counted or saved." % label
	open_set(ui)

## After a button here rebuilt the screen, the keyboard carries on from the button named by focus.
func open_set(ui: Control, focus: String = "") -> void:
	ui._clear_details()
	ui.title.text = "DEAD SIGNAL · Review Set"
	ui.info.text = "%d of %d files gathered. Their text is kept only while this window is open. One approval counts them all and checks each against the four fixed text patterns." % [gathered.size(),Store.SET_LIMIT]
	for index in gathered.size():
		var file := gathered[index]
		ui.features.add_child(ui._label("%s\nSnapshot SHA-256: %s" % [file.label,str(file.body).sha256_text()]))
		ui._btn("Look at %s again" % file.label,_look.bind(ui,index))
		ui._btn("Leave out " + str(file.label),func() -> void:
			gathered.remove_at(index)
			ui.status.text = "Left out %s." % file.label
			open_set(ui,"Add a pasted snapshot" if gathered.is_empty() else "Leave out " + str(gathered[mini(index,gathered.size() - 1)].label)))
	if gathered.size() < Store.SET_LIMIT:
		ui._btn("Add a pasted snapshot",ui._dead_signal_source)
		ui._btn("Add a local source file",ui._dead_signal_pick_source)
		folder_buttons(ui,"Add files from one folder")
	var reviewed: Dictionary = store.preview_set(gathered)
	if reviewed.ok:
		ui._btn("Approve these exact files and count (%d)" % gathered.size(),func() -> void:
			var result: Dictionary = store.run_set(gathered,reviewed.fingerprint)
			ui.status.text = result.get("error","Saved a redacted report of the gathered files.")
			if result.ok:
				gathered.clear()
				ui._dead_signal_terminal())
		ui._btn("Discard the gathered files",func() -> void:
			gathered.clear()
			ui.status.text = "Discarded the gathered files."
			ui._dead_signal_terminal())
	ui._btn("Back to Local Review",ui._dead_signal_terminal)
	for control: Node in ui.features.get_children():
		# After the page is laid out, so that it scrolls to where the button really is.
		if control is Button and control.text == focus: ui.get_tree().process_frame.connect(control.grab_focus,CONNECT_ONE_SHOT)

## The way into a folder, and back to the one already listed.
func folder_buttons(ui: Control, choose: String) -> void:
	ui._btn(choose,pick_folder.bind(ui))
	if not folder_path.is_empty(): ui._btn("List %s again" % (_root() if folder_inside.is_empty() else "%s/%s" % [_root().trim_suffix("/"),folder_inside]),listing.bind(ui))

# The selected folder by its own name, as the buttons say it.
func _root() -> String:
	return folder_path if folder_path.get_file().is_empty() else folder_path.get_file()

func pick_folder(ui: Control) -> void:
	var chooser := FileDialog.new()
	chooser.file_mode = FileDialog.FILE_MODE_OPEN_DIR
	chooser.access = FileDialog.ACCESS_FILESYSTEM
	chooser.use_native_dialog = true
	ui.add_child(chooser)
	chooser.dir_selected.connect(func(path: String) -> void:
		chooser.queue_free()
		folder(ui,path))
	chooser.canceled.connect(chooser.queue_free)
	chooser.popup_centered_ratio(.68)

## A folder was chosen. Nothing in it is looked at until the listing is asked for here.
func folder(ui: Control, path: String) -> void:
	while path.length() > 1 and path.ends_with("/"): path = path.left(-1)
	ui._clear_details()
	ui.title.text = "DEAD SIGNAL · Review selected folder"
	ui.info.text = FOLDER_HELP
	ui.features.add_child(ui._label(path))
	ui._btn("List this folder's source files",listing.bind(ui,path))
	ui._btn("List every folder below it in one step",tree_ask.bind(ui,path))
	ui._btn("Look for a word in every listed file",search_ask.bind(ui,path))
	ui._btn("Back without listing",ui._dead_signal_terminal)

## The wider listing is asked for on a screen of its own, which says how far it goes. Nothing is
## looked at here either.
func tree_ask(ui: Control, path: String) -> void:
	ui._clear_details()
	ui.title.text = "DEAD SIGNAL · List whole folder"
	ui.info.text = TREE_HELP
	ui.features.add_child(ui._label(path))
	ui._btn("List the names in this folder and below",tree.bind(ui,path))
	ui._btn("Back to the selected folder",folder.bind(ui,path))

## The selected folder and the folders below it, by name, in one step. A folder that cannot be
## listed is not held, and the screen that asked stays up with the reason.
func tree(ui: Control, path: String) -> void:
	var walked := ScopedText.list_selected_tree(path)
	if walked.has("error"):
		ui.status.text = walked.error
		return
	folder_path = path
	folder_inside = ""
	var rows: Array = walked.rows
	var lines := PackedStringArray()
	var entered := 0
	for row: Dictionary in rows:
		var where := "Selected folder" if str(row.inside).is_empty() else str(row.inside)
		if row.has("error"): lines.append("%s: %s" % [where,row.error])
		else:
			entered += 1
			lines.append("%s: %s" % [where,"no source file" if row.files.is_empty() else ", ".join(row.files)])
	var count := "%d folder%s" % [entered,"" if entered == 1 else "s"]
	ui._clear_details()
	ui.title.text = "DEAD SIGNAL · Whole Folder Listing"
	ui.info.text = "No gd, js, ts, py, md or txt file was found in %s. Nothing has been opened." % count if walked.files == 0 else "%d source file%s in %s listed by name, in one step. Nothing has been opened. List a folder on its own to open a file from it." % [walked.files,"" if walked.files == 1 else "s",count]
	ui.features.add_child(ui._label(path))
	var notes := PackedStringArray(["Listed: gd, js, ts, py, md and txt files in the selected folder and the folders below it, nearest first. Hidden names are not looked at."])
	notes.append_array(_held_back(walked,rows,entered))
	ui.features.add_child(ui._label("\n".join(notes)))
	ui.features.add_child(ui._label("\n".join(lines)))
	for row: Dictionary in rows:
		if row.has("error"): continue
		if str(row.inside).is_empty(): ui._btn("List the selected folder on its own",listing.bind(ui))
		else: ui._btn("List %s on its own" % row.inside,step.bind(ui,str(row.inside)))
	_tail(ui)

## One sentence for each thing a walk of the folders held back. The whole listing and the whole
## search walk the same way, each to limits of its own, and each says its own.
func _held_back(walked: Dictionary, rows: Array, entered: int, wide: bool = false) -> PackedStringArray:
	var notes := PackedStringArray()
	var waits: int = walked.not_entered
	if walked.stopped == "folders": notes.append("Stopped at %d folders: %d more folder%s found and not entered." % [ScopedText.SEARCH_FOLDER_LIMIT if wide else ScopedText.TREE_FOLDER_LIMIT,waits," was" if waits == 1 else "s were"])
	if walked.stopped == "files": notes.append("Stopped at %s file names: %d more folder%s found and not entered." % ["2,048" if wide else "256",waits," was" if waits == 1 else "s were"])
	if walked.past_offer > 0: notes.append("%d subfolder%s beyond the %d a listing offers %s not entered." % [walked.past_offer,"" if walked.past_offer == 1 else "s",ScopedText.SUBFOLDER_LIST_LIMIT,"was" if walked.past_offer == 1 else "were"])
	if walked.too_deep > 0: notes.append("%d subfolder%s more than %d folders down %s not entered." % [walked.too_deep,"" if walked.too_deep == 1 else "s",ScopedText.FOLDER_DEPTH_LIMIT,"was" if walked.too_deep == 1 else "were"])
	if entered < rows.size(): notes.append("%d folder%s could not be listed. The reason is beside its name." % [rows.size() - entered,"" if rows.size() - entered == 1 else "s"])
	if walked.stopped.is_empty() and walked.past_offer + walked.too_deep == 0 and entered == rows.size():
		if wide: notes.append("No subfolder was found, so only the selected folder was looked through." if rows.size() == 1 else "Every subfolder found was entered.")
		else: notes.append("No subfolder was offered, so only the selected folder is listed." if rows.size() == 1 else "Every subfolder these listings offer was entered.")
	var out: Dictionary = walked.left_out
	if out.links + out.other > 0:
		notes.append("Left out: %d link%s, %d other name%s." % [out.links,"" if out.links == 1 else "s",out.other,"" if out.other == 1 else "s"])
	if walked.more > 0 and wide: notes.append("%d more source file%s in these folders and not looked through: one search takes 2,048 file names." % [walked.more," is" if walked.more == 1 else "s are"])
	elif walked.more > 0: notes.append("%d more source file%s in these folders than the names listed here: a folder lists %d names and the whole listing %d." % [walked.more," is" if walked.more == 1 else "s are",ScopedText.FOLDER_LIST_LIMIT,ScopedText.TREE_FILE_LIMIT])
	return notes

## The search is asked for on a screen of its own, which says what one press opens. Nothing is
## looked at here.
func search_ask(ui: Control, path: String) -> void:
	ui._clear_details()
	ui.title.text = "DEAD SIGNAL · Search whole folder"
	ui.info.text = SEARCH_HELP
	ui.features.add_child(ui._label(path))
	ui.features.add_child(ui._label(SEARCH_RULES))
	var box := LineEdit.new()
	box.placeholder_text = "Word to look for"
	box.accessibility_name = "Word to look for"
	box.max_length = ScopedText.SEARCH_WORD_MAX
	ui.features.add_child(box)
	var second := LineEdit.new()
	second.placeholder_text = "Second word, or leave empty"
	second.accessibility_name = "Second word, or leave empty"
	second.max_length = ScopedText.SEARCH_WORD_MAX
	ui.features.add_child(second)
	var where := OptionButton.new()
	where.accessibility_name = "Where in a line to look"
	for place: String in ScopedText.SEARCH_PLACES: where.add_item(SEARCH_PLACES[place])
	ui.features.add_child(where)
	ui._btn("Open the listed files and look for this word",func() -> void: search(ui,path,box.text,false,false,false,second.text,ScopedText.SEARCH_PLACES[where.selected]))
	ui._btn("Open the listed files and look for it as a whole word",func() -> void: search(ui,path,box.text,false,true,false,second.text,ScopedText.SEARCH_PLACES[where.selected]))
	ui._btn("Open the listed files and look for it as a pattern",func() -> void: search(ui,path,box.text,false,false,true,second.text,ScopedText.SEARCH_PLACES[where.selected]))
	ui._btn("Back to the selected folder",folder.bind(ui,path))

## One typed word, looked for in every source file of the folder and the folders below it. A word that may not be used and
## a folder that cannot be listed both leave the asking screen up with the reason, and nothing held.
## The screen names files and line numbers only, and a file is still opened to be read by a person
## only from the listing of its own folder. A second press opens the same files again and shows the
## lines that hold the word, as ScopedText.found_line makes them: each under its file's name and
## behind its own line number, so that nothing in a file can pass for a row of this screen. The
## lines are on that screen only. If no line holds the word any more, the first screen says so.
## With as_word a place counts only where the word is not part of a longer one, and the screen
## says so; one more press looks the other way, with the same word and the same files. With
## as_pattern the typed characters are a pattern of ? and *, the screen says what the two stand
## for, and there is no other way of counting to offer: another pattern is one press away.
## With other, a second word typed beside the first, a line counts when it holds either, the screen
## names both, and every press that opens the files again looks for both again.
## With place, a line counts only for what is at its start or at its end, the screen says which,
## and every press that opens the files again looks there again.
## A file over the 8 KiB a review opens is looked through too, and its row and one note say so. The
## same goes for a file past the names that the listing of its own folder gives. The screen names at
## most SEARCH_FILES_NAMED files that hold the word and as many that were not read, offers at most
## SEARCH_FOLDERS_OFFERED folders to list, and counts the rest.
## Where the lines are up, each file that has a found line cut short or left out has a button that
## opens it alone, through every_line; at most SEARCH_FILES_OFFERED files have one.
func search(ui: Control, path: String, word: String, show: bool = false, as_word: bool = false, as_pattern: bool = false, other: String = "", place: String = "") -> void:
	var found := ScopedText.search_selected_tree(path,word,show,as_word,as_pattern,other,place)
	if found.has("error"):
		ui.status.text = found.error
		return
	folder_path = path
	folder_inside = ""
	var rows: Array = found.rows
	var hits := PackedStringArray()
	var unread := PackedStringArray()
	var with_hits := PackedStringArray()
	var shown := PackedStringArray()
	var beyond := PackedStringArray()
	var partly: Array[PackedStringArray] = []
	var large := false
	var unlisted := false
	var swapped := 0
	var entered := 0
	for row: Dictionary in rows:
		var inside := str(row.inside)
		if row.has("error"):
			unread.append("%s: %s" % ["Selected folder" if inside.is_empty() else inside,row.error])
			continue
		entered += 1
		var lead := "" if inside.is_empty() else inside + "/"
		for hit: Dictionary in row.hits:
			var at := PackedStringArray()
			for number: int in hit.at: at.append(str(number))
			var over := (", over 8 KiB" if hit.large else "") + (", past the %d listed" % ScopedText.FOLDER_LIST_LIMIT if hit.unlisted else "")
			large = large or hit.large
			unlisted = unlisted or hit.unlisted
			hits.append("%s%s: %d line%s (%s%s)%s" % [lead,hit.name,hit.lines,"" if hit.lines == 1 else "s","first %d: " % at.size() if hit.lines > at.size() else "",", ".join(at),over])
			if not show: continue
			var said := "%s%s: %d line%s%s" % [lead,hit.name,hit.lines,"" if hit.lines == 1 else "s",over]
			if hit.shown.is_empty():
				beyond.append(said)
				partly.append(PackedStringArray([inside,hit.name]))
				continue
			var left_out: bool = hit.shown.size() < hit.lines
			if hit.shown.size() < hit.lines: said += ", the first shown" if hit.shown.size() == 1 else ", the first %d shown" % hit.shown.size()
			for piece: Dictionary in hit.shown:
				swapped += piece.swapped
				var where := "line %d" % piece.number
				if piece.last - piece.first + 1 < piece.of:
					where += ", characters %d to %d of %d" % [piece.first,piece.last,piece.of]
					left_out = true
				said += "\n%s: %s" % [where,piece.text]
			shown.append(said)
			if left_out: partly.append(PackedStringArray([inside,hit.name]))
		for miss: Dictionary in row.unread: unread.append("%s%s: %s" % [lead,miss.name,miss.error])
		if not row.hits.is_empty(): with_hits.append(inside)
	var count := "%d folder%s" % [entered,"" if entered == 1 else "s"]
	var files := "%d file%s" % [found.read,"" if found.read == 1 else "s"]
	var lines_up: bool = show and found.lines > 0
	var two: bool = not str(found.other).is_empty()
	var named := "\"%s\" or \"%s\"" % [found.word,found.other] if two else "\"%s\"" % found.word
	var it := "either" if two else "it"
	var spot := "" if place.is_empty() else " at the %s" % place
	var holds := ("matches as a pattern" if as_pattern else "is a whole word" if as_word else "is") + (" on" if place.is_empty() else spot + " of")
	ui._clear_details()
	ui.title.text = "DEAD SIGNAL · Whole Folder Search Lines" if lines_up else "DEAD SIGNAL · Whole Folder Search"
	if found.read == 0: ui.info.text = "No file was read in %s, so nothing was looked for. No line of a file is shown or kept." % count
	elif found.lines == 0: ui.info.text = "No line %s %s%s%s in the %s read in %s. No line of a file is shown or kept." % ["matches" if as_pattern else "holds",named," as a pattern" if as_pattern else " as a whole word" if as_word else "","" if place.is_empty() else " at its %s" % place,files,count]
	elif lines_up:
		var part := "%d of them are shown below: at most %d from one file and %d in all." % [found.shown,ScopedText.SEARCH_LINES_KEPT,ScopedText.SEARCH_LINES_SHOWN]
		if found.shown == found.lines: part = "It is shown below." if found.lines == 1 else "Both are shown below." if found.lines == 2 else "All %d are shown below." % found.lines
		ui.info.text = "%s %s %d line%s, in %d of the %s read in %s. %s The lines are on this screen only, until it closes: none is kept or saved. List a folder on its own to open a file from it." % [named,holds,found.lines,"" if found.lines == 1 else "s",found.matched,files,count,part]
	else: ui.info.text = "%s %s %d line%s, in %d of the %s read in %s. No line of a file is shown or kept. List a folder on its own to open a file from it." % [named,holds,found.lines,"" if found.lines == 1 else "s",found.matched,files,count]
	ui.features.add_child(ui._label(path))
	var notes := PackedStringArray(["Read: the gd, js, ts, py, md and txt files in the selected folder and the folders below it, nearest first, each at most 64 KiB and at most 4 MiB in all. Upper and lower case count as the same, and %s" % ("in the typed pattern a ? stands for exactly one character and a * for any run of characters or none, and a ?, a * or a \\ with a \\ just before it is that character itself%s" % (", anywhere in a line but for the spaces and control characters at its ends." if place.is_empty() else ".") if as_pattern else "a place counts only where the typed characters are not part of a longer word of letters, digits and underscores." if as_word else "the typed characters may be anywhere in a line." if place.is_empty() else "the typed characters may be part of a longer word.")])
	if two: notes.append("Either: a line counts when it holds either of the two, each looked for the same way, and once when it holds both.")
	if not place.is_empty(): notes.append("Where: only what is at the %s of a line counts, once the spaces and control characters there are left out.%s" % [place," A pattern that %s with a * fits at the %s of any line it fits in." % ["begins" if place == "start" else "ends",place] if as_pattern else ""])
	if found.unread > 0: notes.append("1 listed file was not read. The reason is beside its name." if found.unread == 1 else "%d listed files were not read. The reasons are beside their names." % found.unread)
	if large: notes.append("Over 8 KiB: a file marked so was looked through here, but it is too large to open for a review.")
	if unlisted: notes.append("Past the %d listed: a file marked so was looked through here, but its folder, listed on its own, names only its first %d files. To review it, choose it as a local source file." % [ScopedText.FOLDER_LIST_LIMIT,ScopedText.FOLDER_LIST_LIMIT])
	notes.append_array(_held_back(found,rows,entered,true))
	if found.matched > SEARCH_FILES_NAMED: notes.append("The first %d of the %d files with such a line are named here." % [SEARCH_FILES_NAMED,found.matched])
	if unread.size() > SEARCH_FILES_NAMED: notes.append("The first %d of the %d names that were not read are here." % [SEARCH_FILES_NAMED,unread.size()])
	if with_hits.size() > SEARCH_FOLDERS_OFFERED: notes.append("The first %d of the %d folders with such a line have a button here." % [SEARCH_FOLDERS_OFFERED,with_hits.size()])
	if lines_up:
		notes.append("Shown: each line without the spaces and control characters at its ends, a tab as one space, and a character that could start or reorder a row as a middle dot. A line over %d characters is cut to the %d around %s, and says which those are." % [ScopedText.SEARCH_LINE_SHOWN,ScopedText.SEARCH_LINE_SHOWN,("the place that counts" if not place.is_empty() and not as_pattern else "the first place " + (("either pattern starts" if two else "the pattern starts") if as_pattern else "it holds %s as a whole word" % ("either of the two" if two else "the typed characters") if as_word else "it holds %s" % ("either of the two" if two else "the typed characters")))])
		if swapped > 0: notes.append("1 character is shown as a middle dot." if swapped == 1 else "%d characters are shown as a middle dot." % swapped)
		if not partly.is_empty(): notes.append("Every line: a file with a found line that is cut or not here has a button that opens it again on its own and shows every found line of it, whole.")
		if partly.size() > SEARCH_FILES_OFFERED: notes.append("The first %d of the %d such files have a button here." % [SEARCH_FILES_OFFERED,partly.size()])
	ui.features.add_child(ui._label("\n".join(notes)))
	for said: String in shown: ui.features.add_child(ui._label(said))
	if lines_up and not beyond.is_empty(): ui.features.add_child(ui._label("Found and not shown, past the %d lines one screen shows:\n" % ScopedText.SEARCH_LINES_SHOWN + "\n".join(beyond.slice(0,SEARCH_FILES_NAMED - shown.size()))))
	if not lines_up and not hits.is_empty(): ui.features.add_child(ui._label("Lines that hold %s, by file, with line numbers in brackets:\n" % (it + spot) + "\n".join(hits.slice(0,SEARCH_FILES_NAMED))))
	if not unread.is_empty(): ui.features.add_child(ui._label("Not read:\n" + "\n".join(unread.slice(0,SEARCH_FILES_NAMED))))
	for held: PackedStringArray in partly.slice(0,SEARCH_FILES_OFFERED):
		ui._btn("Open %s again and show every found line of it" % ("" if held[0].is_empty() else held[0] + "/").path_join(held[1]),every_line.bind(ui,path,held[0],held[1],str(found.word),as_word,as_pattern,str(found.other),place))
	for inside: String in with_hits.slice(0,SEARCH_FOLDERS_OFFERED):
		if inside.is_empty(): ui._btn("List the selected folder on its own",listing.bind(ui))
		else: ui._btn("List %s on its own" % inside,step.bind(ui,inside))
	if lines_up: ui._btn("Open the listed files again and show line numbers only",search.bind(ui,path,str(found.word),false,as_word,as_pattern,str(found.other),place))
	elif found.lines > 0: ui._btn("Open the listed files again and show the lines that hold %s" % (it + spot),search.bind(ui,path,str(found.word),true,as_word,as_pattern,str(found.other),place))
	# The other way of counting, one press away, keeps what this screen shows: lines only where lines are up.
	# A pattern has no other way of counting. A place in the line stays the one that was asked for.
	var wide := "anywhere" if place.is_empty() else "at the %s" % place
	if as_pattern: pass
	elif as_word and found.read > 0: ui._btn("Open the listed files again and show lines that hold %s %s" % [it,wide + ("" if place.is_empty() else ", inside a longer word too")] if lines_up else "Open the listed files again and count %s %s" % [it,wide + (" in a line" if place.is_empty() else " of a line, inside a longer word too")],search.bind(ui,path,str(found.word),lines_up,false,false,str(found.other),place))
	elif not as_word and found.lines > 0: ui._btn("Open the listed files again and show whole-word lines only" if lines_up else "Open the listed files again and count whole words only",search.bind(ui,path,str(found.word),lines_up,true,false,str(found.other),place))
	ui._btn("Look for another word",search_ask.bind(ui,path))
	_tail(ui)

## Every found line of one file of such a search, whole. Only that file is opened again, and a file
## that can no longer be read leaves the lines up with the reason. The lines are one row each in a
## box that scrolls sideways and does not wrap, each behind its own number, so that no line of a
## file, however long, can pass for another row. They are in that box only, until the screen closes.
func every_line(ui: Control, path: String, inside: String, name: String, word: String, as_word: bool, as_pattern: bool, other: String, place: String) -> void:
	var found := ScopedText.search_listed_file(path,inside,name,word,as_word,as_pattern,other,place)
	var label := name if inside.is_empty() else "%s/%s" % [inside,name]
	if found.has("error"):
		ui.status.text = "%s: %s" % [label,found.error]
		return
	var lines: Array[Dictionary] = found.shown
	var two: bool = not str(found.other).is_empty()
	var named := "\"%s\" or \"%s\"" % [found.word,found.other] if two else "\"%s\"" % found.word
	var spot := "" if place.is_empty() else " at the %s" % place
	var holds := ("matches as a pattern" if as_pattern else "is a whole word" if as_word else "is") + (" on" if place.is_empty() else spot + " of")
	var rows := PackedStringArray()
	var swapped := 0
	var longest := 0
	for piece: Dictionary in lines:
		rows.append("line %d: %s" % [piece.number,piece.text])
		swapped += piece.swapped
		longest = maxi(longest,piece.of)
	ui._clear_details()
	ui.title.text = "DEAD SIGNAL · Every Found Line"
	if lines.is_empty(): ui.info.text = "The file was opened again, and no line of it counts for %s any more. No line of it is shown or kept." % named
	else: ui.info.text = "%s %s %d of the %d line%s of this file, opened again on its own. %s The lines are on this screen only, until it closes: none is kept or saved." % [named,holds,lines.size(),found.of,"" if found.of == 1 else "s","It is below, whole." if lines.size() == 1 else "Both are below, each whole." if lines.size() == 2 else "All %d are below, each whole." % lines.size()]
	ui.features.add_child(ui._label(label,18))
	if not lines.is_empty():
		var notes := PackedStringArray(["Shown: one row for each line, behind its number, however long the line is: the longest here has %d characters, and the box scrolls sideways. Each is without the spaces and control characters at its ends, a tab is one space, and a character that could start or reorder a row is a middle dot." % longest])
		if swapped > 0: notes.append("1 character is shown as a middle dot." if swapped == 1 else "%d characters are shown as a middle dot." % swapped)
		if found.large: notes.append("Over 8 KiB: this file is too large to open for a review.")
		ui.features.add_child(ui._label("\n".join(notes)))
		var box := TextEdit.new()
		box.custom_minimum_size = Vector2(0,320)
		box.editable = false
		box.accessibility_name = "Every found line of the file"
		box.text = "\n".join(rows)
		ui.features.add_child(box)
	ui._btn("Open the listed files again and show the lines that hold %s" % (("either" if two else "it") + spot),search.bind(ui,path,str(found.word),true,as_word,as_pattern,str(found.other),place))
	if inside.is_empty(): ui._btn("List the selected folder on its own",listing.bind(ui))
	else: ui._btn("List %s on its own" % inside,step.bind(ui,inside))
	ui._btn("Look for another word",search_ask.bind(ui,path))
	_tail(ui)

## The names are read again each time this opens. A folder that can no longer be listed is forgotten;
## a subfolder that can no longer be listed gives way to the selected folder, and the screen says so.
func listing(ui: Control, path: String = "") -> void:
	var chosen := folder_path if path.is_empty() else path
	var inside := folder_inside if path.is_empty() else ""
	var listed := ScopedText.list_selected_folder(chosen,inside)
	var lost := ""
	if listed.has("error") and not inside.is_empty():
		lost = "%s: %s This is the selected folder instead." % [inside,listed.error]
		inside = ""
		listed = ScopedText.list_selected_folder(chosen)
	if listed.has("error"):
		ui.status.text = listed.error
		if path.is_empty():
			folder_path = ""
			folder_inside = ""
			ui.status.text += " The folder was forgotten."
			ui._dead_signal_terminal()
		return
	folder_path = chosen
	folder_inside = inside
	_listed(ui,listed)
	if not lost.is_empty(): ui.status.text = lost

## One step: into a subfolder the listing on screen offered by name, or back up. A place that cannot
## be listed is not entered: the listing on screen is read again as it now is, and the reason is said.
## If that listing's own folder cannot be listed either, listing() has already said so.
func step(ui: Control, inside: String) -> void:
	var listed := ScopedText.list_selected_folder(folder_path,inside)
	if listed.has("error"):
		var held := folder_inside
		listing(ui)
		if not folder_path.is_empty() and folder_inside == held: ui.status.text = "%s: %s" % [inside,listed.error]
		return
	folder_inside = inside
	_listed(ui,listed)

func _listed(ui: Control, listed: Dictionary) -> void:
	var chosen := folder_path
	var inside := folder_inside
	var here := chosen if inside.is_empty() else chosen.path_join(inside)
	var files: PackedStringArray = listed.files
	var folders: PackedStringArray = listed.folders
	ui._clear_details()
	ui.title.text = "DEAD SIGNAL · Folder Listing"
	ui.info.text = "No gd, js, ts, py, md or txt file is directly inside this folder. Nothing has been opened." if files.is_empty() else "%d source file%s listed by name. Nothing has been opened. Open one to read it (up to 8 KiB) and see its text before anything is counted." % [files.size(),"" if files.size() == 1 else "s"]
	ui.features.add_child(ui._label(here))
	var rows := PackedStringArray(["Listed: gd, js, ts, py, md and txt files directly inside this folder. Hidden names are not looked at."])
	if not inside.is_empty(): rows.append("This is the subfolder %s of the selected folder." % inside)
	if not folders.is_empty(): rows.append("%d subfolder%s offered by name. This listing did not enter %s." % [folders.size()," is" if folders.size() == 1 else "s are","it" if folders.size() == 1 else "them"])
	if listed.more_folders > 0: rows.append("%d more subfolder%s here than the %d offered. Choose one of those as its own folder." % [listed.more_folders," is" if listed.more_folders == 1 else "s are",ScopedText.SUBFOLDER_LIST_LIMIT])
	if listed.too_deep > 0: rows.append("%d subfolder%s here %s not offered: a listing goes %d folders below the selected one and no further. Choose one as its own folder to go on." % [listed.too_deep,"" if listed.too_deep == 1 else "s","is" if listed.too_deep == 1 else "are",ScopedText.FOLDER_DEPTH_LIMIT])
	var out: Dictionary = listed.left_out
	if out.links + out.other > 0:
		rows.append("Left out: %d link%s, %d other name%s." % [out.links,"" if out.links == 1 else "s",out.other,"" if out.other == 1 else "s"])
	if listed.more > 0: rows.append("%d more source file%s here than the %d listed. Move the ones you need to a smaller folder, or choose them one at a time." % [listed.more," is" if listed.more == 1 else "s are",ScopedText.FOLDER_LIST_LIMIT])
	# A file's label in a review is its path below the selected folder, so that is what is matched.
	var below := "" if inside.is_empty() else inside + "/"
	var held := PackedStringArray()
	for file: Dictionary in gathered:
		var label := str(file.label)
		if label.begins_with(below) and label.trim_prefix(below) in files: held.append(label)
	if not held.is_empty(): rows.append("In the review set under the same name: %s." % ", ".join(held))
	ui.features.add_child(ui._label("\n".join(rows)))
	for name: String in files:
		ui._btn("Open %s for review" % name,ui._dead_signal_review_file.bind(here.path_join(name),func() -> Dictionary: return ScopedText.read_listed_source(chosen,inside,name)))
	for name: String in folders: ui._btn("List subfolder %s" % name,step.bind(ui,below + name))
	if not inside.is_empty():
		var up := inside.get_base_dir()
		ui._btn("Back up to %s" % (_root() if up.is_empty() else up.get_file()),step.bind(ui,up))
	_tail(ui)

# The ways on from a listing: the review set if one is open, forgetting the folder, and the way back.
func _tail(ui: Control) -> void:
	if not gathered.is_empty(): ui._btn("Continue the review set (%d gathered)" % gathered.size(),open_set.bind(ui))
	ui._btn("Forget this folder",func() -> void:
		folder_path = ""
		folder_inside = ""
		ui.status.text = "Forgot the folder. Nothing in it was changed."
		ui._dead_signal_terminal())
	ui._btn("Back to Local Review",ui._dead_signal_terminal)

func _look(ui: Control, index: int) -> void:
	ui._clear_details()
	ui.title.text = "DEAD SIGNAL · Gathered File"
	ui.info.text = "The exact text that will be counted if you approve the set."
	ui.features.add_child(ui._label(str(gathered[index].label),18))
	var shown := TextEdit.new()
	shown.custom_minimum_size = Vector2(0,220)
	shown.editable = false
	shown.accessibility_name = "Exact gathered text"
	shown.text = Exact.shown(gathered[index].body)
	ui._warn(gathered[index].body)
	ui.features.add_child(shown)
	ui._btn("Back to the review set",open_set.bind(ui,"Look at %s again" % gathered[index].label))

## Read one file again, when asked to, and say whether a report covers exactly this text.
func check_file(ui: Control, path: String, report: Dictionary) -> void:
	ui._clear_details()
	ui.title.text = "DEAD SIGNAL · Check a File"
	ui.info.text = "No file has been read. Reading compares its SHA-256 with the last report. Nothing is saved."
	ui.status.text = "This file has not been read yet."
	ui.features.add_child(ui._label(path))
	ui._btn("Read selected file and compare",func() -> void:
		var read := ScopedText.read_selected_source(path)
		if read.has("error"):
			ui.status.text = read.error
			return
		ui.info.text = "The file was read and compared with the last report. Nothing was saved."
		ui.status.text = _compared(read,store.covered(report)))
	ui._btn("Back to Local Review",ui._dead_signal_terminal)

func _compared(read: Dictionary, texts: Array) -> String:
	for counted: Dictionary in texts:
		if counted.source_sha256 == read.sha256: return "The same text as when it was reviewed: %s." % counted.source_label
	# A text field drops the carriage returns of a pasted text, so the hash of a paste is without them.
	var pasted: String = str(read.text).replace("\r","").sha256_text()
	var same_name := PackedStringArray()
	for counted: Dictionary in texts:
		if counted.source_sha256 == pasted: return "The same text as when it was reviewed, apart from its line ends: %s." % counted.source_label
		if str(counted.source_label).get_file() == read.name: same_name.append(counted.source_label)
	if same_name.is_empty(): return "No text in the last report matches this file."
	return "Not the text that was reviewed as %s." % " or ".join(same_name)

func save_report(ui: Control, report: Dictionary, payload: String) -> void:
	if store.latest() != report:
		ui.status.text = "The last report changed. Preview it again."
		return
	var result: Dictionary = LocalReport.save(_profile,"dead-signal-report-","source-review.json",payload)
	ui.status.text = result.get("error","Report saved locally.")
	if result.get("ok",false): ui.info.text = "Saved to: " + str(result.path)
