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
		"characters":original.characters.duplicate(true),"entries":[],"origin":{"universe":source,"entries":[]}}
	for record: Dictionary in original.entries:
		if record.canon.is_empty(): continue
		var current: Dictionary = record.canon.back()
		world.entries.append({"id":world.entries.size()+1,"draft":{},"canon":[current.duplicate(true)]})
		world.origin.entries.append({"entry":world.entries.size(),"at":current.revision,"home":record.id,"home_at":current.revision})
	if world.entries.is_empty(): return _failure("Approve at least one canon entry before branching.")
	return {"ok":true,"world":world,
		"fingerprint":JSON.stringify(["crossroads-branch-v1",source,world]).sha256_text()}

## Compare a branch's current canon with the universe it was branched from. Drafts on either
## side are not looked at. Each row says who changed the entry since the two last agreed:
## "same", "changed" (here only), "home" (the original only), "both", "new" (not in the
## original), or "missing" (in the original only).
func compare_branch(branch: int) -> Dictionary:
	var data := _snapshot()
	if data.is_empty(): return _failure("Could not read the CROSSROADS notebook; no changes made.")
	var world := _by_id(data.universes,branch)
	if not world.has("origin"): return _failure("This universe has no recorded original.")
	var home := _by_id(data.universes,world.origin.universe)
	var rows: Array[Dictionary] = []
	for record: Dictionary in world.entries:
		if record.canon.is_empty(): continue
		var row := _row(record.id,record.canon.back(),"canon")
		row.state = _state(world,home,record)
		var link := _link(world,record.id)
		if not link.is_empty(): row.there = _by_id(home.entries,link.home).canon.back().revision
		rows.append(row)
	for record: Dictionary in home.entries:
		if record.canon.is_empty() or world.origin.entries.any(func(link: Dictionary) -> bool: return link.home == record.id): continue
		var row := _row(record.id,record.canon.back(),"canon")
		row.state = "missing"
		rows.append(row)
	return {"ok":true,"title":world.title,"home":home.title,"rows":rows}

func has_origin(universe: int) -> bool:
	return _by_id(_snapshot().get("universes", []), universe).has("origin")

func preview_return(branch: int, entry: int) -> Dictionary:
	return _return_plan(_snapshot(),branch,entry)

## Make a branch entry's current canon the original's next canon revision. Only what was
## reviewed is saved, and the branch keeps its own copy.
func return_entry(branch: int, entry: int, fingerprint: String) -> Dictionary:
	var data := _snapshot()
	var plan := _return_plan(data,branch,entry)
	if not plan.ok: return plan
	if fingerprint.is_empty() or fingerprint != plan.fingerprint:
		return _failure("The branch or the original changed. Review this entry again.")
	return _store(data,{"ok":true,"revision":plan.after.revision})

# Works the change out on `data`, a copy nobody else holds; only return_entry saves it.
func _return_plan(data: Dictionary, branch: int, entry: int) -> Dictionary:
	if data.is_empty(): return _failure("Could not read the CROSSROADS notebook; no changes made.")
	var world := _by_id(data.universes,branch)
	if not world.has("origin"): return _failure("This universe has no recorded original.")
	var home := _by_id(data.universes,world.origin.universe)
	var record := _by_id(world.entries,entry)
	if record.is_empty() or record.canon.is_empty(): return _failure("Choose an entry with approved canon.")
	var state := _state(world,home,record)
	if state not in ["changed","both","new"]: return _failure("This branch has nothing newer for that entry.")
	var link := _link(world,entry)
	var target: Dictionary
	var current: Dictionary = record.canon.back()
	if link.is_empty():
		if home.entries.size() >= MAX_ENTRIES: return _failure("The original's entry limit was reached.")
		target = {"id":home.entries.size()+1,"draft":{},"canon":[]}
		home.entries.append(target)
		world.origin.entries.append({"entry":entry,"at":current.revision,"home":target.id,"home_at":1})
	else: target = _by_id(home.entries,link.home)
	var before := {} if target.canon.is_empty() else _told(home,target.canon.back())
	var audience: Array[int] = []
	var joins: Array[String] = []
	for id: int in current.characters:
		var name: String = _by_id(world.characters,id).name
		var known := _named(home.characters,name)
		if known == 0:
			if home.characters.size() >= MAX_CHARACTERS: return _failure("The original's character limit was reached.")
			known = home.characters.size()+1
			home.characters.append({"id":known,"name":name})
			joins.append(name)
		audience.append(known)
	audience.sort()
	var revision: int = before.get("revision",0)+1
	# A pending draft in the original keeps its words. Its number has to stay above canon's.
	var draft := {}
	if not target.draft.is_empty() and target.draft.revision <= revision:
		draft = {"from":target.draft.revision,"to":revision+1}
		target.draft.revision = revision+1
	if maxi(revision,draft.get("to",0)) > MAX_REVISIONS: return _failure("The revision limit was reached.")
	target.canon.append({"revision":revision,"title":current.title,"body":current.body,"characters":audience})
	if target.canon.size() > MAX_HISTORY: target.canon.pop_front()
	var plan := {"ok":true,"home":home.title,"state":state,"before":before,"after":_told(home,target.canon.back()),
		"joins":joins,"draft":draft}
	plan.fingerprint = JSON.stringify(["crossroads-return-v1",branch,entry,world.origin.universe,current.revision,plan]).sha256_text()
	return plan

func _link(world: Dictionary, entry: int) -> Dictionary:
	for link: Dictionary in world.origin.entries:
		if link.entry == entry: return link
	return {}

func _state(world: Dictionary, home: Dictionary, record: Dictionary) -> String:
	var link := _link(world,record.id)
	if link.is_empty(): return "new"
	var here: Dictionary = record.canon.back()
	var there: Dictionary = _by_id(home.entries,link.home).canon.back()
	if _agree(world,here,home,there): return "same"
	if here.revision == link.at: return "home"
	return "changed" if there.revision == link.home_at else "both"

# A revision with its fictional audience by name, which is how two universes share a cast.
func _told(world: Dictionary, revision: Dictionary) -> Dictionary:
	var known_to := PackedStringArray()
	for id: int in revision.characters: known_to.append(_by_id(world.characters,id).name)
	return {"revision":revision.revision,"title":revision.title,"body":revision.body,"known_to":known_to}

func _agree(world: Dictionary, here: Dictionary, home: Dictionary, there: Dictionary) -> bool:
	if here.title != there.title or here.body != there.body or here.characters.size() != there.characters.size(): return false
	return here.characters.all(func(id: int) -> bool:
		return there.characters.has(_named(home.characters,_by_id(world.characters,id).name)))

# The one rule for which names are the same character: as they are compared when one is added.
func _named(cast: Array, name: String) -> int:
	for person: Dictionary in cast:
		if person.name.nocasecmp_to(name) == 0: return person.id
	return 0

# Remember, for every branch, the canon revisions at which it and its original now agree,
# however they came to: by a return, or by the same words approved on both sides.
func _note_agreement(data: Dictionary) -> void:
	for world: Dictionary in data.universes:
		if not world.has("origin"): continue
		var home := _by_id(data.universes,world.origin.universe)
		for link: Dictionary in world.origin.entries:
			var here: Dictionary = _by_id(world.entries,link.entry).canon.back()
			var there: Dictionary = _by_id(home.entries,link.home).canon.back()
			if _agree(world,here,home,there):
				link.at = here.revision
				link.home_at = there.revision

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

func _restore_universe(raw: Variant, expected_id: int, earlier: Array) -> Dictionary:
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
	if raw.has("origin"):
		var origin := _restore_origin(raw.origin,world,earlier)
		if origin.is_empty(): return {}
		world.origin = origin
	return world

# Where a branch came from: an earlier universe, and for each shared entry the two canon
# revisions that last agreed.
func _restore_origin(raw: Variant, world: Dictionary, earlier: Array) -> Dictionary:
	if not raw is Dictionary or raw.size() != 2 or not raw.get("entries") is Array: return {}
	var home := _by_id(earlier,_integer(raw.get("universe"),MAX_UNIVERSES))
	if home.is_empty() or raw.entries.is_empty() or raw.entries.size() > world.entries.size(): return {}
	var origin := {"universe":home.id,"entries":[]}
	var used := {}
	for item: Variant in raw.entries:
		if not item is Dictionary or item.size() != 4: return {}
		var link := {"entry":_integer(item.get("entry"),MAX_ENTRIES),"at":_integer(item.get("at"),MAX_REVISIONS),
			"home":_integer(item.get("home"),MAX_ENTRIES),"home_at":_integer(item.get("home_at"),MAX_REVISIONS)}
		var here := _by_id(world.entries,link.entry)
		var there := _by_id(home.entries,link.home)
		if here.is_empty() or here.canon.is_empty() or there.is_empty() or there.canon.is_empty(): return {}
		if link.at < 1 or link.at > here.canon.back().revision or link.home_at < 1 or link.home_at > there.canon.back().revision: return {}
		if used.has("here %d" % link.entry) or used.has("there %d" % link.home): return {}
		used["here %d" % link.entry] = true
		used["there %d" % link.home] = true
		origin.entries.append(link)
	return origin

func _snapshot() -> Dictionary:
	var raw: Variant = _profile.state.get("crossroads", {})
	var data := {"universes":[]}
	if not raw is Dictionary or raw.is_empty(): return data
	if _integer(raw.get("version"), 1) != 1: return {}
	var worlds: Variant = raw.get("universes")
	if not worlds is Array or worlds.size() > MAX_UNIVERSES: return {}
	for item: Variant in worlds:
		var world := _restore_universe(item, data.universes.size() + 1, data.universes)
		if world.is_empty(): return {}
		data.universes.append(world)
	return data

func _store(data: Dictionary, success: Dictionary) -> Dictionary:
	_note_agreement(data)
	data.version = 1
	if JSON.stringify(data).to_utf8_buffer().size() > MAX_STORE_BYTES:
		return _failure("The CROSSROADS local notebook storage limit was reached.")
	if _profile.set_value("crossroads", "", data) != OK:
		return _failure("Could not save CROSSROADS changes.")
	return success

func _failure(message: String) -> Dictionary:
	return {"ok":false, "error":message}
