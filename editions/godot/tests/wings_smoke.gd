extends SceneTree
## Passage Gate wings, checked on their own store. The decks expected here come from a
## fixture that the Electron edition's own generator is also held to (test/expedition.test.mjs),
## so the two editions draw the same wing for the same seed and place.
## No model, no network, no shell and no user file.

const Profile := preload("res://src/profile.gd")
const Wings := preload("res://src/wings.gd")
const FIXTURE := "res://tests/fixtures/wings-parity.json"

var failed := false
var ended := false

func check(passed: bool, what: String) -> void:
	if not passed:
		printerr("WINGS FAIL: ", what)
		failed = true

## The saved nooks by seed, once the saved section is the form this build writes.
func kept(profile: RefCounted) -> Variant:
	var section: Dictionary = profile.state.wing_nooks
	if section.size() != 2 or int(section.get("version",0)) != 1: return null
	return section.get("seeds")

func _initialize() -> void:
	var path := "user://wings-test-%s.json" % OS.get_process_id()
	var saved := ProjectSettings.globalize_path(path)

	# The same decks as the Electron edition, tile for tile, with the same districts.
	var fixture: Variant = JSON.parse_string(FileAccess.get_file_as_string(FIXTURE))
	check(fixture is Dictionary and fixture.get("world") == Wings.WORLD and fixture.get("wings") is Array and fixture.wings.size() >= 40, "fixture read")
	var districts := {}
	var decks := {}
	if fixture is Dictionary and fixture.get("wings") is Array:
		for wing: Dictionary in fixture.wings:
			var drawn: Dictionary = Wings.chunk(int(wing.cx),int(wing.cy),str(wing.seed))
			var rows: Array = Array(drawn.get("rows",PackedStringArray()))
			check(rows == wing.rows and drawn.get("district","") == wing.district, "wing %s %d,%d: %s %s" % [wing.seed,int(wing.cx),int(wing.cy),rows,drawn.get("district","")])
			districts[drawn.get("district","")] = true
			decks["".join(PackedStringArray(rows))] = true
	check(districts.size() >= 8 and districts.has("hidden") and decks.size() >= 40, "the fixture covers many districts and decks: %d %d" % [districts.size(),decks.size()])

	# Every wing keeps its crossing, its four gates and its nook open, and counts its open tiles.
	for at: Vector2i in [Vector2i(0,0),Vector2i(1,0),Vector2i(-3,7),Vector2i(4096,4096),Vector2i(4096,-4096)]:
		var deck: Dictionary = Wings.chunk(at.x,at.y)
		var rows: PackedStringArray = deck.get("rows",PackedStringArray())
		var open := 0
		for row: String in rows: open += row.count("1")
		check(rows.size() == 7 and rows[3] == "1111111" and rows[0] == "0001000" and rows[6] == "0001000" and rows[2][3] == "1", "wing %s keeps its crossing: %s" % [at,rows])
		check(int(deck.get("open",-1)) == open and open >= 13 and open <= 33, "wing %s counts %d open tiles" % [at,open])
		check(Wings.chunk(at.x,at.y) == deck, "wing %s is the same each time" % at)
	check(Wings.chunk(1,0).name == "Server Annex" and Wings.chunk(1,0).theme.wall == "#24364a", "a district has its name and colours")
	check(Wings.chunk(4097,0).is_empty() and Wings.chunk(0,-4097).is_empty(), "nothing beyond the supported map")
	check(Wings.chunk(1,0,"").is_empty() and Wings.chunk(1,0,"a\"b").is_empty() and Wings.chunk(1,0,"caf\u00e9").is_empty() and Wings.chunk(1,0,"x".repeat(81)).is_empty(), "only plain seeds are drawn")
	check(not Wings.chunk(1,0,"x".repeat(80)).is_empty(), "an 80 character seed is drawn")

	# Where wings stand: east and south of the atrium, never on the dome side.
	check(Wings.exists(0,0) and Wings.exists(0,-1) and Wings.exists(-1,1) and Wings.exists(4096,-4096) and Wings.exists(-4096,4096), "wings that stand")
	check(not Wings.exists(-1,0) and not Wings.exists(-1,-1) and not Wings.exists(4097,0) and not Wings.exists(0,4097), "wings that do not")
	check(Wings.in_hood(-2,1) and Wings.in_hood(-1,2) and not Wings.in_hood(0,1) and not Wings.in_hood(-3,1) and not Wings.in_hood(-1,3), "the Crew Neighborhood's four slots")
	check(Wings.furnishable(1,0) and Wings.furnishable(-3,1) and not Wings.furnishable(0,0) and not Wings.furnishable(-1,1) and not Wings.furnishable(-1,0), "which nooks can be furnished")

	# A new profile: wings are shown, and looking saves nothing.
	var profile := Profile.new(path)
	var wings := Wings.new(profile)
	var hub: Dictionary = wings.view(0,0)
	check(hub.get("ok",false) and hub.hub and not hub.hood and hub.walks == ["north","east","south"] and hub.item == "empty", "the hub: %s" % hub)
	check(Array(hub.rows) == Array(Wings.chunk(0,0).rows) and hub.furnished == 0 and hub.total == 0, "the hub's deck")
	var east: Dictionary = wings.view(1,0)
	check(east.get("ok",false) and not east.hub and east.walks == ["north","east","south","west"] and east.item == "empty" and east.name == "Server Annex", "the wing east of the hub: %s" % east)
	var hood: Dictionary = wings.view(-1,1)
	check(hood.get("ok",false) and hood.hood and not hood.has("rows") and hood.walks == ["east","south","west"], "the Crew Neighborhood is not drawn: %s" % hood)
	check(not wings.view(-1,0).get("ok",true) and wings.view(-1,0).error == Wings.NO_WING, "no wing on the dome side")
	check(not FileAccess.file_exists(path) and profile.state.wing_nooks.is_empty(), "looking saved nothing")

	# Refused furnishings say why and save nothing.
	check(wings.furnish(1,0,"couch").get("error","") == Wings.NOT_LISTED and wings.furnish(0,0,"plant").get("error","") == Wings.HUB, "an unlisted item and the hub")
	check(wings.furnish(-1,0,"plant").get("error","") == Wings.NO_WING and wings.furnish(4097,0,"plant").get("error","") == Wings.NO_WING and wings.furnish(-1,1,"plant").get("error","") == Wings.HOOD, "no wing and the Crew Neighborhood")
	check(wings.furnish(1,0,"empty").get("changed",true) == false, "clearing an empty nook changes nothing")
	check(not FileAccess.file_exists(path) and profile.state.wing_nooks.is_empty(), "refused furnishings saved nothing")

	# A profile that cannot be written: the nook is not furnished and nothing is left behind.
	profile.read_only = true
	check(not wings.furnish(1,0,"plant").get("ok",true) and profile.state.wing_nooks.is_empty() and wings.view(1,0).item == "empty", "failed save rolled back")
	profile.read_only = false

	# Furnish, read back from disk, replace, and clear.
	var placed: Dictionary = wings.furnish(1,0,"plant")
	check(placed.get("ok",false) and placed.changed and FileAccess.file_exists(path), "a fern is placed")
	check(kept(profile) == {"after-hours":{"1,0":"plant"}}, "saved form: %s" % profile.state.wing_nooks)
	var reopened := Wings.new(Profile.new(path))
	check(reopened.view(1,0).item == "plant" and reopened.view(1,0).furnished == 1 and reopened.view(1,0).total == 1 and reopened.view(2,0).item == "empty", "the fern is there after a restart")
	var stamp := FileAccess.get_modified_time(path)
	var bytes := FileAccess.get_file_as_bytes(path)
	check(wings.furnish(1,0,"plant").get("changed",true) == false and FileAccess.get_file_as_bytes(path) == bytes and FileAccess.get_modified_time(path) == stamp, "the same furnishing again saves nothing")
	check(wings.furnish(1,0,"lamp").get("changed",false) and wings.furnish(-3,7,"terminal").get("changed",false) and wings.furnish(4096,-4096,"sofa").get("changed",false), "more nooks")
	check(profile.state.wing_nooks.seeds["after-hours"] == {"1,0":"lamp", "-3,7":"terminal", "4096,-4096":"sofa"}, "three nooks: %s" % profile.state.wing_nooks)
	check(wings.furnish(1,0,"empty").get("changed",false) and wings.furnish(-3,7,"empty").get("changed",false) and wings.furnish(4096,-4096,"empty").get("changed",false), "nooks cleared")
	check(kept(profile) == {} and wings.view(1,0).item == "empty" and wings.view(1,0).total == 0, "an emptied world: %s" % profile.state.wing_nooks)

	# At most 256 occupied nooks in the world, counting seeds this build does not draw.
	var other := {}
	for index in 255: other["%d,0" % (index + 1)] = "sofa"
	check(profile.set_value("wing_nooks","",{"version":1, "seeds":{"rain":other.duplicate(), "after-hours":{"1,0":"plant"}}}) == OK, "a full world is saved")
	check(wings.view(2,0).total == 256 and wings.view(2,0).furnished == 1, "256 nooks counted")
	check(wings.furnish(2,0,"sofa").get("error","") == Wings.FULL and profile.state.wing_nooks.seeds["after-hours"] == {"1,0":"plant"}, "the 257th nook is refused")
	check(wings.furnish(1,0,"lamp").get("changed",false) and wings.view(1,0).total == 256, "a furnished nook can still be replaced")
	check(wings.furnish(1,0,"empty").get("changed",false) and not profile.state.wing_nooks.seeds.has("after-hours") and wings.furnish(2,0,"sofa").get("changed",false), "clearing one makes room")
	check(profile.state.wing_nooks.seeds.rain == other and Wings.new(Profile.new(path)).view(2,0).total == 256, "the other seed's nooks were kept")

	# Saved nooks this build cannot read are shown as unreadable and never saved over.
	var good := {"version":1, "seeds":{"after-hours":{"1,0":"plant"}}}
	var crowd := {}
	for index in 257: crowd["%d,1" % index] = "lamp"
	var broken := [{"version":2, "seeds":{}}, {"version":1}, {"version":1, "seeds":[]}, {"version":1, "seeds":{}, "undo":{}},
		{"version":"1", "seeds":{}}, {"version":1, "seeds":{"after-hours":{}}}, {"version":1, "seeds":{"after-hours":[]}},
		{"version":1, "seeds":{"a\"b":{"1,0":"plant"}}}, {"version":1, "seeds":{"":{"1,0":"plant"}}}, {"version":1, "seeds":{"rain":crowd}}]
	for key: String in ["0,0","-1,0","-1,1","01,0","1, 0","1,0,0","1","east","4097,0","+1,0","1.0,0"]:
		broken.append({"version":1, "seeds":{"after-hours":{key:"plant"}}})
	for item: Variant in ["empty","couch","",3.0,null,{"item":"plant"}]:
		broken.append({"version":1, "seeds":{"after-hours":{"1,0":item}}})
	for index in broken.size():
		profile.state.wing_nooks = broken[index].duplicate(true)
		var refused: Dictionary = wings.view(1,0)
		check(not refused.get("ok",true) and refused.get("error","") == Wings.UNREADABLE, "unreadable nooks %d shown" % index)
		check(wings.furnish(1,0,"lamp").get("error","") == Wings.UNREADABLE and wings.furnish(2,0,"empty").get("error","") == Wings.UNREADABLE, "unreadable nooks %d refused" % index)
		check(profile.state.wing_nooks == broken[index], "unreadable nooks %d kept" % index)
	profile.state.wing_nooks = good.duplicate(true)
	check(wings.view(1,0).item == "plant", "readable nooks are read again")

	DirAccess.remove_absolute(saved)
	_bulk()
	_hood()
	if not ended: check(false,"the check did not reach its end")
	if failed:
		quit(1)
		return
	print("GODOT_WINGS_OK")
	quit(0)

## Whole blocks of nooks, step by step, as the Electron edition's own store changes them
## (test/wing-bulk.test.js), then what only this edition's profile can go through.
func _bulk() -> void:
	var fixture: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/bulk-parity.json"))
	check(fixture.walks.size() == 3 and fixture.walks[2].size() == 21, "the bulk evidence is whole")
	var path := "user://wings-bulk-test-%s.json" % OS.get_process_id()
	for walk: Array in fixture.walks:
		var profile := Profile.new(path)
		var wings := Wings.new(profile)
		for index in walk.size():
			var step: Array = walk[index]
			var result := {}
			match step[0]:
				"set": result = wings.furnish(int(step[1][0]),int(step[1][1]),step[2])
				"many": result = wings.furnish_many(step[1].map(func(at: Array) -> Vector2i: return Vector2i(int(at[0]),int(at[1]))),step[2])
				"clear": result = wings.clear()
				"undo": result = wings.undo()
			check(result.get("error") == step[3], "bulk step %d says %s, not %s" % [index,result.get("error"),step[3]])
			if step[4] != null:
				var changed := []
				for place: String in result.get("changed",{}): changed.append([place,result.changed[place][1]])
				changed.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0])
				check(changed == step[4] and result.get("skipped") == (null if step[5] == null else int(step[5])), "bulk step %d changed %s" % [index,str(result).left(300)])
			var now: Dictionary = wings.view(1,0)
			check([now.furnished,now.total,wings.undoable()] == step[6].map(func(count: float) -> int: return int(count)), "after bulk step %d: %s" % [index,[now.furnished,now.total,wings.undoable()]])
		DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	check(Wings.around(1,1,1) == [Vector2i(1,0),Vector2i(2,0),Vector2i(0,1),Vector2i(1,1),Vector2i(2,1),Vector2i(0,2),Vector2i(1,2),Vector2i(2,2)] and Wings.around(4096,4096,1).size() == 4, "a block leaves out the hub and what does not stand")
	# The undo outlives a restart, and a change that cannot be saved leaves both as they were.
	var profile := Profile.new(path)
	var wings := Wings.new(profile)
	check(wings.furnish_many([Vector2i(1,0),Vector2i(2,0)],"plant").ok and Wings.new(Profile.new(path)).undoable() == 2, "the undo is there after a restart")
	var before: Dictionary = profile.state.duplicate(true)
	profile.read_only = true
	check(not wings.undo().ok and not wings.clear().ok and not wings.furnish_many([Vector2i(3,0)],"sofa").ok and profile.state == before, "an unsaved bulk change is rolled back")
	profile.read_only = false
	# An undo of another form is told, and never saved over.
	for bad: Variant in [{"seed":"after-hours"}, {"seed":"rain", "nooks":{"1,0":["empty","plant"]}}, {"seed":"after-hours", "nooks":{}}, {"seed":"after-hours", "nooks":{"0,0":["empty","plant"]}},
			{"seed":"after-hours", "nooks":{"1,0":["plant","plant"]}}, {"seed":"after-hours", "nooks":{"1,0":["empty"]}}, {"seed":"after-hours", "nooks":{"1,0":["empty",3.0]}}, {"seed":"after-hours", "nooks":{"1,0":"plant"}}, []]:
		profile.state[Wings.BULK] = bad
		check(wings.undo().get("error") == Wings.UNREADABLE and wings.clear().get("error") == Wings.UNREADABLE and wings.undoable() == 0 and wings.view(1,0).furnished == 2 and profile.state[Wings.BULK] == bad, "this undo was read: %s" % str(bad))
	profile.state[Wings.BULK] = {}
	check(wings.undo().get("error") == Wings.NO_UNDO and wings.clear().ok and wings.undoable() == 2, "an undo that was used up")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))

## The four parts of the Crew Neighborhood put together are the plan, with every home once.
func _hood() -> void:
	var plan: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/neighborhood.json"))
	var homes := []
	for cy in [1,2]:
		var west: Dictionary = Wings.hood(-2,cy)
		var east: Dictionary = Wings.hood(-1,cy)
		for y in 7: check(west.rows[y] + east.rows[y] == plan.plan[(cy - 1) * 7 + y], "row %d of the neighborhood" % y)
		homes.append_array(west.homes + east.homes)
	homes.sort()
	check(homes == range(12) and Wings.hood(-2,1).homes == [0,1,4], "the homes: %s" % [homes])
	check(Wings.hood(-2,1).places == ["Night Owl Caf\u00e9","Garden plot (hydroponics job)","Fountain"] and Wings.hood(-1,1).places == ["Garden plot (hydroponics job)","Library (archive job)","Workshop (workshop job)","Power shed (generator job)","Fountain"], "the places: %s and %s" % [Wings.hood(-2,1).places,Wings.hood(-1,1).places])
	ended = true
