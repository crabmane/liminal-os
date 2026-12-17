extends RefCounted

const Registry = preload("res://src/world_packages.gd")
const Layout = preload("res://src/community_layout.gd")
var layouts: RefCounted
var store: RefCounted

func _init(profile: RefCounted) -> void:
	store = Registry.new(profile)
	layouts = Layout.new(profile)

func open(ui: Control) -> void:
	ui._clear_details()
	ui.title.text = "HYPERNET · Community Catalog"
	ui.info.text = "Register local manifests and explore approved tile maps. This catalog cannot run scripts or download anything."
	for row: Dictionary in store.installed():
		ui.features.add_child(ui._label("%s · version %d\n%s" % [row.title,row.version,row.description],17))
		ui._btn("Review tile layout: " + str(row.id),_edit_room.bind(ui,row))
		var room: Dictionary = layouts.load_room(str(row.id))
		if not room.is_empty(): ui._btn("Enter " + str(row.title),_show_room.bind(ui,room,room.start))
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
	ui._btn("Back to World Directory",ui._world_panel)

func _preview(ui: Control, raw: String, reviewed: Dictionary) -> void:
	ui._clear_details()
	ui.title.text = "HYPERNET · Review " + str(reviewed.action)
	ui.info.text = "Review the exact local catalog change. No tools, external files, code, downloads, or network are authorized."
	var row: Dictionary = reviewed.manifest
	ui.features.add_child(ui._label("%s · %s · v%d\n%s\nColor: %s" % [row.title,row.id,row.version,row.description,row.accent]))
	ui.features.add_child(ui._label("Minimum dependencies: " + JSON.stringify(row.dependencies)))
	ui._btn("Approve local " + str(reviewed.action),func() -> void:
		var result: Dictionary = store.apply(raw,str(reviewed.fingerprint))
		ui.status.text = result.get("error","Manifest saved to the local catalog.")
		if result.get("ok",false): open(ui))
	ui._btn("Back without saving",open.bind(ui))

func _remove(ui: Control, row: Dictionary) -> void:
	ui._clear_details()
	ui.title.text = "HYPERNET · Remove manifest"
	ui.info.text = "This removes the local catalog entry and its attached tile layout. A package required by another installed manifest cannot be removed."
	ui.features.add_child(ui._label(str(row.title) + " · " + str(row.id)))
	ui._btn("Remove this catalog entry",func() -> void:
		var result: Dictionary = store.remove(str(row.id))
		ui.status.text = result.get("error","Local catalog entry removed.")
		if result.get("ok",false): open(ui))
	ui._btn("Keep catalog entry",open.bind(ui))


func _edit_room(ui: Control, row: Dictionary) -> void:
	ui._clear_details()
	ui.title.text = "HYPERNET · Review a tile layout"
	ui.info.text = "Paste a rectangular JSON tile map for this package. Use # wall, . floor, S start, E exit. No scripts or asset paths."
	var text := TextEdit.new()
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
		ui.features.add_child(ui._label("\n".join(preview.rows)))
		ui._btn("Approve and save layout",func() -> void:
			var result: Dictionary = layouts.save(row.id,raw,preview.proof)
			ui.status.text = result.get("error","Local layout saved.")
			if result.get("ok",false): open(ui))
		ui._btn("Back without saving",open.bind(ui)))
	ui._btn("Back to Community Catalog",open.bind(ui))

func _show_room(ui: Control, room: Dictionary, position: Vector2i) -> void:
	ui._clear_details()
	ui.title.text = "HYPERNET · " + str(room.manifest.title)
	ui.info.text = "Local community tile room. It does not change travel, crew permissions, or tasks."
	var grid := GridContainer.new()
	grid.columns = room.wide
	ui.features.add_child(grid)
	var accent := Color.html(room.manifest.accent)
	for y: int in room.rows.size():
		for x: int in room.wide:
			var cell := ColorRect.new()
			cell.custom_minimum_size = Vector2(18,18)
			var point := Vector2i(x,y)
			var kind: String = room.rows[y][x]
			cell.color = Color.WHITE if point == position else (accent if kind == "E" else (
				Color("#1a1f2b") if kind == "#" else accent.darkened(.7)))
			grid.add_child(cell)
	ui.features.add_child(ui._label("Tile %d, %d · Exit %d, %d%s" % [position.x + 1,position.y + 1,
		room.exit.x + 1,room.exit.y + 1," · Exit reached" if position == room.exit else ""]))
	for direction: Dictionary in [{"name":"North","step":Vector2i.UP},{"name":"East","step":Vector2i.RIGHT},
		{"name":"South","step":Vector2i.DOWN},{"name":"West","step":Vector2i.LEFT}]:
		var next := Layout.step(room.rows,position,direction.step)
		ui._btn("Move " + str(direction.name),_show_room.bind(ui,room,next)).disabled = next == position
	ui._btn("Back to Community Catalog",open.bind(ui))
