extends RefCounted

const Registry = preload("res://src/world_packages.gd")
const Layout = preload("res://src/community_layout.gd")
const Bundle = preload("res://src/world_bundle.gd")
const ScopedText = preload("res://src/scoped_text.gd")
const KEY := "T table, B bench, L lamp, P plant, K bookcase, C crates, W still water, R rug"
var bundles: RefCounted
var layouts: RefCounted
var store: RefCounted
## The line that says where the walker is, and the four buttons, while a room is open.
var here: Label
var ways := {}
## The button for the door someone stands on, where it leads, and the notices beside them.
var gate: Button
var beyond: Label
var said: Array[Label] = []
var quiet: Label

func _init(profile: RefCounted) -> void:
	store = Registry.new(profile)
	layouts = Layout.new(profile)
	bundles = Bundle.new(profile)

func open(ui: Control) -> void:
	ui._clear_details()
	ui.title.text = "HYPERNET · Community Catalog"
	ui.get_window().title = str(ProjectSettings.get_setting("application/config/name")) + " — " + ui.title.text
	ui.info.text = "Register local manifests and explore approved tile maps. This catalog cannot run scripts or download anything."
	if not store.problem().is_empty():
		ui.features.add_child(ui._label("The saved community catalog uses a format this build cannot read. Nothing from it is listed or loaded, and nothing will be saved over it."))
	for row: Dictionary in store.installed():
		ui.features.add_child(ui._quote("%s · version %d\n%s" % [row.title,row.version,row.description],17))
		var room: Dictionary = layouts.load_room(str(row.id))
		if room.is_empty() and layouts.saved(str(row.id)):
			ui.features.add_child(ui._label("This build cannot read the tile room saved for %s, so it is not offered. Approving a new layout replaces it." % row.title))
		ui._btn("Review tile layout: " + str(row.id),_edit_room.bind(ui,row))
		if not room.is_empty():
			# Two packages may have the same title, so the button knows its room by the ID.
			ui._btn("Enter " + str(row.title),_show_room.bind(ui,room)).set_meta("enters",str(row.id))
			ui._btn("Preview bundle export: " + str(row.id),_bundle_export.bind(ui,str(row.id)))
		ui._btn("Review removal: " + str(row.id),_remove.bind(ui,row))
	var paste := TextEdit.new()
	paste.custom_minimum_size.y = 135
	paste.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	paste.placeholder_text = "Paste a schema 1 community manifest (up to 4 KiB)."
	ui.features.add_child(paste)
	ui._btn("Validate and preview manifest",func() -> void:
		var raw := paste.text
		var reviewed: Dictionary = store.preview(raw)
		if reviewed.get("ok",false): _preview(ui,raw,reviewed)
		else: ui.status.text = reviewed.get("error","Unable to validate this manifest."))
	ui._btn("Install or update a manifest + tile bundle",_bundle_input.bind(ui))
	ui._btn("Back to World Directory",ui._world_panel)

func _bundle_export(ui: Control, id: String) -> void:
	var payload: String = bundles.export_room(id)
	if payload.is_empty():
		ui.status.text = "No current valid tile layout to export."
		return
	ui._clear_details()
	ui.title.text = "HYPERNET · Review Bundle Export"
	ui.info.text = "Copy this one manifest and tile grid as JSON. It lists required package versions but does not include those packages, other rooms, profile data or code."
	var review := TextEdit.new()
	review.editable = false
	review.accessibility_name = "Reviewed community room bundle JSON"
	review.custom_minimum_size.y = 195
	review.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	review.text = payload
	ui.features.add_child(review)
	review.grab_focus()
	ui._btn("Copy this reviewed bundle",func() -> void:
		var checked: String = bundles.reviewed_export(id,payload)
		if checked.is_empty():
			ui.status.text = "The room or manifest changed. Preview again."
			return
		if DisplayServer.get_name() == "headless": return
		DisplayServer.clipboard_set(checked)
		ui.status.text = "Reviewed bundle copied. Nothing was published.")
	ui._btn("Back without copying",open.bind(ui))

func _bundle_input(ui: Control) -> void:
	ui._clear_details()
	ui.title.text = "HYPERNET · Bundle Import"
	ui.info.text = "Paste a data-only bundle with one manifest and one matching tile map. Nothing is installed before approval."
	var paste := TextEdit.new()
	paste.custom_minimum_size.y = 160
	paste.accessibility_name = "Community bundle JSON"
	paste.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	paste.placeholder_text = "Paste a schema 1 bundle up to 6 KiB."
	ui.features.add_child(paste)
	paste.grab_focus()
	ui._btn("Validate and preview bundle",func() -> void:
		var raw := paste.text
		var checked: Dictionary = bundles.preview(raw)
		if checked.has("error"):
			ui.status.text = checked.error
			return
		_bundle_review(ui,raw,checked))
	ui._btn("Fill in an example bundle",func() -> void:
		paste.text = Bundle.EXAMPLE
		ui.status.text = "Example filled in. Nothing is installed; validate it to review it.")
	ui._btn("Fill in the room next door",func() -> void:
		paste.text = Bundle.NEXT_DOOR
		ui.status.text = "The room behind the example's door filled in. Nothing is installed; validate it to review it.")
	ui._btn("Choose a bundle file",_bundle_pick.bind(ui))
	ui._btn("Back to Community Catalog",open.bind(ui))

func _bundle_pick(ui: Control) -> void:
	var chooser := FileDialog.new()
	chooser.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	chooser.access = FileDialog.ACCESS_FILESYSTEM
	chooser.filters = PackedStringArray(["*.json ; Community bundle, up to 6 KiB"])
	chooser.use_native_dialog = true
	ui.add_child(chooser)
	chooser.file_selected.connect(func(path: String) -> void:
		chooser.queue_free()
		_bundle_file(ui,path))
	chooser.canceled.connect(chooser.queue_free)
	chooser.popup_centered_ratio(.68)

# Choosing a file reads nothing. It is read once, at this press, and the text read then is the
# text that is reviewed and, on approval, installed.
func _bundle_file(ui: Control, path: String) -> void:
	ui._clear_details()
	ui.title.text = "HYPERNET · Bundle File"
	ui.info.text = "No file has been read. Continue to read only this selected .json file, up to 6 KiB. Nothing is installed before approval."
	ui.features.add_child(ui._label(path))
	ui._btn("Read this bundle file",func() -> void:
		var source := ScopedText.read_selected_bundle(path)
		if source.has("error"):
			ui.status.text = source.error
			return
		var checked: Dictionary = bundles.preview(source.text)
		if checked.has("error"):
			ui.status.text = checked.error
			return
		_bundle_review(ui,source.text,checked))
	ui._btn("Back without reading",_bundle_input.bind(ui))

func _bundle_review(ui: Control, raw: String, checked: Dictionary) -> void:
	ui._clear_details()
	ui.title.text = "HYPERNET · Review Bundle"
	ui.info.text = "Approval saves the manifest and tile map together. No scripts, files or downloads are enabled."
	var row: Dictionary = checked.manifest
	_named(ui,row)
	ui.features.add_child(ui._label("Minimum dependencies: " + JSON.stringify(row.dependencies)))
	if checked.replaces_layout: ui.features.add_child(ui._label("This replaces the existing tile layout."))
	ui.features.add_child(ui._label("\n".join(checked.rows)))
	_contents(ui,checked)
	ui._btn("Approve bundle " + str(checked.action),func() -> void:
		var result: Dictionary = bundles.apply(raw,checked.proof)
		ui.status.text = result.get("error","Bundle saved to the local catalog.")
		if result.get("ok",false): open(ui))
	ui._btn("Cancel without saving",open.bind(ui))

func _preview(ui: Control, raw: String, reviewed: Dictionary) -> void:
	ui._clear_details()
	ui.title.text = "HYPERNET · Review " + str(reviewed.action)
	ui.info.text = "Review the exact local catalog change. No tools, external files, code, downloads, or network are authorized."
	var row: Dictionary = reviewed.manifest
	_named(ui,row)
	ui.features.add_child(ui._label("Minimum dependencies: " + JSON.stringify(row.dependencies)))
	if reviewed.replaces_layout:
		ui.features.add_child(ui._label("This removes the tile layout saved for the installed version. The new version needs its own."))
		if layouts.load_room(row.id).is_empty():
			ui.features.add_child(ui._label("The saved tile layout cannot be read by this build; it will still be removed."))
	ui._btn("Approve local " + str(reviewed.action),func() -> void:
		var result: Dictionary = store.apply(raw,str(reviewed.fingerprint))
		ui.status.text = result.get("error","Manifest saved to the local catalog.")
		if result.get("ok",false): open(ui))
	ui._btn("Back without saving",open.bind(ui))

func _remove(ui: Control, row: Dictionary) -> void:
	# Use the current record, not the one the catalog button was bound to.
	var id := str(row.id)
	var reviewed: Dictionary = store.preview_removal(id)
	ui._clear_details()
	ui.title.text = "HYPERNET · Remove manifest"
	ui.info.text = "Review the exact local catalog entry and attached tile layout to remove. No other file, account, tool or permissions are affected."
	if not reviewed.ok:
		ui.status.text = reviewed.error
		if reviewed.has("dependents"):
			ui.features.add_child(ui._label("Required by: " + ", ".join(PackedStringArray(reviewed.dependents))))
		ui._btn("Keep catalog entry",open.bind(ui))
		return
	_named(ui,reviewed.manifest)
	var room: Dictionary = layouts.load_room(id)
	if reviewed.has_layout:
		if room.is_empty():
			ui.features.add_child(ui._label("The saved tile layout cannot be read by this build. Removal discards that saved layout too."))
		else:
			ui.features.add_child(ui._label("Tile layout to be removed:\n" + "\n".join(room.rows)))
			_contents(ui,room)
			ui.features.add_child(ui._label("To keep a copy of this room, go back and preview its bundle export before removing it."))
	else:
		ui.features.add_child(ui._label("No tile layout is saved for this package."))
	# Doors are not dependencies; removing this room shuts incoming doors, without
	# modifying their source layouts. List only reviewed, supported local data.
	var incoming: Array[String] = []
	for item: Dictionary in store.installed():
		if item.id == id: continue
		var other: Dictionary = layouts.load_room(str(item.id))
		if other.is_empty(): continue
		for mark: String in other.doors:
			if other.doors[mark] == id:
				incoming.append("%s door %s" % [item.id,mark])
	if not incoming.is_empty():
		incoming.sort()
		var message := "These door links will remain shut: " if room.is_empty() else "These doors will be shut, not deleted: "
		ui.features.add_child(ui._label(message + ", ".join(PackedStringArray(incoming))))
	ui._btn("Remove this catalog entry",func() -> void:
		var result: Dictionary = store.remove(id,str(reviewed.proof))
		ui.status.text = result.get("error","Local catalog entry removed.")
		if result.get("ok",false): open(ui))
	ui._btn("Keep catalog entry",open.bind(ui))


func _edit_room(ui: Control, row: Dictionary) -> void:
	ui._clear_details()
	ui.title.text = "HYPERNET · Review a tile layout"
	ui.info.text = "Paste a rectangular JSON tile map for this package. Use # wall, . floor, S start, E exit. With \"schema\":2 also " + KEY + ". \"schema\":3 adds doors 1 to 4 and notices a to f, with \"doors\" and \"notices\" beside the rows. No scripts or asset paths."
	var text := TextEdit.new()
	text.accessibility_name = "Tile layout as JSON"
	text.custom_minimum_size.y = 120
	text.placeholder_text = JSON.stringify({"id":row.id,"version":row.version,"rows":["#####","#S.E#","#####"]})
	ui.features.add_child(text)
	ui._btn("Preview this grid",func() -> void:
		var raw := text.text
		var preview: Dictionary = layouts.preview(row.id,raw)
		if preview.has("error"):
			ui.status.text = preview.error
			return
		ui._clear_details()
		ui.features.add_child(ui._label("Save this exact grid for " + str(row.title)))
		if layouts.saved(str(row.id)): ui.features.add_child(ui._label("This replaces the existing tile layout."))
		ui.features.add_child(ui._label("\n".join(preview.rows)))
		_contents(ui,preview)
		ui._btn("Approve and save layout",func() -> void:
			var result: Dictionary = layouts.save(row.id,raw,preview.proof)
			ui.status.text = result.get("error","Local layout saved.")
			if result.get("ok",false): open(ui))
		ui._btn("Back without saving",open.bind(ui)))
	ui._btn("Back to Community Catalog",open.bind(ui))

## What a map holds, for whoever has to approve it: its pieces, where its doors lead and every word.
func _contents(ui: Control, room: Dictionary) -> void:
	ui.features.add_child(ui._label(Layout.furniture(room.rows)))
	for line: String in Layout.words(room,_title): _read(ui,line,line.begins_with("Notice "))

## What a manifest says. Its title and description are the sender's words, so they are barred like a notice.
func _named(ui: Control, row: Dictionary) -> void:
	ui.features.add_child(ui._label("Package %s, version %d. Color: %s\nTitle and description, as its author wrote them:" % [row.id,row.version,row.accent]))
	ui.features.add_child(ui._quote("%s\n%s" % [row.title,row.description]))

## A text that takes the keyboard, so that Tab brings all of it into view however long the panel is.
## A notice has a bar down its side, which no text of the application has, for all of its length.
func _read(ui: Control, words: String, notice: bool) -> Label:
	var label: Label = ui._quote(words) if notice else ui._label(words)
	label.focus_mode = Control.FOCUS_ALL
	if notice:
		var bar: StyleBoxFlat = label.get_theme_stylebox("normal")
		# A label with the keyboard shows only its frame, so the frame has the bar too.
		var frame: StyleBoxFlat = bar.duplicate()
		frame.border_color = Color.WHITE
		frame.set_border_width_all(2)
		frame.border_width_left = 6
		label.add_theme_stylebox_override("focus",frame)
	ui.features.add_child(label)
	return label

## The title of an installed room that can be entered, or nothing.
func _title(id: String) -> String:
	var room: Dictionary = layouts.load_room(id)
	return "" if room.is_empty() else str(room.manifest.title)

## Through a door into the room behind it, which is read again from the catalog.
func through(ui: Control, id: String) -> void:
	var room: Dictionary = layouts.load_room(id)
	if room.is_empty():
		ui.status.text = "There is no room behind this door."
		return
	_show_room(ui,room,str(ui.room_view.room.manifest.id))

## from is the room someone comes from through a door. They arrive at the door that leads back, if
## there is one, and otherwise at the start.
func _show_room(ui: Control, room: Dictionary, from := "") -> void:
	var titles := {}
	for mark: String in room.doors:
		if not _title(room.doors[mark]).is_empty(): titles[room.doors[mark]] = _title(room.doors[mark])
	ui._clear_details()
	ui.title.text = "HYPERNET · " + str(room.manifest.title)
	ui.info.text = "Local community tile room. It does not change travel, crew permissions, or tasks."
	here = ui._label("")
	ui.features.add_child(here)
	ways = {}
	for direction: Dictionary in [{"name":"North","step":Vector2i.UP},{"name":"East","step":Vector2i.RIGHT},
		{"name":"South","step":Vector2i.DOWN},{"name":"West","step":Vector2i.LEFT}]:
		ways[direction.step] = ui._btn("Move " + str(direction.name),func() -> void:
			ui.room_view.move(Layout.step(room.rows,ui.room_view.focus,direction.step)))
	gate = ui._btn("Go through the door",ui.room_view.go) if not room.doors.is_empty() else null
	if gate != null:
		beyond = ui._label("")
		ui.features.add_child(beyond)
	ui._btn("Back to Community Catalog",ui._room_left)
	said = []
	if not room.notices.is_empty():
		quiet = ui._label("No notice beside you.")
		ui.features.add_child(quiet)
		for i in 4: said.append(_read(ui,"",true))
	ui.features.add_child(ui._label(Layout.furniture(room.rows)))
	ui.features.add_child(ui._label(ui.CommunityRoom.HELP,13))
	ui.enter_room(room,Layout.arrival(room,from),titles)
	walked(ui)

## Say where the walker is and which of the four buttons lead on.
func walked(ui: Control) -> void:
	if not is_instance_valid(here) or not ui.room_view.visible: return
	var room: Dictionary = ui.room_view.room
	var position: Vector2i = ui.room_view.tile
	here.text = "Tile %d, %d · Exit %d, %d%s" % [position.x + 1,position.y + 1,
		room.exit.x + 1,room.exit.y + 1," · Exit reached" if position == room.exit else ""]
	for way: Vector2i in ways: ways[way].disabled = not Layout.passable(room.rows,ui.room_view.focus + way)
	# Where a door leads stands in a line of its own, which wraps. The button keeps its width.
	if is_instance_valid(gate):
		var mark := Layout.door(room,position)
		gate.disabled = mark.is_empty() or not ui.room_view.leads(mark)
		beyond.text = "No door here." if mark.is_empty() else "%s to %s." % ["A door" if ui.room_view.leads(mark) else "A shut door",ui.room_view._behind(mark)]
	var words := Layout.read(room,position)
	for i: int in said.size():
		said[i].visible = i < words.size()
		said[i].text = "A notice says: “%s”" % words[i] if i < words.size() else ""
	if not said.is_empty(): quiet.visible = words.is_empty()
