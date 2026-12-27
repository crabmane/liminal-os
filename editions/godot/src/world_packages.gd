extends RefCounted

const Exact = preload("res://src/exact_text.gd")
const KEY := "world_packages"
const LIMIT := 20
const FIELDS := ["schema","id","title","version","description","accent","dependencies"]
var _profile: RefCounted

func _init(profile: RefCounted) -> void:
	_profile = profile

func _error(message: String) -> Dictionary:
	return {"ok":false,"error":message}

func _match(pattern: String, value: String) -> bool:
	var re := RegEx.new()
	return re.compile(pattern) == OK and re.search(value) != null

func _id(value: Variant) -> bool:
	return value is String and _match("\\Acommunity-[a-z0-9]+(?:-[a-z0-9]+)*\\z",value) and value.length() <= 48

func _version(value: Variant) -> bool:
	return (value is int or value is float) and value >= 1 and value <= 1000000 and value == floor(value)

func _display(value: Variant, limit: int) -> bool:
	if not value is String or value.strip_edges().is_empty() or value.to_utf8_buffer().size() > limit:
		return false
	return not _match("[\\x00-\\x1F\\x7F]",value) and not "://" in value and not "<" in value and not ">" in value

func _manifest(input: Variant) -> Dictionary:
	if not input is Dictionary or input.size() != FIELDS.size(): return {}
	for key: String in FIELDS:
		if not input.has(key): return {}
	if not _version(input.schema) or int(input.schema) != 1 or not _version(input.version): return {}
	if not _id(input.id) or not _display(input.title,80) or not _display(input.description,400): return {}
	if not input.accent is String or not _match("\\A#[a-fA-F0-9]{6}\\z",input.accent): return {}
	if not input.dependencies is Dictionary or input.dependencies.size() > 6: return {}
	var requirements := {}
	for key: Variant in input.dependencies:
		var v: Variant = input.dependencies[key]
		if not _id(key) or key == input.id or not _version(v): return {}
		requirements[key] = int(v)
	return {"schema":1,"id":input.id,"title":input.title,"version":int(input.version),"description":input.description,"accent":input.accent.to_lower(),"dependencies":requirements}

func _read() -> Dictionary:
	var stored: Variant = _profile.state.get(KEY,{})
	if not stored is Dictionary or stored.size() > LIMIT: return _error("Installed package registry is invalid.")
	var normalized := {}
	for key: Variant in stored:
		var entry := _manifest(stored[key])
		if entry.is_empty() or key != entry.id: return _error("Installed package registry is invalid.")
		normalized[key] = entry
	for id: String in normalized:
		if not _depends(id,normalized,{},{}): return _error("Installed package dependency graph is invalid.")
	return {"ok":true,"rows":normalized}

func _depends(id: String, rows: Dictionary, path: Dictionary, done: Dictionary) -> bool:
	if done.has(id): return true
	if path.has(id): return false
	path[id] = true
	for dep: String in rows[id].dependencies:
		if not rows.has(dep) or int(rows[dep].version) < int(rows[id].dependencies[dep]) or not _depends(dep,rows,path,done):
			return false
	path.erase(id)
	done[id] = true
	return true

## Why the saved catalog cannot be used, or an empty string when it can.
func problem() -> String:
	var stored := _read()
	return "" if stored.ok else str(stored.error)

func installed() -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	var stored := _read()
	if not stored.ok: return result
	var ids: Array = stored.rows.keys()
	ids.sort()
	for id: String in ids: result.append(stored.rows[id])
	return result

func preview(raw: String) -> Dictionary:
	if raw.length() > 4096 or raw.to_utf8_buffer().size() > 4096: return _error("Manifest is over 4 KiB.")
	var parsed := JSON.new()
	if parsed.parse(raw) != OK: return _error("Manifest must be a valid JSON object.")
	var change := _manifest(parsed.data)
	if change.is_empty(): return _error("Unsupported data-only manifest.")
	# Asked of what comes in, not of what is installed, so that no saved catalog stops being readable.
	if Exact.unseen(str(change.title) + "\n" + str(change.description)) > 0:
		return _error("The title or description has characters that cannot be seen or that turn the writing direction.")
	var stored := _read()
	if not stored.ok: return stored
	var rows: Dictionary = stored.rows
	var id: String = change.id
	var update := rows.has(id)
	if update and int(rows[id].version) >= int(change.version): return _error("Update needs a higher version.")
	if not update and rows.size() >= LIMIT: return _error("Package registry is full.")
	# Manifest-only updates also erase the attached layout, including an unreadable one.
	# Bind that exact prior state to approval, rather than erasing a map changed since review.
	var layouts: Dictionary = _profile.state.world_layouts
	var fingerprint := JSON.stringify(["world-package-v2",raw,rows,layouts.has(id),layouts.get(id)]).sha256_text()
	rows[id] = change
	if not _depends(id,rows,{},{}): return _error("Requires installed compatible packages and no dependency cycle.")
	return {"ok":true,"fingerprint":fingerprint,"manifest":change,"action":"update" if update else "install","replaces_layout":layouts.has(id)}

func apply(raw: String, fingerprint: String) -> Dictionary:
	var approved := preview(raw)
	if not approved.ok: return approved
	if approved.fingerprint != fingerprint: return _error("Manifest, dependency registry or saved layout changed. Preview again.")
	var rows: Dictionary = _read().rows
	rows[approved.manifest.id] = approved.manifest
	if _save_with_layout_invalidation(rows,approved.manifest.id) != OK: return _error("Could not save the local package registry.")
	return {"ok":true}

## Removal is destructive to local data. Review the current manifest, its layout and
## all other room links before committing. The proof includes the entire validated registry
## and layout map, so no newly changed package, layout or incoming door is discarded under
## a stale review. Nothing is saved during preview, and there is no executable content.
func preview_removal(id: String) -> Dictionary:
	var stored := _read()
	if not stored.ok: return stored
	var rows: Dictionary = stored.rows
	if not rows.has(id): return _error("No installed package with that ID.")
	var dependents: Array[String] = []
	for item: Dictionary in rows.values():
		if item.dependencies.has(id): dependents.append(item.id)
	dependents.sort()
	if not dependents.is_empty():
		return {"ok":false,"error":"Remove packages that depend on this package first.","dependents":dependents}
	var layouts: Dictionary = _profile.state.world_layouts
	return {"ok":true,"manifest":rows[id],"has_layout":layouts.has(id),
		"proof":JSON.stringify(["world-removal-v1",id,rows,layouts]).sha256_text()}

func remove(id: String, proof: String) -> Dictionary:
	var approved := preview_removal(id)
	if not approved.ok: return approved
	if approved.proof != proof: return _error("Catalog or tile layouts changed. Review removal again.")
	var rows: Dictionary = _read().rows
	rows.erase(id)
	if _save_with_layout_invalidation(rows,id) != OK: return _error("Could not save the local package registry.")
	return {"ok":true}


func _save_with_layout_invalidation(rows: Dictionary, id: String) -> Error:
	var layouts: Dictionary = _profile.state.world_layouts.duplicate(true)
	layouts.erase(id)
	return _profile.set_values({KEY:rows,"world_layouts":layouts})

func installed_manifest(id: String) -> Dictionary:
	var data := _read()
	if not data.ok: return {}
	return data.rows.get(id,{})
