extends SceneTree
## Draws community rooms on a real X11 display and measures them: the example a person can fill in,
## two rooms at the limits of the format and twelve made by dice. tests/community_room_x11_smoke.py
## starts this and judges nothing itself: a failure is named here.

const Room = preload("res://src/community_room.gd")
const Art = preload("res://src/community_art.gd")
const Layout = preload("res://src/community_layout.gd")
const Bundle = preload("res://src/world_bundle.gd")
const SIZES := [Vector2(540,400),Vector2(745,612),Vector2(1200,760)]
const COLOURS := ["#000000","#ffffff","#ff0000","#00ff00","#0000ff","#ffff00","#79aab1"]

var seen := 0
var left := 0

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() != 2 or args[0] != "--community-room-stage" or DisplayServer.get_name() != "X11":
		printerr("Community room stage needs an output folder and an X11 display.")
		quit(2)
		return
	root.size = Vector2i(1240,800)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_DISABLED
	var example: Dictionary = JSON.parse_string(Bundle.EXAMPLE)
	var problem := ""
	for extent: Vector2 in SIZES:
		if problem.is_empty(): problem = await _measure(_room(example.layout.rows,"#79aab1",example.manifest.title),extent,args[1])
	if problem.is_empty(): problem = await _kit()
	if problem.is_empty(): problem = await _colours()
	if problem.is_empty(): problem = await _loud_name()
	# The smallest and the largest map, and one with thick walls, with the longest name a manifest may have.
	for rows: Array in [["###","SE.","###"],_large(),["#########","#S.....##","#......##","#...L..##","#####E###","#####.###","#####.###"]]:
		if problem.is_empty(): problem = await _measure(_room(rows,"#cc88ee","W".repeat(80)),SIZES[0],"")
	for die in 12:
		if problem.is_empty(): problem = await _measure(_room(_diced(die),COLOURS[die % COLOURS.size()],"Dice %d" % die),SIZES[die % 2],"")
	if problem.is_empty(): print("COMMUNITY_ROOM_STAGE_OK:%d places" % seen)
	else: printerr("Community room stage failed: ",problem)
	quit(0 if problem.is_empty() else 1)

func _room(rows: Array, accent: String, title: String) -> Dictionary:
	var manifest := {"id":"community-test","version":1,"title":title,"accent":accent}
	var layout := {"schema":2,"id":"community-test","version":1,"rows":rows}
	var map := "".join(PackedStringArray(rows))
	for mark: String in Layout.DOORS + Layout.NOTICES:
		if map.contains(mark): layout.merge({"schema":3,"doors":{},"notices":{}},layout.schema == 2)
		if map.contains(mark): layout["doors" if Layout.DOORS.contains(mark) else "notices"][mark] = "community-behind-" + mark if Layout.DOORS.contains(mark) else "Words."
	return Layout.parse_layout(JSON.stringify(layout),manifest)

func _large() -> Array:
	var rows := []
	for y in 10: rows.append("".join(range(12).map(func(x: int) -> String: return "S" if x + y == 0 else ("E" if x == 11 and y == 9 else ("KLPTCBRW"[(x + y * 3) % 8] if x % 3 == 1 and y % 2 == 1 else "."))))) 
	return rows

# A room no one designed: the format is the only thing it keeps to.
func _diced(die: int) -> Array:
	var dice := RandomNumberGenerator.new()
	dice.seed = 4100 + die
	while true:
		var rows := []
		var wide := dice.randi_range(3,12)
		for y in dice.randi_range(3,10):
			var row := ""
			for x in wide: row += ".....###TBLPKCWR"[dice.randi_range(0,15)]
			rows.append(row)
		for mark: String in ["1","2","a","b","S","E"]:
			var y := dice.randi_range(0,rows.size() - 1)
			var x := dice.randi_range(0,wide - 1)
			rows[y] = rows[y].substr(0,x) + mark + rows[y].substr(x + 1)
		if not _room(rows,"#808080","x").is_empty(): return rows
	return []

func _measure(room: Dictionary, extent: Vector2, out: String) -> String:
	if room.is_empty(): return "a room of this check is refused by the format"
	var view: Control = Room.new()
	view.reduce_motion = true
	left = 0
	view.left.connect(func() -> void: left += 1)
	root.add_child(view)
	view.size = extent
	view.enter(room)
	var where := "in %s at %d by %d" % ["/".join(PackedStringArray(room.rows)),extent.x,extent.y]
	var full := await _picture(view)
	if not out.is_empty(): full.save_png(out.path_join("room %d.png" % extent.x))
	await create_timer(.3).timeout
	if (await _picture(view)).get_data() != full.get_data(): return "the room does not hold still " + where
	var calls := RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME)
	if calls < 1 or calls > 40: return "one frame takes %d drawing calls %s" % [calls,where]
	# Its name, whole, on a plate inside the view, and the whole room above it.
	if view.text_marks.size() != 1 or view.text_marks[0].text != room.manifest.title: return "the name is not painted once " + where
	var name: Rect2 = view.text_marks[0].rect
	if not Rect2(Vector2.ZERO,extent).encloses(name): return "the name leaves the view " + where
	var art := Art.new(null,view.origin,view.sx)
	art.dress(room.rows,Color.html(room.manifest.accent))
	for y: int in room.rows.size():
		for x: int in room.wide:
			for corner: Vector2 in [art.p(x * 2 - 1,y * 2 - 1,Art.TALL),art.p(x * 2 + 1,y * 2 - 1),art.p(x * 2 - 1,y * 2 + 1),art.p(x * 2 + 1,y * 2 + 1,-.5)]:
				if not Rect2(Vector2.ZERO,Vector2(extent.x,name.position.y - 4)).has_point(corner): return "tile %d, %d leaves the view or lies under the name %s" % [x,y,where]
	# Tall walls stand at the back, and nothing rises in front of a low one.
	for y: int in room.rows.size():
		for x: int in room.wide:
			if art.height(Vector2i(x,y)) == Art.TALL and x > 0 and y > 0 and art.height(Vector2i(x - 1,y - 1)) != Art.TALL: return "the wall at %d, %d stands taller than the one behind it %s" % [x,y,where]
	if room.manifest.title == "Rain Glass Pavilion" and art.height(Vector2i(3,0)) != Art.TALL: return "the back wall is low " + where
	# Every place to stand: a click leads there when a way does, and whoever stands there can be seen.
	for y: int in room.rows.size():
		for x: int in room.wide:
			var q := Vector2i(x,y)
			var leads: bool = view.open(q) and (q == room.start or not Layout.path(room.rows,room.start,q).is_empty())
			view.enter(room)
			_click(view,art.p(x * 2,y * 2))
			if view.tile != (q if leads else room.start) or view.focus != view.tile: return "a click on tile %s leads to %s %s" % [q,view.tile,where]
			if not leads: continue
			seen += 1
			var there := await _picture(view)
			view.tile = Vector2i(-9,-9)
			var gone := await _picture(view)
			var u: float = view.sx / 25.0
			var body := Rect2i(Rect2(art.p(x * 2,y * 2) - Vector2(6.5,27) * u,Vector2(13,28) * u))
			var changed := 0
			for py in range(body.position.y,body.end.y):
				for px in range(body.position.x,body.end.x): changed += int(there.get_pixel(px,py) != gone.get_pixel(px,py))
			if changed < 200 * u * u: return "whoever stands on %s is hidden: %d pixels of %d %s" % [q,changed,body.get_area(),where]
	# Keys: no way through a wall, out by the exit and by Escape, and not by Enter anywhere else.
	view.enter(room)
	_key(view,KEY_ENTER)
	if left != 0: return "Enter leaves from the start " + where
	for step: Vector2i in Layout.path(room.rows,room.start,room.exit):
		_key(view,{Vector2i.UP:KEY_UP,Vector2i.DOWN:KEY_DOWN,Vector2i.LEFT:KEY_LEFT,Vector2i.RIGHT:KEY_RIGHT}[step - view.tile])
		if view.tile != step: return "a key does not lead to %s %s" % [step,where]
	_key(view,KEY_ENTER)
	if left != 1: return "Enter on the exit does not leave " + where
	# A door leads on when there is a room behind it, and only there.
	var gone_to := []
	view.through.connect(func(id: String) -> void: gone_to.append(id))
	for mark: String in room.doors:
		for titles: Dictionary in [{},{room.doors[mark]:"Behind"}]:
			view.enter(room,room.marks[mark],titles)
			_key(view,KEY_ENTER)
			if gone_to != ([] if titles.is_empty() else [room.doors[mark]]): return "Enter on door %s with %s leads to %s %s" % [mark,titles,gone_to,where]
		gone_to.clear()
	view.enter(room,Vector2i(-1,-1),{"community-behind-1":"Behind"})
	_key(view,KEY_ENTER)
	if not gone_to.is_empty() or left != 1: return "Enter on the start leads on " + where
	var escape := InputEventKey.new()
	escape.keycode = KEY_ESCAPE
	escape.pressed = true
	root.push_input(escape)
	if left != 2: return "Escape does not leave " + where
	view.free()
	return ""

# Each letter puts something of its own where the map has it, and changes nothing far from there.
func _kit() -> String:
	var view: Control = Room.new()
	root.add_child(view)
	view.size = SIZES[1]
	var plain := ["#######","#S....#","#.....#","#.....#","#.....#","#....E#","#######"]
	view.enter(_room(plain,"#79aab1","Kit"))
	var bare := await _picture(view)
	var art := Art.new(null,view.origin,view.sx)
	var shapes := {}
	for letter: String in Layout.KIT.keys() + ["a","1","1 open"]:
		var rows := plain.duplicate()
		rows[3] = "#.." + letter[0] + "..#"
		view.enter(_room(rows,"#79aab1","Kit"),Vector2i(-1,-1),{"community-behind-1":"Behind"} if letter == "1 open" else {})
		var with := await _picture(view)
		var changed := 0
		# A lamp lights the eight tiles round it as well.
		var reach := 3.05 if letter == "L" else 1.05
		var near := Rect2(art.p(6,6) - Vector2(reach,maxf(reach * .5,1.15)) * view.sx,Vector2(reach * 2,maxf(reach * .5,1.15) + reach * .5) * view.sx)
		for y in range(0,int(SIZES[1].y),2):
			for x in range(0,int(SIZES[1].x),2):
				if with.get_pixel(x,y) == bare.get_pixel(x,y): continue
				changed += 1
				if not near.has_point(Vector2(x,y)): return "a '%s' changes the picture at %d, %d, away from its tile" % [letter,x,y]
		if letter == "L" and with.get_pixelv(Vector2i(art.p(8,6))) == bare.get_pixelv(Vector2i(art.p(8,6))): return "a lamp gives no light"
		if changed < 60: return "a '%s' can hardly be seen: %d places" % [letter,changed]
		var print_of := with.get_region(Rect2i(near)).get_data()
		for other: String in shapes:
			if shapes[other] == print_of: return "'%s' looks like '%s'" % [letter,other]
		shapes[letter] = print_of
	# The door in the wall: behind its tile, or in the opening when the tile is a gap in the wall. Its
	# leaf is dark when it is shut and coloured when it is open, on the side it is approached from.
	for place: Array in [[Vector2i(4,0),Vector2(0,-1)],[Vector2i(0,4),Vector2(-1,0)],[Vector2i(3,1),Vector2(0,-1)],[Vector2i(1,3),Vector2(-1,0)],[Vector2i(3,0),Vector2(0,-1)],[Vector2i(0,3),Vector2(-1,0)]]:
		var rows := plain.duplicate()
		rows[place[0].y] = rows[place[0].y].substr(0,place[0].x) + "1" + rows[place[0].y].substr(place[0].x + 1)
		# The first two are the second of two doors side by side.
		if place[0] == Vector2i(4,0): rows[0] = "###21##"
		if place[0] == Vector2i(0,4): rows[3] = "2" + rows[3].substr(1)
		var room := _room(rows,"#79aab1","Kit")
		var middle: Vector2 = Vector2(place[0]) * 2 + place[1]
		var leaf: Array[Color] = []
		for titles: Dictionary in [{},{"community-behind-1":"Behind"}]:
			view.enter(room,Vector2i(-1,-1),titles)
			leaf.append((await _picture(view)).get_pixelv(Vector2i(art.p(middle.x,middle.y,.95))))
		if leaf[0].s > .5 or leaf[1].s < .6 or leaf[1].v < leaf[0].v + .1: return "the door at %s is %s when shut and %s when open" % [place[0],leaf[0],leaf[1]]
	view.free()
	return ""

# Whatever colour a manifest asks for, floor and wall can be told apart and nothing glares.
func _colours() -> String:
	for accent: String in COLOURS:
		var art := Art.new(null,Vector2.ZERO,20)
		art.dress(["S#E"],Color.html(accent))
		var ground := art.ground_color.get_luminance()
		var wall := art.wall_color.get_luminance()
		if ground < .08 or wall > .75 or wall - ground < .02: return "with %s the floor is %.2f and the wall %.2f" % [accent,ground,wall]
		# The exit among as many lamps as fit: its rim against the floor and its arrows against its fill.
		var view: Control = Room.new()
		root.add_child(view)
		view.size = SIZES[1]
		view.enter(_room(["LLLLLLL","LS....L","LLLLL.L","LELLL.L","L.....L","LLLLLLL"],accent,"Lamps"))
		var image := await _picture(view)
		art = Art.new(null,view.origin,view.sx)
		var light: Array[float] = []
		for at: Vector2 in [art.p(2,8),art.p(1.18,6.5),art.p(1.5,6.5),art.p(2,6)]: light.append(_light(image.get_pixelv(Vector2i(at))) + .05)
		if light[1] / light[0] < 1.6 or light[3] / light[2] < 2.0: return "with %s the exit is lost in the light of the lamps: %s" % [accent,light]
		view.free()
	return ""

# A name of letters piled on each other may look odd, and it changes nothing in the room above it.
func _loud_name() -> String:
	var view: Control = Room.new()
	root.add_child(view)
	view.size = SIZES[0]
	var rows: Array = JSON.parse_string(Bundle.EXAMPLE).layout.rows
	var pictures: Array[Image] = []
	for title: String in ["Z","Z" + String.chr(0x301).repeat(39)]:
		view.enter(_room(rows,"#79aab1",title))
		pictures.append(await _picture(view))
	var changed := 0
	for y in int(view.size.y - 40):
		for x in int(view.size.x):
			var p: Vector2 = (Vector2(x,y) - view.origin) / Vector2(view.sx,view.sx * .5)
			var on := Vector2(p.x + p.y,p.y - p.x) / 2.0
			var same := pictures[0].get_pixel(x,y) == pictures[1].get_pixel(x,y)
			changed += int(not same)
			if not same and Rect2(-.5,-.5,rows[0].length(),rows.size()).has_point(on): return "the name is drawn over the room at %d, %d" % [x,y]
	view.free()
	return "" if changed > 0 else "the piled letters do not reach above their plate, so this shows nothing"

func _light(color: Color) -> float:
	var c := color.srgb_to_linear()
	return .2126 * c.r + .7152 * c.g + .0722 * c.b

func _click(view: Control, at: Vector2) -> void:
	var click := InputEventMouseButton.new()
	click.button_index = MOUSE_BUTTON_LEFT
	click.pressed = true
	click.position = at
	view._gui_input(click)

func _key(view: Control, code: Key) -> void:
	var press := InputEventKey.new()
	press.keycode = code
	press.pressed = true
	view._gui_input(press)

func _picture(view: Control) -> Image:
	view.queue_redraw()
	await process_frame
	await RenderingServer.frame_post_draw
	return root.get_texture().get_image()
