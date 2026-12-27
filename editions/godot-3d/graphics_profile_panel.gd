extends PanelContainer
## Conventional session settings; host owns all existing room preferences.
## No renderer restart, persistent profile, asset generation or new service.
signal close_requested
var _board:MarginContainer
var _read:Callable
var _apply:Callable
var _remember:Callable
var status:Label
var high_button:Button
var reset_button:Button
var remember_button:Button
var close_button:Button

func bind(read:Callable,apply:Callable,remember:Callable) -> void:
	_read=read
	_apply=apply
	_remember=remember

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hide()
	set_process(false)

func is_open() -> bool:
	return visible

func open() -> void:
	if is_open() or is_instance_valid(_board): return
	var margin:=MarginContainer.new()
	_board=margin
	for side:String in ["left","top","right","bottom"]: margin.add_theme_constant_override("margin_"+side,16)
	add_child(margin)
	var scroll:=ScrollContainer.new()
	scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED
	scroll.follow_focus=true
	margin.add_child(scroll)
	var board:=VBoxContainer.new()
	board.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	board.add_theme_constant_override("separation",8)
	scroll.add_child(board)
	var title:=Label.new()
	title.text="3D graphics · session"
	board.add_child(title)
	var notice:=Label.new()
	notice.text="Request real high-detail surfaces in the four supported areas. Existing room controls can override each request. Only the current eligible room applies its visual resources; tools and unsupported rooms stay original. Only Remember writes the four requested presentation choices. No renderer is restarted."
	notice.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	board.add_child(notice)
	status=Label.new()
	status.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	status.accessibility_name="Current renderer and supported room graphics requests"
	status.accessibility_live=AccessibilityServer.LIVE_POLITE
	board.add_child(status)
	var current:=func()->bool: return is_visible_in_tree() and _board==margin and margin.get_parent()==self
	high_button=Button.new()
	high_button.text="Request high detail in supported rooms"
	high_button.accessibility_name="Request high detail in Atrium, Transit, Central and Curtain"
	high_button.pressed.connect(func():
		if current.call() and not high_button.disabled:
			_apply.call(true)
			_refresh())
	board.add_child(high_button)
	reset_button=Button.new()
	reset_button.text="Clear all high-detail requests"
	reset_button.accessibility_name="Restore lightweight high-detail profiles; keep independently selected Wall detail and Atrium accent lights"
	reset_button.tooltip_text="Current Station High detail returns to Original. Independently selected Station Wall detail and Atrium accent lighting stay unchanged."
	reset_button.pressed.connect(func():
		if current.call() and not reset_button.disabled:
			_apply.call(false)
			_refresh())
	board.add_child(reset_button)
	remember_button=Button.new()
	remember_button.text="Remember current requests for next start"
	remember_button.accessibility_name="Explicitly save the four current high-detail requests for next normal startup"
	remember_button.tooltip_text="Saves only the current four high requests to this device. Existing Wall detail and accent lights remain session only. Low-power mode cannot overwrite remembered choices."
	remember_button.pressed.connect(func():
		if current.call() and not remember_button.disabled:
			_remember.call()
			_refresh())
	board.add_child(remember_button)
	close_button=Button.new()
	close_button.text="Back to directory"
	close_button.pressed.connect(func():
		if current.call(): close_requested.emit())
	board.add_child(close_button)
	show()
	_refresh()
	set_process(true)
	(high_button if not high_button.disabled else reset_button if not reset_button.disabled else close_button).grab_focus()

func _refresh() -> void:
	if not is_open() or not is_instance_valid(status): return
	var state:Dictionary=_read.call() if _read.is_valid() else {}
	var copy:String=state.get("text","Graphics review no longer available.")
	if status.text!=copy: status.text=copy
	var focused:=get_viewport().gui_get_focus_owner()
	var high_disabled:bool=not state.get("can_high",false)
	var reset_disabled:bool=not state.get("can_reset",false)
	var remember_disabled:bool=not state.get("can_remember",false)
	if high_button.disabled!=high_disabled: high_button.disabled=high_disabled
	if reset_button.disabled!=reset_disabled: reset_button.disabled=reset_disabled
	if remember_button.disabled!=remember_disabled: remember_button.disabled=remember_disabled
	# Explicit ring always excludes disabled controls, especially on a
	# headless/low-power/foreign view. Back remains reachable.
	var ring:Array[Control]=[]
	for button:Button in [high_button,reset_button,remember_button,close_button]:
		button.focus_next=NodePath()
		button.focus_previous=NodePath()
		if not button.disabled: ring.append(button)
	for i:int in ring.size():
		var next:=ring[(i+1)%ring.size()]
		ring[i].focus_next=ring[i].get_path_to(next)
		next.focus_previous=next.get_path_to(ring[i])
	if (focused==high_button and high_disabled) or (focused==reset_button and reset_disabled) or (focused==remember_button and remember_disabled):
		(close_button if reset_disabled else reset_button).grab_focus()

func _process(_delta:float) -> void:
	_refresh()

func close() -> void:
	hide()
	set_process(false)
	var old:=_board
	_board=null
	status=null
	high_button=null
	reset_button=null
	remember_button=null
	close_button=null
	if is_instance_valid(old):
		remove_child(old)
		old.queue_free()
