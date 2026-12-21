extends SceneTree
## Copy rehearsal stages, one engine process each, all against the same disposable profile.
## "seed" builds one approved CROSSROADS canon entry and one ABYSSAL citation through the real
## screens at the mall, and needs no display. The four copy stages need a real X11 display
## server. Each opens the reviewed export, tells the driver where its copy button is on the
## screen, and waits for the driver's pointer click. Nothing here presses a copy button or
## writes the clipboard. The two "-stale" stages make the one direct store call in this file,
## to change what would be exported while its review is still on screen.

const Station = preload("res://Main.tscn")
const COAST := "Lantern Coast"
const BELL := "The Tide Bell"
const FIRST := "The bell rings twice before a storm — für Zoë, 潮."
const NOTE := "Harbor ledger"
const SOURCE := "Harbor ledger, night shift\n\n12 lanterns were issued to the night crew — naïve count, 灯.\nOnly 9 lanterns came back at dawn."
const CLAIM := "12 lanterns were issued to the night crew — naïve count, 灯"
const WORLDS := {
	"crossroads": {"door":"CROSSROADS story depot", "open":[COAST,"Preview current canon export"],
		"review":"CROSSROADS · Review Canon Export", "copy":"Copy reviewed canon as JSON",
		"copied":"Reviewed canon copied to your clipboard.", "refused":"Canon changed. Preview the export again."},
	"abyssal": {"door":"ABYSSAL evidence archive", "open":["Preview citation report"],
		"review":"ABYSSAL · Review citation report", "copy":"Copy this report as JSON",
		"copied":"Citation report copied.", "refused":"Citations changed. Review a fresh report."}}
const WAIT_MSEC := 20000

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() != 3 or args[0] != "--clipboard-x11-stage" or core.profile.read_only:
		printerr("Clipboard stage needs a stage name and a link folder, and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	var ok := false
	var parts := args[1].split("-")
	if args[1] == "seed": ok = _seed(station)
	elif parts.size() == 2 and WORLDS.has(parts[0]) and parts[1] in ["copy","stale"]:
		ok = await _offer(station,args[2],parts[0],parts[1] == "stale")
	if ok: print("CLIPBOARD_X11_OK:" + args[1])
	else: printerr("Clipboard stage failed: ", args[1], " | ", station.title.text, " | ", station.status.text)
	quit(0 if ok else 1)

# One universe with one character and one approved entry; one pasted source and one quote from it.
func _seed(station: Node) -> bool:
	if station.multiverse.visitor("you").world != "mall": return false
	station._world_panel()
	if not _press(station,WORLDS.crossroads.door) or not _type(station,COAST) or not _press(station,"Create universe"): return false
	if not _type(station,"June") or not _press(station,"Add fictional character") or not _press(station,"Write draft"): return false
	if not _type(station,BELL) or not _page(station,FIRST) or not _tick(station,"Known to June once approved"): return false
	if not _press(station,"Save draft locally") or not _press(station,"draft · r1 · " + BELL) or not _press(station,"Preview canon approval"): return false
	if not _press(station,"Approve exact revision as canon") or station.status.text != "Local canon saved.": return false
	station._world_panel()
	if not _press(station,WORLDS.abyssal.door) or not _press(station,"Review pasted source"): return false
	if not _type(station,NOTE) or not _page(station,SOURCE) or not _press(station,"Preview source import") or not _press(station,"Save source locally"): return false
	var picks := []
	var line: SpinBox = null
	for control: Node in station.features.get_children():
		if control is OptionButton: picks.append(control)
		if control is SpinBox: line = control
	if picks.size() != 2 or line == null or not _page(station,CLAIM): return false
	picks[1].select(2)
	line.value = 3
	if not _press(station,"Preview citation") or not _press(station,"Save citation locally"): return false
	return station.status.text == "Local citation saved. No external verification performed."

# Open the review, say where the copy button is on the screen, wait for the driver to click it,
# report what the screen then says, and stay open until the driver has read the clipboard.
func _offer(station: Node, link: String, world: String, stale: bool) -> bool:
	var names: Dictionary = WORLDS[world]
	var step := world + ("-stale" if stale else "-copy")
	if DisplayServer.get_name() != "X11": return _fail("the display server is %s, not X11" % DisplayServer.get_name())
	if station.multiverse.visitor("you").world != "mall": return false
	station._world_panel()
	if not _press(station,names.door): return false
	for caption: String in names.open:
		if not _press(station,caption): return false
	var shown := _text(station)
	if station.title.text != names.review or shown == null or shown.editable: return false
	var payload := shown.text
	if stale:
		var changed: Dictionary = station.crossroads_panel.store.create_character(1,"Wren") if world == "crossroads" \
			else station.abyssal_panel.store.remove_citation(1)
		if not changed.get("ok",false): return _fail("could not change the saved %s record" % world)
	var button: Button = null
	for control: Node in station.features.get_children():
		if control is Button and control.text == names.copy and not control.disabled: button = control
	if button == null: return _fail("no enabled button says " + names.copy)
	var scroll := station.features.get_parent() as ScrollContainer
	if scroll == null: return _fail("the side panel does not scroll")
	for frame in 3: await process_frame
	scroll.ensure_control_visible(button)
	for frame in 3: await process_frame
	var box := button.get_global_rect()
	if not button.is_visible_in_tree() or not scroll.get_global_rect().encloses(box) or not root.get_visible_rect().encloses(box):
		return _fail("the copy button is laid out at %s, outside the window" % box)
	var at: Vector2 = button.get_screen_transform() * (button.size / 2.0)
	station.status.text = ""
	if not _tell(link,step + "-target",{"x":roundi(at.x),"y":roundi(at.y),"shown":payload}): return false
	var expected: String = names.refused if stale else names.copied
	var deadline := Time.get_ticks_msec() + WAIT_MSEC
	while station.status.text.is_empty() and Time.get_ticks_msec() < deadline: await process_frame
	if station.status.text != expected:
		return _fail("after the click the status line says '%s'; the button is at %s, the pointer at %s, over %s" % [
			station.status.text, at, DisplayServer.mouse_get_position(), root.gui_get_hovered_control()])
	if _text(station) == null or _text(station).text != payload or station.title.text != names.review: return false
	if not _tell(link,step + "-pressed",{"status":station.status.text}): return false
	while not FileAccess.file_exists(link.path_join(step + "-read")) and Time.get_ticks_msec() < deadline: await process_frame
	return FileAccess.file_exists(link.path_join(step + "-read"))

# Leave one JSON message for the driver, whole or not at all.
func _tell(link: String, name: String, message: Dictionary) -> bool:
	var draft := link.path_join(name + ".tmp")
	var file := FileAccess.open(draft,FileAccess.WRITE)
	if file == null: return _fail("could not write " + draft)
	file.store_string(JSON.stringify(message))
	file.close()
	return DirAccess.rename_absolute(draft,link.path_join(name + ".json")) == OK or _fail("could not publish " + name)

func _fail(why: String) -> bool:
	printerr("Clipboard stage: ", why)
	return false

func _type(station: Node, words: String) -> bool:
	for control: Node in station.features.get_children():
		if control is LineEdit:
			control.text = words
			return true
	return false

func _page(station: Node, words: String) -> bool:
	var page := _text(station)
	if page == null or not page.editable: return false
	page.text = words
	return true

func _tick(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is CheckBox and control.text == caption:
			control.button_pressed = true
			return true
	return false

func _text(station: Node) -> TextEdit:
	for control: Node in station.features.get_children():
		if control is TextEdit: return control
	return null

func _press(station: Node, caption: String) -> bool:
	for control: Node in station.features.get_children():
		if control is Button and not (control is OptionButton) and not (control is CheckBox) and not control.disabled and control.text == caption:
			control.pressed.emit()
			return true
	return false
