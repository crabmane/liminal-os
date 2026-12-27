extends VBoxContainer
## One explicit read of an owner-transferred numeric IPv4 loopback capability.
## Byte-identical in both project roots. No DNS, retry, persistence or authority.
signal close_requested
const History=preload("time_tracker_review.gd")
const MAX_HEADER:=4096
const MAX_BODY:=History.BYTE_LIMIT
const TIMEOUT_MS:=3000
const MAX_URL:=len("http://127.0.0.1:65535/private-time-history/")+43
const HEADERS:=["content-type","content-length","cache-control","connection","pragma","referrer-policy","content-security-policy","x-content-type-options","x-frame-options","cross-origin-resource-policy","date"]
var source: LineEdit
var read_button: Button
var cancel_button: Button
var close_button: Button
var status: Label
var result: TextEdit
var _peer: StreamPeerTCP
var _send:=PackedByteArray()
var _response:=PackedByteArray()
var _sent:=0
var _deadline:=0
var _connected:=false
var _request_sent:=false

static func endpoint(input: String) -> Dictionary:
	if input.length()>MAX_URL: return {}
	var pattern:=RegEx.create_from_string("\\Ahttp://127\\.0\\.0\\.1:([1-9][0-9]{0,4})/private-time-history/([A-Za-z0-9_-]{42}[AEIMQUYcgkosw048])\\z")
	var hit:=pattern.search(input)
	if hit==null: return {}
	var port:=int(hit.get_string(1))
	if port>65535: return {}
	return {"port":port,"path":"/private-time-history/"+hit.get_string(2)}

## Only a bounded completed HTTP response, with the existing strict Time Tracker projection.
static func projection(packet: PackedByteArray) -> Dictionary:
	if packet.is_empty() or packet.size()>MAX_HEADER+MAX_BODY: return {}
	for byte: int in packet:
		if byte!=13 and byte!=10 and (byte<32 or byte>126): return {}
	var text:=packet.get_string_from_ascii()
	var end:=text.find("\r\n\r\n")
	if end<0 or end+4>MAX_HEADER: return {}
	var lines:=text.substr(0,end).split("\r\n")
	if lines.size()>32 or lines[0]!="HTTP/1.1 200 OK": return {}
	var headers: Dictionary={}
	var header_name:=RegEx.create_from_string("\\A[a-z0-9-]+\\z")
	for line: String in lines.slice(1):
		var colon:=line.find(":")
		if colon<1 or line.contains("\r") or line.contains("\n"): return {}
		var name:=line.substr(0,colon).to_lower()
		if not name in HEADERS or headers.has(name) or header_name.search(name)==null: return {}
		headers[name]=line.substr(colon+1).strip_edges()
	if headers.get("content-type","")!="application/json; charset=utf-8" or headers.get("connection","").to_lower()!="close" or headers.get("cache-control","")!="no-store, private, max-age=0": return {}
	var raw_length: String=headers.get("content-length","")
	if RegEx.create_from_string("\\A[1-9][0-9]{0,3}\\z").search(raw_length)==null: return {}
	var length:=int(raw_length)
	var body:=packet.slice(end+4)
	if length>MAX_BODY or body.size()!=length: return {}
	var review:=History.review(body.get_string_from_ascii())
	if not review.ok: return {}
	return review

func _ready() -> void:
	var heading:=Label.new()
	heading.text="One-time local Time Tracker history"
	heading.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	add_child(heading)
	var notice:=Label.new()
	notice.text="Paste the one-time URL from an explicitly approved Electron Time Tracker handoff. Only Receive makes one local request. Counts are historical, not live or authenticated. Any local process with the URL can read or spoof them; do not share it."
	notice.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	add_child(notice)
	source=_make_source()
	add_child(source)
	read_button=Button.new()
	read_button.text="Receive local history once"
	read_button.pressed.connect(_read)
	add_child(read_button)
	cancel_button=Button.new()
	cancel_button.text="Cancel and clear"
	cancel_button.pressed.connect(func():_clear();source.grab_focus())
	add_child(cancel_button)
	status=Label.new()
	status.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	status.accessibility_live=AccessibilityServer.LIVE_POLITE
	add_child(status)
	var named_result := TextEdit.new()
	named_result.accessibility_name = "Historical Time Tracker counts"
	result = named_result
	result.editable=false
	result.tab_input_mode=false
	result.wrap_mode=TextEdit.LINE_WRAPPING_BOUNDARY
	result.size_flags_vertical=Control.SIZE_EXPAND_FILL
	result.custom_minimum_size.y=120
	add_child(result)
	close_button=Button.new()
	close_button.text="Back to pasted history review"
	close_button.pressed.connect(func():close();close_requested.emit())
	add_child(close_button)
	_wire_ring()
	visibility_changed.connect(func():
		if not is_visible_in_tree(): _clear())
	set_process(false)
	_clear()
	hide()

func _make_source() -> LineEdit:
	var input := LineEdit.new()
	input.secret=true
	input.context_menu_enabled=false
	input.max_length=MAX_URL+1 # oversize sentinel cannot truncate to valid URL
	input.placeholder_text = "Approved one-time local URL (hidden)"
	input.accessibility_name = "Owner provided local Time Tracker capability URL, hidden"
	input.focus_entered.connect(func():
		if _peer==null:
			_clear_result()
			status.text="No report read. Enter an approved local URL and choose Receive.")
	return input

func _wire_ring() -> void:
	var ring: Array[Control]=[source,read_button,cancel_button,result,close_button]
	for i in ring.size():
		ring[i].focus_next=ring[i].get_path_to(ring[(i+1)%ring.size()])
		ring[i].focus_previous=ring[i].get_path_to(ring[(i+ring.size()-1)%ring.size()])

func _forget_source() -> void:
	if not is_instance_valid(source): return
	var old:=source
	var index:=old.get_index()
	old.text=""
	remove_child(old)
	old.queue_free()
	source=_make_source()
	add_child(source)
	move_child(source,index)
	_wire_ring()

func _clear_result() -> void:
	if not is_instance_valid(result): return
	result.deselect()
	result.clear()
	result.clear_undo_history()

func _reset_transport() -> void:
	if _peer!=null: _peer.disconnect_from_host()
	_peer=null
	_send.clear()
	_response.clear()
	_sent=0
	_deadline=0
	_connected=false
	_request_sent=false
	set_process(false)
	if is_instance_valid(read_button): read_button.disabled=false
	if is_instance_valid(source): source.editable=true

func _clear() -> void:
	_reset_transport()
	_forget_source()
	_clear_result()
	if is_instance_valid(status): status.text="No report read. Enter an approved local URL and choose Receive."

func open() -> void:
	_clear()
	show()
	source.grab_focus()

func close() -> void:
	_clear()
	hide()

func _exit_tree() -> void:
	if _peer!=null: _peer.disconnect_from_host()
	_peer=null
	_send.clear()
	_response.clear()
	if is_instance_valid(source): source.text=""
	_clear_result()

func _fail() -> void:
	_clear()
	status.text="Local Time Tracker handoff unavailable or refused. No counts inferred."
	cancel_button.grab_focus()

func _read() -> void:
	if not is_visible_in_tree() or _peer!=null: return
	var target:=endpoint(source.text)
	_clear()
	if target.is_empty():
		source.grab_focus()
		status.text="Only an exact approved numeric local Time Tracker URL is accepted."
		return
	var port: int=target.port
	_send=("GET %s HTTP/1.1\r\nHost: 127.0.0.1:%d\r\nAccept: application/json\r\nConnection: close\r\n\r\n"%[target.path,port]).to_ascii_buffer()
	_peer=StreamPeerTCP.new()
	_deadline=Time.get_ticks_msec()+TIMEOUT_MS
	read_button.disabled=true
	source.editable=false
	cancel_button.grab_focus()
	status.text="Receiving local Time Tracker counts once…"
	set_process(true)
	if _peer.connect_to_host("127.0.0.1",port)!=OK: _fail()

func _process(_delta: float) -> void:
	if not is_visible_in_tree():
		_clear()
		return
	if _peer==null: return
	if Time.get_ticks_msec()>=_deadline:
		_fail()
		return
	_peer.poll()
	var state:=_peer.get_status()
	if state==StreamPeerTCP.STATUS_CONNECTING: return
	if state==StreamPeerTCP.STATUS_NONE:
		if not _connected or not _request_sent:
			_fail()
			return
		var checked:=projection(_response)
		if checked.is_empty() or Time.get_ticks_msec()>=_deadline:
			_fail()
			return
		_reset_transport()
		status.text="One historical Time Tracker snapshot received. No live service or identity verified."
		result.text=History.format_review(checked).replace("Manually supplied","One-time locally received").replace("entered text","received body")
		result.clear_undo_history()
		result.grab_focus()
		return
	if state!=StreamPeerTCP.STATUS_CONNECTED:
		_fail()
		return
	_connected=true
	if not _request_sent:
		var sent:=_peer.put_partial_data(_send.slice(_sent))
		if sent[0]!=OK:
			_fail()
			return
		_sent+=int(sent[1])
		if _sent<_send.size(): return
		_send.clear()
		_sent=0
		_request_sent=true
	var available:=_peer.get_available_bytes()
	if available<=0: return
	if available+_response.size()>MAX_HEADER+MAX_BODY:
		_fail()
		return
	var incoming:=_peer.get_partial_data(available)
	if incoming[0]!=OK:
		_fail()
		return
	_response.append_array(incoming[1])
	for byte: int in incoming[1]:
		if byte!=13 and byte!=10 and (byte<32 or byte>126):
			_fail()
			return
	# A complete body is not displayed until the peer disconnects.
	var end:=_response.get_string_from_ascii().find("\r\n\r\n")
	if (end<0 and _response.size()>=MAX_HEADER) or end+4>MAX_HEADER: _fail()
