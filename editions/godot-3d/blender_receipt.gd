extends RefCounted
## Unsigned receipt comparison against the same four pinned original GLBs.
## Canonical ASCII JSON with integer strings makes duplicate keys, hidden
## suffixes, locale/numeric ambiguity and unknown fields fail closed.
const Assets = preload("res://city_assets.gd")
const FORMAT := "liminal-city-blender-receipt/1"
const VERSION := "4.3.2"
const LIMIT := 8192
const MAX_UM := 10000000000
const TOLERANCE_UM := 100.0

static func _exact(value: Variant, keys: Array) -> bool:
	if not value is Dictionary or value.size()!=keys.size(): return false
	for key: String in keys:
		if not value.has(key): return false
	return true

static func _integer(value: Variant, low: int, high: int) -> bool:
	if not value is String or value.is_empty() or value.length()>12 or not value.is_valid_int(): return false
	var n: int = value.to_int()
	return str(n)==value and n>=low and n<=high

static func _material_name(value: Variant) -> bool:
	if not value is String or not value.begins_with("CITY_") or value.length()<6 or value.length()>64: return false
	for i in value.length():
		var c: int=value.unicode_at(i)
		if not ((c>=65 and c<=90) or (c>=97 and c<=122) or (c>=48 and c<=57) or c==95): return false
	return true

static func _digest(value: Variant) -> bool:
	if not value is String or value.length()!=64: return false
	for i in value.length():
		var c: int=value.unicode_at(i)
		if not ((c>=48 and c<=57) or (c>=97 and c<=102)): return false
	return true

static func _geometry(value: Variant) -> bool:
	if not _exact(value,["triangles","materials","minUm","maxUm"]) or not _integer(value.triangles,1,10000): return false
	if not value.materials is Array or value.materials.is_empty() or value.materials.size()>64: return false
	var prior := ""
	for material: Variant in value.materials:
		if not _material_name(material) or material<=prior: return false
		prior=material
	for axis: String in ["minUm","maxUm"]:
		if not value[axis] is Array or value[axis].size()!=3: return false
		for v: Variant in value[axis]:
			if not _integer(v,-MAX_UM,MAX_UM): return false
	for i in 3:
		if value.minUm[i].to_int()>value.maxUm[i].to_int(): return false
	return true

static func parse_receipt(value: String) -> Dictionary:
	# The clipboard itself is supplied by the OS on explicit paste. Never
	# retain a prefix or parse more than the full reviewed input bound.
	if value.is_empty() or value.length()>LIMIT or value.to_utf8_buffer().size()>LIMIT: return {}
	var raw := value
	if raw.ends_with("\r\n"): raw=raw.left(-2)
	elif raw.ends_with("\n"): raw=raw.left(-1)
	if raw.is_empty(): return {}
	var depth := 0
	var in_string := false
	for i in raw.length():
		var c := raw.unicode_at(i)
		# The fixed schema has no escape sequences or whitespace in values.
		if c<32 or c>126 or c==92: return {}
		if c==34:
			in_string=not in_string
			continue
		if in_string: continue
		if c in [123,91]: depth+=1
		elif c in [125,93]: depth-=1
		if depth<0 or depth>7: return {}
	if depth!=0 or in_string: return {}
	var parser := JSON.new()
	if parser.parse(raw)!=OK: return {}
	var v: Variant=parser.data
	if not _exact(v,["format","blenderVersion","assets"]) or v.format!=FORMAT or v.blenderVersion!=VERSION or not v.assets is Array or v.assets.size()!=Assets.ASSETS.size(): return {}
	# Exact IDs/order; all leaf values are narrow ASCII strings, so the
	# canonical round-trip below detects duplicates, escapes and trailing data.
	var index:=0
	for id: String in Assets.ASSETS:
		var row: Variant=v.assets[index]
		if not _exact(row,["id","bytes","sha256","editable","imported"]) or row.id!=id or not _integer(row.bytes,20,1048576) or not _digest(row.sha256) or not _geometry(row.editable) or not _geometry(row.imported): return {}
		index+=1
	if JSON.stringify(v,"",true)!=raw: return {}
	return v

static func _matches(value: Dictionary, facts: Dictionary) -> bool:
	if value.triangles.to_int()!=facts.triangles or value.materials!=facts.materials: return false
	var bounds: AABB=facts.bounds
	var low: Vector3=bounds.position
	var high: Vector3=bounds.end
	for i in 3:
		if absf(float(value.minUm[i].to_int())-float(low[i])*1000000.0)>TOLERANCE_UM or absf(float(value.maxUm[i].to_int())-float(high[i])*1000000.0)>TOLERANCE_UM: return false
	return true

static func compare_receipt(raw: String) -> Dictionary:
	var parsed:=parse_receipt(raw)
	if parsed.is_empty(): return {}
	var result: Array[Dictionary]=[]
	for row: Dictionary in parsed.assets:
		var facts:=Assets.inspect_asset_geometry(row.id,true)
		var status: String="unavailable"
		if not facts.is_empty():
			status="match" if row.bytes.to_int()==facts.bytes and row.sha256==facts.sha256 and facts.meshes==1 and _matches(row.editable,facts) and _matches(row.imported,facts) else "mismatch"
		result.append({"id":row.id,"status":status})
	# No raw receipt or supplied field escapes, only fixed allowlisted IDs and
	# categorical comparison outcomes. No trust or authority is transferred.
	return {"rows":result}

static func render(result: Dictionary) -> String:
	if result.is_empty(): return "Blender receipt refused or unsupported. Paste the exact compact JSON from the reviewed Blender 4.3.2 validator."
	var lines:=PackedStringArray(["Unsigned supplied Blender receipt · local consistency only"])
	var count:=0
	for row: Dictionary in result.rows:
		if row.status=="match": count+=1
		lines.append("%s: %s"%[row.id,"Match" if row.status=="match" else "Mismatch" if row.status=="mismatch" else "Unavailable"])
	lines.append("%d/%d match verified bundled bytes and fresh geometry (bounds within 0.1 mm)."%[count,Assets.ASSETS.size()])
	lines.append("Does not authenticate a Blender run, certify assets, or import user files. Nothing saved or sent.")
	return "\n".join(lines)
