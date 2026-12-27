extends SceneTree
## Actual catalogue/share keyboard, strict import, rollback and persistence.
var errors := PackedStringArray()
const A := '{"decor":"quiet-plaza","retail":"display-counters","seed":731,"version":3}'
const B := '{"decor":"minimal","seed":321,"version":2}'
const B_SHARE := '{"decor":"minimal","retail":"original","seed":321,"version":3}'
const C := '{"decor":"open-skyline","retail":"quiet-seating","seed":543,"version":3}'

func _initialize() -> void:
	call_deferred("_test")

func need(ok: bool,message: String) -> void:
	if not ok: errors.append(message)

func key(code: Key,control: bool=false) -> void:
	for pressed in [true,false]:
		var e:=InputEventKey.new()
		e.keycode=code
		e.physical_keycode=code
		e.ctrl_pressed=control
		e.pressed=pressed
		root.push_input(e,true)

func type_text(value: String) -> void:
	for i in value.length():
		for pressed in [true,false]:
			var e:=InputEventKey.new()
			e.unicode=value.unicode_at(i)
			e.pressed=pressed
			root.push_input(e,true)

func state(city: Node) -> Array:
	return [city.seed,city.decor,city.retail_layout]

func open_share(panel: Control) -> void:
	panel._share_button.grab_focus()
	key(KEY_ENTER)
	need(panel.share_is_open() and panel._share_export.has_focus(),"Actual share button or initial read-only focus missing.")

func paste_preview(panel: Control,text: String,typed: bool=false) -> void:
	panel._share_input.grab_focus()
	if typed:
		key(KEY_A,true)
		type_text(text)
		need(panel._share_input.text==text,"Actual pasted-layout key entry differed.")
	else:
		panel._share_input.text=text
	key(KEY_TAB)
	need(panel._share_preview.has_focus(),"Preview keyboard focus missing.")
	key(KEY_ENTER)

func walk(scene: Node,direction: Vector3,steps: int) -> void:
	for i in steps:
		await physics_frame
		scene._move(direction)

func compact(panel: Control) -> void:
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		await process_frame
		await process_frame
		var controls: Array=[panel._share_export,panel._share_refresh,panel._share_input,panel._share_notice,panel._share_preview,panel._share_back] if panel.share_is_open() else [panel._share_button,panel._document_button,panel._save,panel._room_cancel,panel._close_button,panel._status]
		for item in controls:
			need(root.get_visible_rect().encloses(item.get_global_rect()),"Share/catalogue control clipped at "+str(size)+" "+str(item.get_global_rect()))
	root.size=Vector2i(960,600)

func _test() -> void:
	root.size=Vector2i(960,600)
	var scene=load("res://archive.tscn").instantiate()
	root.add_child(scene)
	await physics_frame
	var city=scene.city
	var panel=scene.retail_panel
	var path: String="user://"+city.SAVE
	var args:=OS.get_cmdline_user_args()
	scene._open_directory()
	scene._visit_retail()
	key(KEY_F)
	need(panel.is_open() and panel._choice.has_focus(),"Existing actual Retail F route missing.")
	if "document" in args:
		await _document_test(scene,panel)
		_finish()
		return
	if "reopen" in args:
		need(state(city)==[731,"quiet-plaza","display-counters"] and FileAccess.get_file_as_string(path)==A,"Explicit saved v3 layout did not reopen.")
		open_share(panel)
		need(panel._share_export.text==A,"Reopened saved export mismatch.")
		paste_preview(panel,B,true)
		need(state(city)==[321,"minimal","original"] and panel._save.has_focus() and FileAccess.get_file_as_string(path)==A,"Legacy v2 data preview did not normalize without save.")
		key(KEY_ENTER)
		need(FileAccess.get_file_as_string(path)==B and panel._import_expected.is_empty(),"Existing guarded writer did not save canonical v2 original.")
		_finish()
		return
	if "stale" in args:
		need(state(city)==[321,"minimal","original"] and FileAccess.get_file_as_string(path)==B,"Saved v2 layout missing at restart.")
		open_share(panel)
		need(panel._share_export.text==B_SHARE,"Saved v2 export did not normalize v3 with explicit original preset.")
		# Synthetic disposable external edit while saved snapshot is visible.
		var changed:=FileAccess.open(path,FileAccess.WRITE)
		changed.store_string(A);changed.close()
		key(KEY_TAB)
		need(panel._share_refresh.has_focus(),"Explicit saved refresh unreachable.")
		key(KEY_ENTER)
		need(panel._share_export.text.is_empty() and panel._share_notice.text.contains("stale"),"Explicit refresh retained stale export.")
		changed=FileAccess.open(path,FileAccess.WRITE)
		changed.store_string(B);changed.close()
		key(KEY_ENTER)
		need(panel._share_export.text==B_SHARE,"Exact restored fixture did not reverify on refresh.")
		paste_preview(panel,C,true)
		need(state(city)==[543,"open-skyline","quiet-seating"] and FileAccess.get_file_as_string(path)==B and panel._save.has_focus(),"Valid shared preview changed saved file or failed.")
		# Synthetic external update to the existing disposable layout record.
		var file:=FileAccess.open(path,FileAccess.WRITE)
		file.store_string(A);file.close()
		key(KEY_ENTER)
		need(FileAccess.get_file_as_string(path)==A and not panel._import_expected.is_empty() and panel._status.text.contains("Save refused"),"Stale guarded save overwrote external bytes.")
		panel._room_cancel.grab_focus();key(KEY_ENTER)
		need(state(city)==[321,"minimal","original"] and panel._import_expected.is_empty(),"Stale save Cancel failed prior session rollback.")
		open_share(panel)
		need(panel._share_export.text.is_empty(),"Stale on-disk bytes exported.")
		paste_preview(panel,C)
		need(state(city)==[321,"minimal","original"] and panel.share_is_open() and panel._share_notice.text.contains("changed since load"),"Stale import changed local preview.")
		need(FileAccess.get_file_as_string(path)==A,"Stale rejection changed saved bytes.")
		_finish()
		return
	if "legacy-v1" in args:
		var original: String=FileAccess.get_file_as_string(path)
		need(original=='{"seed":231,"version":1}' and state(city)==[231,"original","original"],"Legacy v1 saved layout not loaded.")
		open_share(panel)
		need(panel._share_export.text=='{"decor":"original","retail":"original","seed":231,"version":3}' and FileAccess.get_file_as_string(path)==original,"Legacy v1 export changed file or omitted explicit defaults.")
		paste_preview(panel,'{"seed":777,"version":1}',true)
		need(state(city)==[777,"original","original"] and FileAccess.get_file_as_string(path)==original,"Legacy v1 import preview changed saved bytes or defaults.")
		key(KEY_ENTER)
		need(FileAccess.get_file_as_string(path)=='{"decor":"original","seed":777,"version":2}',"Existing explicit v1 migration writer failed.")
		_finish()
		return
	if "invalid-existing" in args:
		var original:=FileAccess.get_file_as_string(path)
		need(city.layout_refused,"Invalid existing save not guarded.")
		open_share(panel)
		need(panel._share_export.text.is_empty(),"Invalid existing saved layout exported.")
		paste_preview(panel,A)
		need(panel.share_is_open() and panel._share_notice.text.contains("invalid or changed") and FileAccess.get_file_as_string(path)==original,"Invalid existing layout accepted import.")
		_finish()
		return
	# The earlier independently verified geometry action was added before
	# the report. Assert the entire current existing sequence, not its old
	# pre-Inspect tab count (which reached Expedition instead of Share).
	for control: Control in [panel._verify,panel._inspect,panel._report,panel._seed,panel._preview,panel._save,panel._room_choice,panel._room_preview,panel._room_cancel,panel._close_button,panel._expedition_button,panel._share_button]:
		key(KEY_TAB)
		need(control.has_focus(),"Existing catalogue focus order changed at "+control.get_class()+" "+str(control.get_path()))
	need(panel._share_button.has_focus(),"Share action missing after existing catalogue keyboard ring.")
	key(KEY_ENTER)
	need(panel.share_is_open() and panel._share_export.has_focus() and panel._share_export.text.is_empty() and not panel._share_export.editable,"Unsaved default exported or read-only share focus failed.")
	await compact(panel)
	var baseline:=state(city)
	for invalid in ["{}",A+"\n",A+" ",A.replace('"seed":731','"seed":731.0'),A.replace('"seed":731','"seed":10000'),A.replace('"seed":731','"seed":731,"seed":731'),A.replace('"quiet-plaza"','"../path"'),A.replace('"display-counters"','"shell"'),A.replace('"version":3','"version":99'),A.replace('"version":3','"version":3,"path":"../x"'),A+"\u200e",A+"x".repeat(300)]:
		paste_preview(panel,invalid)
		need(panel.share_is_open() and state(city)==baseline and not FileAccess.file_exists(path),"Hostile/malformed text mutated preview or wrote data.")
	need(panel._share_input.text=="!" and panel._share_notice.text.contains("Invalid"),"Oversize paste retained a valid prefix or old data.")
	key(KEY_ESCAPE)
	need(panel.is_open() and not panel.share_is_open() and panel._share_button.has_focus() and panel._share_input.text.is_empty() and panel._share_export.text.is_empty(),"Share Escape did not clear fields or return old catalogue focus.")
	key(KEY_ESCAPE)
	# Actual walk to prospective furniture footprint in Original room.
	await walk(scene,Vector3.LEFT,100)
	await walk(scene,Vector3.FORWARD,80)
	need(absf(scene.walker.position.x-31)<0.2 and absf(scene.walker.position.z-19)<0.2,"Actual candidate furniture contact approach wrong: "+str(scene.walker.position))
	scene._open_directory();scene._open_retail()
	open_share(panel)
	paste_preview(panel,A)
	need(panel.share_is_open() and state(city)==baseline and panel._share_notice.text.contains("obstruct") and not FileAccess.file_exists(path),"Unsafe colliding shared furniture preview accepted.")
	key(KEY_ESCAPE);key(KEY_ESCAPE)
	# Return to existing checked approach and preview all three exact fields.
	if not scene.directory_panel.visible:scene._open_directory()
	scene._visit_retail();key(KEY_F);open_share(panel)
	paste_preview(panel,A,true)
	need(panel.is_open() and not panel.share_is_open() and panel._save.has_focus() and state(city)==[731,"quiet-plaza","display-counters"],"Valid exact three-field preview did not return to existing Save.")
	need(panel._status.text.contains("NOT SAVED") and panel._status.text.contains("quiet-plaza") and panel._status.text.contains("display-counters") and not FileAccess.file_exists(path),"Preview not exact or silently saved.")
	need(not panel._seed.editable and panel._room_choice.disabled and panel._preview.disabled and panel._room_preview.disabled,"Import preview can be silently changed by ordinary controls.")
	await compact(panel)
	# Export must still be the previous saved snapshot (here no file).
	open_share(panel)
	need(panel._share_export.text.is_empty(),"Unsaved imported preview exported.")
	paste_preview(panel,C)
	need(panel.share_is_open() and state(city)==[731,"quiet-plaza","display-counters"] and panel._share_notice.text.contains("Save or cancel"),"Second import silently changed pending exact preview.")
	key(KEY_ESCAPE)
	panel._room_cancel.grab_focus();key(KEY_ENTER)
	need(state(city)==baseline and panel._import_expected.is_empty() and panel._seed.editable and not panel._room_choice.disabled and not FileAccess.file_exists(path),"Complete shared Cancel did not restore prior session.")
	# A stale in-memory preview is not saved, even if seed and room fields match.
	open_share(panel);paste_preview(panel,A,true)
	var frozen: Vector3=scene.walker.position
	scene.walker.position=frozen+Vector3(0.2,0,0)
	key(KEY_ENTER)
	need(not FileAccess.file_exists(path) and panel._status.text.contains("visitor"),"Changed modal visitor position silently saved.")
	scene.walker.position=frozen
	panel._room_cancel.grab_focus();key(KEY_ENTER)
	need(state(city)==baseline,"Cancel after stale visitor failed prior state.")
	open_share(panel);paste_preview(panel,A,true)
	city.preview_decor("minimal")
	key(KEY_ENTER)
	need(not FileAccess.file_exists(path) and panel._status.text.contains("no longer matches"),"Changed decoration silently persisted as confirmed import.")
	panel._room_cancel.grab_focus();key(KEY_ENTER)
	need(state(city)==baseline,"Cancel after stale in-memory preview lost prior state.")
	# Escape after valid preview closes and restores the complete triple.
	open_share(panel);paste_preview(panel,A,true);key(KEY_ESCAPE)
	need(not panel.is_open() and state(city)==baseline and not FileAccess.file_exists(path),"Close/Escape retained unsaved imported state.")
	key(KEY_F);open_share(panel);paste_preview(panel,A,true)
	# Existing pending-file safeguard remains in the same guarded Save path.
	var pending:=FileAccess.open(path+".tmp",FileAccess.WRITE)
	pending.store_string("synthetic pending layout");pending.close()
	key(KEY_ENTER)
	need(not FileAccess.file_exists(path) and FileAccess.get_file_as_string(path+".tmp")=="synthetic pending layout" and panel._status.text.contains("Save refused"),"Shared preview bypassed existing pending-file guard.")
	panel._room_cancel.grab_focus();key(KEY_ENTER)
	DirAccess.remove_absolute(path+".tmp")
	open_share(panel);paste_preview(panel,A,true)
	key(KEY_ENTER)
	need(FileAccess.get_file_as_string(path)==A and state(city)==[731,"quiet-plaza","display-counters"] and panel._import_expected.is_empty(),"Existing explicit guarded Save failed exact import.")
	# Ordinary session preview differs; export must still read saved triple.
	panel._seed.text="999";panel._preview_seed()
	city.preview_decor("minimal")
	open_share(panel);paste_preview(panel,C)
	need(state(city)==[543,"open-skyline","quiet-seating"],"Shared preview over prior session seed/decor failed.")
	panel._room_cancel.grab_focus();key(KEY_ENTER)
	need(state(city)==[999,"minimal","display-counters"],"Shared Cancel lost prior unsaved seed/decor.")
	panel._room_choice.select(2);panel._preview_room()
	need(state(city)==[999,"minimal","quiet-seating"] and FileAccess.get_file_as_string(path)==A,"Ordinary preview regression.")
	open_share(panel)
	need(panel._share_export.text==A and not panel._share_export.editable and panel._share_export.has_focus(),"Unsaved preview leaked into saved export.")
	key(KEY_A,true)
	need(panel._share_export.has_selection() and panel._share_export.get_selected_text()==A,"Read-only saved text not actually selectable.")
	# Current unsaved furniture must be explicitly cancelled/saved before replacement.
	paste_preview(panel,C)
	need(panel.share_is_open() and state(city)==[999,"minimal","quiet-seating"] and panel._share_notice.text.contains("room furniture"),"Import destroyed unrelated unsaved furniture preview.")
	key(KEY_ESCAPE);key(KEY_ESCAPE)
	need(FileAccess.get_file_as_string(path)==A and city.retail_layout=="display-counters" and not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD),"Close saved ordinary preview or wrote unrelated data.")
	_finish()

func _finish() -> void:
	for fail in errors: printerr(fail)
	if errors.is_empty(): print("GODOT_3D_RETAIL_SHARE_OK")
	quit(0 if errors.is_empty() else 1)

func _document_test(scene: Node,panel: Control) -> void:
	var review: Control=panel._document_panel
	var city_before:=state(scene.city)
	var path: String="user://"+scene.city.SAVE
	await compact(panel)
	# Physical F opened the catalogue; old focus order is unchanged.
	panel._share_button.grab_focus()
	key(KEY_TAB)
	need(panel._document_button.has_focus(),"Document review missing after old focus ring.")
	key(KEY_ENTER)
	need(panel.document_is_open() and not panel._catalogue_board.visible and review._source.has_focus(),"Actual document navigation/focus missing.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		await process_frame
		await process_frame
		for item in [review._source,review._query,review._find,review._results,review._reset,review._dismiss]:
			need(root.get_visible_rect().encloses(item.get_global_rect()),"Document control clipped at "+str(size)+" "+str(item.get_global_rect()))
	# This is the actually entered text, not an opened file.
	var fixture:="Inventory note: walnut\n../../private/secret.txt\nWalnut sample only"
	type_text("Inventory note: walnut")
	key(KEY_ENTER)
	type_text("../../private/secret.txt")
	key(KEY_ENTER)
	type_text("Walnut sample only")
	need(review._source.text==fixture,"Actual entered document changed.")
	key(KEY_TAB)
	need(review._query.has_focus(),"Literal query unreachable.")
	type_text("walnut")
	key(KEY_TAB)
	need(review._find.has_focus(),"Review action unreachable.")
	await process_frame
	key(KEY_ENTER)
	need(review._results.text.contains(fixture.sha256_text()) and review._results.text.contains("Line 1: Inventory note: walnut") and review._results.text.contains("Line 3: Walnut sample only") and not review._results.text.contains("Line 2:"),"Entered document digest or literal match incorrect.")
	# Same-frame source edit/navigation must not expose a previous report.
	review._source.grab_focus()
	type_text("X")
	key(KEY_TAB)
	key(KEY_TAB)
	key(KEY_TAB)
	key(KEY_A,true)
	need(review._results.has_focus() and review._results.text.is_empty() and not review._results.has_selection(),"A stale document report remained selectable.")
	review._source.text="X".repeat(32769)
	review._find.grab_focus();key(KEY_ENTER)
	need(not review._results.text.contains("SHA-256"),"Oversized pasted source accepted.")
	review._source.text="one"+String.chr(1564)+"two"
	review._find.grab_focus();key(KEY_ENTER)
	need(not review._results.text.contains("SHA-256"),"Unsafe bidi document accepted.")
	key(KEY_ESCAPE)
	need(not panel.document_is_open() and panel.is_open() and panel._document_button.has_focus(),"Escape did not restore catalogue focus.")
	need(review._source.text.is_empty() and review._query.text.is_empty() and review._results.text.is_empty(),"Document retained after Escape.")
	# Reopen, prove Back has the same scrub behavior.
	key(KEY_ENTER)
	need(review._source.has_focus() and not review._source.has_undo(),"Document source or undo retained on reopen.")
	type_text("temporary note")
	review._dismiss.grab_focus();key(KEY_ENTER)
	need(not panel.document_is_open() and panel._document_button.has_focus() and review._source.text.is_empty() and review._results.text.is_empty(),"Back did not clear and restore focus.")
	key(KEY_ESCAPE)
	need(not panel.is_open(),"Close catalogue after document failed.")
	# Conventional access from elsewhere through the existing no-travel catalogue.
	scene._open_directory()
	scene._visit_memory()
	scene._open_directory()
	var conventional_position: Vector3=scene.walker.global_position
	need(scene.active_room=="memory","Conventional test did not leave Retail.")
	scene.retail_entry.grab_focus();key(KEY_ENTER)
	need(panel.is_open() and scene.walker.global_position==conventional_position,"Actual conventional catalogue keyboard route failed.")
	panel._document_button.grab_focus();key(KEY_ENTER)
	need(panel.document_is_open() and scene.walker.global_position==conventional_position,"Conventional no-travel document route missing.")
	key(KEY_ESCAPE);key(KEY_ESCAPE)
	need(not FileAccess.file_exists(path) and not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD) and state(scene.city)==city_before,"Document review changed a saved or operational record.")
