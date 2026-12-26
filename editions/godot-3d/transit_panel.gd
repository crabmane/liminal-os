extends PanelContainer
## Explicit session-local fictional transfer for the human visitor only.
signal close_requested
const RIDE_MS := 3000
const ROUTES := ["arrival","courtyard","transit.station","commercial.assets","forgotten.reflection"]
const LABELS := ["Central arrival","Courtyard","Transit station","Retail sample aisle","Curtain Archive"]
var route: OptionButton
var board_button: Button
var close_button: Button
var status: Label
var _check: Callable
var _arrive: Callable
var _destination := ""
var _due := 0

func bind(check: Callable, arrive: Callable) -> void:
	_check = check
	_arrive = arrive

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var margin := MarginContainer.new()
	for side in ["left","right","top","bottom"]: margin.add_theme_constant_override("margin_"+side,16)
	add_child(margin)
	var content := VBoxContainer.new()
	content.add_theme_constant_override("separation",8)
	margin.add_child(content)
	var heading := Label.new()
	heading.text = "ETERNAL TRANSIT · Local transfer station"
	content.add_child(heading)
	var notice := Label.new()
	notice.text = "Choose a fictional three-second transfer for your visitor, not a real train or agent trip. Arrival requires a clear approach. Closing or Escape cancels. Nothing is saved; instant travel and all tools stay available in the directory."
	notice.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	content.add_child(notice)
	route = OptionButton.new()
	route.accessibility_name = "Fictional visitor transfer destination"
	for label in LABELS: route.add_item(label)
	content.add_child(route)
	board_button = Button.new()
	board_button.text = "Board local transfer"
	board_button.pressed.connect(_board)
	content.add_child(board_button)
	status = Label.new()
	status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	content.add_child(status)
	close_button = Button.new()
	close_button.text = "Close transit desk"
	close_button.pressed.connect(func() -> void: close_requested.emit())
	content.add_child(close_button)
	var ring: Array[Control] = [route,board_button,close_button]
	for i in ring.size():
		ring[i].focus_next = ring[i].get_path_to(ring[(i+1)%ring.size()])
		ring[i].focus_previous = ring[i].get_path_to(ring[(i-1+ring.size())%ring.size()])
	hide()

func open() -> void:
	_reset()
	route.select(0)
	status.text = "No transfer boarded. Choose a destination and board explicitly."
	show()
	route.grab_focus()

func close() -> void:
	_reset()
	hide()

func is_open() -> bool:
	return visible

func _reset() -> void:
	_due = 0
	_destination = ""
	route.disabled = false
	board_button.disabled = false
	close_button.text = "Close transit desk"

func _board() -> void:
	if not is_open() or _due != 0 or route.selected < 0 or route.selected >= ROUTES.size() or not _check.is_valid(): return
	var destination: String = ROUTES[route.selected]
	if not _check.call(destination):
		status.text = "Boarding refused: destination approach obstructed or unavailable."
		return
	_destination = destination
	_due = Time.get_ticks_msec()+RIDE_MS
	route.disabled = true
	board_button.disabled = true
	close_button.text = "Cancel fictional transfer"
	close_button.grab_focus()
	status.text = "Fictional transfer boarded · 3 seconds remaining."

func _process(_delta: float) -> void:
	if not is_open() or _due == 0: return
	var remaining := _due-Time.get_ticks_msec()
	if remaining > 0:
		status.text = "Fictional transfer boarded · %d second(s) remaining." % ceili(remaining/1000.0)
		return
	var destination := _destination
	_reset()
	if not _arrive.is_valid() or not _arrive.call(destination):
		status.text = "Arrival refused: destination approach obstructed or unavailable. Visitor unchanged."
		route.grab_focus()
