extends SceneTree
const Radio=preload("res://dream_radio.gd")
var errors: Array[String]=[]
func check(ok: bool, why: String) -> void:
	if not ok: errors.append(why)
func _initialize() -> void:
	call_deferred("_test")
func key(code: Key) -> void:
	var event:=InputEventKey.new()
	event.keycode=code
	event.pressed=true
	root.push_input(event)
	event=InputEventKey.new()
	event.keycode=code
	root.push_input(event)
func _test() -> void:
	var archive: Node=load("res://archive.tscn").instantiate()
	root.add_child(archive)
	await process_frame
	var radio: AudioStreamPlayer=archive.dream_radio
	var count:=0
	for child in archive.get_children():
		if child is Radio: count+=1
	check(count==1 and not radio.playing and not radio.autoplay,"one player, no autoplay")
	var origin: Vector3=archive.walker.position
	archive.directory_button.grab_focus()
	key(KEY_ENTER)
	var steps:=0
	while not archive.radio_entry.has_focus() and steps<40:
		key(KEY_TAB)
		steps+=1
	check(archive.radio_entry.has_focus(),"directory keyboard route")
	key(KEY_ENTER)
	await process_frame
	var panel: Control=archive.radio_panel
	check(panel.is_open(),"radio panel opens")
	if "--radio-unavailable" in OS.get_cmdline_user_args():
		check(radio.stream==null and panel.play_button.disabled and panel.close_button.has_focus(),"invalid data safely unavailable")
		radio.listen()
		check(not radio.playing,"unavailable cannot play")
	else:
		check(radio.stream is AudioStreamWAV and radio.stream.get_length()>16.0 and radio.stream.loop_mode==AudioStreamWAV.LOOP_FORWARD,"verified WAV loaded and looping")
		check(panel.play_button.has_focus(),"play focused")
		key(KEY_ENTER)
		await create_timer(.1).timeout
		check(radio.playing and not radio.stream_paused,"real play")
		key(KEY_TAB)
		check(panel.pause_button.has_focus(),"pause focused")
		key(KEY_ENTER)
		check(radio.stream_paused,"paused")
		panel.volume.grab_focus()
		key(KEY_END)
		check(is_zero_approx(radio.volume_db),"volume maximum")
		key(KEY_HOME)
		check(radio.volume_db<=-80.0,"volume zero")
		key(KEY_ESCAPE)
		check(archive.radio_entry.has_focus() and not panel.visible and radio.stream_paused,"Escape returns to exact directory entry")
		panel.play_button.pressed.emit()
		check(radio.stream_paused,"hidden control cannot resume")
		key(KEY_ENTER)
		check(archive.dream_radio==radio and panel.play_button.has_focus(),"reopen same player")
		key(KEY_ENTER)
		await create_timer(.1).timeout
		check(radio.playing and not radio.stream_paused,"resume")
		key(KEY_TAB)
		key(KEY_TAB)
		check(panel.stop_button.has_focus(),"stop focused")
		key(KEY_ENTER)
		check(not radio.playing and not radio.stream_paused,"explicit stop")
	key(KEY_ESCAPE)
	check(archive.walker.position==origin,"navigation unchanged")
	check(not FileAccess.file_exists(archive.NOTE) and not FileAccess.file_exists("user://"+archive.city.SAVE),"no profile writes")
	archive.queue_free()
	await create_timer(.15).timeout
	for error in errors: printerr(error)
	if errors.is_empty(): print("GODOT_3D_DREAM_RADIO_OK")
	quit(int(not errors.is_empty()))
