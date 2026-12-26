extends PanelContainer
signal close_requested
var radio: AudioStreamPlayer
var play_button: Button
var pause_button: Button
var stop_button: Button
var volume: HSlider
var close_button: Button
var status: Label

func bind(player: AudioStreamPlayer) -> void:
	radio=player

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var margin:=MarginContainer.new()
	for side: String in ["left","top","right","bottom"]: margin.add_theme_constant_override("margin_"+side,16)
	add_child(margin)
	var board:=VBoxContainer.new()
	board.add_theme_constant_override("separation",8)
	margin.add_child(board)
	var title:=Label.new()
	title.text="DREAM RADIO · 88.7"
	board.add_child(title)
	var notice:=Label.new()
	notice.text="Fictional Bossa Nova dial: Skylight at 88.7, original offline instrumental loop. No real broadcast, account, or network. Audio continues while exploring; return here to stop it."
	notice.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	board.add_child(notice)
	status=Label.new()
	status.accessibility_live=AccessibilityServer.LIVE_POLITE
	board.add_child(status)
	play_button=_button(board,"Play / resume",func(): radio.listen())
	pause_button=_button(board,"Pause",func(): radio.pause_listening())
	stop_button=_button(board,"Stop",func(): radio.stop_listening())
	var label:=Label.new()
	label.text="Station volume"
	board.add_child(label)
	volume=HSlider.new()
	volume.min_value=0
	volume.max_value=100
	volume.step=1
	volume.value=25
	volume.accessibility_name="Station volume percentage"
	volume.value_changed.connect(func(value: float):
		if visible: radio.set_level(value))
	board.add_child(volume)
	close_button=_button(board,"Back to Mall Directory",func(): close_requested.emit())
	hide()

func _button(board: VBoxContainer,text: String, action: Callable) -> Button:
	var button:=Button.new()
	button.text=text
	board.add_child(button)
	button.pressed.connect(func():
		if visible:
			action.call()
			if visible: _refresh())
	return button

func set_directory_origin(from_directory: bool,physical_room: String="atrium") -> void:
	if not visible:
		close_button.text="Back to Mall Directory" if from_directory else ("Back to Enterprise lounge" if physical_room=="enterprise" else "Back to Atrium")

func is_open() -> bool:
	return visible

func _refresh() -> void:
	status.text=radio.state_label()

func open() -> void:
	if visible: return
	var valid:=radio.stream!=null
	for button: Button in [play_button,pause_button,stop_button]: button.disabled=not valid
	volume.editable=valid
	volume.set_value_no_signal(roundf(db_to_linear(radio.volume_db)*100) if radio.volume_db > -80.0 else 0)
	_refresh()
	var stops: Array[Control]=[close_button]
	if valid: stops.assign([play_button,pause_button,stop_button,volume,close_button])
	for i in stops.size():
		var following:=stops[(i+1)%stops.size()]
		stops[i].focus_next=stops[i].get_path_to(following)
		following.focus_previous=following.get_path_to(stops[i])
	show()
	stops[0].grab_focus()

func close() -> void:
	hide()
