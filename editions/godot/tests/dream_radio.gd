extends SceneTree
const Station = preload("res://Main.tscn")
const Radio = preload("res://src/dream_radio.gd")
var failures := PackedStringArray()

func _initialize() -> void:
	if not "--hr-smoke" in OS.get_cmdline_user_args():
		printerr("Use -- --hr-smoke for disposable test profile.")
		quit(1)
		return
	_run.call_deferred()

func need(ok: bool, message: String) -> void:
	if not ok: failures.append(message)

func button(station: Node, caption: String) -> Button:
	for child: Node in station.features.get_children():
		if child is Button and child.text == caption: return child
	return null

func click(station: Node, caption: String) -> void:
	var control := button(station, caption)
	need(control != null, "Missing button: " + caption)
	if control != null: control.pressed.emit()

func player_count(station: Node) -> int:
	var total := 0
	for child: Node in station.get_children():
		if child is Radio: total += 1
	return total

func _run() -> void:
	var station := Station.instantiate()
	root.add_child(station)
	await process_frame
	var radio: AudioStreamPlayer = station.dream_radio
	need(player_count(station) == 1, "One station-owned player")
	if "--radio-unavailable" in OS.get_cmdline_user_args():
		need(radio.stream == null and not radio.playing and radio.state_label().begins_with("Unavailable"), "Unavailable without verified bytes")
		station.world_button.pressed.emit()
		click(station, "Open DREAM RADIO 88.7")
		var unavailable := button(station,"Play / resume")
		need(unavailable != null and unavailable.disabled,"Unavailable Play disabled")
		radio.listen()
		need(not radio.playing,"Unavailable cannot play")
		station.queue_free()
		await create_timer(.15).timeout
		for message: String in failures: printerr(message)
		if failures.is_empty(): print("Dream Radio refused unavailable asset")
		quit(int(not failures.is_empty()))
		return
	need(radio.stream is AudioStreamWAV and radio.stream.get_length() > 16.0, "Fixed original recording loaded")
	need(radio.stream.loop_mode == AudioStreamWAV.LOOP_FORWARD, "Loop configured")
	need(not radio.playing and not radio.autoplay and radio.state_label() == "Stopped", "No autoplay")
	var path: String = station.profile.path
	need(station.profile.save() == OK, "Saved disposable baseline")
	var before := FileAccess.get_file_as_bytes(path)
	var state_before := JSON.stringify(station.profile.state)
	station.world_button.pressed.emit()
	click(station, "Open DREAM RADIO 88.7")
	need(station.title.text == "DREAM RADIO · 88.7", "Accessible directory route")
	click(station, "Play / resume")
	await create_timer(.1).timeout
	need(radio.playing and not radio.stream_paused, "Play")
	click(station, "Pause")
	await create_timer(.1).timeout
	need(radio.stream_paused and radio.state_label() == "Paused", "Pause")
	var slider: HSlider
	for child: Node in station.features.get_children():
		if child is HSlider: slider = child
	need(slider != null, "Volume slider")
	if slider != null:
		slider.value = 0
		need(radio.volume_db <= -80.0, "Minimum volume")
		slider.value = 40
		need(is_equal_approx(radio.volume_db, linear_to_db(.4)), "Volume adjusted")
	var stale := button(station,"Play / resume")
	click(station,"Back to World Directory")
	if stale != null: stale.pressed.emit()
	need(radio.stream_paused, "Detached play button cannot resume")
	click(station,"Open DREAM RADIO 88.7")
	need(station.dream_radio == radio and player_count(station) == 1 and radio.stream_paused, "Reopen reuses paused player")
	click(station,"Play / resume")
	await create_timer(.1).timeout
	need(radio.playing and not radio.stream_paused,"Resume")
	click(station,"Back to World Directory")
	click(station,"Stop DREAM RADIO")
	need(not radio.playing and not radio.stream_paused, "Global stop shortcut")
	click(station,"Open DREAM RADIO 88.7")
	click(station,"Play / resume")
	await create_timer(.1).timeout
	click(station,"Stop")
	need(not radio.playing and not radio.stream_paused, "Panel stop")
	radio.set_level(200)
	need(is_zero_approx(radio.volume_db), "Level bounded")
	need(JSON.stringify(station.profile.state) == state_before and FileAccess.get_file_as_bytes(path) == before, "No profile changes")
	station.queue_free()
	await create_timer(.15).timeout
	for message: String in failures: printerr(message)
	if failures.is_empty(): print("Dream Radio real Station controls and profile isolation passed")
	quit(int(not failures.is_empty()))
