extends Control
## Read-only diagram of the exact 3D Retail v1 room and cosmetic share schema.
## Never reads a user path or changes either edition's state.
const LIMIT := 128
const DECOR := ["original","quiet-plaza","open-skyline","minimal"]
const PRESETS := ["original","display-counters","quiet-seating"]
const PALETTE := ["#80938a","#949c7a","#79928e","#aa9483","#858b77"]

var reviewed: Dictionary = {}

static func decode(text: String) -> Dictionary:
	if text.is_empty() or text.length() > LIMIT or text.to_utf8_buffer().size() > LIMIT: return {}
	for i in text.length():
		if text.unicode_at(i) < 32 or text.unicode_at(i) > 126: return {}
	var parser := JSON.new()
	if parser.parse(text) != OK: return {}
	var value: Variant = parser.data
	if not value is Dictionary: return {}
	var seed: Variant = value.get("seed")
	if not (seed is int or seed is float) or not is_finite(float(seed)) or seed < 0 or seed > 9999 or seed != int(seed): return {}
	var version: Variant = value.get("version")
	if not (version is int or version is float) or not is_finite(float(version)) or version < 1 or version > 3 or version != int(version): return {}
	var result := {"version":int(version),"seed":int(seed),"decor":"original","retail":"original"}
	var canonical := {"version":int(version),"seed":int(seed)}
	if version >= 2:
		if not value.get("decor") is String or value.decor not in DECOR: return {}
		result.decor = value.decor
		canonical.decor = value.decor
	if version == 3:
		if not value.get("retail") is String or value.retail not in PRESETS: return {}
		result.retail = value.retail
		canonical.retail = value.retail
	# Exact canonical bytes disallow duplicate, extra, reordered, escaped,
	# noninteger, whitespace and alternate numeric spellings.
	if text != JSON.stringify(canonical): return {}
	return result

static func bays(seed: int) -> Array[Dictionary]:
	var rows: Array[Dictionary] = []
	for side in [-1,1]:
		for x in [27.0,33.0,39.0]:
			var i := rows.size()
			var key := ("retail-v1:%d:%d" % [seed,i]).sha256_text().substr(0,8).hex_to_int()
			rows.append({"id":"retail_v1_bay_%d" % i,"x":x,"z":22.0+side*5.8,"width":3.6,"depth":1.4,"color":PALETTE[key%PALETTE.size()]})
	return rows

static func furniture(preset: String) -> Array[Dictionary]:
	var rows: Array[Dictionary] = []
	if preset not in ["display-counters","quiet-seating"]: return rows
	var counters := preset=="display-counters"
	for i in range(2):
		rows.append({"x":30.0 if i==0 else 39.0,"z":19.0 if (i==0)==counters else 25.0,"width":2.8 if counters else 2.6,"depth":0.9})
	return rows

func _ready() -> void:
	custom_minimum_size.y=190
	mouse_filter=Control.MOUSE_FILTER_IGNORE
	resized.connect(queue_redraw)

func review(record: Dictionary) -> void:
	reviewed=record.duplicate()
	queue_redraw()

func _draw() -> void:
	if reviewed.is_empty(): return
	# Fixed 34 x 16 meter illustrative top-down projection, no avatar,
	# collision or live room data. Actual shelf footprints remain unchanged.
	var scale_factor := minf((size.x-16.0)/34.0,(size.y-16.0)/16.0)
	if scale_factor <= 0: return
	var origin := Vector2((size.x-34.0*scale_factor)*0.5,(size.y-16.0*scale_factor)*0.5)
	draw_rect(Rect2(origin+Vector2(0,6)*scale_factor,Vector2(14,4)*scale_factor),Color("#7b8074"))
	draw_rect(Rect2(origin+Vector2(14,0)*scale_factor,Vector2(20,16)*scale_factor),Color("#929486"))
	for row in bays(reviewed.seed):
		_footprint(row,origin,scale_factor,Color(row.color))
	for row in furniture(reviewed.retail):
		_footprint(row,origin,scale_factor,Color("#81776b") if reviewed.retail=="display-counters" else Color("#5d756c"))
	# Registry v10 catalogue at x36,z22 (not a clickable 2D destination).
	draw_circle(origin+Vector2(27,8)*scale_factor,3.0,Color("#ebc695"))

func _footprint(row: Dictionary,origin: Vector2, factor: float,color: Color) -> void:
	var dimensions:=Vector2(row.width,row.depth)*factor
	var center:=origin+Vector2(row.x-9.0,row.z-14.0)*factor
	draw_rect(Rect2(center-dimensions*0.5,dimensions),color)
	draw_rect(Rect2(center-dimensions*0.5,dimensions),Color("#343e3c"),false,1.0)
