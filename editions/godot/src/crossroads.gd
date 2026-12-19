extends RefCounted
## CROSSROADS is a local writing notebook. Drafting never changes published canon.
## Each canon revision has an explicit list of fictional characters entitled to know it.

const MAX_UNIVERSES := 8
const MAX_CHARACTERS := 24
const MAX_ENTRIES := 48
const MAX_HISTORY := 3
const MAX_REVISIONS := 1000000
const MAX_NAME := 80
const MAX_BODY := 3000
const MAX_STORE_BYTES := 262144
const UNREADABLE := "The saved CROSSROADS notebook uses a format this build cannot read. Nothing from it is listed, and nothing will be saved over it."

var _profile: RefCounted

func _init(profile: RefCounted) -> void:
	_profile = profile

## True for a saved notebook this build cannot restore whole. An empty notebook is readable.
func unreadable() -> bool:
	return _snapshot().is_empty()

func universes() -> Array[Dictionary]:
	var rows: Array[Dictionary] = []
	var data := _snapshot()
	for universe: Dictionary in data.get("universes", []):
		rows.append({"id":universe.id, "title":universe.title})
	return rows

func create_universe(title: String) -> Dictionary:
	title = title.strip_edges()
	if not _bounded(title, MAX_NAME): return _failure("Enter a universe title up to 80 UTF-8 bytes.")
	var data := _snapshot()
	if data.is_empty(): return _failure("Could not read the CROSSROADS notebook; no changes made.")
	if data.universes.size() >= MAX_UNIVERSES: return _failure("The universe limit was reached.")
	for universe: Dictionary in data.universes:
		if universe.title.nocasecmp_to(title) == 0: return _failure("That universe title already exists.")
	var id: int = data.universes.size() + 1
	data.universes.append({"id":id, "title":title, "characters":[], "entries":[]})
	return _store(data, {"ok":true, "id":id})

## Branch only the visible current canon, never private drafts or superseded knowledge.
func preview_branch(source: int, title: String) -> Dictionary:
	return _branch_plan(_snapshot(),source,title)

func create_branch(source: int, title: String, fingerprint: String) -> Dictionary:
	var data := _snapshot()
	var plan := _branch_plan(data,source,title)
	if not plan.ok: return plan
	if fingerprint.is_empty() or fingerprint != plan.fingerprint:
		return _failure("The reviewed canon, cast or destination changed. Preview again.")
	data.universes.append(plan.world)
	return _store(data, {"ok":true,"id":plan.world.id})

func _branch_plan(data: Dictionary, source: int, title: String) -> Dictionary:
	title = title.strip_edges()
	if not _bounded(title,MAX_NAME): return _failure("Enter a branch title up to 80 UTF-8 bytes.")
	if data.is_empty(): return _failure("Could not read the CROSSROADS notebook; no changes made.")
	if data.universes.size() >= MAX_UNIVERSES: return _failure("The universe limit was reached.")
	for existing: Dictionary in data.universes:
		if existing.title.nocasecmp_to(title) == 0: return _failure("That universe title already exists.")
	var original := _by_id(data.universes,source)
	if original.is_empty(): return _failure("Choose an existing universe.")
	var world := {"id":data.universes.size()+1,"title":title,
		"characters":original.characters.duplicate(true),"entries":[]}
	for record: Dictionary in original.entries:
		if record.canon.is_empty(): continue
		world.entries.append({"id":world.entries.size()+1,"draft":{},
			"canon":[record.canon.back().duplicate(true)]})
	if world.entries.is_empty(): return _failure("Approve at least one canon entry before branching.")
	return {"ok":true,"world":world,
		"fingerprint":JSON.stringify(["crossroads-branch-v1",source,world]).sha256_text()}

func characters(universe: int) -> Array[Dictionary]:
	var rows: Array[Dictionary] = []
	var world := _by_id(_snapshot().get("universes", []), universe)
	for row: Dictionary in world.get("characters", []):
		rows.append(row.duplicate())
	return rows

func create_character(universe: int, name: String) -> Dictionary:
	name = name.strip_edges()
	if not _bounded(name, MAX_NAME): return _failure("Enter a character name up to 80 UTF-8 bytes.")
	var data := _snapshot()
	if data.is_empty(): return _failure("Could not read the CROSSROADS notebook; no changes made.")
	var world := _by_id(data.universes, universe)
	if world.is_empty(): return _failure("Choose an existing universe.")
	if world.characters.size() >= MAX_CHARACTERS: return _failure("The character limit was reached.")
	for character: Dictionary in world.characters:
		if character.name.nocasecmp_to(name) == 0: return _failure("That character already exists in this universe.")
	var id: int = world.characters.size() + 1
	world.characters.append({"id":id, "name":name})
	return _store(data, {"ok":true, "id":id})

func entries(universe: int, character: int = 0) -> Array[Dictionary]:
	var rows: Array[Dictionary] = []
	var world := _by_id(_snapshot().get("universes", []), universe)
	if world.is_empty(): return rows
	if character != 0 and _by_id(world.characters, character).is_empty(): return rows
	for entry: Dictionary in world.entries:
		if not entry.canon.is_empty():
			var canon: Dictionary = entry.canon.back()
			if character == 0 or canon.characters.has(character):
				rows.append(_row(entry.id, canon, "canon"))
		if character == 0 and not entry.draft.is_empty():
			rows.append(_row(entry.id, entry.draft, "draft"))
	return rows

## Separate current canon from older revisions the fictional audience once
## saw. A draft or a revision disclosed to another character never appears.
func knowledge_history(universe: int, character: int) -> Array[Dictionary]:
	var rows: Array[Dictionary] = []
	var world := _by_id(_snapshot().get("universes", []), universe)
	if character <= 0 or _by_id(world.get("characters", []), character).is_empty(): return rows
	for entry: Dictionary in world.entries:
		for index in maxi(0, entry.canon.size() - 1):
			var revision: Dictionary = entry.canon[index]
			if revision.characters.has(character):
				var row := _row(entry.id, revision, "superseded")
				row.erase("characters")
				rows.append(row)
	return rows

func export_canon(universe: int, character: int = 0) -> Dictionary:
	var world := _by_id(_snapshot().get("universes", []), universe)
	if world.is_empty(): return {}
	var scope := {"version":2, "universe":{"id":world.id, "title":world.title}, "canon":[]}
	if character != 0:
		var actor := _by_id(world.characters, character)
		if actor.is_empty(): return {}
		scope.character = actor.duplicate(true)
	else:
		scope.characters = world.characters.duplicate(true)
	for row: Dictionary in entries(universe, character):
		if row.status != "canon": continue
		if character != 0: row.erase("characters")
		scope.canon.append(row)
	return scope

func history(universe: int, entry: int) -> Array[Dictionary]:
	var rows: Array[Dictionary] = []
	var world := _by_id(_snapshot().get("universes", []), universe)
	var record := _by_id(world.get("entries", []), entry)
	var revisions: Array = record.get("canon", [])
	for i in revisions.size():
		rows.append(_row(entry, revisions[i], "canon" if i == revisions.size() - 1 else "superseded"))
	return rows

func save_draft(universe: int, title: String, body: String, character_ids: Array = [], entry: int = 0) -> Dictionary:
	title = title.strip_edges()
	if not _bounded(title, MAX_NAME) or not _bounded(body, MAX_BODY):
		return _failure("Enter a title (80 UTF-8 bytes) and an entry body (3,000 UTF-8 bytes).")
	var data := _snapshot()
	if data.is_empty(): return _failure("Could not read the CROSSROADS notebook; no changes made.")
	var world := _by_id(data.universes, universe)
	if world.is_empty(): return _failure("Choose an existing universe.")
	var audience := _audience(character_ids, world.characters)
	if not audience.ok: return _failure("Choose only characters from this universe.")
	var record: Dictionary
	if entry == 0:
		if world.entries.size() >= MAX_ENTRIES: return _failure("The universe entry limit was reached.")
		record = {"id":world.entries.size() + 1, "draft":{}, "canon":[]}
		world.entries.append(record)
	else:
		record = _by_id(world.entries, entry)
		if record.is_empty(): return _failure("Choose an existing entry from this universe.")
	var previous: Dictionary = record.draft
	if previous.is_empty() and not record.canon.is_empty(): previous = record.canon.back()
	var revision: int = previous.get("revision", 0) + 1
	if revision > MAX_REVISIONS: return _failure("The revision limit was reached.")
	record.draft = {"revision":revision, "title":title, "body":body, "characters":audience.ids}
	return _store(data, {"ok":true, "id":record.id, "revision":revision})

func preview_canon(universe: int, entry: int) -> Dictionary:
	var world := _by_id(_snapshot().get("universes", []), universe)
	var record := _by_id(world.get("entries", []), entry)
	if record.is_empty() or record.draft.is_empty(): return _failure("Choose an entry with a pending draft.")
	var row := _row(entry, record.draft, "draft")
	row.ok = true
	row.fingerprint = _fingerprint(universe, entry, record.draft)
	return row

func approve_canon(universe: int, entry: int, fingerprint: String) -> Dictionary:
	var data := _snapshot()
	if data.is_empty(): return _failure("Could not read the CROSSROADS notebook; no changes made.")
	var world := _by_id(data.universes, universe)
	var record := _by_id(world.get("entries", []), entry)
	if record.is_empty() or record.draft.is_empty(): return _failure("Choose an entry with a pending draft.")
	if fingerprint.is_empty() or fingerprint != _fingerprint(universe, entry, record.draft):
		return _failure("The draft or its audience changed. Review the current draft before approval.")
	var revision: int = record.draft.revision
	record.canon.append(record.draft)
	if record.canon.size() > MAX_HISTORY: record.canon.pop_front()
	record.draft = {}
	return _store(data, {"ok":true, "id":entry, "revision":revision})

func _fingerprint(universe: int, entry: int, draft: Dictionary) -> String:
	return JSON.stringify(["crossroads-canon-v1", universe, entry, draft.revision, draft.title, draft.body, draft.characters]).sha256_text()

func _row(id: int, revision: Dictionary, status: String) -> Dictionary:
	var row := revision.duplicate(true)
	row.id = id
	row.status = status
	return row

func _by_id(rows: Array, id: int) -> Dictionary:
	for row: Dictionary in rows:
		if row.id == id: return row
	return {}

func _bounded(value: Variant, limit: int) -> bool:
	return value is String and value.length() <= limit and not value.strip_edges().is_empty() and value.to_utf8_buffer().size() <= limit

func _integer(value: Variant, limit: int) -> int:
	if not (value is int or value is float): return 0
	if not is_finite(float(value)) or value < 1 or value > limit or floor(float(value)) != value: return 0
	return int(value)

func _audience(raw: Variant, members: Array) -> Dictionary:
	var ids: Array[int] = []
	if not raw is Array or raw.size() > MAX_CHARACTERS: return {"ok":false}
	for value: Variant in raw:
		var id := _integer(value, MAX_CHARACTERS)
		if id == 0 or _by_id(members, id).is_empty(): return {"ok":false}
		if not ids.has(id): ids.append(id)
	ids.sort()
	return {"ok":true, "ids":ids}

func _revision(raw: Variant, members: Array, previous: int) -> Dictionary:
	if not raw is Dictionary: return {}
	var number := _integer(raw.get("revision"), MAX_REVISIONS)
	var title: Variant = raw.get("title")
	var body: Variant = raw.get("body")
	var audience := _audience(raw.get("characters"), members)
	if number <= previous or not _bounded(title, MAX_NAME) or not _bounded(body, MAX_BODY) or not audience.ok: return {}
	return {"revision":number, "title":title, "body":body, "characters":audience.ids}

func _restore_universe(raw: Variant, expected_id: int) -> Dictionary:
	if not raw is Dictionary or _integer(raw.get("id"), MAX_UNIVERSES) != expected_id: return {}
	var title: Variant = raw.get("title")
	var actors: Variant = raw.get("characters")
	var items: Variant = raw.get("entries")
	if not _bounded(title, MAX_NAME) or not actors is Array or actors.size() > MAX_CHARACTERS or not items is Array or items.size() > MAX_ENTRIES: return {}
	var world := {"id":expected_id, "title":title, "characters":[], "entries":[]}
	for actor: Variant in actors:
		var id: int = world.characters.size() + 1
		if not actor is Dictionary or _integer(actor.get("id"), MAX_CHARACTERS) != id or not _bounded(actor.get("name"), MAX_NAME): return {}
		world.characters.append({"id":id, "name":actor.name})
	for item: Variant in items:
		var id: int = world.entries.size() + 1
		if not item is Dictionary or _integer(item.get("id"), MAX_ENTRIES) != id: return {}
		var draft: Variant = item.get("draft")
		var canon: Variant = item.get("canon")
		if not draft is Dictionary or not canon is Array or canon.size() > MAX_HISTORY: return {}
		var record := {"id":id, "draft":{}, "canon":[]}
		var previous := 0
		for raw_revision: Variant in canon:
			var revision := _revision(raw_revision, world.characters, previous)
			if revision.is_empty(): return {}
			previous = revision.revision
			record.canon.append(revision)
		if not draft.is_empty():
			var pending := _revision(draft, world.characters, previous)
			if pending.is_empty(): return {}
			record.draft = pending
		if record.draft.is_empty() and record.canon.is_empty(): return {}
		world.entries.append(record)
	return world

func _snapshot() -> Dictionary:
	var raw: Variant = _profile.state.get("crossroads", {})
	var data := {"universes":[]}
	if not raw is Dictionary or raw.is_empty(): return data
	if _integer(raw.get("version"), 1) != 1: return {}
	var worlds: Variant = raw.get("universes")
	if not worlds is Array or worlds.size() > MAX_UNIVERSES: return {}
	for item: Variant in worlds:
		var world := _restore_universe(item, data.universes.size() + 1)
		if world.is_empty(): return {}
		data.universes.append(world)
	return data

func _store(data: Dictionary, success: Dictionary) -> Dictionary:
	data.version = 1
	if JSON.stringify(data).to_utf8_buffer().size() > MAX_STORE_BYTES:
		return _failure("The CROSSROADS local notebook storage limit was reached.")
	if _profile.set_value("crossroads", "", data) != OK:
		return _failure("Could not save CROSSROADS changes.")
	return success

func _failure(message: String) -> Dictionary:
	return {"ok":false, "error":message}
