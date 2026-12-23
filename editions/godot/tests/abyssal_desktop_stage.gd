extends SceneTree
## One stage per engine process, all against the same disposable profile.
## Every stage loads the real desktop scene and presses its own buttons. The native file chooser
## cannot be driven headless, so the ingest stage opens the read confirmation for a path given
## on the command line; the read itself is still confirmed with the screen's own button.

const Station = preload("res://Main.tscn")
const ScopedText = preload("res://src/scoped_text.gd")
const PUBLIC_NOTE := "NOAA National Ocean Service"
const PUBLIC_QUOTE := "A tsunami is a series of waves"
const PUBLIC_INFER := "A warning may need to account for more than one wave."
const PUBLIC_UNKNOWN := "How long might the first wave take to arrive?"
const DOOR := "ABYSSAL evidence archive"
const ARCHIVE := "ABYSSAL · Evidence Archive"
const IMPORT := "ABYSSAL · Import source"
const CONFIRM := "ABYSSAL · Confirm citation"
const NOTE := "Harbor ledger"
const LINES := ["Harbor ledger, night shift","","12 lanterns were issued to the night crew.",
	"Only 9 lanterns came back at dawn.","SOURCE_MARKER_28 the east gate was left unlatched.","Weather was clear."]
const QUOTE := "12 lanterns were issued to the night crew"
const INFER := "Three lanterns went missing during the night."
const OPEN := "Who signed the ledger is not recorded."
const LATER := "The gate latch was not inspected."
const KINDS := ["Unknown","Inferred by you","Confirmed in source (exact quote)"]
const SAVED := "Local citation saved. No external verification performed."
const NO_SOURCE := "Create a source note in the shared Archive first."
const UNREADABLE := "The saved ABYSSAL citations use a format this build cannot read. None of them is listed, and nothing will be saved over them."

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() < 2 or args.size() > 3 or args[0] != "--abyssal-desktop-stage" or core.profile.read_only:
		printerr("Abyssal desktop stage needs one stage name, an optional path, and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var path := args[2] if args.size() == 3 else ""
	var ok := false
	match args[1]:
		"prepare": ok = _board(station,"mall","eternal-transit")
		"transfer": ok = _board(station,"eternal-transit","abyssal")
		"ingest": ok = _ingest(station,path)
		"refused": ok = _refused(station)
		"cite": ok = _cite_three(station)
		"changed": ok = _changed(station)
		"restored": ok = _restored(station)
		"remove": ok = _remove(station)
		"reopened": ok = _reopened(station)
		"missing": ok = _missing(station)
		"guarded": ok = _guarded(station)
		"public-cite": ok = _public_cite(station,path)
		"public-export": ok = _public_export(station)
		"published-cite": ok = _published_cite(station,path)
		"published-export": ok = _published_export(station,path)
		"limit": ok = _limit(station,path)
	if ok: print("ABYSSAL_DESKTOP_OK:" + args[1])
	else: printerr("Abyssal desktop stage failed: ", args[1], " | ", station.title.text, " | ", station.status.text)
	quit(0 if ok else 1)

# Away from ABYSSAL the evidence archive is offered too. Board the next train.
func _board(station: Node, here: String, next: String) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	if you.world != here or not you.ride.is_empty(): return false
	station._world_panel()
	if not _button(station,DOOR) or not _press(station,"Board to " + _name(station,next)): return false
	return station.status.text == "Journey saved." and station.multiverse.visitor("you").ride.get("to") == next

# Reopened in ABYSSAL with no source yet. Files that are too large, hidden, of another kind,
# missing, blank or not text are refused on the read confirmation. The one selected document
# is read only on confirmation, shown whole, and saved as a source only from the last screen.
func _ingest(station: Node, path: String) -> bool:
	if path.is_empty() or not _archive(station) or not _shows(station,NO_SOURCE) or _button(station,"Preview citation"): return false
	var folder := path.get_base_dir()
	var refusals := {"big.md":"This file is larger than the 32 KiB Archive limit.",
		".hidden.md":"Choose one non-hidden file with a supported text extension.",
		"ledger.gd":"Choose one non-hidden file with a supported text extension.",
		"missing.md":"This file could not be opened.",
		"blank.txt":"Choose a nonempty UTF-8 text file.",
		"binary.txt":"Choose a small UTF-8 text file."}
	for other: String in refusals:
		station.abyssal_panel._review_selected(station,folder.path_join(other))
		station.status.text = ""
		if not _press(station,"Read selected source into preview") or station.status.text != refusals[other]: return false
		if station.title.text != "ABYSSAL · Review selected file" or not _press(station,"Back without reading") or station.title.text != ARCHIVE: return false
	var document := "\n".join(LINES)
	for save: bool in [false,true]:
		station.abyssal_panel._review_selected(station,path)
		if not _shows(station,path) or not _press(station,"Read selected source into preview") or station.title.text != IMPORT: return false
		var heading := _line(station)
		var captured := _text(station)
		if heading == null or captured == null or heading.text != "Imported " + path.get_file() or captured.editable or captured.text != document: return false
		heading.text = NOTE
		if not _press(station,"Preview source import") or station.title.text != "ABYSSAL · Confirm source import" or not _shows(station,NOTE): return false
		var exact := _text(station)
		if exact == null or exact.editable or exact.text != document: return false
		if not save:
			if not _press(station,"Back without saving") or station.title.text != ARCHIVE or not _shows(station,NO_SOURCE): return false
	if not _press(station,"Save source locally") or station.status.text != "Source saved locally. Text matches do not verify claims.": return false
	return station.title.text == ARCHIVE and _button(station,"Preview citation") and not _button(station,"Preview citation report")

# After a restart: imports, searches and citations the archive must refuse, and a valid import
# and a valid citation previewed and backed out. Nothing is saved.
func _refused(station: Node) -> bool:
	if not _archive(station): return false
	var document := "\n".join(LINES)
	for attempt: Array in [["",document,"Enter a single-line source title within 240 bytes."],
			[NOTE,"Other text.","Choose a new Archive title. Existing notes are not overwritten."],
			["Second source","   ","Paste nonempty plain text within 32 KiB."]]:
		if not _paste(station,attempt[0],attempt[1]) or station.status.text != attempt[2] or station.title.text != IMPORT: return false
		if not _press(station,"Back without saving") or station.title.text != ARCHIVE: return false
	if not _paste(station,"Second source","Pasted text.") or station.title.text != "ABYSSAL · Confirm source import": return false
	if not _press(station,"Back without saving") or station.title.text != ARCHIVE: return false
	if not _find(station,"") or not _shows(station,"Enter one line of text within 240 bytes to find."): return false
	if not _find(station,"zebra") or not _shows(station,"No matches."): return false
	if not _find(station,"LANTERNS") or not _shows(station,"Line 3: %s\nLine 4: %s" % [LINES[2],LINES[3]]): return false
	for attempt: Array in [["",0,0,"Enter a claim between 1 and 2,000 bytes."],
			[INFER,1,0,"An inference needs a supporting line number."],
			[INFER,2,4,"Confirmed in source requires the claim to be an exact quote on that line."],
			[QUOTE,2,4,"Confirmed in source requires the claim to be an exact quote on that line."],
			[QUOTE,2,0,"Confirmed in source requires the claim to be an exact quote on that line."],
			[OPEN,0,2,"Choose an existing nonempty source line."],
			[OPEN,0,7,"Choose an existing nonempty source line."]]:
		if not _cite(station,attempt[0],attempt[1],attempt[2]) or station.status.text != attempt[3] or station.title.text != ARCHIVE: return false
	if not _cite(station,QUOTE,2,3) or station.title.text != CONFIRM or not _press(station,"Back without saving"): return false
	return station.title.text == ARCHIVE and _rows(station).is_empty() and not _button(station,"Preview citation report")

# Three claims against the one source: an exact quote, an inference from a line, and an open
# question. Each is saved only from its own confirmation screen. The report keeps them apart.
func _cite_three(station: Node) -> bool:
	if not _archive(station): return false
	if not _cite(station,QUOTE,2,3) or not _confirming(station,QUOTE,2,3) or not _save(station): return false
	if not _cite(station,INFER,1,4) or not _confirming(station,INFER,1,4) or not _save(station): return false
	if not _cite(station,OPEN,0,0) or not _confirming(station,OPEN,0,0) or not _save(station): return false
	if _rows(station) != [_row("current",2,QUOTE),_row("current",1,INFER),_row("current",0,OPEN)]: return false
	if _removals(station) != [1,2,3]: return false
	var report := _report(station)
	if report.is_empty() or int(report.version) != 2 or not _grouped(report,[QUOTE],[INFER],[OPEN],"current"): return false
	var quoted: Dictionary = report.claims.confirmed_in_source[0]
	var inferred: Dictionary = report.claims.inferred[0]
	var asked: Dictionary = report.claims.unknown[0]
	if int(quoted.source_line) != 3 or int(inferred.source_line) != 4 or int(asked.source_line) != 0 or quoted.note != NOTE: return false
	if str(quoted.source_revision_sha256).length() != 64 or inferred.source_revision_sha256 != quoted.source_revision_sha256 or asked.source_revision_sha256 != quoted.source_revision_sha256: return false
	var shown := _text(station).text
	if ("SOURCE_MARKER_28" in shown) or ("came back at dawn" in shown) or (LINES[0] in shown): return false
	return _press(station,"Back without copying") and station.title.text == ARCHIVE

# After a restart: change one line of the source in the shared Archive. Every citation of the
# old revision is marked changed and reported as unknown, with what was reviewed kept beside it.
func _changed(station: Node) -> bool:
	if not _archive(station) or not _rewrite(station,"\n".join(LINES).replace("12 lanterns","14 lanterns")): return false
	return _archive(station) and _stale(station,"changed")

# After a restart the citations are still marked changed. Put the source text back exactly:
# the citations are current again and the report groups them as before.
func _restored(station: Node) -> bool:
	if not _archive(station) or not _stale(station,"changed") or not _archive(station): return false
	if not _rewrite(station,"\n".join(LINES)) or not _archive(station): return false
	if _rows(station) != [_row("current",2,QUOTE),_row("current",1,INFER),_row("current",0,OPEN)]: return false
	var report := _report(station)
	return not report.is_empty() and _grouped(report,[QUOTE],[INFER],[OPEN],"current")

# After a restart: review a removal and keep the citation, then remove it. A citation added
# afterwards gets a new number; the removed number is not used again.
func _remove(station: Node) -> bool:
	if not _archive(station) or not _press(station,"Review removal of citation #2") or station.title.text != "ABYSSAL · Remove citation": return false
	if not _shows(station,INFER) or not _press(station,"Keep citation") or station.title.text != ARCHIVE or _removals(station) != [1,2,3]: return false
	if not _press(station,"Review removal of citation #2") or not _press(station,"Remove citation #2"): return false
	if station.status.text != "Citation removed; Archive note unchanged." or station.title.text != ARCHIVE or _removals(station) != [1,3]: return false
	if not _cite(station,LATER,0,0) or not _confirming(station,LATER,0,0) or not _save(station): return false
	return _removals(station) == [1,3,4] and _rows(station) == [_row("current",2,QUOTE),_row("current",0,OPEN),_row("current",0,LATER)]

# After a last restart the citations and the report read back as left.
func _reopened(station: Node) -> bool:
	if not _archive(station) or _removals(station) != [1,3,4]: return false
	if _rows(station) != [_row("current",2,QUOTE),_row("current",0,OPEN),_row("current",0,LATER)]: return false
	var report := _report(station)
	if report.is_empty() or not _grouped(report,[QUOTE],[],[OPEN,LATER],"current"): return false
	if not _press(station,"Back without copying") or not _press(station,"Back to World Directory"): return false
	return _button(station,DOOR)

# The source note is gone from the profile: every citation is marked missing and reported as
# unknown, and no new citation can be started.
func _missing(station: Node) -> bool:
	if not _archive(station) or not _shows(station,NO_SOURCE) or _button(station,"Preview citation"): return false
	if _rows(station) != [_row("missing",0,QUOTE),_row("missing",0,OPEN),_row("missing",0,LATER)]: return false
	var report := _report(station)
	return not report.is_empty() and _grouped(report,[],[],[QUOTE,OPEN,LATER],"missing")

# Saved citations this build cannot read: report what the archive shows and whether a new
# citation can be saved over them. The caller compares the saved bytes.
func _guarded(station: Node) -> bool:
	if not _archive(station): return false
	var listed: bool = not _rows(station).is_empty() or not _removals(station).is_empty() or _button(station,"Preview citation report")
	var notice := _shows(station,UNREADABLE)
	var refused := false
	if _cite(station,LATER,0,0) and station.title.text == CONFIRM:
		station.status.text = ""
		var pressed := _press(station,"Save citation locally")
		refused = pressed and station.status.text == "Citation storage could not be read." and station.title.text == CONFIRM
	print("ABYSSAL_DESKTOP_SEEN:" + JSON.stringify({"listed":listed,"notice":notice,"refused":refused}))
	return true

# Use an excerpt from an independently authored NOAA document, offered from the mall.
func _public_archive(station: Node) -> bool:
	if station.multiverse.visitor("you").world != "mall": return false
	station._world_panel()
	return _press(station,DOOR) and station.title.text == ARCHIVE

func _public_cite(station: Node, path: String) -> bool:
	if path.is_empty() or not _public_archive(station): return false
	station.abyssal_panel._review_selected(station,path)
	if not _press(station,"Read selected source into preview") or station.title.text != IMPORT: return false
	_line(station).text = PUBLIC_NOTE
	if not _press(station,"Preview source import") or not _press(station,"Save source locally"): return false
	if not _find(station,"series of waves") or not _shows(station,"Line 2: " + FileAccess.get_file_as_string(path).split("\n")[1]): return false
	for row: Array in [[PUBLIC_QUOTE,2,2],[PUBLIC_INFER,1,2],[PUBLIC_UNKNOWN,0,0]]:
		if not _cite(station,row[0],row[1],row[2],PUBLIC_NOTE) or not _shows(station,"Assessment: " + str(KINDS[row[1]])) or not _save(station): return false
	return station.multiverse.ledger.log.is_empty()

func _public_export(station: Node) -> bool:
	return _exported(station,[PUBLIC_QUOTE],[PUBLIC_INFER],[PUBLIC_UNKNOWN])

# A published document that nobody on this project wrote. Its name, what to look for in it and
# what to claim about it come from a plan file that the driver derives from the document's own
# bytes, so that nothing about the document is typed into this script.
func _plan(path: String) -> Dictionary:
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	if parsed is Dictionary and parsed.has_all(["source","note","finds","refusals","claims"]): return parsed
	return {}

# Read the file through the selected-file screens, search it, try what must be refused, then
# save each claim from its own confirmation screen, which quotes the reviewed line.
func _published_cite(station: Node, path: String) -> bool:
	var plan := _plan(path)
	if plan.is_empty() or not _public_archive(station): return false
	station.abyssal_panel._review_selected(station,plan.source)
	if not _press(station,"Read selected source into preview") or station.title.text != IMPORT: return false
	_line(station).text = plan.note
	if not _press(station,"Preview source import") or not _press(station,"Save source locally"): return false
	if station.status.text != "Source saved locally. Text matches do not verify claims." or station.title.text != ARCHIVE: return false
	for find: Array in plan.finds:
		if not _find(station,find[0]) or not _shows(station,find[1]): return false
	for refusal: Array in plan.refusals:
		if not _cite(station,refusal[0],int(refusal[1]),int(refusal[2]),plan.note): return false
		if station.status.text != refusal[3] or station.title.text != ARCHIVE: return false
	for row: Array in plan.claims:
		var line := int(row[2])
		if not _cite(station,row[0],int(row[1]),line,plan.note) or station.title.text != CONFIRM: return false
		if not _shows(station,"Claim: " + str(row[0])) or not _shows(station,"Archive note: " + str(plan.note)): return false
		if not _shows(station,"Assessment: " + str(KINDS[int(row[1])])): return false
		var quoted := _text(station)
		if line == 0 and quoted != null: return false
		if line > 0 and (not _shows(station,"Reviewed source line %d" % line) or quoted == null or quoted.editable or quoted.text != row[3]): return false
		if not _save(station): return false
	return station.multiverse.ledger.log.is_empty()

# A fresh profile, pointed at three files in one folder. The Archive reader takes a file as
# large as an Archive note may be, counted in bytes, and not one byte more; the two older
# readers still stop at 8 KiB. The largest file is read, shown whole and saved.
func _limit(station: Node, folder: String) -> bool:
	if folder.is_empty() or not _public_archive(station) or not _shows(station,NO_SOURCE): return false
	var small := "This file is larger than the 8 KiB review limit."
	var nine := folder.path_join("nine.md")
	if ScopedText.read_selected(nine).get("error") != small or ScopedText.read_selected_source(nine).get("error") != small: return false
	if ScopedText.read_selected_document(nine).get("text","").to_utf8_buffer().size() != 9000: return false
	station.abyssal_panel._review_selected(station,folder.path_join("over.txt"))
	if station.info.text != "No file has been read. Continue to read only this selected UTF-8 text file, up to 32 KiB. Nothing is sent to a model or saved yet.": return false
	station.status.text = ""
	if not _press(station,"Read selected source into preview") or station.status.text != "This file is larger than the 32 KiB Archive limit.": return false
	if station.title.text != "ABYSSAL · Review selected file" or not _press(station,"Back without reading") or not _shows(station,NO_SOURCE): return false
	station.abyssal_panel._review_selected(station,folder.path_join("exact.txt"))
	if not _press(station,"Read selected source into preview") or station.title.text != IMPORT: return false
	var captured := _text(station)
	if captured == null or captured.editable or captured.text.to_utf8_buffer().size() != 32768 or captured.text.length() >= 32768: return false
	_line(station).text = "Limit"
	if not _press(station,"Preview source import") or not _press(station,"Save source locally"): return false
	return station.status.text == "Source saved locally. Text matches do not verify claims." and station.title.text == ARCHIVE

func _published_export(station: Node, path: String) -> bool:
	var plan := _plan(path)
	if plan.is_empty(): return false
	var groups := [[],[],[]]
	for row: Array in plan.claims: groups[int(row[1])].append(row[0])
	return _exported(station,groups[2],groups[1],groups[0])

# The report keeps the three groups apart, refuses a stale review, and saves the reviewed text.
func _exported(station: Node, confirmed: Array, inferred: Array, unknown: Array) -> bool:
	if not _public_archive(station): return false
	var report := _report(station)
	if report.is_empty() or not _grouped(report,confirmed,inferred,unknown,"current"): return false
	var payload := _text(station).text
	var stale: Dictionary = station.abyssal_panel.store.save_report("{}")
	if not stale.has("error"): return false
	for copy in range(2):
		if not _press(station,"Save this report locally as JSON") or station.status.text != "Citation report saved locally.": return false
	print("ABYSSAL_PUBLIC_EXPORT:" + JSON.stringify(payload))
	return _press(station,"Back without copying") and station.multiverse.ledger.log.is_empty()

func _archive(station: Node) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	if you.world != "abyssal" or not you.ride.is_empty(): return false
	station._world_panel()
	return _press(station,DOOR) and station.title.text == ARCHIVE

# Open the paste screen, fill its two fields and ask for the preview.
func _paste(station: Node, heading: String, body: String) -> bool:
	if not _press(station,"Review pasted source") or station.title.text != IMPORT: return false
	var field := _line(station)
	var page := _text(station)
	if field == null or page == null or not page.editable: return false
	field.text = heading
	page.text = body
	station.status.text = ""
	return _press(station,"Preview source import")

func _find(station: Node, fragment: String) -> bool:
	var field := _line(station)
	if field == null: return false
	field.text = fragment
	return _press(station,"Find source passages")

# Fill the claim, its assessment and its source line on the archive screen and ask for the preview.
func _cite(station: Node, claim: String, kind: int, line: int, note: String = NOTE) -> bool:
	var page := _text(station)
	var picks := _picks(station)
	var number := _spin(station)
	if station.title.text != ARCHIVE or page == null or picks.size() != 2 or number == null: return false
	if picks[0].item_count != 1 or picks[0].get_item_text(0) != note or picks[1].item_count != 3: return false
	page.text = claim
	picks[1].select(kind)
	number.value = line
	station.status.text = ""
	return _press(station,"Preview citation")

# The confirmation screen shows the exact claim, the source, the assessment and the one reviewed line.
func _confirming(station: Node, claim: String, kind: int, line: int) -> bool:
	if station.title.text != CONFIRM or not _shows(station,"Claim: " + claim) or not _shows(station,"Archive note: " + NOTE): return false
	if not _shows(station,"Assessment: " + KINDS[kind]): return false
	var quoted := _text(station)
	if line == 0: return quoted == null
	return _shows(station,"Reviewed source line %d" % line) and quoted != null and not quoted.editable and quoted.text == LINES[line - 1]

func _save(station: Node) -> bool:
	station.status.text = ""
	return _press(station,"Save citation locally") and station.status.text == SAVED and station.title.text == ARCHIVE

# Replace the source note's text through the shared Archive screen.
func _rewrite(station: Node, body: String) -> bool:
	if not _press(station,"Open shared Archive") or not _press(station,NOTE): return false
	var heading := _line(station)
	var page := _text(station)
	if heading == null or page == null or heading.text != NOTE: return false
	page.text = body
	return _press(station,"Save note") and station.status.text == "Saved note: " + NOTE

# Every citation is marked with the given state, shown as unknown and reported as unknown,
# with the assessment that was reviewed kept in the report.
func _stale(station: Node, state: String) -> bool:
	if _rows(station) != [_row(state,0,QUOTE),_row(state,0,INFER),_row(state,0,OPEN)]: return false
	var report := _report(station)
	if report.is_empty() or not _grouped(report,[],[],[QUOTE,INFER,OPEN],state): return false
	var reviewed := []
	for row: Dictionary in report.claims.unknown: reviewed.append(row.reviewed_assessment)
	return reviewed == ["confirmed_in_source","inferred","unknown"] and _press(station,"Back without copying")

# The first line of a citation's label: its state, how it is shown, and the claim.
func _row(state: String, kind: int, claim: String) -> String:
	return "[%s · %s] %s" % [state,KINDS[kind],claim]

# The first line of every citation label on the screen, in order, when its second line names the source.
func _rows(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is Label and control.text.begins_with("["):
			var parts: PackedStringArray = control.text.split("\n")
			if parts.size() == 2 and parts[1].begins_with("Source: %s · " % NOTE) and parts[1].ends_with("Z UTC"): found.append(parts[0])
			else: found.append("unexpected: " + control.text)
	return found

# The numbers of the citations that can be removed, in order.
func _removals(station: Node) -> Array:
	var found := []
	for caption: String in _captions(station):
		if caption.begins_with("Review removal of citation #"): found.append(int(caption.trim_prefix("Review removal of citation #")))
	return found

# Open the report screen and return the parsed report, or an empty dictionary.
func _report(station: Node) -> Dictionary:
	if not _press(station,"Preview citation report") or station.title.text != "ABYSSAL · Review citation report": return {}
	var shown := _text(station)
	if shown == null or shown.editable: return {}
	var parsed: Variant = JSON.parse_string(shown.text)
	if parsed is Dictionary and parsed.get("claims") is Dictionary: return parsed
	return {}

# The report's three groups hold exactly these claims, in order, each in the given state.
func _grouped(report: Dictionary, confirmed: Array, inferred: Array, unknown: Array, state: String) -> bool:
	var expected := {"confirmed_in_source":confirmed,"inferred":inferred,"unknown":unknown}
	if report.claims.size() != 3: return false
	for group: String in expected:
		var rows: Variant = report.claims.get(group)
		if not rows is Array or rows.size() != expected[group].size(): return false
		for index in rows.size():
			if rows[index].claim != expected[group][index] or rows[index].status != state or rows[index].assessment != group: return false
	return true

func _picks(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is OptionButton: found.append(control)
	return found

func _spin(station: Node) -> SpinBox:
	for control: Node in station.features.get_children():
		if control is SpinBox: return control
	return null

func _captions(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not (control is CheckBox): found.append(control.text)
	return found

func _name(station: Node, world: String) -> String:
	return str(station.world_registry.world(world).get("name",""))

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
	for control: Node in station.features.get_children():
		if control is Label and control.text == copy: return true
	return false
