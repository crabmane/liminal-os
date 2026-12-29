extends RefCounted
## Read-only projection of a room edit, after CityGen.read_layout checked the file.
## Match src/core/city/furnish.mjs. Check one room when entered, without touching
## the generator, the imported layout, or an Electron profile.

const RADIUS := 0.45
const STEP := 0.3
const EPS := 0.02

static func _fixed(room: Dictionary, p: Dictionary) -> bool:
	if p.part == "door_frame": return true
	if float(p.y) != 0: return false
	for seat: Dictionary in room.seats:
		if pow(float(seat.x) - float(p.x), 2) + pow(float(seat.z) - float(p.z), 2) < 0.09:
			return true
	return false

static func _stands_on(gen, p: Dictionary, taken: Array) -> bool:
	if float(p.y) <= 0: return false
	for base: Dictionary in taken:
		if float(base.y) == 0 and gen.part_hits(base.part, base.x, base.z, base.rot, p.x, p.z):
			return true
	return false

# Collision rectangles in metres. A fifth entry holds the radius for a round
# part. Placement checks use its bounds, walking uses the actual circle.
static func _bounds(gen, p: Dictionary) -> Array:
	var part: Dictionary = gen.kit[p.part]
	var x := float(p.x)
	var z := float(p.z)
	var r := float(part.round)
	if r > 0: return [[x-r, z-r, x+r, z+r, r]]
	var boxes := []
	var swap := (int(p.rot) & 1) == 1
	for c: Array in part.collision:
		var at: Vector2 = gen.turn(c[0], c[2], p.rot)
		var w := float(c[5] if swap else c[3]) / 2.0
		var d := float(c[3] if swap else c[5]) / 2.0
		boxes.append([x+at.x-w, z+at.y-d, x+at.x+w, z+at.y+d])
	return boxes

static func _fits(room: Dictionary, bounds: Array, others: Array) -> bool:
	if bounds.is_empty(): return false
	for a: Array in bounds:
		if a[0] < -EPS or a[1] < -EPS or a[2] > room.w + EPS or a[3] > room.d + EPS: return false
		for b: Array in others:
			if a[0] < b[2]-EPS and b[0] < a[2]-EPS and a[1] < b[3]-EPS and b[1] < a[3]-EPS:
				return false
	return true

static func _floor(gen, parts: Array) -> Array:
	var bounds := []
	for p: Dictionary in parts:
		if float(p.y) == 0: bounds.append_array(_bounds(gen, p))
	return bounds

# Rasterize each footprint just once. The dimensions come from the generated
# room (at most 24 by 20 metres). A solid border keeps the walk within bounds.
static func _reachable(room: Dictionary, bounds: Array) -> PackedByteArray:
	var width := floori((room.w - RADIUS) / STEP) + 2
	var depth := floori((room.d - RADIUS) / STEP) + 2
	var first := ceili(RADIUS / STEP)
	var cells := PackedByteArray()
	cells.resize(width * depth)
	for j in range(first, depth - 1):
		for i in range(first, width - 1): cells[j * width + i] = 1
	for b: Array in bounds:
		var x0 := maxi(first, floori((b[0]-RADIUS) / STEP))
		var z0 := maxi(first, floori((b[1]-RADIUS) / STEP))
		var x1 := mini(width - 2, ceili((b[2]+RADIUS) / STEP))
		var z1 := mini(depth - 2, ceili((b[3]+RADIUS) / STEP))
		for j in range(z0, z1 + 1):
			var z := j * STEP
			if z + RADIUS <= b[1] or z - RADIUS >= b[3]: continue
			for i in range(x0, x1 + 1):
				var x := i * STEP
				if x + RADIUS <= b[0] or x - RADIUS >= b[2]: continue
				if b.size() == 5 and pow(x-b[0]-b[4], 2) + pow(z-b[1]-b[4], 2) >= pow(b[4]+RADIUS, 2): continue
				cells[j * width + i] = 0
	var start := roundi(room.spawn.z / STEP) * width + roundi(room.spawn.x / STEP)
	var queue := PackedInt32Array([start])
	var offsets := [-width, -1, 1, width]
	cells[start] = 2
	var head := 0
	while head < queue.size():
		var at := queue[head]
		head += 1
		for offset: int in offsets:
			var next_cell := at + offset
			if cells[next_cell] != 1: continue
			cells[next_cell] = 2
			queue.append(next_cell)
	var reached := PackedByteArray()
	for point: Dictionary in room.points:
		reached.append(int(_near(cells, width, depth, point, 1.2 if point.kind == "app" else 0.5)))
	for seat: Dictionary in room.seats:
		reached.append(int(_near(cells, width, depth, seat, 1.1)))
	return reached

static func _near(cells: PackedByteArray, width: int, depth: int, point: Dictionary, reach: float) -> bool:
	for j in range(maxi(0, floori((point.z-reach)/STEP)), mini(depth, ceili((point.z+reach)/STEP)+1)):
		for i in range(maxi(0, floori((point.x-reach)/STEP)), mini(width, ceili((point.x+reach)/STEP)+1)):
			if cells[j*width+i] == 2 and pow(i*STEP-point.x, 2) + pow(j*STEP-point.z, 2) <= reach*reach:
				return true
	return false

static func apply(gen, plain: Dictionary, edit: Dictionary) -> Dictionary:
	var kept := []
	var taken := []
	var removed: Array = edit.get("removed", [])
	for p: Dictionary in plain.parts:
		var key := "%s@%s,%s" % [p.part, String.num(p.x, 2).trim_suffix(".0"), String.num(p.z, 2).trim_suffix(".0")]
		if removed.has(key) and not _fixed(plain, p): taken.append(p)
		else: kept.append(p)
	var room := plain.duplicate()
	var parts := []
	for p: Dictionary in kept:
		if not _stands_on(gen, p, taken): parts.append(p)
	room.parts = parts
	var floor_boxes := _floor(gen, parts)
	for f: Dictionary in edit.get("added", []):
		var piece := {"part": f.part, "x": f.x, "z": f.z, "rot": int(f.get("rot", 0)), "y": 0, "own": f.id}
		var boxes := _bounds(gen, piece)
		if not _fits(room, boxes, floor_boxes):
			return {"room": plain, "error": "Furniture overlaps a wall or another piece."}
		parts.append(piece)
		floor_boxes.append_array(boxes)
	if gen.room_solid(room, room.spawn.x, room.spawn.z):
		return {"room": plain, "error": "Furniture blocks the entrance."}
	# Removing a piece alone cannot close a route.
	if not edit.get("added", []).is_empty():
		var now := _reachable(room, floor_boxes)
		if now.has(0):
			var before := _reachable(plain, _floor(gen, plain.parts))
			for i in before.size():
				if before[i] and not now[i]:
					return {"room": plain, "error": "Furniture blocks a route to a door, terminal or seat."}
	return {"room": room}
