extends RefCounted

## Shared pure data-only civilization v1 validator (identical across Godot editions).
const FIELDS := ["format","edition","active","former","departments","assigned","unassigned","office"]
const COUNTS := ["active","former","departments","assigned","unassigned"]
const LIMIT := 1000000

static func decode(text: String) -> Dictionary:
	# Godot's JSON parser accepts some extensions to the JSON grammar. Match
	# the full deliberately narrow, flat producer syntax before parsing, so
	# trailing commas, leading zeros, escapes, comments, alternate numeric
	# spellings and duplicated/unknown members cannot be normalized away.
	if text.to_utf8_buffer().size() > 8192:
		return {"error":"Invalid civilization report fields."}
	var ws := "[ \t\r\n]*"
	var names := '"(?:format|edition|office)"'
	var words := '"(?:liminal-civilization/1|electron|vacant|active|former)"'
	var counts := '"(?:active|former|departments|assigned|unassigned)"'
	var integer := "(?:0|[1-9][0-9]{0,6})"
	var member := "(?:" + names + ws + ":" + ws + words + "|" + counts + ws + ":" + ws + integer + ")"
	var syntax := RegEx.create_from_string("\\A" + ws + "\\{" + ws + member + "(?:" + ws + "," + ws + member + "){7}" + ws + "\\}" + ws + "\\z")
	if syntax.search(text) == null:
		return {"error":"Invalid civilization report fields."}
	var parser := JSON.new()
	if parser.parse(text) != OK:
		return {"error":"Invalid civilization report."}
	var data: Variant = parser.data
	if not data is Dictionary or data.size() != FIELDS.size():
		return {"error":"Invalid civilization report fields."}
	for field: String in FIELDS:
		if not data.has(field): return {"error":"Invalid civilization report fields."}
	if data.format != "liminal-civilization/1" or data.edition != "electron" or data.office not in ["vacant","active","former"]:
		return {"error":"Unsupported civilization report."}
	var report := {}
	for field: String in COUNTS:
		var n: Variant = data[field]
		if not (n is float or n is int) or not is_finite(float(n)) or n < 0 or n > LIMIT or floorf(n) != n:
			return {"error":"Invalid civilization count."}
		report[field] = int(n)
	if report.assigned + report.unassigned != report.active or report.active + report.former > LIMIT or (report.assigned > 0 and report.departments == 0) or (data.office == "active" and report.active == 0) or (data.office == "former" and report.former == 0):
		return {"error":"Inconsistent civilization counts."}
	report.office = data.office
	return report
