extends Node
## Discord status (Rich Presence): off until the person using the app turns it on. Talks only to the
## Discord app on this computer, over its local socket or named pipe, and says one of a few fixed texts.
## Nothing from a note, a task, a crew member or a room somebody made can get in: callers pass two
## switches and the ID of a built-in world, and every text sent is written in this file.

signal changed

const Exact = preload("res://src/exact_text.gd")
## The ID Discord gives an application when its owner registers it. It is public, not a secret. Until
## the project has one nothing can be turned on; LIMINAL_DISCORD_APPLICATION_ID names one for a trial.
const APPLICATION_ID := ""
const APPLICATION_NAME := "LIMINAL OS"
const OPEN := "Has the app open"
## The built-in worlds by their registry ID. A community room is never named.
const WORLDS := {"mall":"LIMINAL OS","eternal-transit":"ETERNAL TRANSIT","somnia":"SOMNIA","afterhours":"AFTERHOURS",
	"dead-signal":"DEAD SIGNAL","crossroads":"CROSSROADS","abyssal":"ABYSSAL","poolnet":"POOLNET"}
const FRAME_LIMIT := 65536
## How much may be on its way that Discord is not known to have read. A write to a full Windows pipe waits
## until somebody reads, and the engine has no other kind, so the app stops well before a pipe is full.
const ROOM := 16384
enum { HANDSHAKE, FRAME, CLOSE, PING, PONG }

## Milliseconds: between looks for Discord, between two changes, for its greeting, for its answer when
## a status is taken back, and between two checks that a Windows pipe still has Discord behind it.
var times := {"retry":30000,"gap":4000,"greet":5000,"clear":1000,"check":15000}
## off; waiting (Discord was not found, or went away, and is looked for again); connecting; shown;
## refused (Discord said no, or shows another name; nothing more is tried until the switch is used again).
var state := "off"
var code := 0
var on := false
var with_world := false

var _profile: RefCounted
var _id := ""
var _world := ""
var _link: RefCounted
var _held := PackedByteArray()
var _ready_to_show := false
var _sent := {}
var _sent_at := 0
var _nonce := ""
var _ending := false
var _other_name := false
## Bytes written on this link, and how many of them were read: an answer that repeats the number a
## message carried shows that everything up to that message was. The other end cannot guess it.
var _written := 0
var _known_read := 0
var _asked_at := 0
var _check := ""
var _check_at := 0
## When the next look, the greeting's end or the next check is due, and until when a pipe is read.
var _due := 0
var _read_until := 0

static func application_id() -> String:
	var id := OS.get_environment("LIMINAL_DISCORD_APPLICATION_ID")
	if id.is_empty(): id = APPLICATION_ID
	return id if RegEx.create_from_string("\\A[0-9]{17,20}\\z").search(id) != null else ""

## What Discord is told: the first line always, the second only for a built-in world and when asked for.
static func activity(world: String) -> Dictionary:
	var said := {"type":0,"details":OPEN}
	if WORLDS.has(world): said.state = "World: " + str(WORLDS[world])
	return said

func _init(profile: RefCounted) -> void:
	_profile = profile
	_id = application_id()
	var saved: Variant = JSON.parse_string(FileAccess.get_file_as_string(_path())) if FileAccess.file_exists(_path()) else null
	if saved is Dictionary:
		on = saved.get("on") is bool and saved.on
		with_world = saved.get("world") is bool and saved.world

func _ready() -> void:
	var timer := Timer.new()
	timer.wait_time = 0.25
	timer.timeout.connect(_look)
	add_child(timer)
	timer.start()
	if on and available(): _find()

func _exit_tree() -> void:
	_stop("off")

## Only the window that may save shows a status, so that two windows never show two.
func available() -> bool:
	return not _id.is_empty() and not _profile.read_only and _profile.load_error.is_empty()

## Turn a switch. A choice that tells more is saved before anything is said to Discord. One that tells
## less is followed at once, saved or not.
func choose(app: bool, world: bool) -> Dictionary:
	if not available(): return {"ok":false,"error":"Nothing can be shown in Discord from here."}
	var saved := Exact.save(_path() + ".tmp",_path(),Exact.json({"on":app,"world":world})) == OK
	if not saved and ((app and not on) or (world and not with_world)):
		return {"ok":false,"error":"Could not save the choice. Nothing was changed."}
	var turned_on := app and not on
	on = app
	with_world = world
	if not on: _stop("off")
	elif turned_on: _find()
	else: _show()
	changed.emit()
	if not saved: return {"ok":false,"error":"Done for now, but the choice could not be saved: the next start uses the earlier one."}
	return {"ok":true}

## The world that is open now, by its registry ID, or nothing for a room somebody made.
func enter(world: String) -> void:
	if world == _world: return
	_world = world
	_show()

func _path() -> String:
	return _profile.path.get_basename() + "-discord.json"

func _be(next: String, number: int = 0) -> void:
	if state == next and code == number: return
	state = next
	code = number
	changed.emit()

func _look() -> void:
	var now := Time.get_ticks_msec()
	if _link != null:
		_read()
		if _link == null: return
		if not _ready_to_show:
			if now >= _due: _gone()
		elif _sent != _wanted(): _show()
		elif _link is FileAccess and now >= _due:
			# A pipe does not say that Discord closed it until something is written.
			_due = now + int(times.check)
			_check = Crypto.new().generate_random_bytes(8).hex_encode()
			_send(PING,{"nonce":_check})
			_check_at = _written
	elif state == "waiting" and now >= _due: _find()

func _find() -> void:
	_drop()
	_be("connecting")
	for place: String in _places():
		_link = _open(place)
		if _link == null: continue
		_due = Time.get_ticks_msec() + int(times.greet)
		_send(HANDSHAKE,{"v":1,"client_id":_id})
		if _link != null: return
	_gone()

## Where Discord listens: ten numbered names, in the first of these folders that is set. A folder that
## others may write to can hold somebody else's socket, so it is not used.
func _places() -> Array[String]:
	var places: Array[String] = []
	var base := ""
	if OS.get_name() != "Windows":
		for name: String in ["XDG_RUNTIME_DIR","TMPDIR","TMP","TEMP"]:
			base = OS.get_environment(name)
			if not base.is_empty(): break
		if not DirAccess.dir_exists_absolute(base) or FileAccess.get_unix_permissions(base) & (FileAccess.UNIX_WRITE_GROUP | FileAccess.UNIX_WRITE_OTHER): return places
	# The engine does not count a socket as a file that exists, and calls a missing one an error.
	var there := DirAccess.get_files_at(base) if not base.is_empty() else PackedStringArray()
	for number: int in 10:
		var place := "discord-ipc-%d" % number
		if base.is_empty() or place in there: places.append(base.path_join(place))
	return places

func _open(place: String) -> RefCounted:
	if OS.get_name() == "Windows":
		# The engine keeps its pipes one folder down, so the way leads back up. It would make a pipe that
		# is not there, under Discord's own name, so the pipe has to be there first. Should Discord close
		# in between, the first write fails and the made pipe is closed again.
		if not FileAccess.file_exists("\\\\?\\pipe\\" + place): return null
		return FileAccess.open("pipe://..\\" + place,FileAccess.READ_WRITE)
	var socket := StreamPeerUDS.new()
	# A socket that Discord left behind is not worth an error in the log at every look.
	Engine.print_error_messages = false
	var reached := socket.connect_to_host(place)
	Engine.print_error_messages = true
	if reached != OK: return null
	socket.poll()
	return socket if socket.get_status() == StreamPeerSocket.STATUS_CONNECTED else null

func _send(kind: int, body: Dictionary) -> void:
	_write(kind,Exact.json(body).to_utf8_buffer())

func _write(kind: int, data: PackedByteArray) -> void:
	var frame := PackedByteArray()
	frame.resize(8)
	frame.encode_u32(0,kind)
	frame.encode_u32(4,data.size())
	frame.append_array(data)
	_read_until = Time.get_ticks_msec() + int(times.greet)
	# All of it or nothing: waiting for a Discord that no longer reads would stop the whole window.
	if _written + frame.size() - _known_read > ROOM: return _gone()
	_written += frame.size()
	var sent: bool = _link.store_buffer(frame) if _link is FileAccess else _link.put_partial_data(frame) == [OK,frame.size()]
	if not sent: _gone()

func _read() -> void:
	if _link is FileAccess:
		# Asking a pipe that Discord closed is an error in the engine's log, so it is asked only when an
		# answer may be due.
		if Time.get_ticks_msec() > _read_until: return
		var size: int = _link.get_length()
		if size > 0: _held.append_array(_link.get_buffer(size))
	else:
		_link.poll()
		if _link.get_status() != StreamPeerSocket.STATUS_CONNECTED: return _gone()
		var size: int = _link.get_available_bytes()
		if size > 0: _held.append_array(_link.get_partial_data(size)[1])
	var held := _held
	var at := 0
	while _link != null and held.size() >= at + 8:
		var kind := held.decode_u32(at)
		var size := held.decode_u32(at + 4)
		if size > FRAME_LIMIT: return _gone()
		if held.size() < at + 8 + size: break
		var data := held.slice(at + 8,at + 8 + size)
		at += 8 + size
		if kind == PING:
			_write(PONG,data)
			continue
		# This reader, unlike parse_string, does not write what it could not read into the log.
		var reader := JSON.new()
		if reader.parse(data.get_string_from_utf8()) != OK or not reader.data is Dictionary: return _gone()
		_take(kind,reader.data)
	if _link == null: return
	_held = held.slice(at)
	# The page promises a name. An ID registered under another one is taken back at once.
	if _other_name: _stop("refused")

func _take(kind: int, body: Dictionary) -> void:
	if kind == CLOSE: _refuse(body.get("code"))
	elif kind == PONG:
		if not _check.is_empty() and body.get("nonce") is String and body.nonce == _check: _known_read = maxi(_known_read,_check_at)
	elif kind != FRAME: return
	elif body.get("evt") is String and body.evt == "ERROR": _refuse(body.data.get("code") if body.get("data") is Dictionary else null)
	# Discord's greeting names the signed-in account. It is not read, kept or shown.
	elif body.get("cmd") is String and body.cmd == "DISPATCH":
		if body.get("evt") is String and body.evt == "READY" and not _ready_to_show:
			_ready_to_show = true
			_due = Time.get_ticks_msec() + int(times.check)
			_show()
	elif not _nonce.is_empty() and body.get("nonce") is String and body.nonce == _nonce:
		_nonce = ""
		_known_read = maxi(_known_read,_asked_at)
		var shown: Variant = body.get("data")
		if not _ending and shown is Dictionary and shown.get("name") is String and shown.name != APPLICATION_NAME: _other_name = true
		elif not _ending: _be("shown")

func _wanted() -> Dictionary:
	return activity(_world if with_world else "")

func _show() -> void:
	if _link == null or not _ready_to_show or _sent == _wanted(): return
	# Discord takes a few changes in a row at most. The last one wins, at a later look. Only a world's name
	# that was just switched off does not wait.
	if (with_world or not _sent.has("state")) and not _sent.is_empty() and Time.get_ticks_msec() < _sent_at + int(times.gap): return
	_sent = _wanted()
	_sent_at = Time.get_ticks_msec()
	_ask({"pid":OS.get_process_id(),"activity":_sent})

func _ask(arguments: Dictionary) -> void:
	_nonce = Crypto.new().generate_random_bytes(16).hex_encode()
	_send(FRAME,{"cmd":"SET_ACTIVITY","args":arguments,"nonce":_nonce})
	_asked_at = _written

func _refuse(number: Variant) -> void:
	_drop()
	_be("refused",int(number) if (number is float or number is int) and absf(number) < 1000000 else 0)

## Discord is not there, or went away. It is looked for again as long as the switch is on.
func _gone() -> void:
	_drop()
	_due = Time.get_ticks_msec() + int(times.retry)
	if state != "refused": _be("waiting" if on else "off")

func _drop() -> void:
	if _link is FileAccess: _link.close()
	elif _link != null: _link.disconnect_from_host()
	_link = null
	_held = PackedByteArray()
	_ready_to_show = false
	_sent = {}
	_nonce = ""
	_other_name = false
	_written = 0
	_known_read = 0
	_asked_at = 0
	_check = ""
	_check_at = 0

## Take back what is shown, wait for Discord's answer for at most a second, and hang up.
func _stop(next: String) -> void:
	if _link != null and not _sent.is_empty():
		_ending = true
		_other_name = false
		_ask({"pid":OS.get_process_id()})
		var until := Time.get_ticks_msec() + int(times.clear)
		while _link != null and not _nonce.is_empty() and Time.get_ticks_msec() < until:
			OS.delay_msec(10)
			_read()
		_ending = false
	_drop()
	_be(next)
