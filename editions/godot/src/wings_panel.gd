extends RefCounted
## The Passage Gate screen for the generated wings. Opening it and walking save nothing.
## One building can be put up in a wing: a way in to a real page, never work of its own.

const Store = preload("res://src/wings.gd")
const Buildings = preload("res://src/wing_buildings.gd")
const ServerRoom = preload("res://src/server_room.gd")
const Spoken = preload("res://src/spoken.gd")
const HEADING := "Generated wings · the open station past the gate"
const NOTE := "Each wing is a 7 by 7 deck drawn from the station's seed, the same deck the Electron edition draws for it. Walking saves nothing: only furnishing, building and demolishing write. The walkable map and other seeds are still in the Electron edition."
const SAVE := "Save wing nook"
const RETURN := "Return to the Atrium"
const MANY := "Many nooks at once · puts the furnishing chosen above in every nook of the block; Empty empties them. A bulk change happens whole or not at all, and the newest one can be undone, even after a restart."
const FILL := "Furnish the block"
const CLEAR := "Clear every nook in this seed"
const UNDO := "Undo last bulk change"
const HOMES := "The Crew Neighborhood is where the crew live when they have no work. It is a simulation: nobody's task waits for them to walk home."
const PLOT := "Construction · one building in each wing. Each one opens a real page, building costs nothing, and only what you build is saved."
const BUILD := "Build here"
const DEMOLISH := "Demolish the building"
var store: RefCounted
var buildings: RefCounted
var server := ServerRoom.new()
## Where the walker stands, in wings east and south of the passage hub. Never saved.
var at := Vector2i.ZERO
## The list of furnishings on the page, which one nook and a whole block share.
var _furnishing: OptionButton

## A picture of one wing: its open tiles, its four gold gates and its nook.
class Deck extends Control:
	const CELL := 28.0
	const GOLD := "#ffc999"
	## Where a building stands: two tiles by two, south-east of the crossing, as in the Electron edition.
	const PLOT_AT := Rect2(4.0,4.0,2.0,2.0)
	var wing := {}
	var building := ""

	func _init(shown: Dictionary, stands: String) -> void:
		wing = shown
		building = stands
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
		Spoken.tell(self,"Picture: the deck from above","Open tiles in each row from north to south, counted from the west: %s.%s" % ["; ".join(lines),"" if building.is_empty() else " South-east of the crossing stands the %s." % building])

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
		if not building.is_empty():
			var walls := Rect2(PLOT_AT.position * CELL,PLOT_AT.size * CELL).grow(-3.0)
			draw_rect(walls,Color(str(theme.get("wall","#3a3a42"))).lightened(0.25))
			draw_rect(walls,Color(GOLD),false,2.0)
			for pane in 4: draw_rect(Rect2(walls.position + Vector2(8.0 + 22.0 * (pane % 2),8.0 + 22.0 * floorf(pane / 2.0)),Vector2(12.0,12.0)),Color(str(theme.get("lamp","#d6e0ff"))))
		var nook := Vector2(3.5 * CELL,2.5 * CELL)
		draw_arc(nook,9.0,0.0,TAU,24,Color(GOLD),2.0)
		if wing.get("item","empty") != "empty":
			draw_circle(nook,5.0,Color(str(theme.get("lamp","#d6e0ff"))))

## A picture of the part of the Crew Neighborhood in this wing: streets, porches and grass, and the
## houses, trees and buildings that stand on them.
class Hood extends Control:
	const CELL := 28.0
	const GROUND := {"=":"#5b6078", ".":"#a3a07e", ",":"#587b70", "p":"#ad849a"}
	const STANDS := {"h":"#ffe0a8", "T":"#344f58", "l":"#fff1b8", "C":"#ffd49d", "t":"#8a5a5a", "b":"#6e746f", "F":"#7cf3ff", "g":"#baf4d1", "e":"#3f6b57", "f":"#ff9df2", "L":"#d8b4ff", "W":"#b5a1e0", "P":"#9a8ac0"}
	var part := {}
	var words := ""

	func _init(shown: Dictionary, told: String) -> void:
		part = shown
		words = told
		custom_minimum_size = Vector2(CELL * 7.0,CELL * 7.0)
		mouse_filter = Control.MOUSE_FILTER_IGNORE

	func _notification(what: int) -> void:
		Spoken.role(self,what,AccessibilityServer.ROLE_IMAGE)

	func _draw() -> void:
		Spoken.tell(self,"Picture: this part of the neighborhood from above",words)
		draw_rect(Rect2(0.0,0.0,CELL * 7.0,CELL * 7.0),Color(str(part.theme.wall)))
		for y in part.rows.size():
			for x in part.rows[y].length():
				var kind: String = part.rows[y][x]
				var tile := Rect2(x * CELL + 1.0,y * CELL + 1.0,CELL - 2.0,CELL - 2.0)
				draw_rect(tile,Color(str(GROUND.get(kind,GROUND[","]))))
				if STANDS.has(kind): draw_rect(tile.grow(-4.0),Color(str(STANDS[kind])))

func _init(profile: RefCounted) -> void:
	store = Store.new(profile)
	buildings = Buildings.new(profile)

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
		_hood(ui)
	else:
		ui.features.add_child(ui._label("%s · %s · %d of 49 tiles open, with a gate on each side" % [place(at),wing.name,int(wing.open)]))
		var plot: Dictionary = buildings.view(at.x,at.y)
		ui.features.add_child(Deck.new(wing,str(Buildings.KINDS[plot.kind].label) if plot.ok and not wing.hub and not plot.kind.is_empty() else ""))
		if wing.hub:
			ui.features.add_child(ui._label("The passage hub keeps no nook."))
		else:
			_nook(ui,wing)
			_plot(ui,plot)
	for way: String in wing.walks:
		var caption := "Walk " + way
		ui._btn(caption,_walk.bind(ui,Store.STEPS[way],caption))
	if at != Vector2i.ZERO:
		ui._btn(RETURN,_walk.bind(ui,-at,"Walk east"))
	ui.features.add_child(ui._label("Furnished nooks · %d in this seed, %d of %d in this world" % [int(wing.furnished),int(wing.total),Store.LIMIT]))
	if not wing.hub and not wing.hood: _many(ui,int(wing.furnished))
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
	_furnishing = choices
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

## Who lives in this part, and what else is in it. The homes go to the crew in the order they joined.
func _hood(ui: Control) -> void:
	var part: Dictionary = Store.hood(at.x,at.y)
	var life: Dictionary = ui.colony_panel.crew_life.store.view()
	var crew: Array = life.get("crew",[])
	var lines := PackedStringArray()
	for home: int in part.homes:
		var who := PackedStringArray()
		for index in range(home,crew.size(),int(part.all)): who.append(str(crew[index].name))
		lines.append("Home %d: %s." % [home + 1,", ".join(who) if not who.is_empty() else "nobody yet" if life.ok else "not told, because the saved crew life cannot be read"])
	if not part.places.is_empty(): lines.append("Also here: %s." % ", ".join(PackedStringArray(part.places)))
	ui.features.add_child(Hood.new(part," ".join(lines)))
	ui.features.add_child(ui._label(HOMES))
	for line: String in lines: ui.features.add_child(ui._label(line))

func _many(ui: Control, furnished: int) -> void:
	ui.features.add_child(ui._label(MANY))
	var reach := OptionButton.new()
	reach.accessibility_name = "Block of wings to furnish"
	reach.tooltip_text = "Block of wings to furnish"
	reach.add_item("3 × 3 wings")
	reach.add_item("5 × 5 wings")
	ui.features.add_child(reach)
	ui._btn(FILL,func() -> void:
		var item: String = Store.ITEMS.keys()[_furnishing.selected]
		_told(ui,FILL,store.furnish_many(Store.around(at.x,at.y,reach.selected + 1),item),func(result: Dictionary) -> String:
			if result.changed.is_empty(): return "Every nook in this block is already empty." if item == "empty" else "Every nook in this block already holds %s." % Store.ITEMS[item]
			return "Emptied %s in this block." % _nooks(result.changed.size()) if item == "empty" else "Furnished %s with %s." % [_nooks(result.changed.size()),Store.ITEMS[item]]))
	if furnished > 0: ui._btn(CLEAR,_clear.bind(ui))
	if store.undoable() > 0: ui._btn(UNDO,_undo.bind(ui))

func _clear(ui: Control) -> void:
	_told(ui,CLEAR,store.clear(),func(result: Dictionary) -> String: return "Cleared %s in this seed." % _nooks(result.changed.size()))

func _undo(ui: Control) -> void:
	_told(ui,UNDO,store.undo(),func(result: Dictionary) -> String:
		var skipped: int = result.skipped
		var said := "Nothing was put back." if result.changed.is_empty() else "Undid the last bulk change: %s put back." % _nooks(result.changed.size())
		return said + ("" if skipped == 0 else " %d edited since %s left alone." % [skipped,"was" if skipped == 1 else "were"]))

static func _nooks(count: int) -> String:
	return "%d nook%s" % [count,"" if count == 1 else "s"]

## Say what a bulk change did and stay with its button, or with Furnish the block where it is gone.
func _told(ui: Control, caption: String, result: Dictionary, words: Callable) -> void:
	ui.status.text = words.call(result) if result.ok else str(result.error)
	var furnished: Dictionary = store.view(at.x,at.y)
	var stays: bool = caption == FILL or (caption == CLEAR and int(furnished.get("furnished",0)) > 0) or (caption == UNDO and store.undoable() > 0)
	open(ui,true,caption if stays else FILL)

func _plot(ui: Control, plot: Dictionary) -> void:
	ui.features.add_child(ui._label(PLOT))
	if not plot.ok:
		ui.features.add_child(ui._label(str(plot.error)))
		return
	if not plot.kind.is_empty():
		var here: Dictionary = Buildings.KINDS[plot.kind]
		var enter := "Open " + str(here.label)
		var says := counted(ui,plot.kind)
		ui.features.add_child(ui._label("This wing has a %s%s. %s" % [here.label,"" if says.is_empty() else " · " + says,here.about]))
		ui._btn(enter,_enter.bind(ui,plot.kind,open.bind(ui,true,enter)))
		ui._btn(DEMOLISH,func() -> void:
			var result: Dictionary = buildings.demolish(at.x,at.y)
			ui.status.text = "Demolished. The wing is back to how the seed made it." if result.ok else str(result.error)
			open(ui,true,BUILD if result.ok else DEMOLISH))
		return
	var choices := OptionButton.new()
	choices.accessibility_name = "Building to put up"
	choices.tooltip_text = "Building to put up"
	var kinds: Array = Buildings.KINDS.keys()
	for kind: String in kinds: choices.add_item(str(Buildings.KINDS[kind].label))
	ui.features.add_child(choices)
	var about: Label = ui._label(str(Buildings.KINDS[kinds[0]].about))
	ui.features.add_child(about)
	choices.item_selected.connect(func(index: int) -> void: about.text = str(Buildings.KINDS[kinds[index]].about))
	ui._btn(BUILD,func() -> void:
		var kind: String = kinds[choices.selected]
		var label: String = Buildings.KINDS[kind].label
		var result: Dictionary = buildings.build(at.x,at.y,kind)
		ui.status.text = "Built a %s." % label if result.ok else str(result.error)
		open(ui,true,"Open " + label if result.ok else BUILD))
	ui.features.add_child(ui._label("Still in the Electron edition, because this one lacks what they open: %s." % ", ".join(PackedStringArray(Buildings.ELSEWHERE))))

## What a building shows on its sign: counts from the saved records, never invented. Nothing where
## there is no count, or where this build cannot read the record.
func counted(ui: Control, kind: String) -> String:
	match kind:
		"hr_department":
			var hired: int = ui.multiverse.roster.staff().filter(func(row: Dictionary) -> bool: return not str(row.get("lead","")).is_empty()).size()
			return "%d sub-agent%s on staff" % [hired,"" if hired == 1 else "s"]
		"command_office", "approval_desk":
			if ui.workbench.unreadable: return ""
			var states: Array = ui.workbench.tasks().map(func(task: Dictionary) -> String: return task.state)
			if kind == "approval_desk": return "%d waiting" % states.count("queued")
			return "%d task%s · %d running" % [states.size(),"" if states.size() == 1 else "s",states.count("running")]
	return ""

## Open the page a building stands for. The wing stays where the walker left it.
func _enter(ui: Control, kind: String, back: Callable) -> void:
	match kind:
		"command_office", "approval_desk": ui._open_shared_tool(ui._task_board)
		"hr_department": ui._open_shared_tool(ui._hr_department)
		"server_room": server.open(ui,back)
		"workflow_hall": ui.guide_check_panel.flow.enter(ui,back,ServerRoom.BACK)
		"commons": ui.colony_panel.open(ui,true)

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
