extends SceneTree
## Actual Archive scene and keyboard navigation, deterministic metadata fixture only.
## Tests do not contact GitHub, open a browser or download any archive.
const Update := preload("res://update_checker.gd")
var failures := PackedStringArray()
var checks := 0

class FixtureChecker extends "res://update_checker.gd":
	var started := 0
	var cancelled := 0
	var args := []
	func check(local: String, platform: String, arch: String, edition: String = EDITION) -> void:
		if waiting: return
		started += 1
		args = [local,platform,arch,edition]
		waiting = true
		outcome = {"state":"checking","message":"Fixture metadata request pending."}
		changed.emit()
	func resolve(body: PackedByteArray, code: int = 200) -> void:
		if not waiting: return
		waiting = false
		outcome = decode(HTTPRequest.RESULT_SUCCESS,code,body,args[0],args[1],args[2],args[3])
		changed.emit()
	func cancel() -> void:
		if not waiting: return
		cancelled += 1
		waiting = false
		outcome = {"state":"cancelled","message":"Fixture metadata check cancelled."}
		changed.emit()

func _initialize() -> void:
	_test.call_deferred()

func _need(ok: bool, problem: String) -> void:
	checks += 1
	if not ok: failures.append(problem)

func _key(code: Key, reverse: bool = false) -> void:
	for pressed in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.physical_keycode = code
		event.shift_pressed = reverse
		event.pressed = pressed
		root.push_input(event,true)

func _asset(name: String, tag: String) -> Dictionary:
	return {"name":name,"state":"uploaded","size":100,
		"browser_download_url":"https://github.com/crabmane/liminal-os/releases/download/" + tag + "/" + name,
		"digest":"sha256:" + "a".repeat(64)}

func _test() -> void:
	var scene = (load("res://archive.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	await process_frame
	var fixture := FixtureChecker.new()
	scene.update_checker.queue_free()
	scene.update_checker = fixture
	scene.add_child(fixture)
	fixture.changed.connect(scene._update_changed)
	_need(not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD),"This test requires a disposable profile.")
	# Save a real local notebook through the original editor, then leave an unsaved draft.
	_key(KEY_ENTER)
	_need(scene.panel.visible and scene.note.has_focus(),"Original archive entry still works.")
	scene.note.text = "Update center continuity"
	_key(KEY_TAB)
	_key(KEY_ENTER)
	var saved := FileAccess.get_file_as_bytes(scene.NOTE)
	_need(saved.get_string_from_utf8() == scene.note.text,"Actual notebook save failed.")
	scene.note.text += " · unsaved draft"
	_key(KEY_ESCAPE)
	var files := DirAccess.get_files_at("user://")
	var folders := DirAccess.get_directories_at("user://")
	_key(KEY_TAB)
	_key(KEY_TAB)
	_need(scene.directory_button.has_focus(),"Mall directory is keyboard accessible.")
	_key(KEY_ENTER)
	_need(scene.directory_panel.visible and root.gui_get_focus_owner().text == "Visit Central Atrium","Directory opened normally.")
	for n: int in 7: _key(KEY_TAB)
	_need(scene.update_entry.has_focus(),"Update center shortcut reachable through directory keys.")
	_key(KEY_ENTER)
	_need(scene.update_panel.visible and scene.update_check.has_focus() and not scene.directory_panel.visible,"Update pane opened and focused.")
	_need(fixture.started == 0 and not fixture.waiting and "No update request" in scene.update_status.text,"Opening update pane must be offline.")
	_key(KEY_ENTER)
	_need(fixture.started == 1 and fixture.waiting and scene.update_cancel.has_focus() and scene.update_check.disabled,"Check is explicit, single-flight and cancellation keyboard reachable.")
	var tag := "v999.1.0"
	var body := {"tag_name":tag,"draft":false,"prerelease":false,"published_at":"2026-12-24T00:00:00Z",
		"html_url":"https://github.com/crabmane/liminal-os/releases/tag/" + tag,
		"body":"[url=evil.invalid]Untrusted note; no action[/url]",
		"assets":[_asset("LIMINAL-OS-Godot-linux-x64.zip",tag),_asset("LIMINAL-OS-Godot-3D-linux-x64.zip",tag)]}
	fixture.resolve(JSON.stringify(body).to_utf8_buffer())
	var version := str(ProjectSettings.get_setting("application/config/version",""))
	_need(Update.version_parts(version).size() == 3 and not version.begins_with("v"),"Explicit numeric 3D build version.")
	_need(fixture.args == [version,OS.get_name(),Engine.get_architecture_name(),Update.EDITION_3D],"Actual version, host and 3D edition given to shared checker.")
	_need(fixture.outcome.state == "no_asset" and not fixture.outcome.has("asset") and "no compatible 3D release asset" in scene.update_status.text,"Even newer release with 2D and guessed 3D ZIP cannot offer an archive.")
	_need(tag in scene.update_status.text and "[url=evil.invalid]" in scene.update_notes.text,"Publisher metadata rendered as plain label text.")
	_need(scene.update_check.has_focus() and not scene.update_check.disabled,"Keyboard focus returns to Check after completion.")
	_key(KEY_ENTER)
	_need(fixture.started == 2 and fixture.waiting,"Second check requires an explicit press.")
	_key(KEY_ENTER)
	_need(fixture.cancelled == 1 and not fixture.waiting and scene.update_check.has_focus(),"Keyboard cancellation works.")
	_key(KEY_ENTER)
	_need(fixture.started == 3 and fixture.waiting,"Another explicit check started.")
	_key(KEY_ESCAPE)
	_need(not scene.update_panel.visible and fixture.cancelled == 2 and not fixture.waiting and scene.directory_panel.visible and scene.update_entry.has_focus(),"Escape cancels and returns focus to the same directory action.")
	_key(KEY_ENTER)
	_need(scene.update_panel.visible and fixture.started == 3,"Reopening does not check.")
	_key(KEY_ENTER)
	fixture.resolve(PackedByteArray(),404)
	_need("No public stable release" in scene.update_status.text and not scene.update_notes.visible,"404 replaces prior release notes; no inferred download.")
	_key(KEY_ESCAPE)
	_key(KEY_ESCAPE)
	_need(scene.directory_button.has_focus() and not scene.directory_panel.visible,"Keyboard returns to conventional directory control.")
	_key(KEY_TAB,true)
	_key(KEY_TAB,true)
	_need(scene.archive_button.has_focus(),"Original Notebook still keyboard reachable.")
	_key(KEY_ENTER)
	_need(scene.note.text == "Update center continuity · unsaved draft","Update page did not lose or save notebook draft.")
	_need(saved == FileAccess.get_file_as_bytes(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD),"No mutation of notebook or traveler identity.")
	_need(files == DirAccess.get_files_at("user://") and folders == DirAccess.get_directories_at("user://"),"No updater file or folder was created.")
	_need(Update.release_url("0.48.1") == Update.RELEASES and Update.release_url("v0.48.1/../../") == Update.RELEASES,"Only strict v-prefixed remote tags select a release page.")
	# Both tools share the same scene and never leave an active hidden request.
	scene._open_update()
	_key(KEY_ENTER)
	_need(fixture.waiting and scene.update_panel.visible,"A check was explicitly started before changing tools.")
	scene._open_roster()
	_need(not fixture.waiting and not scene.update_panel.visible and scene.roster_panel.visible,"Opening Crew Quarters cancels the previous update check.")
	scene._open_update()
	_need(not scene.roster_panel.visible and scene.update_panel.visible and not fixture.waiting,"Opening Update Center closes the roster without checking.")
	_need(scene.note.text == "Update center continuity · unsaved draft" and saved == FileAccess.get_file_as_bytes(scene.NOTE),"Changing tools preserves the note and its unsaved draft.")
	for problem: String in failures: printerr(problem)
	if failures.is_empty(): print("GODOT_3D_UPDATE_CENTER_OK:%d" % checks)
	quit(0 if failures.is_empty() else 1)
