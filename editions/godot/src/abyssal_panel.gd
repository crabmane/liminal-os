extends RefCounted

const Store = preload("res://src/abyssal.gd")
var store: RefCounted
var profile: RefCounted

func _init(source: RefCounted) -> void:
	profile = source
	store = Store.new(profile)

func open(ui: Control) -> void:
	ui._clear_details()
	ui.title.text = "ABYSSAL · Evidence Archive"
	ui.info.text = "Pin an Archive note revision to a claim you write. A current revision is not proof the claim is true."
	var notes: Array = profile.state.notes.keys()
	notes.sort()
	if not notes.is_empty():
		var pick := OptionButton.new()
		for note: String in notes: pick.add_item(note)
		ui.features.add_child(pick)
		var claim := TextEdit.new()
		claim.custom_minimum_size.y = 104
		claim.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
		claim.placeholder_text = "Write the claim, including any uncertainty."
		ui.features.add_child(claim)
		ui._btn("Preview citation",func() -> void:
			var result: Dictionary = store.preview(str(notes[pick.selected]),claim.text)
			if result.get("ok",false): _approve(ui,result)
			else: ui.status.text = result.get("error","Unable to preview citation."))
	else:
		ui.features.add_child(ui._label("Create a source note in the shared Archive first."))
	var rows: Array = store.citations()
	if not rows.is_empty():
		ui._btn("Copy citation report as JSON",func() -> void:
			if DisplayServer.get_name() != "headless":
				DisplayServer.clipboard_set(JSON.stringify({"version":1,"verification":"Claims are user-authored. Status checks source revision only.","citations":store.citations()},"  "))
				ui.status.text = "Citation report copied. It includes note titles and claims, not source bodies.")
	for row: Dictionary in rows:
		ui.features.add_child(ui._label("[%s] %s\nSource: %s · %s UTC" % [row.status,row.claim,row.note,row.utc]))
		ui._btn("Review removal of citation #%d" % int(row.id),_remove.bind(ui,row))
	ui._btn("Open shared Archive",ui._archive)
	ui._btn("Back to World Directory",ui._world_panel)

func _approve(ui: Control, preview: Dictionary) -> void:
	ui._clear_details()
	ui.title.text = "ABYSSAL · Confirm citation"
	ui.info.text = "Only this source revision and your exact claim are linked. The source body is not copied."
	ui.features.add_child(ui._label("Claim: " + str(preview.claim)))
	ui.features.add_child(ui._label("Archive note: " + str(preview.note)))
	ui._btn("Save citation locally",func() -> void:
		var result: Dictionary = store.save_citation(preview.note,preview.claim,preview.fingerprint)
		ui.status.text = result.get("error","Local citation saved; claim unverified.")
		if result.get("ok",false): open(ui))
	ui._btn("Back without saving",open.bind(ui))

func _remove(ui: Control, row: Dictionary) -> void:
	ui._clear_details()
	ui.title.text = "ABYSSAL · Remove citation"
	ui.info.text = "The original Archive note is not changed."
	ui.features.add_child(ui._label(str(row.claim)))
	ui._btn("Remove citation #%d" % int(row.id),func() -> void:
		var result: Dictionary = store.remove_citation(int(row.id))
		ui.status.text = result.get("error","Citation removed; Archive note unchanged.")
		if result.get("ok",false): open(ui))
	ui._btn("Keep citation",open.bind(ui))
