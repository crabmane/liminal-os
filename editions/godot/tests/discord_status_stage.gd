extends SceneTree
## One desktop with a stand-in for Discord, for discord_status_smoke.py. Usage:
## -- --hr-smoke <scenario>. Prints DISCORD_STAGE:<JSON> with what the page said at each step.
const Station = preload("res://Main.tscn")
const DiscordStatus = preload("res://src/discord_status.gd")

var station: Node
var said := []

func _initialize() -> void:
	# What an earlier start left behind. The core reads it before the first frame.
	var base := "user://smoke-%d" % OS.get_process_id()
	var scenario := OS.get_cmdline_user_args()[1]
	if scenario in ["saved","saved, no id","cannot save","second window","damaged profile"]: _put(base + "-discord.json",'{"on":true,"world":true}')
	if scenario == "damaged choice": _put(base + "-discord.json",'{"on":"true","world":1}')
	if scenario == "damaged profile": _put(base + ".json","not json")
	if scenario == "second window": DirAccess.make_dir_absolute(base + ".json.writer")
	_run.call_deferred()

func _run() -> void:
	var scenario := OS.get_cmdline_user_args()[1]
	station = Station.instantiate()
	root.add_child(station)
	var discord: Node = station.discord
	if discord.times != {"retry":30000,"gap":4000,"greet":5000,"clear":1000,"check":15000}: said.append("other waits")
	for key: String in ["retry","gap","greet","check"]: discord.times[key] = 600
	# The app's own wait for a greeting, from the start: a pipe is read only for that long after a write.
	if scenario == "slow greeting": discord.times.greet = 5000
	station._settings()
	_press("Discord status…")
	_note()
	_page(discord)
	# The fixed names are the registry's own, and nothing else has one.
	var names := {}
	for world: Dictionary in station.world_registry.worlds(): names[world.id] = world.name
	if names != DiscordStatus.WORLDS or DiscordStatus.activity("a-community-room").has("state"): said.append("other names")
	if discord.available() and scenario != "damaged choice":
		if not discord.on:
			_press("Show in Discord that this app is open: Off")
			_note()
		match scenario:
			"travels":
				await _until("shown")
				_press("Also name the built-in world: Off")
				await _pause(1200)
				# Three moves faster than Discord takes them: the first and the last are told.
				for world: String in ["somnia","afterhours","abyssal"]:
					station.multiverse.ledger.visitors.you.world = world
					station._tick_world()
				await _pause(1200)
				station.room_view.show()
				station._tick_world()
				await _pause(1200)
				station.room_view.hide()
				station._tick_world()
				await _pause(1200)
				_press("Also name the built-in world: On")
				_press("Show in Discord that this app is open: On")
				_note()
			"goes away":
				await _until("shown")
				await _until("waiting")
				await _until("shown")
				await _pause(1500)
			"saved":
				await _until("shown")
				await _pause(700)
				station.multiverse.board("you","eternal-transit",Time.get_unix_time_from_system(),Time.get_ticks_msec())
				station._tick_world()
				await _pause(1200)
			"cannot save":
				await _until("shown")
				# Longer than the scenario: telling less does not wait for it.
				discord.times.gap = 60000
				var blocked := ProjectSettings.globalize_path("user://smoke-%d-discord.json.tmp" % OS.get_process_id())
				DirAccess.make_dir_absolute(blocked)
				_press("Also name the built-in world: On")
				said.append(station.status.text)
				await _pause(300)
				_press("Show in Discord that this app is open: On")
				said.append(station.status.text)
				_note()
				_press("Show in Discord that this app is open: Off")
				said.append(station.status.text)
				_note()
				DirAccess.remove_absolute(blocked)
			"many changes":
				# More than may be unread at once, all of it answered: the link has to hold.
				await _until("shown")
				discord.times.gap = 0
				discord.choose(true,true)
				for turn: int in 150:
					discord.enter("somnia" if turn % 2 == 0 else "abyssal")
					var end := Time.get_ticks_msec() + 2000
					while not discord._nonce.is_empty() and Time.get_ticks_msec() < end:
						discord._read()
						await process_frame
				_note()
			"odd checks":
				await _until("shown")
				await _pause(300)
				_note()
			"taken back at the end", "another number": await _until("shown")
			"other name", "refuses", "closes": await _until("refused")
			"silent", "garbage", "large", "stops reading", "stops reading small", "nobody", "shared folder", "left behind", "no folder":
				await _until("waiting")
				await _pause(900)
				_press("Show in Discord that this app is open: On")
				_note()
			"slow greeting":
				await _until("shown")
			"keeps quiet", "other name at the end":
				await _until("shown")
				var began := Time.get_ticks_msec()
				_press("Show in Discord that this app is open: On")
				_note()
				said.append("quiet" if Time.get_ticks_msec() - began < 2500 else "too long")
	if not Engine.print_error_messages: said.append("errors are no longer logged")
	print("DISCORD_STAGE:" + JSON.stringify(said))
	quit()

func _put(path: String, text: String) -> void:
	var file := FileAccess.open(path,FileAccess.WRITE)
	file.store_string(text)
	file.close()

## The page shows the very lines that would be sent, and the second switch needs the first.
func _page(discord: Node) -> void:
	var shown := ""
	for item: Node in station.features.get_children():
		if item is Label: shown += item.text + "\n"
		if item is Button and item.text.begins_with("Also name") and item.disabled != (not discord.available() or not discord.on): said.append("second switch")
	var open := DiscordStatus.activity("")
	var both := DiscordStatus.activity("somnia")
	if not "First switch:\nPlaying LIMINAL OS\n%s\n" % open.details in shown: said.append("other first lines")
	if not "Both switches, in a built-in world:\nPlaying LIMINAL OS\n%s\n%s\n" % [both.details,both.state] in shown: said.append("other second lines")

func _pause(milliseconds: int) -> void:
	await create_timer(milliseconds / 1000.0).timeout

func _until(state: String) -> void:
	var end := Time.get_ticks_msec() + 6000
	while station.discord.state != state and Time.get_ticks_msec() < end: await process_frame
	_note()

func _note() -> void:
	said.append([station.discord.state,station.discord_note.text])

func _press(caption: String) -> void:
	for item: Node in station.features.get_children():
		if item is Button and item.text == caption:
			if item.disabled: said.append("shut: " + caption)
			else: item.pressed.emit()
			return
	said.append("missing: " + caption)
