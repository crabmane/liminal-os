extends RefCounted

const Store = preload("res://src/crossroads.gd")
var store: RefCounted

func _init(profile: RefCounted) -> void:
	store = Store.new(profile)

func open(ui: Control) -> void:
	ui._clear_details()
	ui.title.text = "CROSSROADS · Story Depot"
	ui.info.text = "Creative worlds are private and separate from real agent permissions and memory."
	if store.unreadable(): ui.features.add_child(ui._label(Store.UNREADABLE))
	for row: Dictionary in store.universes():
		ui._btn(str(row.title),_universe.bind(ui,int(row.id)))
	var title := LineEdit.new()
	title.placeholder_text = "New fictional universe"
	title.max_length = 80
	ui.features.add_child(title)
	ui._btn("Create universe",func() -> void:
		var result: Dictionary = store.create_universe(title.text)
		ui.status.text = result.get("error","Universe saved.")
		if result.get("ok",false): _universe(ui,int(result.id)))
	ui._btn("Back to World Directory",ui._world_panel)

func _universe(ui: Control, universe: int, character: int = 0) -> void:
	ui._clear_details()
	ui.title.text = "CROSSROADS · Universe"
	ui.info.text = "Drafts are private. Approved canon reaches only the selected fictional characters."
	ui._btn("All entries",_universe.bind(ui,universe,0))
	for person: Dictionary in store.characters(universe):
		ui._btn("Knowledge: " + str(person.name),_universe.bind(ui,universe,int(person.id)))
	if character != 0:
		ui.features.add_child(ui._label("Only current approved canon shared with this character is shown here. Older shared revisions are listed separately."))
		ui._btn("Preview character canon export",_export.bind(ui,universe,character))
		ui._btn("Review previously shared revisions",_character_history.bind(ui,universe,character))
	var entries: Array = store.entries(universe,character)
	for row: Dictionary in entries:
		ui._btn("%s · r%d · %s" % [row.status,row.revision,row.title],_entry.bind(ui,universe,row,character))
	if character == 0:
		var person_name := LineEdit.new()
		person_name.placeholder_text = "New fictional character"
		person_name.max_length = 80
		ui.features.add_child(person_name)
		ui._btn("Add fictional character",func() -> void:
			var result: Dictionary = store.create_character(universe,person_name.text)
			ui.status.text = result.get("error","Character saved.")
			if result.get("ok",false): _universe(ui,universe))
		ui._btn("Write draft",_edit.bind(ui,universe,{}))
		if not entries.is_empty(): ui._btn("Preview current canon export",_export.bind(ui,universe,0))
		if entries.any(func(row: Dictionary) -> bool: return row.status == "canon"):
			ui._btn("Branch current canon…",_branch_name.bind(ui,universe))
	ui._btn("Back to Story Depot",open.bind(ui))

func _branch_name(ui: Control, source: int) -> void:
	ui._clear_details()
	ui.title.text = "CROSSROADS · Branch current canon"
	ui.info.text = "Start a separate universe. Only the current approved canon and its fictional audiences are copied."
	var name := LineEdit.new()
	name.max_length = Store.MAX_NAME
	name.placeholder_text = "Name the alternate timeline"
	ui.features.add_child(name)
	name.grab_focus()
	ui._btn("Preview canon branch",func() -> void:
		var plan: Dictionary = store.preview_branch(source,name.text)
		if not plan.ok: ui.status.text = plan.error
		else: _branch_review(ui,source,plan))
	ui._btn("Back without branching",_universe.bind(ui,source,0))

func _branch_review(ui: Control, source: int, plan: Dictionary) -> void:
	ui._clear_details()
	ui.title.text = "CROSSROADS · Review canon branch"
	ui.info.text = "The original universe will not change. No pending drafts, older revisions, real agent data or permissions will be copied."
	var world: Dictionary = plan.world
	var names := {}
	var cast := PackedStringArray()
	for person: Dictionary in world.characters:
		names[person.id] = person.name
		cast.append(person.name)
	var rows := PackedStringArray(["New universe: " + str(world.title),"Fictional cast: " + ", ".join(cast)])
	for entry: Dictionary in world.entries:
		var revision: Dictionary = entry.canon[0]
		var known_to := PackedStringArray()
		for id: int in revision.characters: known_to.append(names[id])
		rows.append("r%d · %s\nFictional audience: %s\n%s" % [revision.revision,revision.title,
			"None" if known_to.is_empty() else ", ".join(known_to),revision.body])
	var content := TextEdit.new()
	content.editable = false
	content.custom_minimum_size.y = 210
	content.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	content.text = "\n\n".join(rows)
	ui.features.add_child(content)
	ui._btn("Create this private branch",func() -> void:
		var result: Dictionary = store.create_branch(source,world.title,plan.fingerprint)
		ui.status.text = result.get("error","Private canon branch created.")
		if result.ok: _universe(ui,int(result.id)))
	ui._btn("Back without branching",_universe.bind(ui,source,0))

func _character_history(ui: Control, universe: int, character: int) -> void:
	ui._clear_details()
	ui.title.text = "CROSSROADS · Previously Shared Revisions"
	ui.info.text = "These superseded revisions were shared with this character. They are not current canon. Only the latest retained revisions are available."
	var rows: Array = store.knowledge_history(universe,character)
	if rows.is_empty(): ui.features.add_child(ui._label("No previously shared revisions are retained."))
	for row: Dictionary in rows:
		ui.features.add_child(ui._label("r%d · %s\n%s" % [row.revision,row.title,row.body]))
	ui._btn("Back to character knowledge",_universe.bind(ui,universe,character))

func _export(ui: Control, universe: int, character: int) -> void:
	var scope: Dictionary = store.export_canon(universe,character)
	if scope.is_empty():
		ui.status.text = "Could not prepare a canon export."
		return
	ui._clear_details()
	ui.title.text = "CROSSROADS · Review Canon Export"
	ui.info.text = "This exact JSON includes current approved canon only. It does not include drafts, superseded revisions or real agent data."
	var payload := JSON.stringify(scope,"  ")
	var preview := TextEdit.new()
	preview.editable = false
	preview.custom_minimum_size.y = 192
	preview.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	preview.text = payload
	ui.features.add_child(preview)
	ui._btn("Copy reviewed canon as JSON",func() -> void:
		if DisplayServer.get_name() == "headless": return
		if JSON.stringify(store.export_canon(universe,character),"  ") != payload:
			ui.status.text = "Canon changed. Preview the export again."
			return
		DisplayServer.clipboard_set(payload)
		ui.status.text = "Reviewed canon copied to your clipboard.")
	ui._btn("Back without copying",_universe.bind(ui,universe,character))

func _entry(ui: Control, universe: int, row: Dictionary, character: int) -> void:
	ui._clear_details()
	ui.title.text = "CROSSROADS · " + str(row.status)
	ui.info.text = "Revision %d" % row.revision
	ui.features.add_child(ui._label(str(row.title),18))
	ui.features.add_child(ui._label(str(row.body)))
	if character == 0:
		ui._btn("Revise draft" if row.status == "draft" else "Write replacement draft",_edit.bind(ui,universe,row))
		if row.status == "draft":
			ui._btn("Preview canon approval",_approval.bind(ui,universe,row))
		if row.status == "canon":
			for old: Dictionary in store.history(universe,int(row.id)):
				if int(old.revision) == int(row.revision): continue
				ui.features.add_child(ui._label("Prior approved revision %d · %s\n%s" % [old.revision,old.title,old.body]))
	ui._btn("Back to universe",_universe.bind(ui,universe,character))

func _edit(ui: Control, universe: int, row: Dictionary) -> void:
	ui._clear_details()
	ui.title.text = "CROSSROADS · Write draft"
	ui.info.text = "Saving a draft does not change canon or character knowledge."
	var title := LineEdit.new()
	title.max_length = 80
	title.placeholder_text = "Entry title"
	title.text = row.get("title","")
	ui.features.add_child(title)
	var body := TextEdit.new()
	body.custom_minimum_size.y = 140
	body.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	body.text = row.get("body","")
	ui.features.add_child(body)
	var checks := {}
	for person: Dictionary in store.characters(universe):
		var id := int(person.id)
		var check := CheckBox.new()
		check.text = "Known to " + str(person.name) + " once approved"
		check.button_pressed = id in row.get("characters",[])
		ui.features.add_child(check)
		checks[id] = check
	ui._btn("Save draft locally",func() -> void:
		var shared := []
		for id: int in checks:
			if checks[id].button_pressed: shared.append(id)
		var result: Dictionary = store.save_draft(universe,title.text,body.text,shared,int(row.get("id",0)))
		ui.status.text = result.get("error","Draft saved; canon unchanged.")
		if result.get("ok",false): _universe(ui,universe))
	ui._btn("Back without saving",_universe.bind(ui,universe,0))

func _approval(ui: Control, universe: int, row: Dictionary) -> void:
	var preview: Dictionary = store.preview_canon(universe,int(row.id))
	if not preview.get("ok",false):
		ui.status.text = preview.get("error","Cannot preview draft.")
		return
	ui._clear_details()
	ui.title.text = "CROSSROADS · Confirm canon"
	ui.info.text = "Approves only the exact displayed draft and fictional character shares; nothing is published."
	ui.features.add_child(ui._label("Revision %d · %s" % [preview.revision,preview.title],18))
	ui.features.add_child(ui._label(str(preview.body)))
	for person: Dictionary in store.characters(universe):
		if int(person.id) in preview.get("characters",[]):
			ui.features.add_child(ui._label("Shared with " + str(person.name)))
	ui._btn("Approve exact revision as canon",func() -> void:
		var result: Dictionary = store.approve_canon(universe,int(row.id),str(preview.fingerprint))
		ui.status.text = result.get("error","Local canon saved.")
		if result.get("ok",false): _universe(ui,universe))
	ui._btn("Back without approval",_universe.bind(ui,universe,0))
