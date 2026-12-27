extends Node
## Application-owned, one-use read-only inventory request. Never a Crew Chat
## approval; no prompt, user data, credentials, path, commands or fallback.
signal changed
signal revoked
const Reader=preload("local_ai_catalog_bytes.gd")
const ENDPOINT:="http://127.0.0.1:11434/api/tags"
const HEADERS:=["Accept: application/json","Accept-Encoding: identity"]
const REQUEST_TIMEOUT:=3.5
const APPROVAL_MS:=60000
const NOTICE:="Read GET http://127.0.0.1:11434/api/tags once? No model will run. No prompt, files, history, project information or credentials are sent. A separate local daemon may log or relay requests. No service is started or fallback used."
var _phase:="idle"
var _revoking:=false
var _epoch:=0
var _expires:=0
var _owner:WeakRef
var _window:WeakRef
var _scope:Callable
var _present:Callable
var _dialog:ConfirmationDialog
var _http:HTTPRequest

func _ready()->void:
	set_process(false)

func active()->bool: return _phase!="idle"
func reading()->bool: return _phase=="reading"
func owned_by(owner:Node)->bool: return _owner!=null and _owner.get_ref()==owner

func _current()->bool:
	var owner:Variant=_owner.get_ref() if _owner!=null else null
	return is_instance_valid(owner) and owner.is_inside_tree() and owner.is_visible_in_tree() and get_tree().current_scene==owner and _window!=null and _window.get_ref()==owner.get_window() and _scope.is_valid() and _scope.call()

func _same(ticket:int,phase:String)->bool:
	return ticket==_epoch and _phase==phase

func _scope_ok(ticket:int,phase:String)->bool:
	if not _same(ticket,phase): return false
	var okay:=_current()
	return _same(ticket,phase) and okay

func _cancel_if_same(ticket:int,phase:String)->void:
	if _same(ticket,phase): cancel()

func _process(_elapsed:float)->void:
	if not active(): return
	var ticket:=_epoch
	var phase:=_phase
	if not _scope_ok(ticket,phase):
		_cancel_if_same(ticket,phase)
	elif Time.get_ticks_msec()>=_expires:
		_finish({"error":"Local inventory review expired."})
	elif _phase=="approval" and (not is_instance_valid(_dialog) or not _dialog.visible):
		cancel()

func begin(owner:Node,scope:Callable,present:Callable)->bool:
	if _revoking or active() or not is_instance_valid(owner) or not (owner is Control or owner is Node3D) or not owner.is_inside_tree() or not is_instance_valid(owner.get_window()) or not scope.is_valid() or not present.is_valid(): return false
	_owner=weakref(owner)
	_window=weakref(owner.get_window())
	_scope=scope
	_present=present
	_epoch+=1
	var ticket:=_epoch
	_phase="approval"
	_expires=Time.get_ticks_msec()+APPROVAL_MS
	if not _scope_ok(ticket,"approval"):
		_cancel_if_same(ticket,"approval")
		return false
	var dialog:=ConfirmationDialog.new()
	_dialog=dialog
	dialog.title="Approve local model inventory"
	dialog.dialog_text=NOTICE
	dialog.ok_button_text="Approve one read"
	dialog.dialog_hide_on_ok=false
	dialog.dialog_close_on_escape=true
	dialog.dialog_autowrap=true
	dialog.cancel_button_text="Cancel"
	dialog.force_native=true
	dialog.transient=true
	dialog.exclusive=true
	owner.add_child(dialog)
	if not _same(ticket,"approval") or not is_instance_valid(dialog) or dialog.is_queued_for_deletion() or _dialog!=dialog:
		_cancel_if_same(ticket,"approval")
		return false
	dialog.confirmed.connect(_approve.bind(ticket,dialog),CONNECT_ONE_SHOT)
	dialog.canceled.connect(_deny.bind(ticket,dialog),CONNECT_ONE_SHOT)
	dialog.close_requested.connect(_deny.bind(ticket,dialog),CONNECT_ONE_SHOT)
	dialog.popup_centered(Vector2i(480,230))
	if not _same(ticket,"approval") or not is_instance_valid(dialog) or dialog.is_queued_for_deletion() or _dialog!=dialog:
		_cancel_if_same(ticket,"approval")
		return false
	dialog.get_cancel_button().grab_focus()
	if not _scope_ok(ticket,"approval"):
		_cancel_if_same(ticket,"approval")
		return false
	if not _native_ready(dialog):
		_finish({"error":"A native Cancel-default approval dialog is unavailable; no request sent."})
		return false
	set_process(true)
	changed.emit()
	return true

func _native_ready(dialog:ConfirmationDialog)->bool:
	return DisplayServer.get_name()!="headless" and not dialog.is_embedded() and dialog.visible and dialog.get_cancel_button().has_focus()

func _confirm_ready(dialog:ConfirmationDialog)->bool:
	return DisplayServer.get_name()!="headless" and not dialog.is_embedded() and dialog.visible and dialog.get_ok_button().has_focus()

func _deny(ticket:int,dialog:ConfirmationDialog)->void:
	if _phase=="approval" and ticket==_epoch and dialog==_dialog: _finish({"error":"Local inventory not approved; no request sent."})

func _approve(ticket:int,dialog:ConfirmationDialog)->void:
	if _phase!="approval" or ticket!=_epoch or dialog!=_dialog: return
	if not _scope_ok(ticket,"approval") or Time.get_ticks_msec()>=_expires or not is_instance_valid(dialog) or dialog.is_queued_for_deletion() or not _confirm_ready(dialog):
		_cancel_if_same(ticket,"approval")
		return
	# Consume the approval before request construction. Detached or repeated
	# signals cannot initiate another request.
	_phase="reading"
	_expires=Time.get_ticks_msec()+int(REQUEST_TIMEOUT*1000)
	_dialog=null
	dialog.hide()
	dialog.queue_free()
	if ticket!=_epoch or _phase!="reading": return
	if not _scope_ok(ticket,"reading"):
		_cancel_if_same(ticket,"reading")
		return
	changed.emit()
	_start_http(ticket)

static func configured_request()->HTTPRequest:
	var http:=HTTPRequest.new()
	http.max_redirects=0
	http.accept_gzip=false
	http.timeout=REQUEST_TIMEOUT
	http.body_size_limit=Reader.MAX_BYTES
	http.use_threads=true
	return http

func _start_http(ticket:int)->void:
	if _phase!="reading" or ticket!=_epoch: return
	if not _scope_ok(ticket,"reading") or Time.get_ticks_msec()>=_expires:
		_cancel_if_same(ticket,"reading")
		return
	var http:=configured_request()
	_http=http
	add_child(http)
	if not _same(ticket,"reading") or not is_instance_valid(http) or http.is_queued_for_deletion() or _http!=http:
		_cancel_if_same(ticket,"reading")
		return
	http.request_completed.connect(_complete.bind(ticket),CONNECT_ONE_SHOT)
	# Child attachment and scope evaluation may synchronously revoke/reenter.
	# Check the current epoch and exact live request again at the egress edge.
	if not _scope_ok(ticket,"reading") or Time.get_ticks_msec()>=_expires or not is_instance_valid(http) or http.is_queued_for_deletion() or _http!=http or not http.is_inside_tree():
		_cancel_if_same(ticket,"reading")
		return
	var err:=_request_http(http)
	if err!=OK and _same(ticket,"reading"): _finish({"error":"Could not start local inventory read."})

## A test-only subclass may intercept this exact final call; no shipping
## caller can supply a route, headers, method, or body.
func _request_http(http:HTTPRequest)->Error:
	return http.request(ENDPOINT,PackedStringArray(HEADERS),HTTPClient.METHOD_GET,"")

func _complete(result:int,code:int,headers:PackedStringArray,body:PackedByteArray,ticket:int)->void:
	if _phase!="reading" or ticket!=_epoch: return
	if not _scope_ok(ticket,"reading"):
		_cancel_if_same(ticket,"reading")
		return
	if Time.get_ticks_msec()>=_expires:
		_finish({"error":"Local inventory review expired."})
		return
	if result!=HTTPRequest.RESULT_SUCCESS or code!=200 or body.size()>Reader.MAX_BYTES:
		_finish({"error":"Local inventory unavailable; no fallback used."})
		return
	for header:String in headers:
		var colon:=header.find(":")
		if colon>=0 and header.left(colon).strip_edges().to_lower()=="content-encoding" and header.substr(colon+1).strip_edges().to_lower()!="identity":
			_finish({"error":"Encoded local inventory response refused."})
			return
	var decoded:=Reader.decode(body)
	# Do not expose provider digests, raw response or unrelated metadata to
	# the scene. The typed validator supplies only safe bounded tag/size rows.
	if not decoded.has("error"):
		var models:=[]
		for row:Dictionary in decoded.models: models.append({"name":row.name,"sizeBytes":row.sizeBytes})
		decoded={"models":models}
	if not _scope_ok(ticket,"reading") or Time.get_ticks_msec()>=_expires:
		_cancel_if_same(ticket,"reading")
		return
	_finish(decoded)

func _finish(outcome:Dictionary)->void:
	var ticket:=_epoch
	var phase:=_phase
	var display:=_present if _scope_ok(ticket,phase) else Callable()
	if not _same(ticket,phase): return
	var ended_epoch:=ticket+1
	cancel()
	# A listener may begin a new review synchronously on idle. Never
	# deliver the completed result into that newer page/session.
	if _epoch==ended_epoch and not active() and display.is_valid(): display.call(outcome)

## Scope revocation also invalidates a previously completed visible catalog.
func revoke()->void:
	if _revoking: return
	_revoking=true
	cancel()
	revoked.emit()
	_revoking=false

func cancel_owner(owner:Node)->void:
	if _owner!=null and _owner.get_ref()==owner: cancel()

func cancel()->void:
	var was_active:=active()
	var old:=_dialog
	var http:=_http
	_dialog=null
	_http=null
	_epoch+=1
	_phase="idle"
	_scope=Callable()
	_present=Callable()
	_owner=null
	_window=null
	_expires=0
	set_process(false)
	if is_instance_valid(old):
		old.hide()
		old.queue_free()
	if is_instance_valid(http):
		http.cancel_request()
		http.queue_free()
	if was_active: changed.emit()

func _exit_tree()->void: cancel()
