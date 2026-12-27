extends AudioStreamPlayer
## One application-owned player. No file chooser, network service, or autoplay.
const RECORDING := "res://data/radio/skylight-at-887.wav.raw"
const RECORDING_SIZE := 729976
const RECORDING_SHA256 := "e5cdc707367660a6b60f025322008d73dec1b1ae07551e0e79907eed72a68217"

func _ready() -> void:
	autoplay = false
	set_level(25)
	# Fixed packaged bytes, not an input path. Raw storage also works without editor import.
	if not FileAccess.file_exists(RECORDING): return
	var file := FileAccess.open(RECORDING, FileAccess.READ)
	if file == null or file.get_length() != RECORDING_SIZE: return
	var bytes := file.get_buffer(RECORDING_SIZE)
	file.close()
	if bytes.size() != RECORDING_SIZE: return
	var hash := HashingContext.new()
	if hash.start(HashingContext.HASH_SHA256) != OK or hash.update(bytes) != OK: return
	if hash.finish().hex_encode() != RECORDING_SHA256: return
	var local := AudioStreamWAV.load_from_buffer(bytes)
	if local == null: return
	local.loop_mode = AudioStreamWAV.LOOP_FORWARD
	local.loop_begin = 0
	local.loop_end = roundi(local.get_length() * local.mix_rate)
	stream = local

func set_level(percent: float) -> void:
	var gain := clampf(percent,0.0,100.0)/100.0
	volume_db = -80.0 if gain <= 0.0 else linear_to_db(gain)

func listen() -> void:
	if stream == null: return
	if playing or stream_paused:
		stream_paused = false
	else:
		stream_paused = false
		play()

func pause_listening() -> void:
	if playing or stream_paused: stream_paused = true

func stop_listening() -> void:
	stop()
	stream_paused = false

func state_label() -> String:
	if stream == null: return "Unavailable · recording missing or invalid"
	if stream_paused: return "Paused"
	if not playing: return "Stopped"
	return "Playing offline"
