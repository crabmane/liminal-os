extends SceneTree

# Drives the ABYSSAL screens that read one chosen document longer than an Archive note in
# parts. One stage per run, on the profile the environment points at. The stage name and one
# path follow "--abyssal-parts-stage".

const Station = preload("res://Main.tscn")
const ScopedText = preload("res://src/scoped_text.gd")
const DOOR := "ABYSSAL evidence archive"
const ARCHIVE := "ABYSSAL · Evidence Archive"
const CHOSEN := "ABYSSAL · Review selected file"
const PARTS := "ABYSSAL · Parts of a longer file"
const IMPORT := "ABYSSAL · Import source"
const CONFIRM_IMPORT := "ABYSSAL · Confirm source import"
const CONFIRM := "ABYSSAL · Confirm citation"
const REPORT := "ABYSSAL · Review citation report"
const READ_ONE := "Read selected source into preview"
const READ_PARTS := "Read a longer file in parts"
const UNREAD := "Back without reading"
const PREVIEW := "Preview source import"
const KEEP := "Save source locally"
const UNSAVED := "Back without saving"
const LET_GO := "Let go of the held file"
const BACK := "Back to the Evidence Archive"
const ONE_INFO := "No file has been read. Continue to read only this selected UTF-8 text file, up to 32 KiB. Nothing is sent to a model or saved yet."
const LONGER := "A longer file, up to 2 MiB, can be read once and cut at line ends into parts of at most 32 KiB. Only a line longer than that is cut inside. Each part is reviewed and saved as its own Archive note."
const HELD_INFO := "This file was read once and is held in memory only. It will not be read again. Each part becomes its own Archive note when you save it."
const CAPTURED := "Review this captured text. Saving creates a new local Archive note; the original file will not be read again."
const NO_SOURCE := "Create a source note in the shared Archive first."
const SAVED := "Source saved locally. Text matches do not verify claims."
const CITED := "Local citation saved. No external verification performed."
const LET_GO_DONE := "The held file was let go. Saved notes are unchanged."
const OVER_ONE := "This file is larger than the 32 KiB Archive limit."
const OVER_ALL := "This file is larger than the 2 MiB limit for a file read in parts."
const FOUND := "ABYSSAL · Found in the held file"
const FOUND_INFO := "Only the text held in memory was searched. The file was not read again, and nothing is saved."
const FIND_HELD := "Find in the held file"
const BACK_PARTS := "Back to the parts"
const ONE_LINE := "Enter one line of text within 240 bytes to find."
const TAKEN := "Choose a new Archive title. Existing notes are not overwritten."
const BLANK := "Paste nonempty plain text within 32 KiB."
const NO_ROOM := "Could not save the source."
const UNSUPPORTED := "Choose one non-hidden file with a supported text extension."

var failed := ""

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 3 or args[0] != "--abyssal-parts-stage" or core.profile.read_only:
		printerr("The document-parts stage needs one stage name and one path, and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		"published": ok = _published(station,core,args[2])
		"cite": ok = _cited(station,args[2])
		"limits": ok = _limits(station,core,args[2])
		"full": ok = _full(station,core,args[2])
		"held": ok = _held(station,core,args[2])
	if ok: print("ABYSSAL_PARTS_OK:" + args[1])
	else: printerr("Document-parts stage failed: ", args[1], " at: ", failed, " | ", station.title.text, " | ", station.status.text)
	quit(0 if ok else 1)

# Remember the first thing that did not hold, so a failed run says where it stopped.
func _need(held: bool, what: String) -> bool:
	if not held and failed.is_empty(): failed = what
	return held

func _plan(path: String, keys: Array) -> Dictionary:
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	if parsed is Dictionary and parsed.has_all(keys): return parsed
	return {}

# A fresh profile at the mall. The published file is too long for the single reader, is read
# in parts, replaced on disk, and each part is then reviewed and saved from what was read.
func _published(station: Node, core: Node, path: String) -> bool:
	var plan := _plan(path,["source","summary","parts","other"])
	var panel: RefCounted = station.abyssal_panel
	if not _need(not plan.is_empty() and _archive(station) and _shows(station,NO_SOURCE) and not _offered(station),"the archive, with nothing held"): return false
	panel._review_selected(station,plan.source)
	if not _need(station.title.text == CHOSEN and station.info.text == ONE_INFO and _shows(station,LONGER),"the chosen-file screen"): return false
	if not _need(_captions(station) == [READ_ONE,READ_PARTS,UNREAD],"the chosen-file buttons"): return false
	station.status.text = ""
	if not _need(_press(station,READ_ONE) and station.status.text == OVER_ONE and station.title.text == CHOSEN and panel.held.is_empty(),"the single reader refusing"): return false
	if not _need(_press(station,READ_PARTS) and station.title.text == PARTS and station.info.text == HELD_INFO and _shows(station,plan.summary),"the parts screen"): return false
	var review := []
	for part: Dictionary in plan.parts: review.append(part.button)
	if not _need(_captions(station) == review + [LET_GO,BACK],"one button per part"): return false
	# The file on disk is replaced now. Whatever is saved after this comes from what was read.
	var replaced := FileAccess.open(plan.source,FileAccess.WRITE)
	if not _need(replaced != null,"replacing the file on disk"): return false
	replaced.store_string(plan.other)
	replaced.close()
	var first: Dictionary = plan.parts[0]
	var second: Dictionary = plan.parts[1]
	# Part 1: looked at and left, looked at again and left from the confirmation, then saved
	# under the title the screen offers.
	if not _need(_opened(station,first) and _press(station,UNSAVED) and station.title.text == PARTS and _captions(station) == review + [LET_GO,BACK],"leaving a part unsaved"): return false
	if not _need(_opened(station,first) and _press(station,PREVIEW) and station.title.text == CONFIRM_IMPORT,"the confirmation of part 1"): return false
	if not _need(_press(station,UNSAVED) and station.title.text == PARTS and core.profile.state.notes.is_empty(),"leaving the confirmation unsaved"): return false
	if not _need(_opened(station,first) and _kept(station,first,first.title),"saving part 1"): return false
	if not _need(_captions(station) == [second.button,LET_GO,BACK],"part 2 still to review"): return false
	# Part 2: the title of part 1 is taken, so it is refused; another title saves.
	if not _need(_opened(station,second),"opening part 2"): return false
	_line(station).text = first.title
	station.status.text = ""
	if not _need(_press(station,PREVIEW) and station.status.text == TAKEN and station.title.text == IMPORT,"a taken title refused"): return false
	if not _need(_kept(station,second,second.save_as) and _captions(station) == [LET_GO,BACK],"saving part 2"): return false
	var offer := "Return to the held file (2 of 2 parts saved)"
	if not _need(_press(station,BACK) and station.title.text == ARCHIVE and _button(station,offer),"the held file offered on the archive"): return false
	if not _need(_press(station,offer) and station.title.text == PARTS,"returning to the parts"): return false
	station.status.text = ""
	if not _need(_press(station,LET_GO) and station.status.text == LET_GO_DONE and station.title.text == ARCHIVE and panel.held.is_empty() and not _offered(station),"letting the file go"): return false
	return _need(core.profile.state.notes.size() == 2 and station.multiverse.ledger.log.is_empty(),"two notes and an empty ledger")

# Another run on the same profile. Nothing is held. Searches and citations work on each part's
# note with that note's own line numbers.
func _cited(station: Node, path: String) -> bool:
	var plan := _plan(path,["notes","finds","refusals","claims"])
	if not _need(not plan.is_empty() and _archive(station) and not _offered(station),"the archive, with nothing held"): return false
	var picks := _picks(station)
	if not _need(picks.size() == 2 and _items(picks[0]) == plan.notes,"both notes offered"): return false
	for find: Array in plan.finds:
		if not _need(_choose(station,find[0]) and _find(station,find[1]) and _shows(station,find[2]),"finding " + str(find[1])): return false
	for refusal: Array in plan.refusals:
		if not _need(_cite(station,refusal[0],refusal[1],int(refusal[2]),int(refusal[3])) and station.status.text == refusal[4] and station.title.text == ARCHIVE,"refusing " + str(refusal[1])): return false
	for row: Array in plan.claims:
		var line := int(row[3])
		if not _need(_cite(station,row[0],row[1],int(row[2]),line) and station.title.text == CONFIRM,"previewing " + str(row[1])): return false
		if not _need(_shows(station,"Claim: " + str(row[1])) and _shows(station,"Archive note: " + str(row[0])),"the confirmation of " + str(row[1])): return false
		var quoted := _text(station)
		if line > 0:
			if not _need(_shows(station,"Reviewed source line %d" % line) and quoted != null and not quoted.editable and quoted.text == row[4],"the quoted line of " + str(row[1])): return false
		elif not _need(quoted == null,"no line shown for " + str(row[1])): return false
		station.status.text = ""
		if not _need(_press(station,"Save citation locally") and station.status.text == CITED and station.title.text == ARCHIVE,"saving " + str(row[1])): return false
	if not _need(_press(station,"Preview citation report") and station.title.text == REPORT,"the report"): return false
	var shown := _text(station)
	if not _need(shown != null and not shown.editable,"the report text"): return false
	print("ABYSSAL_PARTS_REPORT:" + JSON.stringify(JSON.parse_string(shown.text)))
	return _need(station.multiverse.ledger.log.is_empty(),"an empty ledger")

# A fresh profile, pointed at a folder of files this test made. What the reader takes and what
# it refuses, at the sizes on either side of each limit, then the same through the screens.
func _limits(station: Node, core: Node, folder: String) -> bool:
	var plan := _plan(folder.path_join("plan.json"),["cuts","refused","unchanged","summaries","where","room"])
	var panel: RefCounted = station.abyssal_panel
	if not _need(not plan.is_empty(),"the plan"): return false
	for name: String in plan.cuts:
		var read := ScopedText.read_selected_document_parts(folder.path_join(name))
		var expected: Array = plan.cuts[name]
		if not _need(not read.has("error") and read.name == name and read.parts.size() == expected.size(),"the parts of " + name): return false
		var whole := ""
		var bytes := 0
		var cuts := 0
		for index: int in expected.size():
			var part: Dictionary = read.parts[index]
			var row: Array = expected[index]
			var size: int = part.text.to_utf8_buffer().size()
			if not _need(part.first_line == int(row[0]) and part.last_line == int(row[1]) and part.bytes == int(row[2]) and size == part.bytes and size <= 32768,"part %d of %s" % [index + 1,name]): return false
			if not _need(part.inside == row[4],"where part %d of %s starts" % [index + 1,name]): return false
			cuts += int(part.inside)
			if not _need(part.text.sha256_text() == row[3],"the text of part %d of %s" % [index + 1,name]): return false
			whole += part.text
			bytes += size
		var on_disk := FileAccess.get_file_as_bytes(folder.path_join(name))
		if not _need(whole.to_utf8_buffer() == on_disk and read.bytes == bytes and read.sha256 == whole.sha256_text() and read.lines == int(expected[-1][1]) and read.cuts == cuts,"the parts of %s put back together" % name): return false
	for name: String in plan.refused:
		if not _need(ScopedText.read_selected_document_parts(folder.path_join(name)).get("error") == plan.refused[name],"refusing " + name): return false
	if not _need(ScopedText.read_selected_document_parts("relative.txt").get("error") == UNSUPPORTED,"refusing a relative path"): return false
	# The readers that were here before take what they took before.
	if not _need(ScopedText.read_selected_document(folder.path_join("max.txt")).get("error") == OVER_ONE,"the single reader's limit"): return false
	if not _need(ScopedText.read_selected(folder.path_join("small.txt")).get("error") == plan.unchanged,"the review reader's limit"): return false
	# Through the screens: refusals leave nothing held and the screen where it was.
	if not _need(_archive(station) and _shows(station,NO_SOURCE),"the archive"): return false
	panel._review_selected(station,folder.path_join("over.txt"))
	station.status.text = ""
	if not _need(_press(station,READ_PARTS) and station.status.text == OVER_ALL and station.title.text == CHOSEN and panel.held.is_empty(),"a file over the limit refused on the screen"): return false
	# A file that fits one note comes straight to the import screen as one piece.
	panel._review_selected(station,folder.path_join("small.txt"))
	if not _need(_press(station,READ_PARTS) and station.title.text == IMPORT and panel.held.is_empty() and _line(station).text == "Imported small.txt" and _labels(station).is_empty(),"a short file read as one piece"): return false
	if not _need(_press(station,UNSAVED) and station.title.text == ARCHIVE,"back from the short file"): return false
	# A part of blank lines only cannot be a note.
	panel._review_selected(station,folder.path_join("blank.txt"))
	if not _need(_press(station,READ_PARTS) and station.title.text == PARTS and _press(station,"Review part 1 of 2 (lines 1 to 32768)"),"the blank part"): return false
	station.status.text = ""
	if not _need(_press(station,PREVIEW) and station.status.text == BLANK and station.title.text == IMPORT and _press(station,UNSAVED) and station.title.text == PARTS,"the blank part refused"): return false
	# A file in more than eight parts can be searched, and the screen says that its parts may not all
	# fit. A file in eight parts, further on, has neither.
	for name: String in ["nine.txt","max.txt"]:
		if not _need(_long(station,folder.path_join(name),plan.summaries[name],plan.room,plan.cuts[name].size()),"the parts screen of " + name): return false
	# Another file read in parts takes the place of the one held.
	for name: String in ["words.txt","between.txt"]:
		if not _need(_saved_all(station,folder.path_join(name),plan.cuts[name].size(),plan.summaries[name],plan.where[name]),"a line cut inside, in " + name): return false
	if not _need(_saved_all(station,folder.path_join("crlf.txt"),2),"both parts of crlf.txt saved"): return false
	if not _need(_saved_all(station,folder.path_join("wide.txt"),3),"all parts of wide.txt saved"): return false
	if not _need(_saved_all(station,folder.path_join("eight.txt"),8,plan.summaries["eight.txt"]),"all eight parts of eight.txt saved"): return false
	if not _need(panel.held.name == "eight.txt" and core.profile.state.notes.size() == 20,"twenty notes"): return false
	# A saved note that no longer holds the part's text does not count as that part saved, and
	# the title it was saved under stays taken.
	var title := "Imported eight.txt, part 3 of 8"
	var notes: Dictionary = core.profile.state.notes.duplicate()
	notes[title] = "changed elsewhere\n"
	if not _need(core.profile.set_value("notes","",notes) == OK,"changing a saved note"): return false
	# The Archive counts only the parts whose notes still hold their text.
	panel.open(station)
	if not _need(_button(station,"Return to the held file (7 of 8 parts saved)"),"seven of eight after the change"): return false
	panel._parts(station)
	var again := "Review part 3 of 8 (lines 1025 to 1536)"
	if not _need(_captions(station) == [again,LET_GO,BACK] and _press(station,again) and station.title.text == IMPORT,"the changed part offered again"): return false
	station.status.text = ""
	if not _need(_press(station,PREVIEW) and station.status.text == TAKEN,"the taken title refused"): return false
	_line(station).text = "eight.txt, part 3 again"
	if not _need(_press(station,PREVIEW) and _press(station,KEEP) and station.status.text == SAVED and _captions(station) == [LET_GO,BACK],"the part saved under another title"): return false
	if not _need(_press(station,BACK) and _button(station,"Return to the held file (8 of 8 parts saved)"),"eight of eight"): return false
	return _need(core.profile.state.notes.size() == 21 and station.multiverse.ledger.log.is_empty(),"twenty-one notes and an empty ledger")

# A fresh profile. A long document of this project is read once, replaced on disk and searched while
# it is held; one part is saved from what was found. Then two made files, for what a search says of a
# line cut inside, of Windows line ends and of a character nobody can see.
func _held(station: Node, core: Node, path: String) -> bool:
	var plan := _plan(path,["folder","other","room","searches","again","summaries","counts","open"])
	var panel: RefCounted = station.abyssal_panel
	if not _need(not plan.is_empty() and _archive(station),"the archive"): return false
	for name: String in plan.summaries:
		var file: String = plan.folder.path_join(name)
		if not _need(_long(station,file,plan.summaries[name],plan.room,int(plan.counts[name])),"the parts screen of " + name): return false
		if core.profile.state.notes.is_empty():
			var replaced := FileAccess.open(file,FileAccess.WRITE)
			if not _need(replaced != null,"replacing the file on disk"): return false
			replaced.store_string(plan.other)
			replaced.close()
		station.status.text = ""
		if not _need(_press(station,FIND_HELD) and station.status.text == ONE_LINE and station.title.text == PARTS,"an empty search refused"): return false
		# The first search starts from the parts, and each later one from what the last one found.
		for search: Dictionary in plan.searches[name]:
			_line(station).text = search.typed
			if not _need(_press(station,FIND_HELD) and _found(station,search,[]),"finding %s in %s" % [search.typed,name]): return false
		if core.profile.state.notes.is_empty() and not _need(_from_search(station,core,plan,plan.searches[name]),"saving a part that was found"): return false
		if not _need(_press(station,BACK_PARTS) and station.title.text == PARTS,"back to the parts of " + name): return false
		# With the search left, a part that is opened and left goes back to all the parts.
		var last := ""
		for caption: String in _captions(station):
			if caption.begins_with("Review part"): last = caption
		if not _need(_press(station,last) and _press(station,UNSAVED) and station.title.text == PARTS,"leaving a part of " + name): return false
	return _need(core.profile.state.notes.size() == 1 and station.multiverse.ledger.log.is_empty(),"one note and an empty ledger")

func _from_search(station: Node, core: Node, plan: Dictionary, searches: Array) -> bool:
	var part: Dictionary = plan.open
	var search := {}
	for row: Dictionary in searches:
		if row.typed == plan.again: search = row
	_line(station).text = plan.again
	if search.is_empty() or not _press(station,FIND_HELD) or not _found(station,search,[]): return false
	# Opened and left, from the review and from the confirmation: what was found is still there.
	if not _opened(station,part) or not _press(station,UNSAVED) or not _found(station,search,[]): return false
	if not _opened(station,part) or not _press(station,PREVIEW) or not _press(station,UNSAVED) or not _found(station,search,[]): return false
	if not core.profile.state.notes.is_empty() or not _opened(station,part): return false
	station.status.text = ""
	if not _press(station,PREVIEW) or not _press(station,KEEP) or station.status.text != SAVED or not _found(station,search,[part]): return false
	# The part shows as saved on the parts screen too, and the held file is counted in the Archive.
	if not _press(station,BACK_PARTS) or not _shows(station,str(part.saved).replace(search.lines[-1],"") + part.title): return false
	if not _press(station,BACK) or station.title.text != ARCHIVE or not _press(station,part.offer) or station.title.text != PARTS: return false
	_line(station).text = plan.again
	return _press(station,FIND_HELD) and _found(station,search,[part])

# The screen of one search: what it says, a button for every part with a match that is not saved
# yet, and the typed text ready to change.
func _found(station: Node, search: Dictionary, saved: Array) -> bool:
	var labels: Array = search.labels.duplicate()
	var buttons: Array = search.buttons.duplicate()
	for part: Dictionary in saved:
		labels.append(str(part.saved) + str(part.title))
		buttons.erase(part.button)
	if station.title.text != FOUND or station.info.text != FOUND_INFO or _labels(station) != labels: return false
	return _captions(station) == buttons + [FIND_HELD,BACK_PARTS] and _line(station).text == str(search.typed).strip_edges()

# A file in more than eight parts: what its screen says, a search, and one button per part.
func _long(station: Node, path: String, summary: String, room: String, count: int) -> bool:
	station.abyssal_panel._review_selected(station,path)
	if not _press(station,READ_PARTS) or station.title.text != PARTS or _labels(station) != [summary,room]: return false
	var captions := _captions(station)
	if captions.size() != count + 3 or captions[0] != FIND_HELD or captions.slice(-2) != [LET_GO,BACK]: return false
	for index: int in count:
		if not str(captions[index + 1]).begins_with("Review part %d of %d (" % [index + 1,count]): return false
	return _line(station).text.is_empty() and _line(station).accessibility_name == "Text to find in the held file"

# A fresh profile is filled with notes until one more of the largest size does not fit. A part
# of that size then cannot be saved: the screen says so, nothing is written, and the part is
# still there to review.
func _full(station: Node, core: Node, path: String) -> bool:
	var notes := {}
	var count := 0
	while count < 40:
		var next := notes.duplicate()
		next["fill %02d" % count] = "x".repeat(32768)
		if core.profile.set_value("notes","",next) != OK: break
		notes = next
		count += 1
	if not _need(count > 0 and count < 40 and core.profile.state.notes.size() == count,"filling the profile"): return false
	if not _need(_archive(station),"the archive"): return false
	station.abyssal_panel._review_selected(station,path)
	var first := "Review part 1 of 2 (lines 1 to 512)"
	var second := "Review part 2 of 2 (lines 513 to 600)"
	if not _need(_press(station,READ_PARTS) and _captions(station) == [first,second,LET_GO,BACK],"the parts"): return false
	if not _need(_press(station,first) and _press(station,PREVIEW) and station.title.text == CONFIRM_IMPORT,"the confirmation"): return false
	station.status.text = ""
	if not _need(_press(station,KEEP) and station.status.text == NO_ROOM and station.title.text == CONFIRM_IMPORT and core.profile.state.notes.size() == count,"the save refused"): return false
	if not _need(_press(station,UNSAVED) and station.title.text == PARTS and _captions(station) == [first,second,LET_GO,BACK],"the part still to review"): return false
	print("ABYSSAL_PARTS_FULL:%d" % count)
	return _need(station.multiverse.ledger.log.is_empty(),"an empty ledger")

# Read a file in parts through the screens and save every part under the offered title.
func _saved_all(station: Node, path: String, count: int, summary := "", where := []) -> bool:
	station.abyssal_panel._review_selected(station,path)
	if not _press(station,READ_PARTS) or station.title.text != PARTS or station.abyssal_panel.held.parts.size() != count: return false
	if not summary.is_empty() and (_labels(station) != [summary] or _captions(station).size() != count + 2): return false
	for index: int in count:
		var caption := ""
		for text: String in _captions(station):
			if text.begins_with("Review part %d of %d " % [index + 1,count]): caption = text
		if caption.is_empty() or not _press(station,caption) or station.title.text != IMPORT: return false
		if _line(station).text != "Imported %s, part %d of %d" % [path.get_file(),index + 1,count]: return false
		if not where.is_empty() and _labels(station) != [where[index]]: return false
		station.status.text = ""
		if not _press(station,PREVIEW) or not _press(station,KEEP) or station.status.text != SAVED or station.title.text != PARTS: return false
	return _captions(station) == [LET_GO,BACK]

# The import screen of one part: where it sits in the file, the offered title, and the text
# shown, which cannot be edited and is the part that was read.
func _opened(station: Node, part: Dictionary) -> bool:
	if not _press(station,part.button) or station.title.text != IMPORT or station.info.text != CAPTURED: return false
	var shown := _text(station)
	if shown == null or shown.editable or shown.text.sha256_text() != part.sha256 or shown.text.to_utf8_buffer().size() != int(part.bytes): return false
	return _labels(station) == [part.label] and _line(station).text == part.title and _captions(station) == [PREVIEW,UNSAVED]

# From a part's import screen: save it under this title and land back on the parts screen.
func _kept(station: Node, part: Dictionary, title: String) -> bool:
	_line(station).text = title
	station.status.text = ""
	if not _press(station,PREVIEW) or station.title.text != CONFIRM_IMPORT or not _shows(station,title): return false
	var shown := _text(station)
	if shown == null or shown.editable or shown.text.sha256_text() != part.sha256: return false
	if not _press(station,KEEP) or station.status.text != SAVED or station.title.text != PARTS: return false
	return _shows(station,str(part.saved) + title) and not _button(station,part.button)

func _archive(station: Node) -> bool:
	if station.multiverse.visitor("you").world != "mall": return false
	station._world_panel()
	return _press(station,DOOR) and station.title.text == ARCHIVE

func _offered(station: Node) -> bool:
	for caption: String in _captions(station):
		if caption.begins_with("Return to the held file"): return true
	return false

func _choose(station: Node, note: String) -> bool:
	var picks := _picks(station)
	if picks.is_empty(): return false
	var at := _items(picks[0]).find(note)
	if at < 0: return false
	picks[0].select(at)
	return true

func _find(station: Node, fragment: String) -> bool:
	var field := _line(station)
	if field == null: return false
	field.text = fragment
	return _press(station,"Find source passages")

# Fill the claim, its note, its assessment and its line on the archive screen and ask for the preview.
func _cite(station: Node, note: String, claim: String, kind: int, line: int) -> bool:
	var page := _text(station)
	var picks := _picks(station)
	var number: SpinBox = null
	for control: Node in station.features.get_children():
		if control is SpinBox: number = control
	if station.title.text != ARCHIVE or page == null or picks.size() != 2 or number == null or not _choose(station,note): return false
	page.text = claim
	picks[1].select(kind)
	number.value = line
	station.status.text = ""
	return _press(station,"Preview citation")

func _items(pick: OptionButton) -> Array:
	var found := []
	for index: int in pick.item_count: found.append(pick.get_item_text(index))
	return found

func _picks(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is OptionButton: found.append(control)
	return found

func _captions(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not (control is CheckBox): found.append(control.text)
	return found

func _labels(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is Label: found.append(control.text)
	return found

func _line(station: Node) -> LineEdit:
	for control: Node in station.features.get_children():
		if control is LineEdit: return control
	return null

func _text(station: Node) -> TextEdit:
	for control: Node in station.features.get_children():
		if control is TextEdit: return control
	return null

func _press(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not (control is CheckBox) and not control.disabled and control.text == caption:
			control.pressed.emit()
			return true
	return false

func _button(station: Node, caption: String) -> bool:
	return caption in _captions(station)

func _shows(station: Node, copy: String) -> bool:
	return copy in _labels(station)
