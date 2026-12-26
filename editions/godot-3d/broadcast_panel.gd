extends PanelContainer
## One explicit numeric loopback capability read. No proxy, redirects,
## cookies, discovery, DNS hostname, polling, persistence or provider access.
signal close_requested
const MAX_BODY := 256
const MAX_HEADER := 8192
const TIMEOUT_MS := 3000
const DISPLAY_MS := 15000
const PROVIDERS := ["twitch","youtube","kick"]
const LABELS := {"twitch":"Twitch","youtube":"YouTube","kick":"Kick"}
const STATES := {"live":"Connected","unknown":"Unknown","disconnected":"Disconnected"}
var source: LineEdit
var read_button: Button
var cancel_button: Button
var close_button: Button
var status: Label
var _peer: StreamPeerTCP
var _send := PackedByteArray()
var _response := PackedByteArray()
var _deadline := 0
var _display_until := 0
var _sent := 0

static func endpoint(value: String) -> Dictionary:
	if value.length() > 80: return {}
	var pattern := RegEx.create_from_string("\\Ahttp://127\\.0\\.0\\.1:([1-9][0-9]{0,4})/overlay/([A-Za-z0-9_-]{43})\\z")
	var matched := pattern.search(value)
	if matched == null: return {}
	var port := int(matched.get_string(1))
	if port > 65535: return {}
	return {"port":port,"path":"/overlay/"+matched.get_string(2)+"/state"}

static func projection(bytes: PackedByteArray) -> Dictionary:
	if bytes.is_empty() or bytes.size() > MAX_BODY: return {}
	# Exact compact ASCII object emitted by the existing OBS source.
	# Count entries explicitly so duplicate JSON keys cannot be conflated.
	var raw := bytes.get_string_from_ascii()
	var item := '"(?:twitch|youtube|kick)":"(?:live|unknown|disconnected)"'
	var pattern := RegEx.create_from_string('\\A\\{"version":"liminal-obs-overlay/1","providers":\\{'+item+'(?:,'+item+'){0,2}\\}\\}\\z')
	if pattern.search(raw) == null: return {}
	var value: Variant = JSON.parse_string(raw)
	if not value is Dictionary or not value.providers is Dictionary or value.providers.size() != raw.count(","): return {}
	return value.providers

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var margin := MarginContainer.new()
	for side in ["left","right","top","bottom"]: margin.add_theme_constant_override("margin_"+side,16)
	add_child(margin)
	var board := VBoxContainer.new()
	board.add_theme_constant_override("separation",8)
	margin.add_child(board)
	var heading := Label.new()
	heading.text = "LATE NIGHT · Local connection status"
	board.add_child(heading)
	var notice := Label.new()
	notice.text = "Paste an explicitly approved local OBS Browser Source capability. Only Read makes one request; the secret is cleared. The returned local reader statuses are not channel broadcast, viewers, chat or stream metrics. Another local process knowing the URL can read or spoof this snapshot. No account access."
	notice.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	board.add_child(notice)
	source = _make_source()
	board.add_child(source)
	read_button = Button.new()
	read_button.text = "Read local status once"
	read_button.pressed.connect(_read)
	board.add_child(read_button)
	cancel_button = Button.new()
	cancel_button.text = "Cancel and clear"
	cancel_button.pressed.connect(_clear)
	board.add_child(cancel_button)
	status = Label.new()
	status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	board.add_child(status)
	close_button = Button.new()
	close_button.text = "Close Broadcast studio"
	close_button.pressed.connect(func(): close_requested.emit())
	board.add_child(close_button)
	_wire_ring()
	hide()
	set_process(false)

func _make_source() -> LineEdit:
	var field := LineEdit.new()
	field.secret = true
	field.context_menu_enabled = false
	field.max_length = 81 # sentinel, never truncate to valid URL
	field.placeholder_text = "Local capability URL (hidden)"
	field.accessibility_name = "Owner provided local OBS capability URL, hidden"
	field.focus_entered.connect(func():
		if _peer == null:
			_display_until = 0
			status.text = "No status read. Enter a local capability and choose Read.")
	return field

func _wire_ring() -> void:
	var ring: Array[Control] = [source,read_button,cancel_button,close_button]
	for i in ring.size():
		ring[i].focus_next = ring[i].get_path_to(ring[(i+1)%ring.size()])
		ring[i].focus_previous = ring[i].get_path_to(ring[(i-1+ring.size())%ring.size()])

func is_open() -> bool:
	return visible

func open() -> void:
	_clear()
	show()
	source.grab_focus()

func close() -> void:
	_clear()
	hide()

func _forget_input() -> void:
	# LineEdit does not expose undo clearing. Replace the entire control.
	var old := source
	var parent := old.get_parent()
	var index := old.get_index()
	old.text = ""
	parent.remove_child(old)
	old.queue_free()
	source = _make_source()
	parent.add_child(source)
	parent.move_child(source,index)
	_wire_ring()

func _reset_transport() -> void:
	if _peer != null: _peer.disconnect_from_host()
	_peer = null
	_send.clear()
	_response.clear()
	_sent = 0
	_deadline = 0
	read_button.disabled = false
	source.editable = true

func _clear() -> void:
	_reset_transport()
	_forget_input()
	_display_until = 0
	status.text = "No status read. Enter a local capability and choose Read."
	set_process(false)

func _fail() -> void:
	_clear()
	status.text = "Local status unavailable or refused. No connection status inferred."

func _read() -> void:
	if not visible or _peer != null: return
	var target := endpoint(source.text)
	_clear()
	if target.is_empty():
		status.text = "Only an exact approved local OBS capability URL is accepted."
		return
	var port: int = target.port
	_send = ("GET %s HTTP/1.1\r\nHost: 127.0.0.1:%d\r\nAccept: application/json\r\nConnection: close\r\n\r\n" % [target.path,port]).to_ascii_buffer()
	_peer = StreamPeerTCP.new()
	_deadline = Time.get_ticks_msec()+TIMEOUT_MS
	read_button.disabled = true
	source.editable = false
	cancel_button.grab_focus()
	status.text = "Reading local status once…"
	set_process(true)
	if _peer.connect_to_host("127.0.0.1",port) != OK: _fail()

func _process(_delta: float) -> void:
	if not visible:
		_clear()
		return
	if _peer == null:
		if _display_until > 0 and Time.get_ticks_msec() >= _display_until:
			_clear()
			status.text = "Previous observation expired. Read again explicitly."
		return
	if Time.get_ticks_msec() >= _deadline:
		_fail()
		return
	_peer.poll()
	var state := _peer.get_status()
	if state == StreamPeerTCP.STATUS_CONNECTING: return
	if state != StreamPeerTCP.STATUS_CONNECTED:
		_fail()
		return
	if not _send.is_empty():
		var result := _peer.put_partial_data(_send.slice(_sent))
		if result[0] != OK:
			_fail()
			return
		_sent += int(result[1])
		if _sent < _send.size(): return
		_send.clear()
		_sent = 0
	var available := _peer.get_available_bytes()
	if available <= 0: return
	if available + _response.size() > MAX_HEADER+MAX_BODY:
		_fail()
		return
	var received := _peer.get_partial_data(available)
	if received[0] != OK:
		_fail()
		return
	_response.append_array(received[1])
	_inspect_response()

func _inspect_response() -> void:
	# ASCII header + compact ASCII JSON; reject NUL, non-ASCII and bare controls.
	for byte in _response:
		if byte != 13 and byte != 10 and (byte < 32 or byte > 126):
			_fail()
			return
	var text := _response.get_string_from_ascii()
	var end := text.find("\r\n\r\n")
	if end < 0:
		if _response.size() >= MAX_HEADER: _fail()
		return
	if end+4 > MAX_HEADER:
		_fail()
		return
	var lines := text.substr(0,end).split("\r\n")
	if lines.size() > 32 or lines[0] != "HTTP/1.1 200 OK":
		_fail()
		return
	var headers := {}
	for line in lines.slice(1):
		var split := line.find(":")
		var name := line.substr(0,split).to_lower()
		if split < 1 or RegEx.create_from_string("\\A[a-z0-9-]+\\z").search(name) == null or headers.has(name) or line.contains("\r") or line.contains("\n"):
			_fail()
			return
		if name in ["via","forwarded"] or name.begins_with("x-forwarded-") or name.begins_with("proxy-"):
			_fail()
			return
		headers[name] = line.substr(split+1).strip_edges()
	var length_text: String = headers.get("content-length","")
	if headers.get("content-type","") != "application/json; charset=utf-8" or headers.get("connection","").to_lower() != "close" or headers.has("transfer-encoding") or headers.has("content-encoding") or RegEx.create_from_string("\\A[1-9][0-9]{0,2}\\z").search(length_text) == null:
		_fail()
		return
	var length := int(length_text)
	var body := _response.slice(end+4)
	if length > MAX_BODY or body.size() > length:
		_fail()
		return
	if body.size() < length: return
	var states := projection(body)
	if states.is_empty():
		_fail()
		return
	_reset_transport()
	_display_until = Time.get_ticks_msec()+DISPLAY_MS
	status.text = "Local connection status at read (not channel broadcast):"
	for provider in PROVIDERS:
		if states.has(provider): status.text += "\n"+LABELS[provider]+": "+STATES[states[provider]]
