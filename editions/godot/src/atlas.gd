extends RefCounted

var data: Dictionary
var districts: Dictionary = {}

func _init() -> void:
	data = JSON.parse_string(FileAccess.get_file_as_string("res://data/atlas.json"))
	for row: Dictionary in data.districts:
		districts[row.id] = row

# Dijkstra over (station, service): prioritize fewest stops, then fewest transfers.
func ride(start: String, finish: String) -> Array:
	if start == finish or not districts.has(start) or not districts.has(finish):
		return []
	var queue: Array = []
	var best := {}
	for i: int in range(data.services.size()):
		if start in data.services[i].stops:
			queue.append([0, start, i, [start]])
			best[[start, i]] = 0
	while not queue.is_empty():
		queue.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0])
		var state: Array = queue.pop_front()
		var cost: int = state[0]
		var stop: String = state[1]
		var line: int = state[2]
		var path: Array = state[3]
		if cost != best[[stop, line]]:
			continue
		if stop == finish:
			return path
		var service: Dictionary = data.services[line]
		var stops: Array = service.stops
		var at := stops.find(stop)
		for offset: int in [-1, 1]:
			var next := at + offset
			if service.loop:
				next = posmod(next, stops.size())
			if next >= 0 and next < stops.size():
				_enqueue(queue, best, cost + 100, stops[next], line, path + [stops[next]])
		for other: int in range(data.services.size()):
			if other != line and stop in data.services[other].stops:
				_enqueue(queue, best, cost + 1, stop, other, path)
	return []

func _enqueue(queue: Array, best: Dictionary, cost: int, stop: String, line: int, path: Array) -> void:
	var key := [stop, line]
	if cost < best.get(key, 999999):
		best[key] = cost
		queue.append([cost, stop, line, path])

static func phase(hour: int) -> String:
	if hour < 6 or hour >= 20: return "Night"
	if hour < 7: return "Dawn"
	if hour < 18: return "Day"
	return "Dusk"
