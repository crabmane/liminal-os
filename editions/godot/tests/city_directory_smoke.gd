extends SceneTree
const Station = preload("res://Main.tscn")
const City = preload("res://src/city_directory.gd")
const LayoutReview = preload("res://src/retail_layout_review.gd")
var failures := PackedStringArray()

func _initialize() -> void:
	_run.call_deferred()

func need(ok: bool, message: String) -> void:
	if not ok: failures.append(message)

func key(station: Node, code: Key, ctrl: bool = false) -> void:
	for pressed in [true,false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.ctrl_pressed = ctrl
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
		need(labels(station).contains("No city shortcuts offered") and button(station,"Open 2D local Archive") == null and button(station,"Open 2D Crew Quarters") == null and button(station,"Open 2D System Update Center") == null and button(station,"Review pasted 3D Retail layout") == null,"Malformed registry offered shortcuts.")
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
	if not invalid: await _review_layout(station)
	need(tab_to(station,"Back to World Directory"),"Return action inaccessible.")
	key(station,KEY_ENTER)
	need(station.title.text == "Multiverse World Directory","City return failed.")
	need(station.profile.state == prior,"City reference changed profile.")
	need(FileAccess.file_exists(station.profile.path) == old_exists and (not old_exists or FileAccess.get_file_as_bytes(station.profile.path) == old_bytes),"City reference wrote profile.")
	for fail in failures: printerr(fail)
	if failures.is_empty(): print("GODOT_2D_CITY_DIRECTORY_OK")
	quit(0 if failures.is_empty() else 1)

func type_text(station: Node,text: String) -> void:
	for i in text.length():
		for pressed in [true,false]:
			var event:=InputEventKey.new()
			event.unicode=text.unicode_at(i)
			event.pressed=pressed
			station.get_viewport().push_input(event)

func _review_layout(station: Node) -> void:
	need(tab_to(station,"Review pasted 3D Retail layout"),"Portable review unavailable through City reference.")
	key(station,KEY_ENTER)
	need(station.title.text=="Retail · portable layout review" and station.retail_layout_source.has_focus(),"Review entry/focus failed.")
	var source: TextEdit=station.retail_layout_source
	var summary: Label=station.retail_layout_summary
	var diagram: Control=station.retail_layout_diagram
	var canonical:='{"decor":"quiet-plaza","retail":"display-counters","seed":731,"version":3}'
	type_text(station,canonical)
	need(source.text==canonical,"Actual typed canonical JSON changed.")
	key(station,KEY_TAB)
	need(station.get_viewport().gui_get_focus_owner()==button(station,"Review layout (read-only)"),"Review button unreachable by keyboard.")
	await process_frame
	key(station,KEY_ENTER)
	await process_frame
	need(diagram.visible and diagram.reviewed=={"version":3,"seed":731,"decor":"quiet-plaza","retail":"display-counters"} and summary.text.contains("Seed 731") and summary.text.contains("Furniture · X 30.0 / Z 19.0"),"Exact parsed v3 review or schematic missing.")
	need(LayoutReview.bays(731).size()==6 and LayoutReview.furniture("display-counters").size()==2,"Wrong room geometry.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		await process_frame
		await process_frame
		# Existing station panel scrolls vertically; keyboard focus must
		# remain inside its scrolling viewport, not hidden by other tools.
		for caption in ["Clear pasted layout","Back to City directory","Review layout (read-only)"]:
			need(tab_to(station,caption),"Portable layout action inaccessible "+caption)
			await process_frame
			await process_frame
			var bounds: Rect2=station.features.get_parent().get_global_rect()
			var actual: Rect2=station.get_viewport().gui_get_focus_owner().get_global_rect()
			need(actual.position.x>=bounds.position.x-1 and actual.end.x<=bounds.end.x+1 and actual.position.y>=bounds.position.y-1 and actual.end.y<=bounds.end.y+1,"Portable control clipped "+caption+" "+str(size))
		need(diagram.size.x>0 and diagram.size.y>=190,"Schematic lacks drawable area.")
	# Same-frame focus and edit invalidates prior result before Tab.
	source.grab_focus()
	key(station,KEY_A,true);type_text(station,"x")
	key(station,KEY_TAB)
	need(summary.text.is_empty() and not diagram.visible and diagram.reviewed.is_empty(),"Stale diagram after edit.")
	for bad in [canonical+" ",canonical.replace("731","0731"),canonical.replace("731","731.0"),canonical.replace('"version":3','"seed":731,"version":3'),canonical.replace('"retail":"display-counters"','"path":"../../secret.txt"'),canonical.replace("display-counters","unknown"),canonical.replace("quiet-plaza","unknown"),canonical.replace("731","10000"),"x".repeat(129),canonical+"\n",canonical.replace("731","-1"),canonical.replace("731","true")]:
		source.grab_focus();source.text=bad
		await process_frame
		key(station,KEY_TAB);key(station,KEY_ENTER)
		need(not diagram.visible and diagram.reviewed.is_empty() and not LayoutReview.decode(bad).has("seed"),"Hostile or malformed layout accepted.")
	for good in ['{"seed":0,"version":1}','{"decor":"minimal","seed":9999,"version":2}',canonical]:
		source.grab_focus();source.text=good
		await process_frame
		key(station,KEY_TAB);key(station,KEY_ENTER)
		need(diagram.visible and diagram.reviewed==LayoutReview.decode(good),"Canonical existing version refused.")
	# Real F6 navigation discards the prior pasted text, summary and undo,
	# then original City reference routes are still available.
	key(station,KEY_F6)
	need(source.text.is_empty() and not source.has_undo() and summary.text.is_empty() and diagram.reviewed.is_empty(),"Leaving by F6 retained review text or undo.")
	need(station.title.text=="Multiverse World Directory","F6 did not exit portable review.")
	need(tab_to(station,"Infinite City · cross-edition directory"),"City reference return unreachable.")
	key(station,KEY_ENTER)
	need(station.title.text=="Infinite City · directory","Original City directory return failed.")
	root.size=Vector2i(960,600)
