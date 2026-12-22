extends RefCounted
## The Passage Gate screen for the generated wings. Opening it and walking save nothing.

const Store = preload("res://src/wings.gd")
const Spoken = preload("res://src/spoken.gd")
const HEADING := "Generated wings · the open station past the gate"
const NOTE := "Each wing is a 7 by 7 deck drawn from the station's seed, the same deck the Electron edition draws for it. Walking saves nothing: only Save wing nook writes. The walkable map, bulk furnishing, buildings, the Crew Neighborhood and other seeds are still in the Electron edition."
const SAVE := "Save wing nook"
const RETURN := "Return to the Atrium"
var store: RefCounted
## Where the walker stands, in wings east and south of the passage hub. Never saved.
var at := Vector2i.ZERO

## A picture of one wing: its open tiles, its four gold gates and its nook.
class Deck extends Control:
	const CELL := 28.0
	const GOLD := "#ffc999"
	var wing := {}

	func _init(shown: Dictionary) -> void:
		wing = shown
		custom_minimum_size = Vector2(CELL * 7.0,CELL * 7.0)
		mouse_filter = Control.MOUSE_FILTER_IGNORE

	func _notification(what: int) -> void:
		Spoken.role(self,what,AccessibilityServer.ROLE_IMAGE)

	## The deck in words: which tiles of each row are open, counted from the west.
	func _tell() -> void:
		var lines := PackedStringArray()
		for row: String in wing.get("rows",PackedStringArray()):
			var runs := PackedStringArray()
			var x := 0
			while x < row.length():
				var from := x
				while x < row.length() and row[x] == "1": x += 1
				if x - from == 1: runs.append(str(x))
				elif x > from: runs.append("%d to %d" % [from + 1,x])
				x += 1
			lines.append(", ".join(runs) if not runs.is_empty() else "none")
		Spoken.tell(self,"Picture: the deck from above","Open tiles in each row from north to south, counted from the west: %s." % "; ".join(lines))

	func _draw() -> void:
		_tell()
		var rows: PackedStringArray = wing.get("rows",PackedStringArray())
		var theme: Dictionary = wing.get("theme",{})
		draw_rect(Rect2(0.0,0.0,CELL * 7.0,CELL * 7.0),Color(str(theme.get("wall","#3a3a42"))))
		for y in range(rows.size()):
			var row: String = rows[y]
			for x in range(row.length()):
				if row[x] != "1": continue
				var tint := Color(str(theme.get("a" if (x + y) % 2 == 0 else "b","#8e8e94")))
				if (x == 3 and (y == 0 or y == 6)) or (y == 3 and (x == 0 or x == 6)): tint = Color(GOLD)
				draw_rect(Rect2(x * CELL + 1.0,y * CELL + 1.0,CELL - 2.0,CELL - 2.0),tint)
		if wing.get("hub",false): return
		var nook := Vector2(3.5 * CELL,2.5 * CELL)
		draw_arc(nook,9.0,0.0,TAU,24,Color(GOLD),2.0)
		if wing.get("item","empty") != "empty":
			draw_circle(nook,5.0,Color(str(theme.get("lamp","#d6e0ff"))))

func _init(profile: RefCounted) -> void:
	store = Store.new(profile)

## "Passage hub", or how many wings east or west and south or north of it.
static func place(where: Vector2i) -> String:
	if where == Vector2i.ZERO: return "Passage hub"
	var parts := PackedStringArray()
	if where.x != 0: parts.append("%d %s" % [absi(where.x),"east" if where.x > 0 else "west"])
	if where.y != 0: parts.append("%d %s" % [absi(where.y),"south" if where.y > 0 else "north"])
	return "Wing " + ", ".join(parts)

## `refocus` is set after a button on this screen was used, so the keyboard stays on it;
## `prefer` names the button to stay on, so one key keeps walking the same way.
func open(ui: Control, refocus: bool = false, prefer: String = "") -> void:
	ui._clear_details()
	ui.features.add_child(ui._label(HEADING,18))
	var wing: Dictionary = store.view(at.x,at.y)
	if not wing.get("ok",false):
		ui.features.add_child(ui._label(str(wing.get("error","The wings are unavailable."))))
		_back(ui,refocus,prefer)
		return
	ui.features.add_child(ui._label(NOTE))
	if wing.hood:
		ui.features.add_child(ui._label("%s · Crew Neighborhood" % place(at)))
		ui.features.add_child(ui._label("The Crew Neighborhood is hand-built in the Electron edition and keeps no nook. It is not drawn here."))
	else:
		ui.features.add_child(ui._label("%s · %s · %d of 49 tiles open, with a gate on each side" % [place(at),wing.name,int(wing.open)]))
		ui.features.add_child(Deck.new(wing))
		if wing.hub:
			ui.features.add_child(ui._label("The passage hub keeps no nook."))
		else:
			_nook(ui,wing)
	for way: String in wing.walks:
		var caption := "Walk " + way
		ui._btn(caption,_walk.bind(ui,Store.STEPS[way],caption))
	if at != Vector2i.ZERO:
		ui._btn(RETURN,_walk.bind(ui,-at,"Walk east"))
	ui.features.add_child(ui._label("Furnished nooks · %d in this seed, %d of %d in this world" % [int(wing.furnished),int(wing.total),Store.LIMIT]))
	_back(ui,refocus,prefer)

func _nook(ui: Control, wing: Dictionary) -> void:
	ui.features.add_child(ui._label("Nook · %s" % Store.ITEMS[wing.item]))
	var choices := OptionButton.new()
	choices.accessibility_name = "Furnishing for this wing's nook"
	choices.tooltip_text = "Furnishing for this wing's nook"
	var items: Array = Store.ITEMS.keys()
	for item: String in items:
		choices.add_item(str(Store.ITEMS[item]))
		if item == wing.item: choices.select(choices.item_count - 1)
	ui.features.add_child(choices)
	ui._btn(SAVE,func() -> void:
		var chosen: String = items[choices.selected]
		var result: Dictionary = store.furnish(at.x,at.y,chosen)
		if not result.get("ok",false):
			ui.status.text = str(result.get("error","Could not save the wing nook."))
		elif not result.get("changed",false):
			ui.status.text = "This nook already holds %s. Nothing was saved." % Store.ITEMS[chosen]
		else:
			ui.status.text = "Nook saved: %s." % Store.ITEMS[chosen]
		open(ui,true,SAVE))

func _walk(ui: Control, step: Vector2i, caption: String) -> void:
	var next := at + step
	if Store.exists(next.x,next.y): at = next
	ui.status.text = "Now in %s. Walking saves nothing." % place(at)
	open(ui,true,caption)

func _back(ui: Control, refocus: bool, prefer: String) -> void:
	ui._btn("Back to district",ui._select.bind(ui.selected))
	if not refocus: return
	var first: Button = null
	for control: Node in ui.features.get_children():
		var button := control as Button
		if button == null or button is OptionButton: continue
		if button.text == prefer:
			button.grab_focus()
			return
		if first == null: first = button
	if first != null: first.grab_focus()
