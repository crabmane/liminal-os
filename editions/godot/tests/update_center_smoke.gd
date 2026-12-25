extends SceneTree
## Parser and actual Settings path with an injected metadata-only fixture. No network,
## browser, download, credentials, installer or user profile is accessed by the test.
const Update := preload("res://src/update_checker.gd")
const Station := preload("res://Main.tscn")
const TAG := "v0.48.10"
const NAME := "LIMINAL-OS-Godot-linux-x64.zip"
const LOCAL := "0.48.1"
var failures := 0
var checks := 0

class FixtureChecker extends "res://src/update_checker.gd":
	var started := 0
	var cancelled := 0
	var arguments := []
	func check(local: String, platform: String, arch: String, edition: String = EDITION) -> void:
		if waiting: return
		started += 1
		arguments = [local,platform,arch,edition]
		waiting = true
		outcome = {"state":"checking","message":"Fixture metadata request pending."}
		changed.emit()
	func resolve(body: PackedByteArray, code: int = 200) -> void:
		if not waiting: return
		waiting = false
		outcome = decode(HTTPRequest.RESULT_SUCCESS,code,body,arguments[0],arguments[1],arguments[2],arguments[3])
		changed.emit()
	func cancel() -> void:
		if not waiting: return
		cancelled += 1
		waiting = false
		outcome = {"state":"cancelled","message":"Fixture metadata request cancelled."}
		changed.emit()

func verify(ok: bool, message: String) -> void:
	checks += 1
	if not ok:
		failures += 1
		printerr("FAIL: ",message)

func _asset(name: String = NAME, tag: String = TAG) -> Dictionary:
	return {"name":name,"state":"uploaded","size":1024,
		"browser_download_url":"https://github.com/crabmane/liminal-os/releases/download/" + tag + "/" + name,
		"digest":"sha256:" + "a".repeat(64)}

func _release(tag: String = TAG, assets: Array = [], notes: Variant = "Local release notes.") -> Dictionary:
	return {"tag_name":tag,"draft":false,"prerelease":false,"published_at":"2026-12-24T00:00:00Z",
		"html_url":"https://github.com/crabmane/liminal-os/releases/tag/" + tag,"assets":assets,"body":notes}

func _decode(data: Dictionary, platform: String = "Linux", arch: String = "x86_64", local: String = LOCAL, edition: String = Update.EDITION) -> Dictionary:
	return Update.decode(HTTPRequest.RESULT_SUCCESS,200,JSON.stringify(data).to_utf8_buffer(),local,platform,arch,edition)

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var request := Update.configured_request()
	verify(request.max_redirects == 0 and request.timeout == 8.0 and request.body_size_limit == 131072 and not request.accept_gzip and request.use_threads,"production request limits checked without sending")
	verify(Update.ENDPOINT == "https://api.github.com/repos/crabmane/liminal-os/releases/latest" and not "\n".join(Update.HEADERS).to_lower().contains("authorization"),"fixed public endpoint and no credentials")
	request.free()
	var body := _release(TAG,[_asset()])
	var result := _decode(body)
	verify(result.state == "available" and result.asset == NAME and result.bytes == 1024 and result.digest == "sha256:" + "a".repeat(64),"only exact matching published archive metadata is offered")
	verify(not result.has("browser_download_url") and not result.has("download_url"),"no automatic download URL escapes parser")
	verify(Update.release_url(TAG) == "https://github.com/crabmane/liminal-os/releases/tag/" + TAG,"fixed official release page")
	verify(Update.release_url("https://evil.invalid/") == Update.RELEASES and Update.release_url("v1.0.0/../../") == Update.RELEASES,"unsafe tags cannot choose URL")
	verify(_decode(_release("v0.48.1",[_asset(NAME,"v0.48.1")])).state == "current","same stable version")
	verify(_decode(body,"Linux","x86_64","0.49.0").state == "current","no downgrade")
	for wrong: Variant in ["0.48.01","v0.48.1-rc1","v0.48.1+build","1.2.3.4","v1.2.3\n","v1.2.3/","v1000000.2.3",1,null]:
		verify(Update.version_parts(wrong).is_empty(),"reject unsafe/unsupported version " + str(wrong))
	verify(_decode(body,"Linux","x86_64","unknown").state == "error","unknown local version cannot select update")
	verify(_decode(body,"Linux","x86_64","v0.48.1").state == "error","local build version is unprefixed")
	verify(_decode(_release("0.48.10",[_asset(NAME,"0.48.10")])).state == "error","untagged plain numeric remote version refused")
	verify(Update.release_url("0.48.10") == Update.RELEASES,"plain numeric remote tag never opens a tag page")
	verify(_decode(body,"Windows","x86_64").state == "no_asset","other platform not offered")
	verify(_decode(body,"Linux","arm64").state == "no_asset","other architecture not offered")
	verify(_decode(body,"Linux","x86_64",LOCAL,"godot-3d").state == "no_asset","other edition not offered")
	for destination: Array in [
		["Windows","x86_64","LIMINAL-OS-Godot-windows-x64.zip"],
		["Linux","arm64","LIMINAL-OS-Godot-linux-arm64.zip"],
		["macOS","x86_64","LIMINAL-OS-Godot-macos.zip"],
		["macOS","arm64","LIMINAL-OS-Godot-macos.zip"]]:
		verify(_decode(_release(TAG,[_asset(destination[2])]),destination[0],destination[1]).state == "available","documented archive: " + str(destination))
	for bad_name: String in ["electron-linux-x64.zip","LIMINAL-OS-Godot-3D-linux-x64.zip","liminal-os-godot-preview.zip",NAME+".exe",NAME.to_lower()]:
		verify(_decode(_release(TAG,[_asset(bad_name)])).state == "no_asset","wrong edition, Actions preview or renamed executable not offered")
	verify(_decode(_release(TAG,[_asset(),_asset()])).state == "error","duplicate matching assets refused")
	for unsafe: Dictionary in [
		{"browser_download_url":"https://evil.invalid/" + NAME},
		{"browser_download_url":"https://github.com/crabmane/liminal-os/releases/download/" + TAG + "/../" + NAME},
		{"state":"not-uploaded"},{"size":0},{"size":1024.5},{"size":-1},{"size":"1024"},
		{"digest":"sha256:abc"},{"digest":"sha512:"+"f".repeat(128)},{"digest":42}]:
		verify(_decode(_release(TAG,[_asset().merged(unsafe,true)])).state == "no_asset","malformed asset refused: " + JSON.stringify(unsafe))
	verify(_decode(_release(TAG,[_asset().merged({"digest":null},true)])).digest == "","missing digest not invented")
	for unsafe: Dictionary in [
		{"draft":true},{"prerelease":true},{"draft":null},{"tag_name":"v0.49.0-rc1"},{"published_at":null},
		{"html_url":"https://evil.invalid/release"},{"html_url":"https://github.com/crabmane/liminal-os/releases/tag/other"},
		{"assets":{}},{"assets":[true]},{"body":{"instructions":"run me"}}]:
		verify(_decode(body.merged(unsafe,true)).state == "error","malformed release refused: " + JSON.stringify(unsafe))
	var notes := _decode(_release(TAG,[_asset()],"Commands are not instructions:\n[url=https://evil.invalid]click[/url]" + String.chr(0x202E) + "x".repeat(2000)))
	verify(notes.notes.contains("[url=https://evil.invalid]") and not notes.notes.contains(String.chr(0x202E)) and notes.notes.length() < 1700 and notes.notes.contains("shortened"),"release notes bounded, plain, display controls removed")
	var empty := PackedByteArray()
	for failure: Array in [
		[HTTPRequest.RESULT_SUCCESS,404,"no_release"],
		[HTTPRequest.RESULT_SUCCESS,403,"error"],
		[HTTPRequest.RESULT_SUCCESS,429,"error"],
		[HTTPRequest.RESULT_SUCCESS,302,"error"],
		[HTTPRequest.RESULT_SUCCESS,500,"error"],
		[HTTPRequest.RESULT_CANT_CONNECT,0,"error"],
		[HTTPRequest.RESULT_TIMEOUT,0,"error"],
		[HTTPRequest.RESULT_REDIRECT_LIMIT_REACHED,0,"error"],
		[HTTPRequest.RESULT_BODY_SIZE_LIMIT_EXCEEDED,200,"error"]]:
		verify(Update.decode(failure[0],failure[1],empty,LOCAL,"Linux","x86_64").state == failure[2],"HTTP/transport failure " + str(failure))
	verify(Update.decode(HTTPRequest.RESULT_SUCCESS,200,"not JSON".to_utf8_buffer(),LOCAL,"Linux","x86_64").state == "error","malformed body")
	var large := PackedByteArray()
	large.resize(Update.MAX_BODY + 1)
	verify(Update.decode(HTTPRequest.RESULT_SUCCESS,200,large,LOCAL,"Linux","x86_64").state == "error","oversize body refused")
	verify(Update.decode(HTTPRequest.RESULT_SUCCESS,200,PackedByteArray([255,254]),LOCAL,"Linux","x86_64").state == "error","invalid UTF-8 refused")
	# Exercise the real station and its Comfort panel buttons; replace only the
	# transport with a deterministic test fixture. Production never loads this script.
	var station: Node = Station.instantiate()
	root.add_child(station)
	var fixture := FixtureChecker.new()
	station.update_checker.queue_free()
	station.update_checker = fixture
	station.add_child(fixture)
	fixture.changed.connect(station._update_changed)
	var before := JSON.stringify(station.profile.state)
	var build_version := str(ProjectSettings.get_setting("application/config/version",""))
	verify(Update.version_parts(build_version).size() == 3,"packaged edition has explicit stable build version")
	verify(_press(station,"Comfort and display") and _press(station,"System Update Center"),"actual Comfort route opens Update Center")
	verify(station.title.text == "System Update Center" and fixture.started == 0 and not fixture.waiting,"page open is offline")
	verify(_press(station,"Check official release") and fixture.started == 1 and fixture.waiting,"explicit check starts one request")
	verify(_button(station,"Check official release").disabled and not _button(station,"Cancel check").disabled,"one in-flight request and explicit cancel")
	var asset_name := Update.expected_asset(Update.EDITION,OS.get_name(),Engine.get_architecture_name())
	var fixture_release := _release("v999.1.0",[_asset(asset_name,"v999.1.0")],"[url]plain publisher words[/url]")
	fixture.resolve(JSON.stringify(fixture_release).to_utf8_buffer())
	verify(fixture.arguments == [build_version,OS.get_name(),Engine.get_architecture_name(),Update.EDITION] and not fixture.waiting,"actual edition, platform, architecture and build version passed")
	verify(_shows(station,"Latest published stable tag: v999.1.0") and _shows(station,"[url]plain publisher words[/url]"),"publisher metadata shown as plain label text")
	if not asset_name.is_empty():
		verify(_shows(station,"Matching archive: " + asset_name) and _shows(station,"not verified"),"matching but unverified archive is visibly labelled")
	verify(_press(station,"Check official release") and fixture.started == 2,"manual recheck only")
	verify(_press(station,"Cancel check") and fixture.cancelled == 1 and _shows(station,"cancelled"),"cancel button stops request")
	verify(_press(station,"Check official release") and fixture.started == 3,"check before leaving")
	verify(_press(station,"Back to comfort settings") and fixture.cancelled == 2 and not fixture.waiting,"leaving panel cancels in-flight check")
	verify(_press(station,"System Update Center") and fixture.started == 3,"reopening never polls")
	verify(_press(station,"Check official release"),"explicit final no-release check")
	fixture.resolve(empty,404)
	verify(_shows(station,"No public stable release") and not _shows(station,"Matching archive:"),"no-release response replaces prior offer")
	verify(JSON.stringify(station.profile.state) == before,"read-only update activity changes no profile data")
	if failures == 0: print("GODOT_UPDATE_CENTER_OK:%d" % checks)
	quit(0 if failures == 0 else 1)

func _button(station: Node, label: String) -> Button:
	for control: Node in station.features.get_children():
		if control is Button and control.text == label: return control
	return null

func _press(station: Node, label: String) -> bool:
	var button := _button(station,label)
	if button == null or button.disabled: return false
	button.pressed.emit()
	return true

func _shows(station: Node, words: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Label and control.text.contains(words): return true
	return false
