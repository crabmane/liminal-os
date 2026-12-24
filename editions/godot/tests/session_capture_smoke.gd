extends SceneTree
## Run with -- --hr-smoke to use an isolated profile. One exported session file: what is counted in it is
## held to fixtures/capture-parity.json, which the Electron edition's own counter is held to as well
## (test/session-import.test.js); a file that may not be read is refused; and the page shows counts and
## times only, and saves nothing. The files are written here. No model, network or shell.
const Station = preload("res://Main.tscn")
const Capture = preload("res://src/session_capture.gd")
const Page = preload("res://src/session_capture_panel.gd")
const HELD := "user://capture-smoke"
var said := PackedStringArray()
var finished := false

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	if not "--hr-smoke" in OS.get_cmdline_user_args():
		quit(1)
		return
	DirAccess.make_dir_absolute(HELD)
	_parity()
	_bounds()
	var station := Station.instantiate()
	root.add_child(station)
	_screen(station)
	for name: String in DirAccess.get_files_at(HELD): DirAccess.remove_absolute(HELD.path_join(name))
	DirAccess.remove_absolute(HELD)
	# A script error ends the check early and says nothing by itself.
	if not finished: said.append("The check did not reach its end.")
	for problem in said: printerr(problem)
	print("GODOT_SESSION_CAPTURE_OK" if said.is_empty() else "GODOT_SESSION_CAPTURE_FAILED")
	quit(0 if said.is_empty() else 1)

func _need(what: bool, message: String) -> void:
	if not what: said.append(message)

func _plain(value: Variant) -> String:
	return JSON.stringify(JSON.parse_string(JSON.stringify(value)),"",true)

func _cases() -> Array:
	return JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/capture-parity.json")).cases

func _write(name: String, bytes: PackedByteArray) -> String:
	var file := FileAccess.open(HELD.path_join(name),FileAccess.WRITE)
	file.store_buffer(bytes)
	file.close()
	return ProjectSettings.globalize_path(HELD.path_join(name))

func _parity() -> void:
	var cases := _cases()
	_need(cases.size() > 30,"There are %d cases." % cases.size())
	for case: Dictionary in cases:
		var found := Capture.count(str(case.text).to_utf8_buffer(),case.tool)
		_need(_plain(found) == _plain(case.found),"%s as %s:\n%s\n%s" % [case.name,case.tool,_plain(found),_plain(case.found)])

func _error(found: Dictionary) -> String: return str(found.get("error",""))

func _bounds() -> void:
	var line := "{\"type\":\"error\"}\n"
	_need(Capture.count(line.repeat(5000).to_utf8_buffer(),"codex").get("totalEvents") == 5000,"5,000 lines were refused.")
	_need(_error(Capture.count(line.repeat(5001).to_utf8_buffer(),"codex")).contains("line or record limit"),"5,001 lines were read.")
	var long := "{\"type\":\"error\",\"text\":\"%s\"}"
	_need(Capture.count((long % "x".repeat(131072 - long.length() + 2)).to_utf8_buffer(),"codex").get("totalEvents") == 1,"The longest line was refused.")
	_need(_error(Capture.count((long % "x".repeat(131073 - long.length() + 2)).to_utf8_buffer(),"codex")).contains("line or record limit"),"A longer line was read.")
	_need(_error(Capture.count(line.to_utf8_buffer() + PackedByteArray([0xFF,10]),"codex")) == "The transcript is not UTF-8 on line 2.","Broken text was read.")
	_need(_error(Capture.count("{\"type\":\"error\"}".to_utf8_buffer() + PackedByteArray([0]),"codex")) == "Invalid JSONL record on line 1.","A null byte was read.")
	_need(_error(Capture.count(line.to_utf8_buffer(),"other")) == "Choose Claude Code or Codex.","Another tool's file was read.")
	var good := _write("good.jsonl",line.to_utf8_buffer())
	_need(Capture.read(good,"codex").get("totalEvents") == 1 and FileAccess.get_file_as_string(good) == line,"A good file was refused or changed.")
	_need(_error(Capture.read(_write("good.txt",line.to_utf8_buffer()),"codex")) == "Choose one local .jsonl file." and _error(Capture.read("good.jsonl","codex")) == "Choose one local .jsonl file." and _error(Capture.read(HELD.path_join("good.jsonl"),"codex")) == "Choose one local .jsonl file.","A file of another kind or place was read.")
	_need(_error(Capture.read(good.get_base_dir().path_join("none.jsonl"),"codex")) == "This file could not be opened.","A file that is not there was read.")
	var large := PackedByteArray()
	large.resize(1048577)
	large.fill(10)
	_need(_error(Capture.read(_write("large.jsonl",large),"codex")).contains("1 MiB"),"A file over 1 MiB was read.")
	if OS.get_name() == "Windows": return
	var link := good.get_base_dir().path_join("link.jsonl")
	_need(DirAccess.open(HELD).create_link(good,link) == OK and _error(Capture.read(link,"codex")).begins_with("This is a link"),"A link was followed.")

func _captions(station: Node) -> Array:
	return station.features.get_children().filter(func(item: Node) -> bool: return item is Button and not item.is_queued_for_deletion()).map(func(item: Button) -> String: return item.text)

func _press(station: Node, caption: String) -> void:
	for item: Node in station.features.get_children():
		if item is Button and not item.is_queued_for_deletion() and item.text == caption and not item.disabled:
			item.pressed.emit()
			return
	said.append("Missing action " + caption)

func _reads(station: Node) -> Array:
	return station.features.get_children().filter(func(item: Node) -> bool: return item is Label and not item.is_queued_for_deletion()).map(func(item: Label) -> String: return item.text)

func _screen(station: Node) -> void:
	var before := _plain(station.profile.state)
	station._usage_panel()
	_press(station,Page.HEADING)
	_need(_reads(station) == [Page.HEADING,Page.NOTE,Page.LIMITS] and _captions(station) == ["Written by Claude Code",Page.PICK,Page.BACK],"The page is: %s %s" % [_reads(station),_captions(station)])
	var run: Dictionary = _cases().filter(func(case: Dictionary) -> bool: return case.tool == "claude" and case.found.get("errorResults") == 1.0)[0]
	var path := _write("private-name.jsonl",str(run.text).to_utf8_buffer())
	station.capture_panel.review(station,path)
	_need(_reads(station) == [Page.HEADING,"Read only this file, once, as a Claude Code capture?",path] and root.gui_get_focus_owner() != null and root.gui_get_focus_owner().text == Page.READ,"The question is: " + str(_reads(station)))
	_press(station,Page.READ)
	_need(_reads(station) == [Page.HEADING,"Claude Code · 7 records · 1 unrecognized","system: 1 · assistant: 1 · user: 1 · result: 2 · stream_event: 1","2026-12-12T12:21:00.000Z to 2026-12-12T12:21:01.000Z (2 timestamped records)","1 successful result records · 1 error result records"],"The counts are: " + str(_reads(station)))
	_need(not "\n".join(PackedStringArray(_reads(station))).contains("secret") and station.status.text == "Counted. Nothing from the file was kept.","More than counts is told: " + station.status.text)
	_press(station,"Count another file")
	for item: Node in station.features.get_children():
		if item is OptionButton and not item.is_queued_for_deletion():
			item.select(1)
			item.item_selected.emit(1)
	station.capture_panel.review(station,path)
	_press(station,Page.READ)
	_need(_reads(station) == [Page.HEADING,"No supported Codex events found. Choose a Codex JSONL stdout capture."] and station.status.text == _reads(station)[1],"The wrong tool is told as: " + str(_reads(station)))
	_press(station,Page.BACK)
	_need(_reads(station)[0] == "Usage and request limits" and _plain(station.profile.state) == before,"The way back is wrong, or something was saved.")
	finished = true
