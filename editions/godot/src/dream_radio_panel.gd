extends RefCounted

func open(ui: Control, radio: AudioStreamPlayer) -> void:
	ui._clear_details()
	ui.title.text = "DREAM RADIO · 88.7"
	ui.info.text = "Fictional Bossa Nova dial. Skylight at 88.7 is an original instrumental loop, rendered offline. No real broadcast or account."
	var status: Label = ui._label(radio.state_label())
	ui.features.add_child(status)
	var refresh := func() -> void: status.text = radio.state_label()
	var play: Button = ui._btn("Play / resume",func() -> void:
		if not is_instance_valid(status) or not status.is_inside_tree(): return
		radio.listen()
		refresh.call())
	var pause: Button = ui._btn("Pause",func() -> void:
		if not is_instance_valid(status) or not status.is_inside_tree(): return
		radio.pause_listening()
		refresh.call())
	var stop: Button = ui._btn("Stop",func() -> void:
		if not is_instance_valid(status) or not status.is_inside_tree(): return
		radio.stop_listening()
		refresh.call())
	play.disabled = radio.stream == null
	pause.disabled = radio.stream == null
	stop.disabled = radio.stream == null
	ui.features.add_child(ui._label("Station volume"))
	var slider := HSlider.new()
	slider.min_value = 0
	slider.max_value = 100
	slider.step = 1
	slider.value = roundf(db_to_linear(radio.volume_db)*100) if radio.volume_db > -80.0 else 0
	slider.accessibility_name = "Station volume percentage"
	ui.features.add_child(slider)
	slider.value_changed.connect(func(value: float) -> void:
		if is_instance_valid(status) and status.is_inside_tree(): radio.set_level(value))
	ui.features.add_child(ui._label("Audio continues while exploring. Return here to pause, stop or change volume."))
	ui._btn("Back to World Directory",ui._world_panel)
