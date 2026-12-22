extends Control
## An approved community room as a place to walk, drawn from its map with a fixed kit of pieces.
## Walking saves nothing and changes no journey, permission or task.

signal left
signal walked
## Someone went through the door to the room with this ID.
signal through(id: String)

const PaintedText = preload("res://src/painted_text.gd")
const Brush = preload("res://src/brush.gd")
const Art = preload("res://src/community_art.gd")
const Layout = preload("res://src/community_layout.gd")
const Spoken = preload("res://src/spoken.gd")
const HELP := "Walk with the arrow keys or the pointer. Enter on the exit, or Escape anywhere, goes back to the Community Catalog. Enter on a door goes through it."

var room := {}
var titles := {}
var tile: Vector2i
var focus: Vector2i
var walk := 0
var reduce_motion := false
var low_effects := false
var sx := 20.0
var origin: Vector2
## The name painted by the last draw, for the contrast check.
var text_marks: Array = []

func _ready() -> void:
	focus_mode = Control.FOCUS_ALL
	custom_minimum_size = Vector2(540,400)
	clip_contents = true
	accessibility_live = AccessibilityServer.LIVE_POLITE

func _notification(what: int) -> void:
	Spoken.role(self,what,AccessibilityServer.ROLE_REGION)

## Show a room that has passed the layout check, with the walker at its start or at a door.
## titles names the rooms behind its doors that can be entered, by ID.
func enter(shown: Dictionary, at := Vector2i(-1,-1), behind := {}) -> void:
	room = shown
	titles = behind
	walk += 1
	tile = shown.start if at.x < 0 else at
	focus = tile
	queue_redraw()

func open(q: Vector2i) -> bool:
	return Layout.passable(room.get("rows",[]),q)

## Where the walker is going, in words: the exit, the open ways and what stands in the others.
func _tell() -> void:
	var says := "The exit. Enter leaves." if focus == room.exit else "The exit is %s." % Spoken.way(focus,room.exit)
	var mark := Layout.door(room,focus)
	if not mark.is_empty(): says = "A door to %s.%s %s" % [_behind(mark)," Enter goes through." if leads(mark) else "",says]
	var beside := PackedStringArray()
	for way: Vector2i in Spoken.KEYS:
		var piece: String = Layout.KIT.get(Layout.letter(room.rows,focus + way),"")
		mark = Layout.door(room,focus + way)
		if not mark.is_empty(): piece = "a door to " + _behind(mark)
		if not piece.is_empty(): beside.append("%s: %s." % [str(Spoken.KEYS[way]).capitalize(),piece])
	# Somebody else's words come last, so that nothing of the application's follows them.
	for words: String in Layout.read(room,focus): beside.append("A notice says: “%s”" % words)
	Spoken.tell(self," ".join(PackedStringArray([str(room.manifest.title) + ".",says,Spoken.ways(self,focus)]) + beside),
		"A community room. %s %s" % [Layout.furniture(room.rows),HELP])

func leads(mark: String) -> bool:
	return titles.has(room.doors.get(mark,""))

func _behind(mark: String) -> String:
	return Layout.where(room.doors[mark],titles.get(room.doors[mark],""))

## Through the door the walker stands on, if it leads anywhere.
func go() -> void:
	var mark := Layout.door(room,tile)
	if not mark.is_empty() and leads(mark): through.emit(room.doors[mark])

func _draw() -> void:
	text_marks.clear()
	if room.is_empty(): return
	_tell()
	var rows: Array = room.rows
	var across: int = room.wide + rows.size()
	# The whole room in view, with its name below it, and small rooms not blown up.
	sx = minf(34.0,minf((size.x - 24) / across,(size.y - 60) / (across * .5 + 1.5)))
	var left_edge: float = size.x / 2.0 - (room.wide - rows.size()) * sx / 2.0
	origin = Vector2(left_edge,(size.y - 34 - (across * .5 + 1.2) * sx) / 2.0 + 1.45 * sx).round()
	var brush := Brush.new(self)
	var art := Art.new(brush,origin,sx)
	art.dress(rows,Color.html(room.manifest.accent))
	art.shut = room.get("doors",{}).keys().filter(func(mark: String) -> bool: return not leads(mark))
	art.night(size,low_effects)
	# The name comes before the room, so that no letters, however tall, can be drawn over it.
	var font := get_theme_default_font()
	var words := str(room.manifest.title)
	var wide := minf(ceilf(font.get_string_size(words,HORIZONTAL_ALIGNMENT_LEFT,-1,15).x),size.x - 40)
	var plate := Rect2(Vector2((size.x - wide) / 2.0 - 10,size.y - 34).round(),Vector2(wide + 20,26))
	brush.draw_plate(plate,Color("#1b1f3a"),Color("#7b83b8"))
	brush.flush()
	PaintedText.paint(self,text_marks,plate.position + Vector2(10,18),words,15,Color("#f1ecff"),wide)
	var cells: Array[Vector2i] = []
	for y: int in rows.size():
		for x: int in room.wide: cells.append(Vector2i(x,y))
	for q: Vector2i in cells: art.skirt(q)
	for q: Vector2i in cells: art.cell(q)
	for q: Vector2i in cells: art.lamplight(q)
	art.marker(focus)
	# From the back to the front, the walker among the pieces.
	cells.sort_custom(func(a: Vector2i, b: Vector2i) -> bool: return a.x + a.y < b.x + b.y or (a.x + a.y == b.x + b.y and a.x < b.x))
	for q: Vector2i in cells:
		art.piece(q)
		if q == tile: art.walker(tile)
	brush.flush()

func _gui_input(event: InputEvent) -> void:
	if room.is_empty(): return
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		grab_focus()
		var p: Vector2 = event.position - origin
		var q := Vector2i(roundi((p.x / sx + p.y / (sx * .5)) / 2),roundi((p.y / (sx * .5) - p.x / sx) / 2))
		if open(q) and (q == tile or not path(q).is_empty()): move(q)
		accept_event()
	elif event is InputEventKey and event.pressed:
		var deltas := {KEY_UP:Vector2i.UP,KEY_DOWN:Vector2i.DOWN,KEY_LEFT:Vector2i.LEFT,KEY_RIGHT:Vector2i.RIGHT}
		if deltas.has(event.keycode):
			if open(focus + deltas[event.keycode]): move(focus + deltas[event.keycode])
			accept_event()
		elif event.echo:
			# A key still held from the button that opened this room leaves nothing.
			accept_event()
		elif event.keycode in [KEY_ENTER,KEY_KP_ENTER]:
			accept_event()
			if tile == room.exit: left.emit()
			else: go()

## Escape leaves wherever the keyboard is, also on a Move button, unless something else took it.
func _unhandled_key_input(event: InputEvent) -> void:
	if not is_visible_in_tree() or not event.pressed or event.echo or event.keycode != KEY_ESCAPE: return
	get_viewport().set_input_as_handled()
	left.emit()

func path(goal: Vector2i) -> Array[Vector2i]:
	return Layout.path(room.rows,tile,goal)

func move(goal: Vector2i) -> void:
	focus = goal
	queue_redraw()
	var steps := path(goal)
	walk += 1
	var route := walk
	# Stopping where the walker already is changes the ways too.
	if steps.is_empty(): walked.emit()
	for step: Vector2i in steps:
		if route != walk: return
		tile = step
		walked.emit()
		queue_redraw()
		if not reduce_motion: await get_tree().create_timer(.075).timeout
