extends SceneTree
## Platform 13 · Service Concourse, checked from its data and its walking rules alone: the three
## zones and their areas, the void and the shutter, the fourteen pieces, the palette, the routes
## to both signs and back, and what each sign says. No window, no profile, no network.

const Concourse = preload("res://src/concourse.gd")
const Atlas = preload("res://src/atlas.gd")
const AREAS := {"access_corridor":[48,2.8], "service_bend":[18,2.8], "platform_overlook":[96,3.6]}
const PALETTE := {"ceramic":"#B8B3A4", "concrete":"#777B78", "steel":"#586D65", "fluorescent":"#D2CBB1",
	"tactile":"#A79859", "shadow":"#202628"}
const PIECES := ["dw_floor_2m","dw_wall_concrete_2m","dw_wall_tile_2m","dw_ceiling_2m","dw_column_01",
	"dw_fluorescent_01","dw_directory_01","dw_sign_service_01","dw_shutter_01","dw_railing_2m",
	"dw_bench_01","dw_tactile_2m","dw_rail_segment_2m","dw_utility_box_01"]
const SIGN := "SERVICE ACCESS — PLATFORM 13 →"

var failed := false

func check(passed: bool, what: String) -> void:
	if passed: return
	failed = true
	printerr("CONCOURSE FAIL: ", what)

func _initialize() -> void:
	var atlas := Atlas.new()
	var hall := Concourse.new()
	var data: Dictionary = hall.data
	check(data.status == "proposed" and int(data.cell_m) == 1 and int(data.grid_m) == 2, "proposed, one metre cells on a two metre grid")
	check(data.palette == PALETTE, "the six palette colours")

	# Three zones with the stated areas and ceilings, which do not overlap.
	var cells := {}
	check(data.zones.size() == 3, "three zones")
	for zone: Dictionary in data.zones:
		var area := Concourse.box(zone.rect)
		check(AREAS.has(zone.id) and area.get_area() == AREAS[zone.id][0] and is_equal_approx(zone.ceiling_m, AREAS[zone.id][1]), "%s area and ceiling" % zone.id)
		check(mini(area.size.x, area.size.y) >= 3, "%s leaves more than 1.5 m clear" % zone.id)
		for y: int in range(area.position.y, area.end.y):
			for x: int in range(area.position.x, area.end.x):
				check(not cells.has(Vector2i(x, y)), "zones overlap at %s" % Vector2i(x, y))
				cells[Vector2i(x, y)] = zone.id
	var walkable := 0
	for y: int in range(-4, 24):
		for x: int in range(-4, 24):
			var q := Vector2i(x, y)
			if hall.open(q): walkable += 1
			check(hall.open(q) == cells.has(q), "walkable only inside a zone at %s" % q)
	check(walkable == 162, "162 square metres to walk on, found %d" % walkable)

	# The railway void runs along the whole overlook, behind a railing and a tactile strip, and
	# cannot be stood on or walked into. Nothing lies behind the closed shutter.
	var void_box := Concourse.box(data.void)
	var overlook := Concourse.box(data.zones[2].rect)
	check(void_box.position == Vector2i(overlook.position.x, overlook.end.y) and void_box.size.x == overlook.size.x, "the void lies along the overlook's edge")
	for y: int in range(void_box.position.y, void_box.end.y):
		for x: int in range(void_box.position.x, void_box.end.x):
			check(not hall.open(Vector2i(x, y)) and hall.path(Vector2i(x, y)).is_empty(), "the void is closed at %s" % Vector2i(x, y))
	var placed := {}
	var benches := 0
	for wall: Dictionary in data.walls: placed[wall.asset] = true
	for p: Dictionary in data.props:
		placed[p.asset] = true
		check(p.asset in Concourse.KIT, "%s is drawn" % p.asset)
		if p.asset == "dw_bench_01": benches += 1
		if p.asset == "dw_tactile_2m":
			check(Concourse.box(p.rect) == Rect2i(overlook.position.x, overlook.end.y - 1, overlook.size.x, 1), "the tactile strip is the overlook's last row")
		if p.asset == "dw_railing_2m":
			check(Concourse.spot(p.a) == Vector2(void_box.position) and Concourse.spot(p.b) == Vector2(void_box.end.x, void_box.position.y), "the railing closes the whole edge")
		if p.asset == "dw_shutter_01":
			var a := Concourse.spot(p.a)
			var b := Concourse.spot(p.b)
			check(a.x == overlook.position.x and b.x == a.x, "the shutter is in the overlook's far wall")
			for y: int in range(int(a.y), int(b.y)):
				check(not hall.open(Vector2i(int(a.x) - 1, y)), "nothing to stand on behind the shutter")
	for piece: String in PIECES: check(placed.has(piece), "%s is placed" % piece)
	check(benches == 2, "two benches")

	# The walker starts at the entry, reaches both signs and the far end, and comes back.
	var entry := Concourse.cell(data.entry)
	check(hall.tile == entry and hall.open(entry) and cells[entry] == "access_corridor", "starts in the access corridor")
	check(cells[hall.stand("directory")] == "access_corridor" and cells[hall.stand("sign")] == "service_bend", "the directory is in the corridor and the sign at the bend")
	for goal: Vector2i in [hall.stand("directory"), hall.stand("sign"), Vector2i(overlook.position.x, overlook.end.y - 1), hall.stand("return")]:
		var there: Array[Vector2i] = hall.path(goal)
		check(not there.is_empty() or goal == hall.tile, "a route to %s" % goal)
		hall.tile = goal
	hall.reset()
	check(hall.tile == entry and hall.focus == entry, "reopening starts at the entry again")

	# The directory lists the twelve districts and stops there; the sign names Platform 13.
	var listed: PackedStringArray = hall.read("directory", atlas)
	var rows := listed[1].split("\n")
	check(rows.size() == 12 and atlas.data.districts.size() == 12, "twelve rows")
	for i: int in rows.size():
		var d: Dictionary = atlas.data.districts[i]
		check(rows[i] == "%s  %s" % [d.n, d.name] and d.n == "%02d" % (i + 1), "row %d is district %s" % [i + 1, d.n])
	check(not "13" in "\n".join(listed), "the directory does not list a thirteenth")
	var sign: PackedStringArray = hall.read("sign", atlas)
	check(sign[1] == SIGN and data.interactions.sign.label == SIGN, "the maintenance sign's words")
	check(hall.read("return", atlas).is_empty() and hall.read("", atlas).is_empty(), "nothing else to read")
	for text: String in [Concourse.NOTE, "\n".join(listed), "\n".join(sign)]:
		for word: String in ["ticket issued", "case opened", "unlocked", "ending"]:
			check(not word in text.to_lower(), "no '%s' in what is shown" % word)
	hall.free()
	if not failed: print("CONCOURSE_SMOKE_OK")
	quit(1 if failed else 0)
