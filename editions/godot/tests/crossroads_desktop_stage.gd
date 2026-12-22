extends SceneTree
## One stage per engine process, all against the same disposable profile.
## Every stage loads the real desktop scene and presses its own buttons. Except in "refused",
## nothing here calls the notebook directly: universes, characters, drafts, approvals, exports and the branch all go
## through the Story Depot screens.

const Station = preload("res://Main.tscn")
const DEPOT_DOOR := "CROSSROADS story depot"
const DEPOT := "CROSSROADS · Story Depot"
const UNIVERSE := "CROSSROADS · Universe"
const WRITE := "CROSSROADS · Write draft"
const BRANCH := "CROSSROADS · Branch current canon"
const COAST := "Lantern Coast"
const DROWNED := "Lantern Coast, drowned"
const BELL := "The Tide Bell"
const FIRST := "The bell rings twice before a storm."
const SECOND := "The bell rings three times before a storm."
const LOOSE := "DRAFT_MARKER_63 a loose thought about the lighthouse."
const THIRD := "The bell rings under water, and only the drowned count."
const FOURTH := "The bell no longer rings."
const PENDING := "DRAFT_MARKER_71 the bell rings once for each lamp."
const STAIR := "The Drowned Stair"
const STEPS := "Forty steps go down from the quay. Nobody built them."
const LATER := "DRAFT_MARKER_90 the steps are fifty now."
const LAMP := "The Lamp Keeper"
const LIGHT := "The keeper stayed on the dry side."
const ALONE := "Only in the original · r1 · The Lamp Keeper"
const SECRET := "DRAFT_MARKER_88 what waits on the last step."
const COMPARE_DOOR := "Compare with the original…"
const COMPARE := "CROSSROADS · Compare Branch"
const REVIEW := "CROSSROADS · Review Return"
const APPROVE := "Approve and bring this entry home"
const HOME := "Entry brought home. The branch is unchanged."
const BOTH := "Both universes changed this entry since they last agreed. Nothing is merged: the branch's version takes the place of the original's, which stays as an older revision."
const VELA := "Known to Vela once approved"
const JUNE := "Known to June once approved"
const OREN := "Known to Oren once approved"
const NONE_RETAINED := "No previously shared revisions are retained."
const UNREADABLE := "The saved CROSSROADS notebook uses a format this build cannot read. Nothing from it is listed, and nothing will be saved over it."

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 2 or args[0] != "--crossroads-desktop-stage" or core.profile.read_only:
		printerr("Crossroads desktop stage needs one stage name and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		"prepare": ok = _board(station,"mall","eternal-transit")
		"transfer": ok = _board(station,"eternal-transit","crossroads")
		"start": ok = _start(station)
		"unapproved": ok = _unapproved(station)
		"approve": ok = _approve(station)
		"revise": ok = _revise(station)
		"supersede": ok = _supersede(station)
		"branch": ok = _branch(station)
		"reopened": ok = _reopened(station)
		"part": ok = _part(station)
		"compare": ok = _compare(station)
		"refused": ok = _refused(station)
		"return": ok = _return(station)
		"return_new": ok = _return_new(station)
		"original_moves": ok = _original_moves(station)
		"both": ok = _both(station)
		"settled": ok = _settled(station)
		"guarded": ok = _guarded(station)
	if ok: print("CROSSROADS_DESKTOP_OK:" + args[1])
	else: printerr("Crossroads desktop stage failed: ", args[1], " | ", station.title.text, " | ", station.status.text)
	quit(0 if ok else 1)

# Away from CROSSROADS the Story Depot is offered too. Board the next train.
func _board(station: Node, here: String, next: String) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	if you.world != here or not you.ride.is_empty(): return false
	station._world_panel()
	if not _button(station,DEPOT_DOOR) or not _press(station,"Board to " + _name(station,next)): return false
	return station.status.text == "Journey saved." and station.multiverse.visitor("you").ride.get("to") == next

# Reopened in CROSSROADS: an empty depot. Start a universe, add two fictional characters (one
# shares a name with a real crew member), and save one draft meant for one of them.
func _start(station: Node) -> bool:
	if not _depot(station) or _captions(station) != ["Create universe","Back to World Directory"]: return false
	var heading := _line(station)
	if heading == null: return false
	heading.text = "   "
	if not _press(station,"Create universe") or station.status.text != "Enter a universe title up to 80 UTF-8 bytes." or station.title.text != DEPOT: return false
	heading.text = COAST
	if not _press(station,"Create universe") or station.status.text != "Universe saved." or station.title.text != UNIVERSE: return false
	for person: String in ["June","Oren"]:
		if not _add(station,person) or station.status.text != "Character saved.": return false
	if not _add(station,"june") or station.status.text != "That character already exists in this universe.": return false
	if not _press(station,"Write draft") or station.title.text != WRITE: return false
	if not _fill(station,BELL,"") or not _press(station,"Save draft locally"): return false
	if station.status.text != "Enter a title (80 UTF-8 bytes) and an entry body (3,000 UTF-8 bytes)." or station.title.text != WRITE: return false
	if not _fill(station,BELL,FIRST) or not _check(station,JUNE,true) or not _press(station,"Save draft locally"): return false
	if station.status.text != "Draft saved; canon unchanged." or station.title.text != UNIVERSE: return false
	if _entries(station) != ["draft · r1 · " + BELL] or _button(station,"Branch current canon…"): return false
	# A draft is not canon: the character it is meant for knows nothing yet, and no export holds it.
	if not _press(station,"Knowledge: June") or not _entries(station).is_empty() or not _press(station,"Preview character canon export"): return false
	var known := _packet(station)
	if known.is_empty() or known.character.name != "June" or not known.canon.is_empty() or known.has("characters"): return false
	if (FIRST in _text(station).text) or not _press(station,"Back without copying") or station.title.text != UNIVERSE: return false
	if not _press(station,"All entries") or not _press(station,"Preview current canon export"): return false
	var whole := _packet(station)
	return not whole.is_empty() and whole.canon.is_empty() and whole.characters.size() == 2 and not (FIRST in _text(station).text)

# After a restart: read the draft, preview its approval and back out, open it for revision and
# back out. Nothing is saved.
func _unapproved(station: Node) -> bool:
	if not _open(station,COAST) or not _press(station,"draft · r1 · " + BELL): return false
	if station.title.text != "CROSSROADS · draft" or station.info.text != "Revision 1" or not _shows(station,BELL) or not _shows(station,FIRST): return false
	if not _press(station,"Preview canon approval") or station.title.text != "CROSSROADS · Confirm canon": return false
	if not _shows(station,"Revision 1 · " + BELL) or not _shows(station,FIRST) or not _shows(station,"Shared with June") or _shows(station,"Shared with Oren"): return false
	if not _press(station,"Back without approval") or station.title.text != UNIVERSE: return false
	if not _press(station,"draft · r1 · " + BELL) or not _press(station,"Revise draft") or station.title.text != WRITE: return false
	var heading := _line(station)
	var body := _text(station)
	if heading == null or body == null or heading.text != BELL or body.text != FIRST or _box(station,JUNE) != 1 or _box(station,OREN) != 0: return false
	body.text = SECOND
	if not _check(station,OREN,true) or not _press(station,"Back without saving") or station.title.text != UNIVERSE: return false
	return _entries(station) == ["draft · r1 · " + BELL]

# Approve the exact draft as canon. Only the character it was shared with comes to know it.
func _approve(station: Node) -> bool:
	if not _open(station,COAST) or not _press(station,"draft · r1 · " + BELL) or not _press(station,"Preview canon approval"): return false
	if not _press(station,"Approve exact revision as canon") or station.status.text != "Local canon saved." or station.title.text != UNIVERSE: return false
	if _entries(station) != ["canon · r1 · " + BELL] or not _button(station,"Branch current canon…"): return false
	if not _press(station,"Knowledge: June") or _entries(station) != ["canon · r1 · " + BELL]: return false
	if not _press(station,"canon · r1 · " + BELL) or station.title.text != "CROSSROADS · canon" or not _shows(station,FIRST): return false
	if _button(station,"Write replacement draft") or not _press(station,"Back to universe"): return false
	if not _press(station,"Review previously shared revisions") or not _shows(station,NONE_RETAINED) or not _press(station,"Back to character knowledge"): return false
	return _press(station,"Knowledge: Oren") and _entries(station).is_empty()

# After a restart: write a replacement draft for the other character. Canon and what each
# character knows stay as they were until it is approved.
func _revise(station: Node) -> bool:
	if not _open(station,COAST) or not _press(station,"canon · r1 · " + BELL) or not _press(station,"Write replacement draft"): return false
	var body := _text(station)
	if body == null or body.text != FIRST or _box(station,JUNE) != 1 or _box(station,OREN) != 0: return false
	body.text = SECOND
	if not _check(station,JUNE,false) or not _check(station,OREN,true) or not _press(station,"Save draft locally"): return false
	if station.status.text != "Draft saved; canon unchanged." or _entries(station) != ["canon · r1 · " + BELL,"draft · r2 · " + BELL]: return false
	if not _press(station,"Knowledge: June") or _entries(station) != ["canon · r1 · " + BELL]: return false
	if not _press(station,"Knowledge: Oren") or not _entries(station).is_empty(): return false
	if not _press(station,"All entries") or not _press(station,"Preview current canon export"): return false
	var whole := _packet(station)
	if whole.is_empty() or whole.canon.size() != 1 or whole.canon[0].body != FIRST or int(whole.canon[0].revision) != 1: return false
	return not (SECOND in _text(station).text)

# After a restart: approve the replacement. The first character keeps only a record of the
# older revision it was shown; the second knows the current one; each export holds its own share.
func _supersede(station: Node) -> bool:
	if not _open(station,COAST) or not _press(station,"draft · r2 · " + BELL) or not _press(station,"Preview canon approval"): return false
	if not _shows(station,"Revision 2 · " + BELL) or not _shows(station,SECOND) or not _shows(station,"Shared with Oren") or _shows(station,"Shared with June"): return false
	if not _press(station,"Approve exact revision as canon") or station.status.text != "Local canon saved.": return false
	if _entries(station) != ["canon · r2 · " + BELL] or not _press(station,"canon · r2 · " + BELL): return false
	if not _shows(station,"Prior approved revision 1 · %s\n%s" % [BELL,FIRST]) or not _press(station,"Back to universe"): return false
	if not _press(station,"Knowledge: June") or not _entries(station).is_empty() or not _press(station,"Review previously shared revisions"): return false
	if not _shows(station,"r1 · %s\n%s" % [BELL,FIRST]) or _shows(station,NONE_RETAINED) or not _press(station,"Back to character knowledge"): return false
	if not _press(station,"Preview character canon export"): return false
	var june := _packet(station)
	if june.is_empty() or june.character.name != "June" or not june.canon.is_empty(): return false
	if (FIRST in _text(station).text) or (SECOND in _text(station).text) or not _press(station,"Back without copying"): return false
	if not _press(station,"Knowledge: Oren") or _entries(station) != ["canon · r2 · " + BELL] or not _press(station,"Review previously shared revisions"): return false
	if not _shows(station,NONE_RETAINED) or not _press(station,"Back to character knowledge") or not _press(station,"Preview character canon export"): return false
	var oren := _packet(station)
	if oren.is_empty() or oren.character.name != "Oren" or oren.has("characters") or oren.canon.size() != 1: return false
	if oren.canon[0].body != SECOND or oren.canon[0].has("characters") or int(oren.version) != 2 or oren.universe.title != COAST: return false
	if (FIRST in _text(station).text) or not _press(station,"Back without copying"): return false
	if not _press(station,"All entries") or not _press(station,"Preview current canon export"): return false
	var whole := _packet(station)
	if whole.is_empty() or whole.has("character") or whole.characters.size() != 2 or whole.canon.size() != 1: return false
	var shared: Array = whole.canon[0].characters
	return shared.size() == 1 and int(shared[0]) == 2 and not (FIRST in _text(station).text)

# After a restart: leave one loose draft in the original, then branch its current canon. The
# reviewed branch holds the current revision and its audience only: no draft, no older revision.
func _branch(station: Node) -> bool:
	if not _open(station,COAST) or not _press(station,"Write draft") or not _fill(station,"Unfinished",LOOSE) or not _press(station,"Save draft locally"): return false
	if _entries(station) != ["canon · r2 · " + BELL,"draft · r1 · Unfinished"]: return false
	for refused: Array in [["","Enter a branch title up to 80 UTF-8 bytes."],["lantern coast","That universe title already exists."]]:
		if not _name_branch(station,refused[0]) or station.status.text != refused[1] or station.title.text != BRANCH: return false
		if not _press(station,"Back without branching") or station.title.text != UNIVERSE: return false
	if not _name_branch(station,DROWNED) or station.title.text != "CROSSROADS · Review canon branch": return false
	var plan := _text(station)
	var expected := "New universe: %s\n\nFictional cast: June, Oren\n\nr2 · %s\nFictional audience: Oren\n%s" % [DROWNED,BELL,SECOND]
	if plan == null or plan.editable or plan.text != expected: return false
	if not _press(station,"Back without branching") or station.title.text != UNIVERSE: return false
	if not _name_branch(station,DROWNED) or not _press(station,"Create this private branch"): return false
	if station.status.text != "Private canon branch created." or station.title.text != UNIVERSE or _entries(station) != ["canon · r2 · " + BELL]: return false
	if not _button(station,"Knowledge: June") or not _button(station,"Knowledge: Oren"): return false
	return _press(station,"Back to Story Depot") and _button(station,COAST) and _button(station,DROWNED)

# After a last restart both universes are as they were left, each with its own knowledge.
func _reopened(station: Node) -> bool:
	if not _open(station,DROWNED) or _entries(station) != ["canon · r2 · " + BELL]: return false
	if not _press(station,"Knowledge: June") or not _entries(station).is_empty() or not _press(station,"Review previously shared revisions"): return false
	if not _shows(station,NONE_RETAINED) or not _press(station,"Back to character knowledge"): return false
	if not _press(station,"Knowledge: Oren") or _entries(station) != ["canon · r2 · " + BELL]: return false
	if not _press(station,"Back to Story Depot") or not _press(station,COAST): return false
	if _entries(station) != ["canon · r2 · " + BELL,"draft · r1 · Unfinished"]: return false
	if not _press(station,"Knowledge: June") or not _press(station,"Review previously shared revisions") or not _shows(station,"r1 · %s\n%s" % [BELL,FIRST]): return false
	if not _press(station,"Back to character knowledge") or not _press(station,"Back to Story Depot") or not _press(station,"Back to World Directory"): return false
	return _button(station,DEPOT_DOOR)

# Change each universe on its own: canon, cast and a private draft in the branch, and a draft of
# the shared entry in the original.
func _part(station: Node) -> bool:
	if not _open(station,COAST) or _button(station,COMPARE_DOOR) or not _press(station,"canon · r2 · " + BELL) or not _press(station,"Write replacement draft"): return false
	if not _fill(station,BELL,PENDING) or not _check(station,JUNE,true) or not _check(station,OREN,false) or not _press(station,"Save draft locally"): return false
	if not _add(station,"Brine") or not _press(station,"Back to Story Depot") or not _press(station,DROWNED) or not _add(station,"Vela"): return false
	if not _publish(station,"canon · r2 · " + BELL,BELL,THIRD,[OREN,VELA],3) or not _publish(station,"",STAIR,STEPS,[VELA],1): return false
	if not _press(station,"canon · r1 · " + STAIR) or not _press(station,"Write replacement draft") or not _fill(station,STAIR,LATER): return false
	if not _check(station,JUNE,true) or not _check(station,OREN,true) or not _press(station,"Save draft locally"): return false
	return _press(station,"Write draft") and _fill(station,"Under the stair",SECRET) and _press(station,"Save draft locally")

# After a restart: the comparison and both reviews, then back out of each.
func _compare(station: Node) -> bool:
	if not _compared(station,["Lantern Coast, drowned, branched from Lantern Coast"],["changed here · r3 · " + BELL,"new here · r1 · " + STAIR]): return false
	if not _press(station,"changed here · r3 · " + BELL): return false
	var bell := ["Now in " + COAST,_version(2,BELL,"Oren",SECOND),"After you approve",_version(3,BELL,"Oren, Vela",THIRD),
		"Joins the original's fictional cast: Vela","The original's pending draft of this entry keeps its words and becomes r4 instead of r3."]
	if station.title.text != REVIEW or _labels(station) != bell or _captions(station) != [APPROVE,"Back without changing the original"]: return false
	if not _press(station,"Back without changing the original") or station.title.text != COMPARE or not _press(station,"new here · r1 · " + STAIR): return false
	if _labels(station) != ["Now in " + COAST,"This entry is not there yet.","After you approve",_version(1,STAIR,"Vela",STEPS),"Joins the original's fictional cast: Vela"]: return false
	return _press(station,"Back without changing the original") and _press(station,"Back to universe") and station.title.text == UNIVERSE

# The one place that reaches past the screens: it changes the notebook in memory, then stops the
# profile from saving, under a review that is already open.
func _refused(station: Node) -> bool:
	if not _open(station,DROWNED) or not _press(station,COMPARE_DOOR) or not _press(station,"changed here · r3 · " + BELL): return false
	var cast: Array = station.profile.state.crossroads.universes[0].characters
	cast.append({"id":4,"name":"Vela"})
	if not _press(station,APPROVE) or station.title.text != REVIEW or station.status.text != "The branch or the original changed. Review this entry again.": return false
	cast.pop_back()
	station.profile.read_only = true
	return _press(station,APPROVE) and station.title.text == REVIEW and station.status.text == "Could not save CROSSROADS changes."

func _return(station: Node) -> bool:
	if not _bring(station,"changed here · r3 · " + BELL): return false
	if _labels(station) != ["Lantern Coast, drowned, branched from Lantern Coast","The same in both · " + BELL]: return false
	if not _press(station,"Back to universe") or not _press(station,"Back to Story Depot") or not _press(station,COAST): return false
	if _entries(station) != ["canon · r3 · " + BELL,"draft · r4 · " + BELL,"draft · r1 · Unfinished"]: return false
	# Only the approved audience knows it, and the pending draft is still only a draft.
	if not _press(station,"Knowledge: Vela") or _entries(station) != ["canon · r3 · " + BELL] or not _press(station,"Knowledge: June"): return false
	return _entries(station).is_empty() and _press(station,"All entries") and _press(station,"draft · r4 · " + BELL) and _shows(station,PENDING)

func _return_new(station: Node) -> bool:
	if not _bring(station,"new here · r1 · " + STAIR): return false
	return _labels(station) == ["Lantern Coast, drowned, branched from Lantern Coast","The same in both · " + BELL,"The same in both · " + STAIR]

# The original approves its own draft. The branch then has nothing newer to bring home.
func _original_moves(station: Node) -> bool:
	if not _open(station,COAST) or not _press(station,"draft · r4 · " + BELL) or not _press(station,"Preview canon approval") or not _press(station,"Approve exact revision as canon"): return false
	if not _publish(station,"",LAMP,LIGHT,[],1): return false
	return _compared(station,["Lantern Coast, drowned, branched from Lantern Coast","Changed only in the original, now r4 there · r3 · " + BELL,"The same in both · " + STAIR,ALONE],[])

func _both(station: Node) -> bool:
	if not _open(station,DROWNED) or not _publish(station,"canon · r3 · " + BELL,BELL,FOURTH,[],4) or not _press(station,COMPARE_DOOR): return false
	if not _press(station,"changed in both · r4 · " + BELL): return false
	if _labels(station) != ["Now in " + COAST,_version(4,BELL,"June",PENDING),"After you approve",_version(5,BELL,"None",FOURTH),BOTH]: return false
	if not _press(station,APPROVE) or station.status.text != HOME or not _press(station,"Back to universe"): return false
	if not _press(station,"Back to Story Depot") or not _press(station,COAST) or not _press(station,"canon · r5 · " + BELL): return false
	return _shows(station,FOURTH) and _shows(station,"Prior approved revision 4 · %s\n%s" % [BELL,PENDING])

# After a last restart nothing is left to bring home.
func _settled(station: Node) -> bool:
	return _compared(station,["Lantern Coast, drowned, branched from Lantern Coast","The same in both · " + BELL,"The same in both · " + STAIR,ALONE],[])

# Open the branch's comparison: exactly these lines, and exactly these entries to bring home.
func _compared(station: Node, lines: Array, offers: Array) -> bool:
	if not _open(station,DROWNED) or not _press(station,COMPARE_DOOR) or station.title.text != COMPARE: return false
	return _labels(station) == lines and _captions(station) == offers + ["Back to universe"]

func _bring(station: Node, offer: String) -> bool:
	if not _open(station,DROWNED) or not _press(station,COMPARE_DOOR) or not _press(station,offer) or station.title.text != REVIEW: return false
	return _press(station,APPROVE) and station.status.text == HOME and station.title.text == COMPARE

# Write a new entry, or a replacement for one, share it with exactly these boxes, and approve it.
func _publish(station: Node, replaces: String, heading: String, body: String, boxes: Array, revision: int) -> bool:
	if replaces.is_empty():
		if not _press(station,"Write draft"): return false
	elif not _press(station,replaces) or not _press(station,"Write replacement draft"): return false
	if not _fill(station,heading,body): return false
	for box: String in [JUNE,OREN,VELA]:
		if not _check(station,box,box in boxes): return false
	if not _press(station,"Save draft locally") or not _press(station,"draft · r%d · %s" % [revision,heading]): return false
	return _press(station,"Preview canon approval") and _press(station,"Approve exact revision as canon") and station.title.text == UNIVERSE

func _version(revision: int, heading: String, audience: String, body: String) -> String:
	return "r%d · %s\nFictional audience: %s\n%s" % [revision,heading,audience,body]

func _labels(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is Label: found.append(control.text)
	return found

# A saved notebook this build cannot read: report what the depot shows and whether a new
# universe can be saved over it. The caller compares the saved bytes.
func _guarded(station: Node) -> bool:
	if not _depot(station): return false
	var listed: bool = _captions(station) != ["Create universe","Back to World Directory"]
	var notice := _shows(station,UNREADABLE)
	var heading := _line(station)
	if heading == null: return false
	heading.text = "Second coast"
	station.status.text = ""
	var pressed := _press(station,"Create universe")
	var refused: bool = pressed and station.title.text == DEPOT and station.status.text == "Could not read the CROSSROADS notebook; no changes made."
	print("CROSSROADS_DESKTOP_SEEN:" + JSON.stringify({"listed":listed,"notice":notice,"refused":refused}))
	return not listed and refused

func _depot(station: Node) -> bool:
	var you: Dictionary = station.multiverse.visitor("you")
	if you.world != "crossroads" or not you.ride.is_empty(): return false
	station._world_panel()
	return _press(station,DEPOT_DOOR) and station.title.text == DEPOT

func _open(station: Node, universe: String) -> bool:
	return _depot(station) and _press(station,universe) and station.title.text == UNIVERSE

func _add(station: Node, person: String) -> bool:
	var field := _line(station)
	if field == null: return false
	field.text = person
	station.status.text = ""
	return _press(station,"Add fictional character")

func _fill(station: Node, heading: String, body: String) -> bool:
	var field := _line(station)
	var page := _text(station)
	if station.title.text != WRITE or field == null or page == null: return false
	field.text = heading
	page.text = body
	station.status.text = ""
	return true

func _name_branch(station: Node, heading: String) -> bool:
	station.status.text = ""
	if not _press(station,"Branch current canon…") or station.title.text != BRANCH: return false
	var field := _line(station)
	if field == null: return false
	field.text = heading
	return _press(station,"Preview canon branch")

# The reviewed export, parsed, or an empty dictionary when the export screen is not showing one.
func _packet(station: Node) -> Dictionary:
	var shown := _text(station)
	if station.title.text != "CROSSROADS · Review Canon Export" or shown == null or shown.editable: return {}
	var parsed: Variant = JSON.parse_string(shown.text)
	if parsed is Dictionary: return parsed
	return {}

# 1 when the box is ticked, 0 when it is not, -1 when there is no such box.
func _box(station: Node, caption: String) -> int:
	for control: Node in station.features.get_children():
		if control is CheckBox and control.text == caption: return 1 if control.button_pressed else 0
	return -1

func _check(station: Node, caption: String, on: bool) -> bool:
	for control: Node in station.features.get_children():
		if control is CheckBox and control.text == caption:
			control.button_pressed = on
			return true
	return false

# Captions of the plain buttons on the screen, in order.
func _captions(station: Node) -> Array:
	var found := []
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not (control is CheckBox): found.append(control.text)
	return found

# Captions of the entry buttons on the screen, in order.
func _entries(station: Node) -> Array:
	var found := []
	for caption: String in _captions(station):
		if caption.begins_with("canon · r") or caption.begins_with("draft · r"): found.append(caption)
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
