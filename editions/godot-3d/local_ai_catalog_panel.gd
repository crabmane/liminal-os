extends PanelContainer
## Transient conventional inventory view; no model dispatch or profile data.
signal close_requested
const CatalogFit=preload("res://local_ai_catalog_fit.gd")
const Resources=preload("res://device_resources.gd")
var _board:MarginContainer
var _owner:Node
var _inventory:Node
var _scope:Callable
var _bound:bool=false
var result:Label
var scan_button:Button
var cancel_button:Button
var close_button:Button
var fit:Control

func _ready()->void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hide()
	set_process(false)

func bind(owner:Node,inventory:Node,scope:Callable)->void:
	_owner=owner
	_inventory=inventory
	_scope=scope

func is_open()->bool: return visible

func _current()->bool:
	return _bound and is_visible_in_tree() and is_instance_valid(_board) and _board.get_parent()==self and is_instance_valid(_owner) and get_tree().current_scene==_owner and _scope.is_valid() and _scope.call()

func _process(_elapsed:float)->void:
	if not _current(): _invalidate()

func _invalidate()->void:
	if not _bound: return
	_bound=false
	set_process(false)
	if is_instance_valid(fit): fit.clear()
	if is_instance_valid(result): result.text="Inventory scope changed. Reopen the review before checking again."
	if is_instance_valid(scan_button): scan_button.disabled=true
	if is_instance_valid(_inventory): _inventory.cancel_owner(_owner)

func _changed()->void:
	if not is_open() or not is_instance_valid(result): return
	if _inventory.owned_by(_owner) and _inventory.reading(): result.text="Reading approved local inventory once…"
	elif not _inventory.active() and result.text in ["Awaiting explicit native approval…","Reading approved local inventory once…"]:
		result.text="Inventory review ended or was cancelled."

func open()->void:
	if is_open() or is_instance_valid(_board) or not is_instance_valid(_owner) or not is_instance_valid(_inventory): return
	var margin:=MarginContainer.new()
	_board=margin
	for side:String in ["left","top","right","bottom"]: margin.add_theme_constant_override("margin_"+side,16)
	add_child(margin)
	var scroll:=ScrollContainer.new()
	scroll.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED
	scroll.follow_focus=true
	margin.add_child(scroll)
	var board:=VBoxContainer.new()
	board.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	board.add_theme_constant_override("separation",8)
	scroll.add_child(board)
	var title:=Label.new()
	title.text="Local AI · installed model metadata"
	board.add_child(title)
	var notice:=Label.new()
	notice.text="An optional native approval permits one fixed local inventory read. Nothing runs or gets installed. No credentials, prompts, private profile or project data are sent. No automatic or cloud fallback. This standalone 3D preview cannot observe another edition's dispatch state."
	notice.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	board.add_child(notice)
	var output:=Label.new()
	result=output
	output.accessibility_name="Local AI catalog results"
	output.accessibility_live=AccessibilityServer.LIVE_POLITE
	output.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	output.text="Not checked. Choose review to open one native approval."
	var mounted:=func()->bool:
		return is_instance_valid(margin) and _board==margin and result==output and _current()
	fit=CatalogFit.new()
	var fit_view:Control=fit
	fit_view.bind(mounted,func()->Dictionary:
		var host:=Resources.measure_host()
		return {"threads":host.logical_cpus,"total":host.physical_bytes,"free":host.free_physical_bytes})
	var present:=func(outcome:Dictionary):
		if not mounted.call(): return
		fit_view.clear()
		if outcome.has("error"):
			output.text=outcome.error
			return
		if not fit_view.replace(outcome.get("models")):
			output.text="Invalid local catalog metadata."
			return
		var lines:=PackedStringArray(["Daemon-reported local GGUF metadata (not proof of installation, capability or permission)."])
		for row:Dictionary in outcome.models:
			lines.append("%s · %s" % [row.name,"unknown disk bytes" if row.sizeBytes==null else "%d disk bytes" % row.sizeBytes])
		if outcome.models.is_empty(): lines.append("No eligible local GGUF metadata was reported.")
		output.text="\n".join(lines)
	scan_button=Button.new()
	scan_button.text="Review one local inventory read"
	scan_button.pressed.connect(func():
		if not mounted.call(): return
		fit_view.clear()
		output.text="Awaiting explicit native approval…"
		if not _inventory.begin(_owner,mounted,present) and _inventory.active():
			output.text="Another inventory review is pending. Cancel or finish it first.")
	board.add_child(scan_button)
	board.add_child(output)
	board.add_child(fit_view)
	cancel_button=Button.new()
	cancel_button.text="Cancel inventory review"
	cancel_button.pressed.connect(func():
		if not mounted.call(): return
		fit_view.clear()
		_inventory.cancel_owner(_owner)
		output.text="Inventory review cancelled. Already transmitted requests cannot be recalled.")
	board.add_child(cancel_button)
	close_button=Button.new()
	close_button.text="Back to directory"
	close_button.pressed.connect(func():
		if _board==margin and is_open(): close_requested.emit())
	board.add_child(close_button)
	var ring:Array[Control]=[scan_button,fit_view.choice,fit_view.review_button,cancel_button,close_button]
	for i:int in ring.size():
		var next:=ring[(i+1)%ring.size()]
		ring[i].focus_next=ring[i].get_path_to(next)
		next.focus_previous=next.get_path_to(ring[i])
	_inventory.changed.connect(_changed)
	_inventory.revoked.connect(_invalidate)
	_bound=true
	show()
	set_process(true)
	scan_button.grab_focus()

func close()->void:
	_bound=false
	set_process(false)
	if is_instance_valid(fit): fit.clear()
	if is_instance_valid(_inventory):
		if _inventory.changed.is_connected(_changed): _inventory.changed.disconnect(_changed)
		if _inventory.revoked.is_connected(_invalidate): _inventory.revoked.disconnect(_invalidate)
		_inventory.cancel_owner(_owner)
	hide()
	var old:=_board
	_board=null
	if is_instance_valid(result): result.text="Not checked."
	result=null
	scan_button=null
	cancel_button=null
	close_button=null
	fit=null
	_scope=Callable()
	_owner=null
	_inventory=null
	if is_instance_valid(old):
		remove_child(old)
		old.queue_free()

func _exit_tree()->void:
	if is_instance_valid(_inventory): _inventory.cancel_owner(_owner)
