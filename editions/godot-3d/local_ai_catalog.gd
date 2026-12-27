extends RefCounted
## Typed, in-process metadata projection. No raw JSON parser, live catalog
## request, model installation proof, credentials, persistence or dispatch.
const FORMAT := "liminal-local-ai-catalog/1"
const MAX_SAFE := 9007199254740991

static func _refuse() -> Dictionary:
	return {"error":"Invalid or ambiguous local AI catalog."}

static func _truthy(value: Variant) -> bool:
	# Match JavaScript truthiness of decoded JSON; empty objects/arrays
	# are truthy remote flags, NOT proof of an absent remote route.
	if value == null: return false
	if value is bool: return value
	if value is String: return not value.is_empty()
	if value is int or value is float: return value!=0 and not is_nan(float(value))
	return true

static func _tag(value: Variant, name_pattern: RegEx, cloud_pattern: RegEx) -> bool:
	return value is String and value.length()<=123 and name_pattern.search(value)!=null and cloud_pattern.search(value)==null

static func _size(value: Variant) -> Variant:
	if (value is int or value is float) and is_finite(float(value)) and value>0 and value<=MAX_SAFE and floorf(float(value))==float(value):
		return int(value)
	return null

static func inspect(input: Variant) -> Dictionary:
	if not input is Dictionary or input.size()!=2 or not input.get("format") is String or input.format!=FORMAT or not input.get("catalog") is Dictionary:
		return _refuse()
	var catalog: Dictionary=input.catalog
	if not catalog.get("models") is Array or catalog.models.size()>1024: return _refuse()
	var tag:=RegEx.create_from_string("\\A[a-zA-Z0-9][a-zA-Z0-9._-]{0,70}:[a-zA-Z0-9][a-zA-Z0-9._-]{0,50}\\z")
	var cloud:=RegEx.create_from_string("(?i)(?:^|[-_.:])(?:cloud|remote)(?:$|[-_.:])")
	var digest_pattern:=RegEx.create_from_string("\\A[a-fA-F0-9]{64}\\z")
	var aliases:Dictionary={}
	var records:Array[Dictionary]=[]
	for row:Variant in catalog.models:
		if not row is Dictionary: continue
		var name:Variant=row.get("name")
		var model:Variant=row.get("model")
		var names:Dictionary={}
		for alias:Variant in [name,model]:
			if _tag(alias,tag,cloud): names[alias.to_lower()]=true
		for alias:String in names: aliases[alias]=int(aliases.get(alias,0))+1
		if not _tag(name,tag,cloud) or not model is String or model!=name: continue
		var details:Variant=row.get("details")
		if not details is Dictionary or not details.get("format") is String or details.format!="gguf": continue
		var digest:Variant=row.get("digest")
		if not digest is String or digest.length()!=64 or digest_pattern.search(digest)==null: continue
		if _truthy(row.get("remote_host")) or _truthy(row.get("remote_model")): continue
		records.append({"name":name,"digest":digest,"sizeBytes":_size(row.get("size"))})
		if records.size()>128: return _refuse()
	for row:Dictionary in records:
		if aliases.get(row.name.to_lower())!=1: return _refuse()
	return {"format":FORMAT,"models":records}
