extends SceneTree
const Ambience=preload("res://room_ambience.gd")
const City=preload("res://city.gd")
var failures:=PackedStringArray()
func _initialize() -> void: call_deferred("_run")
func need(ok:bool,message:String) -> void:
	if not ok: failures.append(message)
func key(code:Key) -> void:
	for down in [true,false]:
		var event:=InputEventKey.new()
		event.keycode=code;event.physical_keycode=code;event.pressed=down
		root.push_input(event,true)
func settle() -> void:
	for i in range(3): await process_frame
	await physics_frame
func toggle(scene:Node) -> void:
	scene.directory_button.grab_focus()
	key(KEY_TAB)
	need(scene.ambience_toggle.has_focus(),"Room audio toggle inaccessible from ordinary HUD.")
	key(KEY_ENTER)
func _run() -> void:
	root.size=Vector2i(960,600)
	var pcm:=Ambience.pcm()
	need(pcm==Ambience.pcm() and pcm.size()==Ambience.FRAMES*2,"Deterministic bounded PCM differs.")
	var sum:=0
	var peak:=0
	var nonzero:=0
	var step_peak:=0
	var previous:=pcm.decode_s16(0)
	for i in Ambience.FRAMES:
		var sample:=pcm.decode_s16(i*2)
		sum+=sample
		peak=maxi(peak,absi(sample))
		if sample!=0: nonzero+=1
		if i>0:step_peak=maxi(step_peak,absi(sample-previous))
		previous=sample
	need(nonzero>40000 and peak>100 and peak<=Ambience.PEAK_LIMIT and absi(sum)<Ambience.FRAMES*10,"PCM empty, clipping, or biased.")
	need(absi(previous-pcm.decode_s16(0))<=step_peak,"Unusual loop seam transient.")
	var wav:=Ambience.make_stream()
	need(wav.format==AudioStreamWAV.FORMAT_16_BITS and wav.mix_rate==24000 and not wav.stereo and wav.loop_mode==AudioStreamWAV.LOOP_FORWARD and wav.loop_begin==0 and wav.loop_end==Ambience.FRAMES and wav.data==pcm,"WAV loop metadata differs from exact PCM.")
	var scene=load("res://archive.tscn").instantiate()
	root.add_child(scene)
	await settle()
	var audio=scene.room_ambience
	var player: AudioStreamPlayer=audio.player
	need(not audio.enabled and not player.playing and audio.stream==null and not scene.ambience_controls.visible,"Audio auto-started or generated before opt-in.")
	scene._open_directory();scene._visit_curtain();await settle()
	need(scene.ambience_controls.visible and scene.active_room=="curtain" and not player.playing,"Curtain entry wrongly auto-started or absent control.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size;await settle()
		for control in [scene.ambience_toggle,scene.ambience_volume,scene.ambience_level]:
			need(root.get_visible_rect().encloses(control.get_global_rect()),"Audio control clipped "+str(size))
	root.size=Vector2i(960,600)
	toggle(scene);await settle()
	need(audio.enabled and player.playing and audio.stream!=null and player.stream==audio.stream,"Explicit actual key toggle did not start.")
	var original_stream=audio.stream
	await create_timer(2.2).timeout
	need(player.playing and player.stream==original_stream,"Loop did not remain active beyond one buffer.")
	key(KEY_TAB)
	need(scene.ambience_volume.has_focus(),"Volume slider unreachable by keyboard.")
	for i in range(5):key(KEY_LEFT)
	await settle()
	need(audio.enabled and audio.volume_percent==0 and not player.playing and scene.ambience_level.text.contains("mute"),"Zero volume did not mute/stop.")
	key(KEY_RIGHT);await settle()
	need(audio.volume_percent==5 and player.playing and audio.stream==original_stream,"Explicit volume unmute did not reuse one stream.")
	# Physical F opens journal and stops immediately, never restarts automatically.
	key(KEY_F)
	need(scene.curtain_panel.is_open() and not audio.enabled and not player.playing,"Opening physical journal did not stop sound.")
	key(KEY_ESCAPE);await settle()
	need(not audio.enabled and not player.playing and scene.ambience_controls.visible,"Closing journal auto-started sound.")
	toggle(scene);await settle()
	scene._open_directory()
	need(not player.playing and not audio.enabled,"Ordinary directory did not stop sound immediately.")
	scene._visit_retail();await settle()
	need(scene.active_room=="retail" and scene.ambience_controls.visible and not player.playing,"Retail leaked previous-room ambience.")
	toggle(scene);await settle()
	need(player.playing and player.stream==original_stream and audio.get_children().size()==1,"Retail did not reuse one player/resource.")
	# Hidden HUD without a modal and focus-loss notification both disarm.
	scene.main_hud.hide();await settle()
	need(not audio.enabled and not player.playing,"Hidden HUD retained audio.")
	scene.main_hud.show();await settle()
	need(not player.playing,"Showing HUD auto-started audio.")
	toggle(scene);await settle()
	audio.notification(Node.NOTIFICATION_APPLICATION_FOCUS_OUT)
	need(not audio.enabled and not player.playing,"Application focus-loss did not stop.")
	await settle()
	need(not player.playing,"Reprocessing focus-loss auto-started audio.")
	toggle(scene);await settle()
	toggle(scene);await settle()
	need(not audio.enabled and not player.playing,"Explicit disable failed.")
	toggle(scene);await settle()
	# Physically walk through the existing Retail entrance, not just a
	# teleported room label. Each physics step uses the host movement.
	for step in range(590):
		if scene.active_room!="retail": break
		await physics_frame
		scene._move(Vector3.LEFT)
	await settle()
	need(scene.active_room!="retail" and scene.walker.position.x<9.1,"Actual physical Retail exit unavailable.")
	need(not audio.enabled and not player.playing and not scene.ambience_controls.visible,"Actual physical room exit retained audio.")
	scene._visit_city_approach(City.START);await settle()
	need(not audio.enabled and not player.playing and not scene.ambience_controls.visible,"Leaving room failed stop.")
	need(not FileAccess.file_exists("user://city-layout-v1.json") and not FileAccess.file_exists("user://curtain-journal-v1.txt") and not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD),"Room ambience wrote profile data.")
	print("PCM frames=",Ambience.FRAMES," peak=",peak," nonzero=",nonzero," seam=",absi(previous-pcm.decode_s16(0))," largest step=",step_peak)
	scene.queue_free();await process_frame
	need(not is_instance_valid(player),"Audio player survived scene destruction.")
	# Godot does not permit programmatic hiding of its main window.
	# The actual child-window visibility signal still exercises the
	# controller's hide/disarm path (not native window-manager validation).
	var child:=Window.new()
	child.size=Vector2i(240,120)
	root.add_child(child)
	child.show()
	var secondary:=Ambience.new()
	child.add_child(secondary)
	secondary.update_context("retail",true)
	secondary.set_enabled(true)
	need(secondary.player.playing,"Child-window controller did not start on explicit request.")
	child.hide()
	need(not secondary.enabled and not secondary.player.playing,"Actual window visibility signal retained audio.")
	child.show();await process_frame
	need(not secondary.player.playing,"Showing window auto-started audio.")
	child.queue_free();await settle()
	# Let the audio server retire its stopped playback reference before test shutdown.
	await create_timer(.3).timeout
	for fail in failures:printerr(fail)
	if failures.is_empty():print("GODOT_3D_ROOM_AMBIENCE_OK")
	quit(0 if failures.is_empty() else 1)
