extends SceneTree
## Run with -- --hr-smoke to use an isolated profile. Holds the Station Finder to the rows and questions
## the Electron edition's own test reads, then finds and opens every kind of row through the page, with
## keys. Never sends a model request.
const Station = preload("res://Main.tscn")
const Finder = preload("res://src/station_finder.gd")

var said := PackedStringArray()
var finished := false

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	if not "--hr-smoke" in OS.get_cmdline_user_args():
		quit(1)
		return
	_shared()
	var station := Station.instantiate()
	root.add_child(station)
	await _check(station)
	# A script error ends the check early and says nothing by itself.
	_need(finished,"The check did not reach its end.")
	for problem in said: printerr(problem)
	print("GODOT_STATION_FINDER_OK" if said.is_empty() else "GODOT_STATION_FINDER_FAILED")
	quit(0 if said.is_empty() else 1)

func _need(what: bool, message: String) -> void:
	if not what: said.append(message)

func _shared() -> void:
	var shared: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/station-finder.json"))
	var rows: Array = []
	for row: Dictionary in shared.rows:
		var made := Finder.entry(row.kind,row.key,row.label,row.code,row.words)
		_need(made.search == row.search,"%s folds as %s" % [row.key,made.search])
		rows.append(made)
	for question: Dictionary in shared.questions:
		var found: Array = Finder.matches(rows,question.typed).map(func(row: Dictionary) -> String: return row.key)
		_need(found == question.found,"%s finds %s" % [JSON.stringify(question.typed),found])
	_need(shared.questions.size() > 20,"The shared questions are missing.")

func _key(code: Key, control := false, letter := "") -> void:
	for down: bool in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.physical_keycode = code
		event.ctrl_pressed = control and not OS.has_feature("macos")
		event.meta_pressed = control and OS.has_feature("macos")
		event.pressed = down
		if down and not letter.is_empty(): event.unicode = letter.unicode_at(0)
		root.push_input(event)
	await process_frame

func _type(words: String) -> void:
	for letter: String in words: await _key(OS.find_keycode_from_string(letter.to_upper()),false,letter)

func _open(station: Node) -> LineEdit:
	await _key(KEY_K,true)
	var at := root.gui_get_focus_owner()
	_need(station.title.text == "Find" and at is LineEdit and at.get_parent() == station.features,"Control+K did not open the finder with the keyboard in its box, but on %s" % at)
	return at as LineEdit

func _names(station: Node) -> Array:
	return station.station_finder.found.get_children().map(func(button: Node) -> String: return button.text)

func _check(station: Node) -> void:
	await process_frame
	var hired: Dictionary = station.multiverse.roster.hire("Zoë Quay","June")
	_need(hired.get("ok",false),"Nobody was hired: %s" % hired)
	var finder: RefCounted = station.station_finder
	var box := await _open(station)
	if box == null: return
	var every: int = finder.rows.size()
	_need(finder.shown.size() == every and finder.count.text == "%d matches" % every,"An empty box does not list everything: " + finder.count.text)
	# With real keys: the first match on Enter.
	var before := FileAccess.get_file_as_string(station.profile.path)
	await _type("poolnet")
	_need(not before.is_empty() and FileAccess.get_file_as_string(station.profile.path) == before,"Typing changed the saved profile.")
	_need(_names(station) == ["Page · POOLNET focus sanctuary"] and finder.count.text == "1 match","Typing poolnet lists %s" % [_names(station)])
	await _key(KEY_ENTER)
	_need(station.title.text.contains("POOLNET"),"Enter opened " + station.title.text)
	# Down from the box, then Enter on the row.
	box = await _open(station)
	await _type("04")
	_need(_names(station)[0] == "District · The Archive","A district's number lists %s" % [_names(station)])
	await _key(KEY_DOWN)
	_need(root.gui_get_focus_owner() == finder.found.get_child(0),"Down does not go to the first match.")
	await _key(KEY_ENTER)
	_need(station.selected == "archive" and station.title.text == "04  The Archive","The district was not opened, but " + station.title.text)
	_need(root.gui_get_focus_owner() != null,"The keyboard is nowhere on the district's page.")
	# A name typed without its accent, and nobody else's page.
	box = await _open(station)
	box.text = "@zoe"
	box.text_changed.emit(box.text)
	_need(finder.shown.size() == 1 and _names(station)[0].begins_with("Crew · Zoë Quay"),"@zoe lists %s" % [_names(station)])
	box.text_submitted.emit(box.text)
	_need(station.open_chat == str(finder.rows.back().key).trim_prefix("Crew:"),"The crew page is not theirs.")
	# What finds nothing opens nothing and says what to try.
	box = await _open(station)
	box.text = "res://src/station.gd"
	box.text_changed.emit(box.text)
	_need(finder.shown.is_empty() and finder.count.text == Finder.NONE and _names(station).is_empty(),"An unknown name lists %s" % [_names(station)])
	box.text_submitted.emit(box.text)
	_need(station.title.text == "Find" and is_instance_valid(box) and box.is_inside_tree(),"Enter with no match left the page.")
	# Every row opens a page, and never leaves the finder standing.
	for at: int in every:
		finder.open(station)
		var row: Dictionary = finder.rows[at]
		var children: Array = station.features.get_children()
		finder._go(row)
		await process_frame
		_need(station.title.text != "Find" and not station.features.get_children().is_empty() and not station.features.get_children().any(func(child: Node) -> bool: return child in children),row.key + " opened no page")
	_need(finder.rows.size() == every,"The rows changed: %d, then %d" % [every,finder.rows.size()])
	# The World Directory ends with the same page, for a keyboard that cannot hold two keys.
	station._world_panel()
	var last: Node = station.features.get_child(-1)
	_need(last is Button and last.text == Finder.ENTRY,"The World Directory does not end with the finder.")
	last.pressed.emit()
	_need(station.title.text == "Find","The World Directory's button did not open the finder.")
	finished = true
