extends SceneTree
## One stage per engine process, all against the same disposable profile.
## Every stage loads the real desktop scene, opens the Community Catalog from the World Directory
## and uses its own paste fields and buttons.

const Station = preload("res://Main.tscn")
const CATALOG := "HYPERNET · Community Catalog"
const LANTERN := "community-lantern"
const ANNEX := "community-lantern-annex"
const SAVED := "Manifest saved to the local catalog."
const UNSUPPORTED := "Unsupported data-only manifest."
const NEEDS := "Requires installed compatible packages and no dependency cycle."
const BAD_GRID := "Invalid or unreachable layout for this installed package version."
const INVALID := "Installed package registry is invalid."
const UNRESOLVED := "Installed package dependency graph is invalid."
const UNREADABLE := "This build cannot read the tile room saved for Lantern Arcade, so it is not offered. Approving a new layout replaces it."
const REPLACES := "This replaces the existing tile layout."
const NOTICE := "The saved community catalog uses a format this build cannot read. Nothing from it is listed or loaded, and nothing will be saved over it."

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 2 or args[0] != "--community-catalog-stage" or core.profile.read_only:
		printerr("Community catalog stage needs one stage name and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	match args[1]:
		"install": ok = _install(station)
		"rejected": ok = _rejected(station)
		"depend": ok = _depend(station)
		"update": ok = _update(station)
		"enter": ok = _enter(station)
		"malformed": ok = _malformed(station,INVALID)
		"unresolved": ok = _malformed(station,UNRESOLVED)
		"unreadable": ok = _unreadable(station)
		"replace": ok = _replace(station)
		"stray": ok = _stray(station)
		"remove": ok = _remove(station)
	if ok: print("COMMUNITY_CATALOG_OK:" + args[1])
	else: printerr("Community catalog stage failed: ", args[1], " | ", station.title.text, " | ", station.status.text)
	quit(0 if ok else 1)

func _lantern(version: int) -> Dictionary:
	return {"schema":1,"id":LANTERN,"title":"Lantern Arcade","version":version,
		"description":"A quiet row of cabinets." if version == 1 else "A quiet row of cabinets, with a new back wall.",
		"accent":"#88CCEE","dependencies":{}}

func _annex(needs: int) -> Dictionary:
	return {"schema":1,"id":ANNEX,"title":"Lantern Annex","version":1,
		"description":"A back room behind the cabinets.","accent":"#cc88ee","dependencies":{LANTERN:needs}}

func _grid(version: int, rows: Array = ["#####","#S.E#","#####"]) -> String:
	return JSON.stringify({"id":LANTERN,"version":version,"rows":rows})

# A fresh profile: install one data-only manifest and approve one tile layout for it.
func _install(station: Node) -> bool:
	if not _open(station) or not _listed(station).is_empty() or _shows(station,NOTICE): return false
	if not _submit(station,JSON.stringify(_lantern(1)),"install") or station.status.text != SAVED: return false
	if _listed(station) != ["Lantern Arcade · version 1\nA quiet row of cabinets."] or _button(station,"Enter Lantern Arcade"): return false
	if not _layout(station,_grid(1)) or station.status.text != "Local layout saved.": return false
	return station.title.text == CATALOG and _button(station,"Enter Lantern Arcade")

# After a restart the entry and its room are still there. Every manifest, bundle and layout that
# is not plain supported data is refused on the catalog screen, before any review screen.
func _rejected(station: Node) -> bool:
	if not _open(station) or _listed(station).size() != 1 or not _button(station,"Enter Lantern Arcade"): return false
	var scripted := _lantern(2)
	scripted["script"] = "res://addons/run.gd"
	var link := _lantern(2)
	link["title"] = "Lantern https://example.invalid"
	var builtin := _lantern(1)
	builtin["id"] = "mall"
	var cased := _lantern(1)
	cased["id"] = "community-Lantern"
	var schema := _lantern(2)
	schema["schema"] = 2
	var accent := _lantern(2)
	accent["accent"] = "red"
	var ghost := _annex(1)
	ghost["dependencies"] = {"community-ghost":1}
	var refusals := [
		[JSON.stringify(scripted), UNSUPPORTED],
		[JSON.stringify(link), UNSUPPORTED],
		[JSON.stringify(builtin), UNSUPPORTED],
		[JSON.stringify(cased), UNSUPPORTED],
		[JSON.stringify(schema), UNSUPPORTED],
		[JSON.stringify(accent), UNSUPPORTED],
		[JSON.stringify(_lantern(1)), "Update needs a higher version."],
		[JSON.stringify(_annex(2)), NEEDS],
		[JSON.stringify(ghost), NEEDS],
		["not a manifest", "Manifest must be a valid JSON object."],
		[JSON.stringify(_lantern(2)) + " ".repeat(4100), "Manifest is over 4 KiB."],
	]
	for refusal: Array in refusals:
		station.status.text = ""
		var paste := _text(station)
		if paste == null: return false
		paste.text = refusal[0]
		if not _press(station,"Validate and preview manifest") or station.title.text != CATALOG or station.status.text != refusal[1]:
			printerr("Not refused as expected: ", refusal[0].left(120), " | ", station.status.text)
			return false
	# A bundle with anything besides one manifest and one layout.
	if not _press(station,"Install or update a manifest + tile bundle"): return false
	var bundle := _text(station)
	if bundle == null: return false
	bundle.text = JSON.stringify({"schema":1,"manifest":_lantern(2),"layout":{"id":LANTERN,"version":2,"rows":["#####","#S.E#","#####"]},"script":"res://run.gd"})
	if not _press(station,"Validate and preview bundle") or station.status.text != "Bundle must contain schema 1, manifest, and layout only.": return false
	if not _press(station,"Back to Community Catalog"): return false
	# Layouts: another version, a file path in a row, and an exit that cannot be reached.
	for grid: String in [_grid(2), _grid(1,["#####","#S/E#","#####"]), _grid(1,["#####","#S#E#","#####"])]:
		station.status.text = ""
		if not _press(station,"Review tile layout: " + LANTERN): return false
		var field := _text(station)
		if field == null: return false
		field.text = grid
		if not _press(station,"Preview this grid") or station.status.text != BAD_GRID: return false
		if not _press(station,"Back to Community Catalog"): return false
	return _listed(station).size() == 1 and _button(station,"Enter Lantern Arcade")

# A second package that requires the first installs, and the first can then not be removed.
func _depend(station: Node) -> bool:
	if not _open(station) or not _submit(station,JSON.stringify(_annex(1)),"install") or station.status.text != SAVED: return false
	if _listed(station).size() != 2 or _button(station,"Enter Lantern Annex"): return false
	if not _press(station,"Review removal: " + LANTERN) or not _press(station,"Remove this catalog entry"): return false
	return station.status.text == "Remove packages that depend on this package first."

# A higher version updates the entry. The layout approved for the old version goes with it and
# cannot be saved again; a layout for the new version can.
func _update(station: Node) -> bool:
	if not _open(station) or not _button(station,"Enter Lantern Arcade"): return false
	if not _submit(station,JSON.stringify(_lantern(2)),"update") or station.status.text != SAVED: return false
	if _button(station,"Enter Lantern Arcade") or "Lantern Arcade · version 2\nA quiet row of cabinets, with a new back wall." not in _listed(station): return false
	if _layout(station,_grid(1)) or station.status.text != BAD_GRID: return false
	if not _press(station,"Back to Community Catalog"): return false
	if not _layout(station,_grid(2,["######","#S..E#","######"])) or station.status.text != "Local layout saved.": return false
	return _button(station,"Enter Lantern Arcade") and not _button(station,"Enter Lantern Annex")

# Only the package with an approved layout has a room. Walking it saves nothing.
func _enter(station: Node) -> bool:
	if not _open(station) or _button(station,"Enter Lantern Annex") or not _press(station,"Enter Lantern Arcade"): return false
	if station.title.text != "HYPERNET · Lantern Arcade" or not _shows(station,"Tile 2, 2 · Exit 5, 2"): return false
	for expected: String in ["Tile 3, 2 · Exit 5, 2","Tile 4, 2 · Exit 5, 2","Tile 5, 2 · Exit 5, 2 · Exit reached"]:
		if not _press(station,"Move East") or not _shows(station,expected): return false
	return not _press(station,"Move East") and _press(station,"Back to Community Catalog") and station.title.text == CATALOG

# Opened on a saved catalog this build cannot validate. Report what the screen shows, then try to
# install a manifest and a bundle whatever it shows.
func _malformed(station: Node, refusal: String) -> bool:
	if not _open(station): return false
	var seen := {"notice": _shows(station,NOTICE), "listed": _listed(station).size(),
		"room": _button(station,"Enter Lantern Arcade")}
	var harbor := {"schema":1,"id":"community-harbor","title":"Harbor Steps","version":1,
		"description":"Stone steps down to still water.","accent":"#448899","dependencies":{}}
	var paste := _text(station)
	if paste != null: paste.text = JSON.stringify(harbor)
	seen["manifest"] = _press(station,"Validate and preview manifest") and station.title.text == CATALOG
	seen["manifest_status"] = station.status.text
	station.status.text = ""
	seen["bundle"] = _press(station,"Install or update a manifest + tile bundle")
	var bundle := _text(station)
	if bundle != null:
		bundle.text = JSON.stringify({"schema":1,"manifest":harbor,"layout":{"id":"community-harbor","version":1,"rows":["#####","#S.E#","#####"]}})
	seen["bundle"] = seen.bundle and _press(station,"Validate and preview bundle") and station.title.text == "HYPERNET · Bundle Import"
	seen["bundle_status"] = station.status.text
	print("COMMUNITY_CATALOG_SEEN:" + JSON.stringify(seen))
	return (seen.notice and seen.listed == 0 and not seen.room and seen.manifest and seen.manifest_status == refusal
		and seen.bundle and seen.bundle_status == refusal)

# The catalog is as saved, but the first package's room was rewritten into something this build
# cannot read. Report what the catalog shows for it; nothing is pressed.
func _unreadable(station: Node) -> bool:
	if not _open(station): return false
	var seen := {"notice": _shows(station,UNREADABLE) and _unread(station) == 1, "catalog": _shows(station,NOTICE), "listed": _listed(station).size(),
		"room": _button(station,"Enter Lantern Arcade"), "export": _button(station,"Preview bundle export: " + LANTERN),
		"review": _button(station,"Review tile layout: " + LANTERN)}
	print("COMMUNITY_CATALOG_SEEN:" + JSON.stringify(seen))
	return seen.notice and not seen.catalog and seen.listed == 2 and not seen.room and not seen.export and seen.review

# The same unreadable room, replaced. A first layout for the other package does not say that it
# replaces anything. A layout for this package says so before the approval, then the room is
# offered and the notice is gone. A second layout for it says so again.
func _replace(station: Node) -> bool:
	if not _open(station) or not _shows(station,UNREADABLE) or _unread(station) != 1: return false
	var first := JSON.stringify({"id":ANNEX,"version":1,"rows":["#####","#S.E#","#####"]})
	if not _previewed(station,ANNEX,first) or _shows(station,REPLACES) or not _press(station,"Back without saving"): return false
	if station.title.text != CATALOG or not _shows(station,UNREADABLE) or _button(station,"Enter Lantern Annex"): return false
	for rows: Array in [["######","#S..E#","######"],["#####","#S.E#","#####"]]:
		station.status.text = ""
		if not _previewed(station,LANTERN,_grid(2,rows)) or not _shows(station,REPLACES): return false
		if not _press(station,"Approve and save layout") or station.status.text != "Local layout saved.": return false
		if station.title.text != CATALOG or _unread(station) != 0: return false
		if not _button(station,"Enter Lantern Arcade") or not _button(station,"Preview bundle export: " + LANTERN): return false
	return true

# A room is saved under an ID that no listed package has. Nothing on the catalog names it, and
# the listed package's own room is still offered.
func _stray(station: Node) -> bool:
	if not _open(station) or _unread(station) != 0 or _shows(station,NOTICE) or _listed(station).size() != 2: return false
	for control: Node in station.features.get_children():
		if (control is Button or control is Label) and "community-stray" in control.text: return false
	return _button(station,"Enter Lantern Arcade") and not _button(station,"Enter Lantern Annex")

# How many packages the catalog says have a saved room this build cannot read.
func _unread(station: Node) -> int:
	var count := 0
	for control: Node in station.features.get_children():
		if control is Label and control.text.begins_with("This build cannot read the tile room saved for "): count += 1
	return count

# Paste a tile layout for a package and stop on the screen that asks for the approval.
func _previewed(station: Node, id: String, raw: String) -> bool:
	if not _press(station,"Review tile layout: " + id): return false
	var field := _text(station)
	if field == null: return false
	field.text = raw
	return _press(station,"Preview this grid") and _button(station,"Approve and save layout")

# With the saved catalog put back: remove the dependent package, then the first one and its room.
func _remove(station: Node) -> bool:
	if not _open(station) or _shows(station,NOTICE) or _listed(station).size() != 2 or not _button(station,"Enter Lantern Arcade"): return false
	for id: String in [ANNEX, LANTERN]:
		if not _press(station,"Review removal: " + id) or not _press(station,"Remove this catalog entry"): return false
		if station.status.text != "Local catalog entry removed." or station.title.text != CATALOG: return false
	return _listed(station).is_empty() and not _button(station,"Enter Lantern Arcade")

func _open(station: Node) -> bool:
	station._world_panel()
	return _press(station,"Community world manifests") and station.title.text == CATALOG

# Paste a manifest, validate it and approve the reviewed change.
func _submit(station: Node, raw: String, action: String) -> bool:
	var paste := _text(station)
	if paste == null: return false
	paste.text = raw
	if not _press(station,"Validate and preview manifest") or station.title.text != "HYPERNET · Review " + action: return false
	return _press(station,"Approve local " + action)

# Paste a tile layout for the first package, preview it and approve it.
func _layout(station: Node, raw: String) -> bool:
	if not _press(station,"Review tile layout: " + LANTERN): return false
	var field := _text(station)
	if field == null: return false
	field.text = raw
	return _press(station,"Preview this grid") and _press(station,"Approve and save layout")

# The catalog's entry headings, in the order shown.
func _listed(station: Node) -> Array:
	var captions := []
	for control: Node in station.features.get_children():
		if control is Label and " · version " in control.text: captions.append(control.text)
	return captions

func _text(station: Node) -> TextEdit:
	for control: Node in station.features.get_children():
		if control is TextEdit: return control
	return null

func _press(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not control.disabled and control.text == caption:
			control.pressed.emit()
			return true
	return false

func _button(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and control.text == caption: return true
	return false

func _shows(station: Node, copy: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Label and control.text == copy: return true
	return false
