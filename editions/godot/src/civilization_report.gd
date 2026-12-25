extends RefCounted

const ScopedText = preload("res://src/scoped_text.gd")
const FIELDS := ["format","edition","active","former","departments","assigned","unassigned","office"]
const COUNTS := ["active","former","departments","assigned","unassigned"]
const LIMIT := 1000000

static func read_selected(path: String) -> Dictionary:
	if path.get_extension().to_lower() != "json":
		return {"error":"Choose a civilization report (.json)."}
	var result := ScopedText.read_selected(path)
	if result.has("error"): return result
	var parser := JSON.new()
	if parser.parse(result.text) != OK:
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
