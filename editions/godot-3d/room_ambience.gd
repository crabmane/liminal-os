extends Node
## Original non-musical environmental sound; no samples, network or files.
## Cyclic integer filter and fixed 60Hz mechanical hum. Session-local only.
const RATE := 24000
const FRAMES := RATE*2
const PEAK_LIMIT := 1400
var player: AudioStreamPlayer
var stream: AudioStreamWAV
var enabled := false
var room := ""
var volume_percent := 25

static func pcm() -> PackedByteArray:
	# Local, reproducible pseudo-noise; never touches application RNG.
	# Circular moving average uses samples on BOTH sides of the loop seam.
	var noise:=PackedInt32Array()
	noise.resize(FRAMES)
	var state:=17391
	for i in FRAMES:
		state=(state*48271)%2147483647
		noise[i]=(state%2049)-1024
	var window:=0
	for j in range(-16,17): window+=noise[posmod(j,FRAMES)]
	var out:=PackedByteArray()
	out.resize(FRAMES*2)
	for i in FRAMES:
		# Quiet wide hiss plus low filtered fan sound. A 400-sample period
		# divides the 24 kHz loop exactly (60 Hz stationary electrical hum).
		var phase:=i%400
		var triangle:=200-2*absi(phase-200)
		var sample:=int(window/33)+int(noise[i]/8)+triangle
		out.encode_s16(i*2,sample)
		window-=noise[posmod(i-16,FRAMES)]
		window+=noise[posmod(i+17,FRAMES)]
	return out

static func make_stream() -> AudioStreamWAV:
	var result:=AudioStreamWAV.new()
	result.format=AudioStreamWAV.FORMAT_16_BITS
	result.mix_rate=RATE
	result.stereo=false
	result.loop_mode=AudioStreamWAV.LOOP_FORWARD
	result.loop_begin=0
	result.loop_end=FRAMES
	result.data=pcm()
	return result

func _ready() -> void:
	player=AudioStreamPlayer.new()
	player.name="EnvironmentalRoomAudio"
	player.autoplay=false
	add_child(player)
	get_window().visibility_changed.connect(_window_visibility)

func update_context(next_room: String,available: bool) -> void:
	if next_room!=room or not available or next_room not in ["curtain","retail"]:
		disable()
	room=next_room if available and next_room in ["curtain","retail"] else ""

func set_enabled(value: bool) -> void:
	if not value or room not in ["curtain","retail"] or not get_window().visible:
		disable()
		return
	enabled=true
	_apply()

func set_volume(value: int) -> void:
	volume_percent=clampi(value,0,100)
	_apply()

func _apply() -> void:
	if not is_instance_valid(player): return
	if not enabled or room.is_empty() or volume_percent==0:
		player.stop()
		return
	if stream==null: stream=make_stream()
	if player.stream!=stream: player.stream=stream
	player.volume_db=linear_to_db(float(volume_percent)/100.0)
	if not player.playing: player.play()

func disable() -> void:
	enabled=false
	if is_instance_valid(player) and player.playing: player.stop()

func _window_visibility() -> void:
	if not get_window().visible: disable()

func _notification(what: int) -> void:
	if what in [NOTIFICATION_APPLICATION_FOCUS_OUT,NOTIFICATION_APPLICATION_PAUSED,NOTIFICATION_WM_WINDOW_FOCUS_OUT,NOTIFICATION_WM_CLOSE_REQUEST]:
		disable()

func _exit_tree() -> void:
	disable()
	if is_instance_valid(player): player.stream=null
	stream=null
