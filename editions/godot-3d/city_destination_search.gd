extends VBoxContainer
## Search only the current fixed, registered approach list supplied by the
## existing city host. No arbitrary coordinates, navigation or storage.
signal travel_requested(id: String)
signal guide_requested(id: String)
signal marker_guide_requested(id: String)
signal raised_guide_requested(id: String)
signal back_requested
const MAX_QUERY:=80
const MAX_WORDS:=8
var query: LineEdit
var matches_list: ItemList
var detail: Label
var travel: Button
var guide: Button
var marker_guide: Button
var raised_guide: Button
var back: Button
var _rows: Array[Dictionary]=[]
var _visible_rows: Array[Dictionary]=[]
var _rendered_query:=""
var _query_valid:=false

static func words(input: String) -> Dictionary:
	if input.length()>MAX_QUERY: return {"ok":false}
	for i in input.length():
		var c:=input.unicode_at(i)
		if c<32 or c in range(127,160) or c in [1564,8206,8207,8232,8233] or c in range(8234,8239) or c in range(8294,8304): return {"ok":false}
	var parts:=input.strip_edges().to_lower().split(" ",false)
	if parts.size()>MAX_WORDS: return {"ok":false}
	return {"ok":true,"parts":parts}

static func filter_rows(rows: Array[Dictionary],input: String) -> Array[Dictionary]:
	var parsed:=words(input)
	var out: Array[Dictionary]=[]
	if not parsed.ok: return out
	for row: Dictionary in rows:
		var text: String=row.keywords
		var matched:=true
		for part: String in parsed.parts:
			if not text.contains(part):
				matched=false
				break
		if matched: out.append(row)
	return out

func _ready() -> void:
	var heading:=Label.new()
	heading.text="CITY · SEARCH FIXED DESTINATIONS"
	heading.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	add_child(heading)
	var note:=Label.new()
	note.text="Search by district, building, service, ID or shown coordinates. Choose a registered approach, then Travel. No planned districts or arbitrary coordinates; tools remain optional."
	note.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	add_child(note)
	query=_make_query()
	add_child(query)
	matches_list=ItemList.new()
	matches_list.custom_minimum_size=Vector2(400,118)
	matches_list.accessibility_name="Matching registered City destinations"
	matches_list.item_selected.connect(func(_index:int): _selection())
	matches_list.item_activated.connect(func(_index:int):
		_selection()
		if not travel.disabled: travel.grab_focus())
	add_child(matches_list)
	detail=Label.new()
	detail.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	detail.accessibility_live=AccessibilityServer.LIVE_POLITE
	add_child(detail)
	var actions:=HBoxContainer.new()
	add_child(actions)
	travel=Button.new()
	travel.text="Travel to selected approach"
	travel.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	travel.pressed.connect(_request)
	actions.add_child(travel)
	back=Button.new()
	back.text="Back to City map"
	back.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	back.pressed.connect(func():back_requested.emit())
	actions.add_child(back)
	guide=Button.new()
	guide.text="Guide to selected approach"
	guide.accessibility_name="Show straight-line direction to selected approach without moving"
	guide.tooltip_text="Optional live direction and distance only. No pathfinding or travel."
	guide.pressed.connect(_request_guide)
	var guide_actions:=HBoxContainer.new()
	add_child(guide_actions)
	guide.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	guide_actions.add_child(guide)
	marker_guide=Button.new()
	marker_guide.text="Guide + target ring"
	marker_guide.accessibility_name="Show straight-line direction and an optional ground ring at the selected approach without moving"
	marker_guide.tooltip_text="Original two-tone ground ring at the fixed destination. Walls may hide it; no path, tracking, or travel."
	marker_guide.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	marker_guide.pressed.connect(func() -> void: _request_guide(true))
	guide_actions.add_child(marker_guide)
	# Keep the three guide actions in one compact row.
	raised_guide=Button.new()
	raised_guide.text="Raised marker"
	raised_guide.accessibility_name="Show straight-line direction and a static raised destination marker without moving"
	raised_guide.tooltip_text="A narrow upright amber diamond over the ground ring. Normal depth: walls may hide it. No path, tracking, or travel."
	raised_guide.pressed.connect(func() -> void: _request_guide(true,true))
	guide_actions.add_child(raised_guide)
	_wire_ring()
	hide()

func _make_query() -> LineEdit:
	var field:=LineEdit.new()
	field.max_length=MAX_QUERY+1 # over-limit sentinel invalid
	field.placeholder_text="Search destinations"
	field.accessibility_name="Search fixed City destinations (literal words)"
	field.keep_editing_on_text_submit=true
	field.text_changed.connect(func(_value:String):
		if query==field: _refresh())
	field.text_submitted.connect(func(_value:String):
		if query!=field: return
		_refresh()
		if _query_valid and matches_list.item_count>0: matches_list.grab_focus())
	return field

func _wire_ring() -> void:
	var ring:Array[Control]=[query,matches_list,travel,back,guide,marker_guide,raised_guide]
	for i in ring.size():
		ring[i].focus_next=ring[i].get_path_to(ring[(i+1)%ring.size()])
		ring[i].focus_previous=ring[i].get_path_to(ring[(i+ring.size()-1)%ring.size()])

func open(rows: Array[Dictionary]) -> void:
	_rows=rows.duplicate(true)
	query.text=""
	_refresh()
	show()
	query.grab_focus()

func close() -> void:
	_rows.clear()
	_visible_rows.clear()
	_rendered_query=""
	_query_valid=false
	var old:=query
	var index:=old.get_index()
	old.text=""
	remove_child(old)
	old.queue_free()
	query=_make_query()
	add_child(query)
	move_child(query,index)
	_wire_ring()
	matches_list.clear()
	travel.disabled=true
	guide.disabled=true
	marker_guide.disabled=true
	raised_guide.disabled=true
	detail.text=""
	hide()

func _refresh() -> void:
	_rendered_query=query.text
	_query_valid=words(_rendered_query).ok
	_visible_rows=filter_rows(_rows,_rendered_query)
	matches_list.clear()
	for row:Dictionary in _visible_rows:
		var index:=matches_list.item_count
		matches_list.add_item(row.label)
		matches_list.set_item_tooltip(index,row.label)
	if not _query_valid:
		detail.text="Invalid or oversized query. Enter up to 80 characters and eight words."
		travel.disabled=true
		guide.disabled=true
		marker_guide.disabled=true
		raised_guide.disabled=true
		return
	if _visible_rows.is_empty():
		detail.text="No matching built destinations. Try another search; no travel."
		travel.disabled=true
		guide.disabled=true
		marker_guide.disabled=true
		raised_guide.disabled=true
		return
	matches_list.select(0)
	_selection()

## Deterministic arrow selection in this focused result list. ItemList's
## native current item can lag a programmatic selection on first focus,
## so the first actual arrow should move from the displayed selection.
func _input(event: InputEvent) -> void:
	if not is_visible_in_tree() or not is_instance_valid(matches_list) or not matches_list.has_focus(): return
	if not event is InputEventKey or not event.pressed or event.keycode not in [KEY_UP,KEY_DOWN]: return
	get_viewport().set_input_as_handled()
	if query.text!=_rendered_query:
		_refresh()
		return
	if not _query_valid or _visible_rows.is_empty(): return
	var selected:=matches_list.get_selected_items()
	var current:=selected[0] if selected.size()==1 else 0
	var next:=clampi(current+(-1 if event.keycode==KEY_UP else 1),0,_visible_rows.size()-1)
	matches_list.select(next)
	matches_list.ensure_current_is_visible()
	_selection()

func _selection() -> void:
	var indices:=matches_list.get_selected_items()
	travel.disabled=not _query_valid or indices.size()!=1 or indices[0]>=_visible_rows.size()
	guide.disabled=travel.disabled
	marker_guide.disabled=travel.disabled
	raised_guide.disabled=travel.disabled
	if travel.disabled: return
	detail.text="%d matching destinations. Selected: %s. Travel or show direction to this signed approach."%[_visible_rows.size(),_visible_rows[indices[0]].label]

func _request() -> void:
	if not is_visible_in_tree(): return
	if query.text!=_rendered_query:
		_refresh()
		refuse("Search changed. Review the selected result and choose Travel again.")
		return
	var index:=matches_list.get_selected_items()
	if travel.disabled or not _query_valid or index.size()!=1 or index[0]>=_visible_rows.size(): return
	travel_requested.emit(_visible_rows[index[0]].id)

func selected_guide_id() -> String:
	if not is_visible_in_tree() or query.text!=_rendered_query or guide.disabled or not _query_valid: return ""
	var indices:=matches_list.get_selected_items()
	if indices.size()!=1 or indices[0]>=_visible_rows.size(): return ""
	return _visible_rows[indices[0]].id

func _request_guide(with_marker:=false,raised:=false) -> void:
	if not is_visible_in_tree(): return
	if query.text!=_rendered_query:
		_refresh()
		refuse("Search changed. Review the selected result and choose Guide again.")
		return
	if raised and (not with_marker or raised_guide.disabled): return
	if with_marker and not raised and marker_guide.disabled: return
	var id:=selected_guide_id()
	if id.is_empty(): return
	if raised: raised_guide_requested.emit(id)
	elif with_marker: marker_guide_requested.emit(id)
	else: guide_requested.emit(id)

func refuse(message: String) -> void:
	detail.text=message
