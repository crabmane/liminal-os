extends RefCounted
## Data-only recommendation parity. No network, hardware probe, model proof,
## permission, persistence or dispatch. A caller must own its current scope.
const FORMAT := "liminal-local-ai-estimator/1"
const MAX_SAFE := 9007199254740991
const MIB := 1048576
const TASKS := ["conversation","coding","summary","agents"]
const PREFERENCES := ["responsive","balanced","quality"]

static func _refuse() -> Dictionary:
	return {"error":"Invalid local AI estimator input."}

static func _exact(value: Variant, fields: Array) -> bool:
	if not value is Dictionary or value.size() != fields.size(): return false
	for field: String in fields:
		if not value.has(field): return false
	return true

static func _count(value: Variant, minimum: int) -> bool:
	return value == null or ((value is int or value is float) and is_finite(float(value)) and value >= minimum and value <= MAX_SAFE and floorf(float(value)) == float(value))

static func _memory(machine: Dictionary, gaming: bool) -> Variant:
	if machine.totalMB == null or machine.freeMB == null or machine.freeMB > machine.totalMB: return null
	var reserve := maxi(2048 if gaming else 1024, ceili(float(machine.totalMB) * (0.40 if gaming else 0.25)))
	return {"reserveMB":reserve,"budgetMB":maxi(0,int(machine.freeMB)-reserve)}

static func _estimate(size: Variant) -> Variant:
	if size == null: return null
	var weights := ceili(float(size)/MIB)
	return {"weightsMB":weights,"lowerMB":ceili(weights*1.2)+512,"upperMB":ceili(weights*1.5)+1024}

static func _less(a: Dictionary, b: Dictionary) -> bool:
	var ax: int = MAX_SAFE if a.memory == null else a.memory.upperMB
	var bx: int = MAX_SAFE if b.memory == null else b.memory.upperMB
	return a.name < b.name if ax == bx else ax < bx

static func evaluate(input: Variant) -> Dictionary:
	if not _exact(input,["format","machine","models","settings"]) or not input.format is String or input.format != FORMAT: return _refuse()
	if not _exact(input.machine,["totalMB","freeMB"]) or not _count(input.machine.totalMB,1) or not _count(input.machine.freeMB,0): return _refuse()
	if not _exact(input.settings,["task","preference","gaming"]) or not input.settings.task is String or not input.settings.preference is String or input.settings.task not in TASKS or input.settings.preference not in PREFERENCES or not input.settings.gaming is bool: return _refuse()
	if not input.models is Array or input.models.size() > 128: return _refuse()
	var tag := RegEx.create_from_string("\\A[a-zA-Z0-9][a-zA-Z0-9._-]{0,70}:[a-zA-Z0-9][a-zA-Z0-9._-]{0,50}\\z")
	var cloud := RegEx.create_from_string("(?i)(?:^|[-_.:])(?:cloud|remote)(?:$|[-_.:])")
	var seen := {}
	var candidates: Array[Dictionary] = []
	var budget: Variant = _memory(input.machine,input.settings.gaming)
	for m: Variant in input.models:
		if not _exact(m,["name","sizeBytes"]) or not m.name is String or not _count(m.sizeBytes,1): return _refuse()
		if m.name.length()>123 or tag.search(m.name) == null or cloud.search(m.name) != null or seen.has(m.name.to_lower()): return _refuse()
		seen[m.name.to_lower()] = true
		var memory: Variant = _estimate(m.sizeBytes)
		var fit := "unknown" if memory == null or budget == null else ("estimated-fit" if memory.upperMB <= budget.budgetMB else "over-budget")
		candidates.append({"name":m.name,"sizeBytes":null if m.sizeBytes == null else int(m.sizeBytes),"memory":memory,"fit":fit})
	candidates.sort_custom(_less)
	var eligible: Array[String] = []
	if input.settings.task != "agents":
		for c: Dictionary in candidates:
			if c.fit == "estimated-fit": eligible.append(c.name)
	return {"format":FORMAT,"task":input.settings.task,"preference":input.settings.preference,"gaming":input.settings.gaming,
		"budget":budget,"candidates":candidates,"recommended":eligible[0] if eligible.size()>0 else null,
		"alternative":eligible[1] if eligible.size()>1 else null,"context":2048,"concurrency":1}
