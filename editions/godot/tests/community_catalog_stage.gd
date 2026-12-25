extends SceneTree
## One stage per engine process, all against the same disposable profile.
## Every stage loads the real desktop scene, opens the Community Catalog from the World Directory
## and uses its own paste fields and buttons.

const Station = preload("res://Main.tscn")
const Bundle = preload("res://src/world_bundle.gd")
const Layout = preload("res://src/community_layout.gd")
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
		"enter": ok = await _enter(station)
		"furnished": ok = await _furnished(station)
		"doors": ok = await _doors(station)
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
	if not _press(station,"Review removal: " + LANTERN): return false
	return (not _button(station,"Remove this catalog entry") and _shows(station,"Required by: " + ANNEX)
		and station.status.text == "Remove packages that depend on this package first.")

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
	return (not _press(station,"Move East") and station.room_view.visible and not station.map.visible
		and _press(station,"Back to Community Catalog") and station.title.text == CATALOG
		and not station.room_view.visible and station.map.visible)

# The example bundle is filled in, reviewed and installed; its room is walked by keys and by the
# buttons, stands in front of whatever was shown and gives it back, and is gone with its panel.
func _furnished(station: Node) -> bool:
	station.room_view.reduce_motion = true
	if not _open(station) or not _press(station,"Install or update a manifest + tile bundle") or not _press(station,"Fill in an example bundle"): return false
	if not _press(station,"Validate and preview bundle") or station.title.text != "HYPERNET · Review Bundle": return false
	const FURNITURE := "Furniture: 1 table, 3 benches, 2 lamps, 3 plants, 2 bookcases, 2 stacks of crates, 6 tiles of still water, 4 tiles of rug."
	if not _shows(station,FURNITURE) or not _press(station,"Approve bundle install") or station.status.text != "Bundle saved to the local catalog.": return false
	# From the mall floor, by keys: the first is stopped by a plant, the last leaves by the exit.
	station.floor_button.pressed.emit()
	if not station.floor_view.visible or not _press(station,"Enter Rain Glass Pavilion"): return false
	var room: Control = station.room_view
	if not room.visible or station.floor_view.visible or not room.has_focus() or not _shows(station,"Tile 2, 3 · Exit 12, 8") or not _shows(station,FURNITURE): return false
	await _keys([KEY_UP])
	if room.tile != Vector2i(1,2): return false
	await _keys([KEY_RIGHT,KEY_RIGHT,KEY_DOWN])
	if room.tile != Vector2i(3,2) or _press(station,"Move South") or not _press(station,"Move East") or room.tile != Vector2i(4,2): return false
	room.grab_focus()
	await _keys([KEY_RIGHT,KEY_DOWN,KEY_DOWN,KEY_DOWN,KEY_RIGHT,KEY_RIGHT,KEY_UP,KEY_RIGHT,KEY_RIGHT,KEY_RIGHT,KEY_DOWN,KEY_DOWN,KEY_DOWN,KEY_ENTER])
	if room.tile != Vector2i(10,7) or not room.visible: return false
	await _keys([KEY_RIGHT])
	if not _shows(station,"Tile 12, 8 · Exit 12, 8 · Exit reached"): return false
	await _keys([KEY_ENTER])
	if room.visible or not station.floor_view.visible or station.title.text != CATALOG or station.floor_button.text != "Colony map": return false
	if root.gui_get_focus_owner() == null or root.gui_get_focus_owner().text != "Enter Rain Glass Pavilion": return false
	# Escape, the button above and any other panel leave it too, each time to what was there before.
	for way: String in ["escape","button","directory","district"]:
		if not _press(station,"Enter Rain Glass Pavilion") or room.tile != Vector2i(1,2) or not room.visible: return false
		match way:
			"escape": await _keys([KEY_ESCAPE])
			"button": station.floor_button.pressed.emit()
			"directory": station._world_panel()
			"district": station._select("nexus")
		if room.visible or not station.floor_view.visible or not _open(station): return false
	# Real clicks, with the walk drawn step by step: a far tile is reached, and a click on the walker
	# stops it where it is, with the buttons for that place. Escape leaves from a button as well.
	room.reduce_motion = false
	if not _press(station,"Enter Rain Glass Pavilion"): return false
	await process_frame
	await _click(room,Vector2i(7,5))
	if room.tile == Vector2i(7,5) or not await _until(func() -> bool: return room.tile == Vector2i(7,5)): return false
	await _click(room,Vector2i(1,2))
	if not await _until(func() -> bool: return room.tile == Vector2i(5,2)): return false
	await _click(room,Vector2i(5,2))
	await create_timer(.3).timeout
	if room.tile != Vector2i(5,2) or room.focus != room.tile: return false
	var ways := {"Move North":Vector2i.UP,"Move East":Vector2i.RIGHT,"Move South":Vector2i.DOWN,"Move West":Vector2i.LEFT}
	for control: Node in station.features.get_children():
		if control is Button and ways.has(control.text):
			if control.disabled == room.open(room.tile + ways[control.text]): return false
			if not control.disabled: control.grab_focus()
	if room.has_focus(): return false
	await _keys([KEY_ESCAPE])
	if room.visible or station.title.text != CATALOG: return false
	room.reduce_motion = true
	# A second package of the same title: leaving its room leads back to its own button.
	var twin := Bundle.EXAMPLE.replace("community-rain-glass","community-a-second")
	var bundles: RefCounted = station.world_packages_panel.bundles
	if not bundles.apply(twin,bundles.preview(twin).get("proof","")).get("ok",false) or not _open(station): return false
	for id: String in ["community-a-second","community-rain-glass"]:
		for control: Node in station.features.get_children():
			if control.get_meta("enters","") == id:
				control.pressed.emit()
				break
		if not room.visible or room.room.manifest.id != id: return false
		await _keys([KEY_ESCAPE])
		if root.gui_get_focus_owner() == null or root.gui_get_focus_owner().get_meta("enters","") != id: return false
	if not station.world_packages_panel.store.remove("community-a-second",str(station.world_packages_panel.store.preview_removal("community-a-second").get("proof",""))).get("ok",false) or not _open(station): return false
	# From the Service Concourse: any other panel gives it back, a district puts the map in its place.
	station._concourse()
	if not _open(station) or not _press(station,"Enter Rain Glass Pavilion") or station.concourse_view.visible: return false
	await _keys([KEY_ESCAPE])
	if not station.concourse_view.visible or not _press(station,"Enter Rain Glass Pavilion"): return false
	station._select("nexus")
	if room.visible or station.concourse_view.visible or not station.map.visible or station.floor_button.text != "Local floor" or not _open(station): return false
	# On a train the room is still there to walk, and the world is back behind it when it is left.
	if not station.multiverse.board("you","eternal-transit",Time.get_unix_time_from_system(),Time.get_ticks_msec()).get("ok",false): return false
	station._tick_world()
	if not station.world_window.visible or not _press(station,"Enter Rain Glass Pavilion"): return false
	station._tick_world()
	if not room.visible or station.world_window.visible: return false
	await _keys([KEY_ESCAPE])
	return not room.visible and station.world_window.visible and not station.map.visible and not station.floor_view.visible and station.floor_button.disabled

# The room behind the example's door is not there at first: the door is shut and says so. It is
# installed, and the door leads there and back, by the button and by Enter; what a notice says is
# read from beside it. Without its package the door is shut again.
func _doors(station: Node) -> bool:
	const GO := "Go through the door"
	const SHUT := "A shut door to community-night-kiosk, which has no room here."
	const NOTICE := "A notice says: “%s”"
	var room: Control = station.room_view
	room.reduce_motion = true
	if not _open(station) or not _press(station,"Enter Rain Glass Pavilion") or not _shows(station,"No notice beside you."): return false
	await _keys([KEY_RIGHT,KEY_RIGHT,KEY_UP,KEY_ENTER])
	if room.tile != Vector2i(3,1) or not _shows(station,SHUT) or not _find(station,GO).disabled: return false
	await _keys([KEY_ESCAPE])
	if not _press(station,"Install or update a manifest + tile bundle") or not _press(station,"Fill in the room next door") or not _press(station,"Validate and preview bundle"): return false
	if not _shows(station,"Door 1 leads to Rain Glass Pavilion (community-rain-glass).") or not _shows(station,"Notice a says: “Back in five minutes. This sign is older than the shop.”") or not _press(station,"Approve bundle install"): return false
	if not station.world_window.visible or not _press(station,"Enter Rain Glass Pavilion") or not _shows(station,"No door here.") or not _find(station,GO).disabled: return false
	await _keys([KEY_RIGHT,KEY_RIGHT,KEY_UP])
	if not _shows(station,"A door to Night Kiosk.") or not _press(station,GO) or station.title.text != "HYPERNET · Night Kiosk" or room.tile != Vector2i(1,1) or not room.has_focus() or not _shows(station,"Tile 2, 2 · Exit 9, 6"): return false
	await _keys([KEY_ENTER])
	if station.title.text != "HYPERNET · Rain Glass Pavilion" or room.tile != Vector2i(3,1) or not room.visible: return false
	await _keys([KEY_ENTER,KEY_DOWN,KEY_DOWN])
	if station.title.text != "HYPERNET · Night Kiosk" or room.tile != Vector2i(1,2): return false
	for q: Vector2i in Layout.path(room.room.rows,room.tile,Vector2i(5,4)): room.move(q)
	if room.tile != Vector2i(5,4) or not _shows(station,NOTICE % "Back in five minutes. This sign is older than the shop."): return false
	# Leaving the second room gives back the train that was there before the first, with its own button ready.
	await _keys([KEY_ESCAPE])
	if room.visible or not station.world_window.visible or root.gui_get_focus_owner().text != "Enter Night Kiosk": return false
	if not _press(station,"Review removal: community-night-kiosk") or not _shows(station,"These doors will be shut, not deleted: community-rain-glass door 1"): return false
	if not _press(station,"Remove this catalog entry") or not _open(station) or not _press(station,"Enter Rain Glass Pavilion"): return false
	await _keys([KEY_RIGHT,KEY_RIGHT,KEY_UP,KEY_ENTER])
	if not room.visible or station.title.text != "HYPERNET · Rain Glass Pavilion" or not _shows(station,SHUT) or not _find(station,GO).disabled: return false
	return await _much_to_read(station)

# The most a map can say, at the largest reading size: Tab alone brings every notice into view, in
# the review before its approval and in the room, and the longest name behind a door widens nothing.
func _much_to_read(station: Node) -> bool:
	var before: int = station.profile.state.reading_size
	station.profile.state.reading_size = 150
	var far := "community-" + "x".repeat(38)
	var bundle: Dictionary = JSON.parse_string(Bundle.NEXT_DOOR)
	bundle.manifest.id = "community-full"
	bundle.layout.merge({"id":"community-full","rows":["#######","#S.1..#","#.a.b.#","#.....#","#c.d.e#","#f...E#","#######"],"doors":{"1":far},"notices":{}},true)
	for mark: String in Layout.NOTICES: bundle.layout.notices[mark] = (mark + " word").repeat(1) + " of many, before the last train leaves".repeat(4)
	station.world_packages_panel._bundle_input(station)
	for control: Node in station.features.get_children():
		if control is TextEdit: control.text = JSON.stringify(bundle)
	if not _press(station,"Validate and preview bundle"): return false
	if await _seen(station,"Notice ","Approve bundle install") != 6 or not _press(station,"Approve bundle install") or not _press(station,"Enter Night Kiosk"): return false
	var room: Control = station.room_view
	await process_frame
	await process_frame
	var wide := room.size.x
	for q: Vector2i in [Vector2i(2,1),Vector2i(3,1)]: room.move(q)
	await process_frame
	await process_frame
	if not _shows(station,"A shut door to %s, which has no room here." % far) or room.size.x != wide: return false
	for q: Vector2i in [Vector2i(3,2)]: room.move(q)
	if await _seen(station,"A notice says: ","") != 2: return false
	station.profile.state.reading_size = before
	# The other way to approve a map, for a package that is there already, tells as much.
	if not _open(station) or not _press(station,"Review tile layout: community-full"): return false
	for control: Node in station.features.get_children():
		if control is TextEdit: control.text = JSON.stringify(bundle.layout)
	if not _press(station,"Preview this grid") or not _shows(station,"Door 1 leads to %s, which has no room here." % far): return false
	for mark: String in Layout.NOTICES:
		if not _shows(station,"Notice %s says: “%s”" % [mark,bundle.layout.notices[mark]]): return false
	# Only a notice has a bar down its side.
	for control: Node in station.features.get_children():
		if control is Label and control.has_theme_stylebox_override("normal") != control.text.begins_with("Notice "): return false
		if control is Label and control.text.begins_with("Notice "):
			for style: String in ["normal","focus"]:
				if control.get_theme_stylebox(style).border_width_left < 3: return false
	return station.world_packages_panel.store.remove("community-full",str(station.world_packages_panel.store.preview_removal("community-full").get("proof",""))).get("ok",false)

# How many of the labels that begin so are wholly in view at some moment while Tab goes through the
# panel, up to the button named last.
func _seen(station: Node, start: String, last: String) -> int:
	var found := {}
	var scroll: ScrollContainer = station.features.get_parent()
	while not scroll is ScrollContainer: scroll = scroll.get_parent()
	for i in 24:
		await process_frame
		await process_frame
		var view := scroll.get_global_rect().grow(1)
		for control: Node in station.features.get_children():
			if control is Label and control.visible and control.text.begins_with(start) and view.encloses(control.get_global_rect()): found[control.text] = true
		var focus := root.gui_get_focus_owner()
		if focus is Button and focus.text == last: break
		await _keys([KEY_TAB])
	return found.size()


func _find(station: Node, caption: String) -> Button:
	for control: Node in station.features.get_children():
		if control is Button and control.text == caption: return control
	return null

func _until(done: Callable) -> bool:
	for i in 200:
		if done.call(): return true
		await create_timer(.02).timeout
	return false

func _click(room: Control, q: Vector2i) -> void:
	for down: bool in [true,false]:
		var click := InputEventMouseButton.new()
		click.button_index = MOUSE_BUTTON_LEFT
		click.pressed = down
		click.position = room.get_global_transform_with_canvas() * (room.origin + Vector2((q.x - q.y) * room.sx,(q.x + q.y) * room.sx * .5))
		click.global_position = click.position
		root.push_input(click,true)
	await process_frame

func _keys(codes: Array) -> void:
	for code: Key in codes:
		for down: bool in [true,false]:
			var press := InputEventKey.new()
			press.keycode = code
			press.pressed = down
			root.push_input(press)
		await process_frame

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
	if not _press(station,"Review removal: " + ANNEX) or not _shows(station,"No tile layout is saved for this package."): return false
	if not _press(station,"Remove this catalog entry") or station.title.text != CATALOG: return false
	# Review a real attached grid, then a concurrent approved edit replaces it before
	# the removal button is pressed. The old review must not delete the new grid.
	if not _press(station,"Review removal: " + LANTERN) or not _shows(station,"Tile layout to be removed:\n######\n#S..E#\n######"): return false
	var next := _grid(2)
	var layouts: RefCounted = station.world_packages_panel.layouts
	var prepared: Dictionary = layouts.preview(LANTERN,next)
	if not layouts.save(LANTERN,next,prepared.get("proof","")).get("ok",false): return false
	var before := JSON.stringify(station.profile.state)
	if not _press(station,"Remove this catalog entry") or station.status.text != "Catalog or tile layouts changed. Review removal again.": return false
	if JSON.stringify(station.profile.state) != before: return false
	if not _press(station,"Keep catalog entry") or not _press(station,"Review removal: " + LANTERN): return false
	if not _shows(station,"Tile layout to be removed:\n#####\n#S.E#\n#####"): return false
	if not _press(station,"Remove this catalog entry") or station.status.text != "Local catalog entry removed." or station.title.text != CATALOG: return false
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
		if control is Label and control.visible and control.text == copy: return true
	return false
