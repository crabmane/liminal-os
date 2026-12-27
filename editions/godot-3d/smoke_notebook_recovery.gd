extends SceneTree
const Recovery=preload("res://notebook_recovery.gd")
const ORIGINAL="Original local notebook."
const INCOMING="Recovered plain text: café\nSecond line."
var failures:=PackedStringArray()
func _initialize() -> void: call_deferred("_run")
func need(ok: bool,message:String) -> void:
	if not ok: failures.append(message)
func key(code: Key,ctrl:bool=false) -> void:
	for down in [true,false]:
		var e:=InputEventKey.new();e.keycode=code;e.physical_keycode=code;e.ctrl_pressed=ctrl;e.pressed=down
		root.push_input(e,true)
func type_text(value:String) -> void:
	for i in value.length():
		for down in [true,false]:
			var e:=InputEventKey.new();e.unicode=value.unicode_at(i);e.pressed=down
			root.push_input(e,true)
func settle() -> void:
	await process_frame
	await process_frame
	await physics_frame
func open_retail(scene:Node) -> void:
	scene._open_directory()
	scene.retail_entry.grab_focus();key(KEY_ENTER)
	need(scene.retail_panel.is_open(),"Ordinary Retail catalogue inaccessible.")
	scene.retail_panel._recovery_button.grab_focus();key(KEY_ENTER)
	need(scene.recovery_panel.is_open() and not scene.retail_panel.is_open(),"Catalogue recovery unavailable.")
func paste_review(panel:Control,raw:String,typed:bool=false) -> void:
	panel._paste.grab_focus()
	if typed:
		key(KEY_A,true);type_text(raw)
		need(panel._paste.text==raw,"Actual typed canonical snapshot differed.")
	else: panel._paste.text=raw
	await settle()
	key(KEY_TAB)
	need(panel._preview_button.has_focus(),"Recovery preview keyboard route missing.")
	key(KEY_ENTER)
func close_recovery(scene:Node) -> void:
	key(KEY_ESCAPE)
	need(not scene.recovery_panel.is_open(),"Escape did not close recovery.")
	if scene.directory_panel.visible:key(KEY_ESCAPE)
func _run() -> void:
	root.size=Vector2i(960,600)
	var scene=load("res://archive.tscn").instantiate();root.add_child(scene);await settle()
	var panel=scene.recovery_panel
	var path:=Recovery.NOTE
	var raw:=Recovery.encode(INCOMING.to_utf8_buffer())
	need(not raw.is_empty() and Recovery.decode(raw).bytes==INCOMING.to_utf8_buffer(),"Canonical codec failed.")
	var empty:=Recovery.decode(Recovery.encode(PackedByteArray()))
	need(not empty.is_empty() and empty.bytes.is_empty(),"Empty note codec failed.")
	var maximal: PackedByteArray="é".repeat(4096).to_utf8_buffer()
	need(Recovery.decode(Recovery.encode(maximal)).bytes==maximal and Recovery.encode("a".repeat(8193).to_utf8_buffer()).is_empty(),"Maximum UTF-8 snapshot boundary failed.")
	var args:=OS.get_cmdline_user_args()
	if "physical-vault" in args:
		await _physical_vault(scene,raw)
		_finish();return
	if "unsafe" in args:
		open_retail(scene)
		key(KEY_ENTER)
		need(panel._export.text.is_empty(),"Unsafe target exported.")
		await paste_review(panel,raw)
		need(panel._restore.disabled and panel._status.text.contains("invalid"),"Unsafe target allowed restore.")
		close_recovery(scene);_finish();return
	if "same-pending" in args:
		open_retail(scene)
		await paste_review(panel,raw)
		need(not panel._restore.disabled and panel._preview.text==INCOMING,"Identical content preview failed before pending guard.")
		panel._restore.grab_focus();key(KEY_ENTER)
		need(panel._status.text.contains("refused") and FileAccess.get_file_as_string(path)==INCOMING,"Identical restore bypassed existing pending guard.")
		close_recovery(scene);_finish();return
	if "format-controls" in args:
		var authored: String="Before"+String.chr(0x202E)+"after \\u{202E}"+String.chr(0x061C)+String.chr(0x206A)+String.chr(0x200B)+String.chr(0x2028)+String.chr(0x2029)+" end"
		var authored_raw:=Recovery.encode(authored.to_utf8_buffer())
		need(Recovery.decode(authored_raw).bytes==authored.to_utf8_buffer(),"Canonical format-control bytes normalized or rejected.")
		open_retail(scene)
		await paste_review(panel,authored_raw,true)
		var slash:=String.chr(92)
		var escaped: String="Before"+slash+"u{202E}after "+slash+slash+"u{202E}"+slash+"u{061C}"+slash+"u{206A}"+slash+"u{200B}"+slash+"u{2028}"+slash+"u{2029} end"
		need(panel._preview.text==escaped and not panel._preview.text.contains(String.chr(0x202E)) and panel._status.text.contains(authored.sha256_text()) and not panel._restore.disabled,"Control-safe exact preview missing or deceptive.")
		panel._restore.grab_focus();key(KEY_ENTER)
		need(FileAccess.get_file_as_bytes(path)==authored.to_utf8_buffer(),"Format-control restore did not preserve exact authored bytes.")
		key(KEY_ENTER)
		need(panel._export.text==authored_raw,"Saved export did not preserve exact authored controls.")
		close_recovery(scene);_finish();return
	if "pending-link" in args:
		open_retail(scene)
		await paste_review(panel,raw)
		need(not panel._restore.disabled,"Valid target preview before pending-link check failed.")
		panel._restore.grab_focus();key(KEY_ENTER)
		need(panel._status.text.contains("refused") and FileAccess.get_file_as_string(path)==ORIGINAL,"Linked pending file was overwritten or target changed.")
		close_recovery(scene);_finish();return
	if "alias" in args:
		open_retail(scene)
		await paste_review(panel,raw)
		need(not panel._restore.disabled,"Same-user hardlink fixture could not be reviewed.")
		panel._restore.grab_focus();key(KEY_ENTER)
		need(FileAccess.get_file_as_string(path)==INCOMING,"Hardlink same-user fixture restore did not detach.")
		close_recovery(scene);_finish();return
	if "reopen" in args:
		need(FileAccess.get_file_as_string(path)==INCOMING,"Recovered notebook did not persist across restart.")
		open_retail(scene);key(KEY_ENTER)
		need(panel._export.text==raw,"Reopened saved export differed.")
		close_recovery(scene)
		scene._open()
		need(scene.note.text==INCOMING and not scene._has_draft(),"Recovered original note tool did not reopen.")
		_finish();return
	var before: Vector3=scene.walker.position
	open_retail(scene)
	need(scene.walker.position==before and panel._export.text.is_empty() and panel._read_button.has_focus(),"Conventional no-travel route automatically read note.")
	key(KEY_ENTER)
	need(panel._export.text.is_empty() and not FileAccess.file_exists(path),"Absent notebook export invented data.")
	if "absent" in args:
		await paste_review(panel,raw,true)
		need(not panel._restore.disabled and panel._status.text.contains("absent"),"Absent target recovery preview failed.")
		panel._restore.grab_focus();key(KEY_ENTER)
		need(FileAccess.get_file_as_string(path)==INCOMING,"Explicit absent target restore failed.")
		_finish();return
	close_recovery(scene)
	# Physical Retail approach opens the same recovery tool, without travel.
	scene._open_directory();scene._visit_retail();key(KEY_F)
	var physical_at: Vector3=scene.walker.position
	scene.retail_panel._recovery_button.grab_focus();key(KEY_ENTER)
	need(panel.is_open() and scene.walker.position==physical_at,"Physical Retail recovery route unavailable.")
	close_recovery(scene)
	# Actual ordinary notebook edit and saved file.
	scene._open();type_text(ORIGINAL);key(KEY_TAB);key(KEY_ENTER)
	need(FileAccess.get_file_as_string(path)==ORIGINAL,"Original notebook save failed.")
	scene.note.grab_focus();key(KEY_A,true);type_text("unsaved private draft")
	key(KEY_TAB);key(KEY_TAB);key(KEY_TAB)
	need(scene.notebook_recovery_button.has_focus(),"Appended old notebook keyboard recovery action unavailable.")
	key(KEY_ENTER)
	need(panel.is_open(),"Existing notebook recovery shortcut unavailable.")
	key(KEY_ENTER)
	var saved_raw:=Recovery.encode(ORIGINAL.to_utf8_buffer())
	need(panel._export.text==saved_raw and not panel._export.editable and panel._export.text!=Recovery.encode("unsaved private draft".to_utf8_buffer()),"Export did not use only saved notebook bytes.")
	key(KEY_TAB);key(KEY_A,true)
	need(panel._export.has_selection() and panel._export.get_selected_text()==saved_raw,"Saved snapshot not selectable.")
	await paste_review(panel,raw,true)
	need(panel._restore.disabled and panel._status.text.contains("draft") and panel._preview.text==INCOMING and FileAccess.get_file_as_string(path)==ORIGINAL,"Dirty draft recovery guard failed.")
	close_recovery(scene);scene._open()
	need(scene.note.text=="unsaved private draft","Recovery close lost dirty draft.")
	key(KEY_A,true);type_text(ORIGINAL)
	need(not scene._has_draft(),"Explicit user reverted draft incorrectly.")
	scene.notebook_recovery_button.grab_focus();key(KEY_ENTER)
	await paste_review(panel,raw,true)
	need(not panel._restore.disabled and panel._preview.text==INCOMING and panel._status.text.contains(INCOMING.sha256_text()) and panel._status.text.contains(ORIGINAL.sha256_text()),"Exact incoming/current digest preview wrong.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size;await settle()
		for control in [panel._read_button,panel._export,panel._paste,panel._preview_button,panel._preview,panel._status,panel._restore,panel._back]:
			need(root.get_visible_rect().encloses(control.get_global_rect()),"Recovery control clipped "+str(size))
	root.size=Vector2i(960,600)
	# Actual same-frame editing cannot select old evidence or commit stale preview.
	panel._paste.grab_focus();type_text("X")
	key(KEY_TAB);key(KEY_TAB);key(KEY_A,true)
	need(panel._preview.text.is_empty() and not panel._preview.has_selection() and panel._restore.disabled,"Old preview remained selectable or restorable.")
	for bad in [raw+" ",raw+"\n",raw.replace(Recovery.SCHEMA,"foreign"),raw.replace("sha256","path"),raw.replace(INCOMING.sha256_text(),"0".repeat(64)),raw.replace('"bytes":','"path":"../../secret","bytes":'),raw.replace('"schema":','"schema":"duplicate","schema":'),"X".repeat(Recovery.SNAPSHOT_LIMIT+1),raw.replace(Marshalls.raw_to_base64(INCOMING.to_utf8_buffer()),"!".repeat(Marshalls.raw_to_base64(INCOMING.to_utf8_buffer()).length()))]:
		await paste_review(panel,bad)
		need(panel._restore.disabled and Recovery.decode(bad).is_empty() and FileAccess.get_file_as_string(path)==ORIGINAL,"Hostile snapshot allowed restore.")
	await paste_review(panel,raw)
	scene.note.text="new unsaved draft while preview visible"
	panel._restore.grab_focus();key(KEY_ENTER)
	need(FileAccess.get_file_as_string(path)==ORIGINAL and scene.note.text=="new unsaved draft while preview visible" and panel._status.text.contains("draft"),"Late draft changed before restore was overwritten.")
	scene.note.text=ORIGINAL
	await paste_review(panel,raw)
	# Synthetic external edit after preview; exact expected revision must fail.
	var f:=FileAccess.open(path,FileAccess.WRITE);f.store_string("external edit");f.close()
	panel._restore.grab_focus();key(KEY_ENTER)
	need(FileAccess.get_file_as_string(path)=="external edit" and panel._status.text.contains("refused"),"Stale expected notebook overwritten.")
	await paste_review(panel,raw)
	var pending:=FileAccess.open(path+".tmp",FileAccess.WRITE);pending.store_string("pending fixture");pending.close()
	panel._restore.grab_focus();key(KEY_ENTER)
	need(FileAccess.get_file_as_string(path)=="external edit" and FileAccess.get_file_as_string(path+".tmp")=="pending fixture","Existing pending record overwritten.")
	DirAccess.remove_absolute(path+".tmp")
	await paste_review(panel,raw)
	panel._restore.grab_focus();key(KEY_ENTER)
	need(FileAccess.get_file_as_string(path)==INCOMING and scene.note.text==INCOMING and scene.saved_text==INCOMING and not scene._has_draft(),"Verified restore failed or existing editor out of sync.")
	need(panel._paste.text.is_empty() and panel._preview.text.is_empty() and panel._export.text.is_empty(),"Restore retained private text in recovery control.")
	key(KEY_ENTER)
	need(panel._export.text==raw,"Restored exact saved snapshot export disagreed.")
	close_recovery(scene)
	need(panel._export.text.is_empty() and panel._paste.text.is_empty() and panel._preview.text.is_empty() and not panel._export.has_undo() and not panel._paste.has_undo() and not panel._preview.has_undo(),"Recovery close retained text or undo.")
	need(not FileAccess.file_exists("user://city-layout-v1.json") and not FileAccess.file_exists("user://curtain-journal-v1.txt") and not FileAccess.file_exists(scene.Traveler.CARD),"Recovery wrote unrelated profile.")
	_finish()
func _finish() -> void:
	for fail in failures:printerr(fail)
	if failures.is_empty():print("GODOT_3D_NOTEBOOK_RECOVERY_OK")
	quit(0 if failures.is_empty() else 1)

func _physical_vault(scene:Node,raw:String) -> void:
	var panel:Control=scene.recovery_panel
	var path:=Recovery.NOTE
	var original_bytes:=FileAccess.get_file_as_bytes(path)
	var original_stamp:=FileAccess.get_modified_time(path)
	var original_registry:Dictionary=scene.city.registry.duplicate(true)
	var original_kiosks:Dictionary=scene.city.kiosks.duplicate(true)
	scene._open_city_map()
	scene._travel_city_kiosk("memory.notebook")
	await settle()
	need(scene.active_room=="memory" and scene.city.interact_at(scene.walker.position)==scene.city.MEMORY_SERVICE,"Old signed Memory notebook kiosk missing.")
	key(KEY_V)
	need(not panel.is_open(),"Notebook kiosk triggered distant cabinet.")
	key(KEY_F)
	need(scene.panel.visible and scene.note.text==ORIGINAL,"Original signed F notebook route failed.")
	scene.note.text="unsaved physical cabinet draft"
	scene._close()
	var cabinet:Node3D=scene.city.get_node("MemoryAnnex/NotebookRecoveryCabinet")
	need(cabinet.get_child_count()==9 and cabinet.get_children().all(func(n):return n is MeshInstance3D or n is Label3D) and cabinet.get_children().filter(func(n):return n is Label3D).size()==2,"Cabinet not bounded passive original geometry.")
	var triangles:=0
	for child:Node in cabinet.get_children():
		if child is MeshInstance3D: triangles+=child.mesh.get_faces().size()/3
	need(triangles==84 and scene.location_label.text.contains("press V"),"Measured geometry or accessible physical instructions missing.")
	scene.walker.position=Vector3(37.98,.9,114.55)
	scene.walker.rotation.y=PI/2
	await settle()
	key(KEY_V)
	need(not panel.is_open(),"Wrong facing accepted.")
	scene.walker.rotation.y=-PI/2
	await settle()
	var physical:Vector3=scene.walker.position
	need(scene._physical_recovery_available() and scene._city_approach_clear(Vector3(37.98,.9,114.55)),"Cabinet approach blocked.")
	key(KEY_V,true)
	need(not panel.is_open(),"Modified V accepted.")
	scene._open_directory()
	key(KEY_V)
	scene._open_physical_recovery()
	need(not panel.is_open(),"Modal allowed cabinet.")
	scene._close_directory()
	var foreign:=Camera3D.new()
	root.add_child(foreign)
	foreign.make_current()
	key(KEY_V)
	scene._open_physical_recovery()
	need(not panel.is_open() and foreign.is_current(),"Foreign camera seized.")
	scene.first_person_camera.make_current()
	foreign.queue_free()
	cabinet.hide()
	key(KEY_V)
	need(not panel.is_open() and cabinet.get_children().all(func(n):return not n.is_visible_in_tree()),"Hidden cabinet/signs retained route.")
	cabinet.show()
	var anchor:=cabinet.transform
	cabinet.position.x-=.3
	key(KEY_V)
	need(not panel.is_open(),"Relocated cabinet accepted.")
	cabinet.transform=anchor
	cabinet.rotation.y=.1
	key(KEY_V)
	need(not panel.is_open(),"Rotated cabinet accepted.")
	cabinet.transform=anchor
	cabinet.name="DetachedCabinet"
	var substitute:=Node3D.new()
	substitute.name="NotebookRecoveryCabinet"
	substitute.position=cabinet.position
	cabinet.get_parent().add_child(substitute)
	key(KEY_V)
	need(not panel.is_open(),"Same-name substitute accepted.")
	cabinet.get_parent().remove_child(substitute)
	substitute.queue_free()
	cabinet.name="NotebookRecoveryCabinet"
	var registry:Dictionary=scene.city.registry
	scene.city.registry={}
	key(KEY_V)
	need(not panel.is_open(),"Invalid registry offered recovery.")
	scene.city.registry=registry
	key(KEY_V)
	need(panel.is_open() and panel._read_button.has_focus() and panel._export.text.is_empty() and panel._paste.text.is_empty() and panel._preview.text.is_empty() and panel._restore.disabled and panel._status.text=="No snapshot read or previewed." and panel._expected.is_empty() and FileAccess.get_file_as_bytes(path)==original_bytes and FileAccess.get_modified_time(path)==original_stamp,"Opening cabinet read/previewed/wrote or lost focus.")
	key(KEY_ENTER)
	need(panel._export.text==Recovery.encode(original_bytes) and scene.note.text=="unsaved physical cabinet draft","Explicit read exposed draft instead of saved revision.")
	await paste_review(panel,raw)
	need(panel._restore.disabled and panel._status.text.contains("draft") and FileAccess.get_file_as_bytes(path)==original_bytes,"Physical route bypassed dirty draft guard.")
	key(KEY_ESCAPE)
	need(not panel.is_open() and scene.directory_button.has_focus() and scene.walker.position.distance_to(physical)<.02 and scene.note.text=="unsaved physical cabinet draft","Escape lost visitor/draft.")
	# Existing controls are permanent, not detached; when hidden they must
	# not read, review, restore, close a later unrelated panel or mutate data.
	panel._read_button.pressed.emit()
	panel._preview_button.pressed.emit()
	panel._restore.pressed.emit()
	panel._back.pressed.emit()
	need(panel._export.text.is_empty() and panel._paste.text.is_empty() and panel._preview.text.is_empty() and FileAccess.get_file_as_bytes(path)==original_bytes,"Hidden recovery callbacks retained data or wrote.")
	scene.note.text=ORIGINAL
	key(KEY_V)
	await paste_review(panel,raw)
	need(not panel._restore.disabled,"Physical reviewed incoming snapshot refused.")
	var external:=FileAccess.open(path,FileAccess.WRITE)
	external.store_string("external physical fixture")
	external.close()
	panel._restore.grab_focus()
	key(KEY_ENTER)
	need(FileAccess.get_file_as_string(path)=="external physical fixture" and panel._status.text.contains("refused"),"Physical route bypassed exact revision guard.")
	await paste_review(panel,raw)
	need(not panel._restore.disabled,"Explicit rereview after external edit unavailable.")
	panel._restore.grab_focus()
	key(KEY_ENTER)
	need(FileAccess.get_file_as_string(path)==INCOMING and scene.note.text==INCOMING and scene.saved_text==INCOMING and not scene._has_draft(),"Explicit physical restore did not verify and synchronize editor.")
	for size:Vector2i in [Vector2i(600,960),Vector2i(960,600)]:
		root.size=size
		await settle()
		for control:Control in [panel._read_button,panel._export,panel._paste,panel._preview_button,panel._preview,panel._restore,panel._back]:
			need(root.get_visible_rect().encloses(control.get_global_rect()),"Physical recovery controls clipped.")
	panel._back.grab_focus()
	key(KEY_ENTER)
	need(not panel.is_open() and scene.directory_button.has_focus() and scene.walker.position.distance_to(physical)<.02 and panel._export.text.is_empty() and panel._paste.text.is_empty() and panel._preview.text.is_empty() and not panel._export.has_undo() and not panel._paste.has_undo() and not panel._preview.has_undo(),"Physical Close failed scrub/focus/return.")
	await settle()
	var nodes_before:=int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
	var resources_before:=int(Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT))
	for i:int in 10:
		key(KEY_V)
		need(panel.is_open() and panel._export.text.is_empty() and panel._expected.is_empty() and panel._restore.disabled,"Repeat physical cabinet open retained state.")
		key(KEY_ESCAPE)
		await settle()
	var nodes_after:=int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
	var resources_after:=int(Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT))
	need(nodes_after==nodes_before and resources_after==resources_before,"Repeat cabinet review retained objects.")
	print("RECOVERY_CABINET_LIFETIME triangles=",triangles," nodes=",nodes_before,"->",nodes_after," resources=",resources_before,"->",resources_after)
	need(scene.city.registry==original_registry and scene.city.kiosks==original_kiosks and not FileAccess.file_exists("user://city-layout-v1.json") and not FileAccess.file_exists("user://curtain-journal-v1.txt") and not FileAccess.file_exists(scene.Traveler.CARD),"Cabinet modified route or unrelated profile.")
