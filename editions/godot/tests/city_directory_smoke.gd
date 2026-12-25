extends SceneTree
const Station = preload("res://Main.tscn")
const City = preload("res://src/city_directory.gd")
var failures := PackedStringArray()

func _initialize() -> void:
	_run.call_deferred()

func need(ok: bool, message: String) -> void:
	if not ok: failures.append(message)

func key(station: Node, code: Key) -> void:
	for pressed in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.pressed = pressed
		station.get_viewport().push_input(event)

func tab_to(station: Node, text: String) -> bool:
	for step in range(100):
		var focus := station.get_viewport().gui_get_focus_owner()
		if focus is Button and not focus is OptionButton and focus.text == text: return true
		key(station,KEY_TAB)
	return false

func button(station: Node, text: String) -> Button:
	for c in station.features.get_children():
		if c is Button and c.text == text: return c
	return null

func labels(station: Node) -> String:
	var out := ""
	for c in station.features.get_children():
		if c is Label: out += c.text + "\n"
	return out

func open_city(station: Node) -> void:
	key(station,KEY_F6)
	need(station.title.text == "Multiverse World Directory","F6 did not open original world directory.")
	need(station.get_viewport().gui_get_focus_owner() is OptionButton,"Old directory initial focus changed.")
	need(button(station,"Shared Command Mode") != null and button(station,"Shared Archive") != null,"Original tools lost.")
	need(tab_to(station,"Infinite City · cross-edition directory"),"City directory inaccessible by Tab.")
	key(station,KEY_ENTER)
	need(station.title.text == "Infinite City · directory","City directory not opened.")

func _run() -> void:
	root.size = Vector2i(960,600)
	var station: Node = Station.instantiate()
	root.add_child(station)
	await process_frame
	var prior: Dictionary = station.profile.state.duplicate(true)
	var old_bytes := FileAccess.get_file_as_bytes(station.profile.path) if FileAccess.file_exists(station.profile.path) else PackedByteArray()
	var old_exists := FileAccess.file_exists(station.profile.path)
	open_city(station)
	await process_frame
	var invalid := "invalid" in OS.get_cmdline_user_args()
	if invalid:
		need(City.read_bundled().is_empty(),"Altered registry accepted.")
		need(labels(station).contains("No city shortcuts offered") and button(station,"Open 2D local Archive") == null and button(station,"Open 2D Crew Quarters") == null and button(station,"Open 2D System Update Center") == null,"Malformed registry offered shortcuts.")
	else:
		var registry := City.read_bundled()
		need(registry.get("districts",[]).size() == 12 and registry.get("buildings",[]).size() == 13,"Bundled canonical registry absent.")
		for bad in ["{}", "{bad", FileAccess.get_file_as_string(City.PATH)+" ", FileAccess.get_file_as_string(City.PATH).replace('"archive"','"shell"'),"x".repeat(8193)]:
			need(City.decode(bad.to_utf8_buffer()).is_empty(),"Noncanonical registry accepted.")
		need(labels(station).contains("X -6 / Z 60") and labels(station).contains("X 6 / Z 72") and labels(station).contains("3D only") and labels(station).contains("3D-only CORE observer") and labels(station).contains("Forgotten District") and labels(station).contains("X 34 / Z 118") and labels(station).contains("3D-only Memory annex") and labels(station).contains("no shared AI memory") and labels(station).contains("X -34 / Z 118") and labels(station).contains("3D-only Technology annex") and labels(station).contains("No device inventory or telemetry") and labels(station).contains("X -4 / Z 152") and labels(station).contains("3D-only Agent annex") and labels(station).contains("no office assignment") and labels(station).contains("X 10 / Z 152") and labels(station).contains("3D-only Research annex") and labels(station).contains("No source fetch") and labels(station).contains("X 40 / Z 150") and labels(station).contains("3D-only Enterprise annex") and labels(station).contains("No shared profile") and labels(station).contains("X 36 / Z 22") and labels(station).contains("3D-only Retail annex") and labels(station).contains("Not user filesystem") and labels(station).contains("X -36 / Z 22") and labels(station).contains("3D-only Curtain Archive") and labels(station).contains("X 24 / Z 97") and labels(station).contains("3D-only visitor transfer station") and labels(station).contains("X 28 / Z 70") and labels(station).contains("3D-only Broadcast studio"),"Coordinate/edition/planned limitations absent.")
		for item in [{"button":"Open 2D local Archive","result":"Archive · stored in this Godot profile"},{"button":"Open 2D Crew Quarters","result":"Crew Quarters · optional model chat"},{"button":"Open 2D System Update Center","result":"System Update Center"}]:
			need(tab_to(station,item.button),"City tool inaccessible by keyboard: " + item.button)
			await process_frame
			var focused := station.get_viewport().gui_get_focus_owner()
			var scroll: ScrollContainer = station.features.get_parent()
			await process_frame
			var bounds := scroll.get_global_rect()
			var actual := focused.get_global_rect()
			need(actual.position.x >= bounds.position.x-1 and actual.end.x <= bounds.end.x+1 and actual.position.y >= bounds.position.y-1 and actual.end.y <= bounds.end.y+1,"Compact tool control offscreen or clipped.")
			key(station,KEY_ENTER)
			need(labels(station).contains(item.result) or station.title.text == item.result,"Actual local tool did not open: " + item.button)
			need(not station.update_checker.waiting,"Tool opening initiated network.")
			if item.button == "Open 2D System Update Center":
				need(tab_to(station,"Back to City directory"),"Update return to city inaccessible.")
				key(station,KEY_ENTER)
				need(station.title.text == "Infinite City · directory" and not station.update_checker.waiting,"Update return failed.")
			else:
				open_city(station)
			await process_frame
	need(tab_to(station,"Back to World Directory"),"Return action inaccessible.")
	key(station,KEY_ENTER)
	need(station.title.text == "Multiverse World Directory","City return failed.")
	need(station.profile.state == prior,"City reference changed profile.")
	need(FileAccess.file_exists(station.profile.path) == old_exists and (not old_exists or FileAccess.get_file_as_bytes(station.profile.path) == old_bytes),"City reference wrote profile.")
	for fail in failures: printerr(fail)
	if failures.is_empty(): print("GODOT_2D_CITY_DIRECTORY_OK")
	quit(0 if failures.is_empty() else 1)
