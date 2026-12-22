extends "res://tests/poolnet_desktop_stage.gd"
## One drawn desktop process that holds each named state still while poolnet_load_sample.py
## reads what the process uses from outside. The mall and the World Directory are opened
## directly, the POOLNET screens through their own buttons. A state is held until the driver
## leaves a file saying that it has read, and checked before and after. Nothing is judged here
## but that: the driver does the arithmetic and the comparing.

const SETTLE := 0.5
const PLAY := "Play pool ventilation"
const PER_BLOCK := 10
const BLOCKS := 4

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var core := root.get_node_or_null("LiminalCore")
	if core == null or args.size() < 3 or args[0] != "--poolnet-load-stage" or core.profile.read_only:
		printerr("Poolnet load stage needs a folder and state names and must own the profile.")
		quit(2)
		return
	var station: Node = Station.instantiate()
	root.add_child(station)
	await create_timer(1.0).timeout
	for state: String in args.slice(2):
		var held: bool = await _visits(station) if state == "visits" else await _held(station,state,args[1].path_join(state))
		if not held:
			printerr("Poolnet load stage failed: ", state, " | ", station.title.text, " | ", station.status.text)
			quit(1)
			return
	await create_timer(0.3).timeout
	print("POOLNET_LOAD_OK")
	quit(0)

func _held(station: Node, state: String, read: String) -> bool:
	if not _enter(station,state): return false
	await create_timer(SETTLE).timeout
	if not _is(station,state): return false
	var began := Time.get_ticks_usec()
	var drawn := Engine.get_frames_drawn()
	var turns := Engine.get_process_frames()
	print("POOLNET_LOAD_READY:" + state)
	while not FileAccess.file_exists(read): await create_timer(0.1).timeout
	drawn = Engine.get_frames_drawn() - drawn
	turns = Engine.get_process_frames() - turns
	if not _is(station,state): return false
	print("POOLNET_LOAD_DONE:" + JSON.stringify({"state":state,"frames":drawn,"turns":turns,
		"seconds":(Time.get_ticks_usec() - began) / 1000000.0}))
	# A quiet room still has to draw a change at once.
	return state != "writing" or await _drawn_when_typed(station)

func _enter(station: Node, state: String) -> bool:
	if state == "mall":
		station._select("nexus")
		return true
	station._world_panel()
	if state in ["directory","away"]: return true
	if not _press(station,DOOR): return false
	match state:
		"counting": return _button(station,STOP) or _press(station,START)
		"sound":
			_slider(station).value = 45
			return _press(station,PLAY)
		"writing": return _press(station,"Open quiet writing room")
	return state == "sanctuary"

# What must be on screen and running in each state, and what must not.
func _is(station: Node, state: String) -> bool:
	var panel: RefCounted = station.poolnet_panel
	var counting: bool = is_instance_valid(panel.clock_timer) and not panel.clock_timer.is_stopped()
	var playing: bool = is_instance_valid(panel.audio) and panel.audio.playing
	var session: bool = not panel.store.current().is_empty()
	var title: String = station.title.text
	match state:
		"mall": return title not in [DIRECTORY,SANCTUARY,ROOM] and not counting and not playing
		"directory": return title == DIRECTORY and not session and not counting and not playing
		"away": return title == DIRECTORY and session and not counting and not playing
		"sanctuary": return title == SANCTUARY and not session and not counting and not playing
		"writing": return title == ROOM and not session and not counting and not playing
		"sound": return title == SANCTUARY and not session and not counting and playing
		"counting": return title == SANCTUARY and session and counting and not playing
	return false

func _drawn_when_typed(station: Node) -> bool:
	var editor := _text(station)
	for letter: String in ["t","i","d","e"]:
		await create_timer(0.1).timeout
		var drawn := Engine.get_frames_drawn()
		var event := InputEventKey.new()
		event.unicode = letter.unicode_at(0)
		event.pressed = true
		station.get_viewport().push_input(event)
		await create_timer(0.1).timeout
		if Engine.get_frames_drawn() == drawn: return false
	if editor.text != "tide": return false
	editor.text = ""
	return true

# Walk through the sanctuary again and again: play the sound, stop it, open the writing room,
# leave. After each block, once everything let go has been freed, print what is still held.
func _visits(station: Node) -> bool:
	var panel: RefCounted = station.poolnet_panel
	for block: int in BLOCKS:
		for visit: int in PER_BLOCK:
			station._world_panel()
			if not _press(station,DOOR): return false
			_slider(station).value = 45
			if not _press(station,PLAY) or not is_instance_valid(panel.audio): return false
			await process_frame
			if not _press(station,"Stop pool ventilation") or not _press(station,"Open quiet writing room"): return false
			await process_frame
			_key(station,KEY_F6)
			if station.title.text != DIRECTORY: return false
			await process_frame
		await create_timer(0.4).timeout
		print("POOLNET_LOAD_HELD:" + JSON.stringify({"visits":(block + 1) * PER_BLOCK,
			"objects":int(Performance.get_monitor(Performance.OBJECT_COUNT)),
			"nodes":int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT)),
			"orphans":int(Performance.get_monitor(Performance.OBJECT_ORPHAN_NODE_COUNT)),
			"bytes":int(Performance.get_monitor(Performance.MEMORY_STATIC))}))
	return true
