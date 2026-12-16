extends RefCounted

const Registry = preload("res://src/world_packages.gd")
var store: RefCounted

func _init(profile: RefCounted) -> void:
	store = Registry.new(profile)

func open(ui: Control) -> void:
	ui._clear_details()
	ui.title.text = "HYPERNET · Community Catalog"
	ui.info.text = "Register local, data-only manifests. This catalog cannot load scenes, execute code, or download anything."
	for row: Dictionary in store.installed():
		ui.features.add_child(ui._label("%s · version %d\n%s" % [row.title,row.version,row.description],17))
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
	ui.info.text = "This removes only the local catalog entry. A package required by another installed manifest cannot be removed."
	ui.features.add_child(ui._label(str(row.title) + " · " + str(row.id)))
	ui._btn("Remove this catalog entry",func() -> void:
		var result: Dictionary = store.remove(str(row.id))
		ui.status.text = result.get("error","Local catalog entry removed.")
		if result.get("ok",false): open(ui))
	ui._btn("Keep catalog entry",open.bind(ui))
