extends SceneTree
## Run with -- --hr-smoke to use an isolated profile. Holds the motion setting to what the computer
## is set to, told here by a stand-in: Windows and macOS answer Godot, a headless Linux does not.
const Station = preload("res://Main.tscn")
const Profile = preload("res://src/profile.gd")
const OFF := "Reduce motion: Off"
const ON := "Reduce motion: On"
const THEIRS := "Reduce motion: On, from this computer"

var said := PackedStringArray()
var finished := false
var asked := false

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	if not "--hr-smoke" in OS.get_cmdline_user_args():
		quit(1)
		return
	var station := Station.instantiate()
	root.add_child(station)
	_check(station)
	# A script error ends the check early and says nothing by itself.
	if not finished: said.append("The check did not reach its end.")
	for problem in said: printerr(problem)
	print("GODOT_MOTION_OK" if said.is_empty() else "GODOT_MOTION_FAILED")
	quit(0 if said.is_empty() else 1)

func _need(what: bool, message: String) -> void:
	if not what: said.append(message)

func _press(station: Node) -> void:
	for button in station.features.get_children():
		if button is Button and button.text.begins_with("Reduce motion:") and not button.disabled:
			button.pressed.emit()
			return
	said.append("The motion button is missing.")

## What the page says, what the views do and what the file holds; `kept` is [reduce_motion, full_motion or null].
func _shows(station: Node, when: String, caption: String, kept: Array) -> void:
	var captions := PackedStringArray()
	for button in station.features.get_children():
		if button is Button and button.text.begins_with("Reduce motion:"): captions.append(button.text)
	_need(captions == PackedStringArray([caption]),"%s, the page says %s." % [when,captions])
	for view: Control in [station.floor_view,station.concourse_view,station.room_view]:
		_need(view.reduce_motion == (caption != OFF),"%s, a view does not follow." % when)
	_need(station.still() == (caption != OFF),"%s, the scenery does not follow." % when)
	_need(station.profile.state.reduce_motion == kept[0] and station.profile.state.get("full_motion") == kept[1],"%s, the setting is %s and %s." % [when,station.profile.state.reduce_motion,station.profile.state.get("full_motion")])
	if not FileAccess.file_exists(station.profile.path): return
	var file := Profile.new(station.profile.path)
	_need(file.load_error.is_empty() and file.state.reduce_motion == kept[0] and file.state.get("full_motion") == kept[1],"%s, the file holds something else." % when)

func _check(station: Node) -> void:
	_need(station.profile.path.begins_with("user://smoke-"),"The profile is not a new one.")
	# A name given with a dot is a StringName, and is saved as any other.
	var update := {}
	update.crossroads = station.profile.state.crossroads.duplicate(true)
	_need(station.profile.set_values(update) == OK and station.profile.set_values({7:{}}) == ERR_INVALID_PARAMETER,"Values named with a dot were not saved, or values with no name were.")
	_need(not station.system_still.call(),"This desktop should not ask for reduced motion.")
	station.system_still = func() -> bool: return asked
	station._settings()
	_shows(station,"At first",OFF,[false,null])
	_press(station)
	_shows(station,"Turned on by the person",ON,[true,null])
	_press(station)
	_shows(station,"Turned off again",OFF,[false,null])
	# The computer's setting changes while another app is in front.
	asked = true
	var before := FileAccess.get_file_as_string(station.profile.path)
	station._notification(Node.NOTIFICATION_APPLICATION_FOCUS_IN)
	_shows(station,"Once the computer asks",THEIRS,[false,null])
	_need(FileAccess.get_file_as_string(station.profile.path) == before,"Following the computer saved something.")
	_press(station)
	_shows(station,"Overruled",OFF,[false,true])
	station._notification(Node.NOTIFICATION_APPLICATION_FOCUS_IN)
	_shows(station,"Overruled, after another app",OFF,[false,true])
	_press(station)
	_shows(station,"Following again",THEIRS,[false,false])
	# A person who had turned it on keeps it on whatever the computer says, and one press still turns it off.
	asked = false
	station._notification(Node.NOTIFICATION_APPLICATION_FOCUS_IN)
	_shows(station,"Once the computer no longer asks",OFF,[false,false])
	_press(station)
	asked = true
	station._notification(Node.NOTIFICATION_APPLICATION_FOCUS_IN)
	_shows(station,"Asked for by both",ON,[true,false])
	_press(station)
	_shows(station,"Turned off against both",OFF,[false,true])
	asked = false
	station._notification(Node.NOTIFICATION_APPLICATION_FOCUS_IN)
	_shows(station,"Off, and no longer asked for",OFF,[false,true])
	_press(station)
	_shows(station,"On by the person once more",ON,[true,false])
	# A setting that cannot be saved is not put on the screen, and a wrong one is refused.
	station.profile.read_only = true
	_press(station)
	_shows(station,"Not saved",ON,[true,false])
	station.profile.read_only = false
	var fresh := Profile.new("user://motion-%d.json" % OS.get_process_id())
	fresh.read_only = true
	_need(fresh.set_value("full_motion","",true) != OK and not fresh.state.has("full_motion"),"A new setting that was not saved stayed.")
	var file := FileAccess.open(fresh.path,FileAccess.WRITE)
	file.store_string('{"version":1,"full_motion":"yes"}')
	file.close()
	_need(not Profile.new(fresh.path).load_error.is_empty(),"A motion setting that is not yes or no was read.")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(fresh.path))
	DirAccess.remove_absolute(ProjectSettings.globalize_path(station.profile.path))
	finished = true
