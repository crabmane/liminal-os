extends RefCounted
## Workflows for the sample guide checks: a recipe says which steps wait for which, from one link check
## to one collection, and every draft waits for the person's own yes. A recipe that was saved never
## changes; a change is saved as another one. The rules are those of src/core/workflow-graph.js, held to
## tests/fixtures/flow-parity.json in both editions. A run keeps the recipe, the sample, the check it
## made and what the person decided; everything else about it is worked out again from those.
## No step runs a command, uses a model or the network, or changes a file.

const Checks = preload("res://src/guide_check.gd")
const Night = preload("res://src/guide_night.gd")
const LocalReport = preload("res://src/local_report.gd")
const SECTION := "guide_flows"
const KINDS := ["check","verify","inspect","review","draft","collect"]
const RECIPES := 20
const LIMIT := 12
const FEWEST := 5
const WAITS := 8
const DECISIONS := ["approved","declined","changed"]
const UNREADABLE := "The saved workflows cannot be read by this build, so they are left alone."
const TEMPLATE := {"name":"Documentation handoff", "steps":[
	{"id":"check-links", "kind":"check", "after":[]},
	{"id":"verify-patch", "kind":"verify", "after":["check-links"]},
	{"id":"review-scope", "kind":"inspect", "after":["check-links"]},
	{"id":"owner-review", "kind":"review", "after":["verify-patch","review-scope"]},
	{"id":"handoff-draft", "kind":"draft", "after":["owner-review"]},
	{"id":"outbox", "kind":"collect", "after":["handoff-draft"]}]}
const REASONS := {"skipped":"A dependency did not pass.", "waiting":"Review the verified patch and approve the local draft.",
	"approved":"Owner approved the verified evidence.", "declined":"Owner declined the draft.", "changed":"The approved sample changed before review. Start a fresh run."}

static var _step := RegEx.create_from_string("\\A[a-z][a-z0-9-]{0,35}\\z")
static var _hidden := RegEx.create_from_string("[\\p{Cc}\\p{Cf}]")

var _profile: RefCounted
var _workbench: RefCounted
var _checks: RefCounted

func _init(profile: RefCounted, workbench: RefCounted, checks: RefCounted) -> void:
	_profile = profile
	_workbench = workbench
	_checks = checks

## The recipe with its steps in an order in which each comes after those it waits for, or, as a String,
## why it is not one.
static func normalize(raw: Variant) -> Variant:
	if not raw is Dictionary or raw.size() != 2 or not raw.get("name") is String or not raw.get("steps") is Array or raw.name.strip_edges().is_empty() \
			or raw.name.to_utf16_buffer().size() > 180 or _hidden.search(raw.name) != null or raw.steps.size() < FEWEST or raw.steps.size() > LIMIT:
		return "Use a name and 5–12 supported workflow steps."
	var by := {}
	for step: Variant in raw.steps:
		if not step is Dictionary or step.size() != 3 or not _is_id(step.get("id")) or by.has(step.id) or not step.get("kind") is String or step.kind not in KINDS \
				or not step.get("after") is Array or step.after.size() > WAITS or step.after.any(func(id: Variant) -> bool: return not _is_id(id) or id == step.id or step.after.count(id) > 1):
			return "Invalid step, dependency, or unsupported capability."
		by[step.id] = {"id":step.id, "kind":step.kind, "after":step.after.duplicate()}
	var steps: Array = by.values()
	for step: Dictionary in steps:
		if step.after.any(func(id: String) -> bool: return not by.has(id)): return "Every dependency must name an existing step."
	var before := {}
	var order := []
	for step: Dictionary in steps:
		if not _visit(step.id,by,before,order): return "Dependency cycle; steps must form an acyclic graph."
	var kinds: Array = steps.map(func(step: Dictionary) -> String: return step.kind)
	var first: Array = steps.filter(func(step: Dictionary) -> bool: return step.after.is_empty())
	var last: Array = steps.filter(func(step: Dictionary) -> bool: return not steps.any(func(other: Dictionary) -> bool: return step.id in other.after))
	if first.size() != 1 or first[0].kind != "check" or last.size() != 1 or last[0].kind != "collect" or ["check","review","collect"].any(func(kind: String) -> bool: return kinds.count(kind) != 1) \
			or "verify" not in kinds or "draft" not in kinds:
		return "Use one starting check, one owner review, and one terminal collect, with verification and drafting."
	var follows := func(step: Dictionary, kind: String) -> bool: return before[step.id].any(func(id: String) -> bool: return by[id].kind == kind)
	for step: Dictionary in steps:
		if step.kind == "review" and not follows.call(step,"verify"): return "Owner review must depend on verification."
		if step.kind == "draft" and not follows.call(step,"review"): return "Every draft must wait for owner review."
		if step.kind == "collect" and before[step.id].size() != steps.size() - 1: return "Collection must follow every branch."
	return {"name":raw.name.strip_edges(), "steps":order}

static func _is_id(id: Variant) -> bool:
	return id is String and _step.search(id) != null

## Puts a step into `order` after all it waits for, and what comes before it into `before`; false for a
## circle. A step on its way there holds null.
static func _visit(id: String, by: Dictionary, before: Dictionary, order: Array) -> bool:
	if before.has(id): return before[id] != null
	before[id] = null
	var all := []
	for parent: String in by[id].after:
		if not _visit(parent,by,before,order): return false
		for earlier: String in before[parent] + [parent]:
			if earlier not in all: all.append(earlier)
	before[id] = all
	order.append(by[id])
	return true

## The fingerprint of a recipe, which is Electron's for the same one.
static func fingerprint(recipe: Dictionary) -> String:
	var steps: Array = recipe.steps.map(func(step: Dictionary) -> Dictionary: return {"id":step.id, "kind":step.kind, "after":step.after})
	return JSON.stringify({"name":recipe.name, "steps":steps},"",false).sha256_text()

## Whether `id` is `target` or has to come after it.
static func comes_after(steps: Array, id: String, target: String, seen: Array = []) -> bool:
	if id == target: return true
	if id in seen: return false
	seen.append(id)
	return steps.any(func(step: Dictionary) -> bool: return step.id == id and step.after.any(func(earlier: String) -> bool: return comes_after(steps,earlier,target,seen)))

## The steps a step may be told to wait for.
static func choices(steps: Array, id: String) -> Array:
	var step: Dictionary = _named(steps,id)
	if step.kind == "check": return []
	return steps.filter(func(other: Dictionary) -> bool: return other.id != id and other.kind != "collect" and (other.id in step.after or not comes_after(steps,other.id,id))).map(func(other: Dictionary) -> String: return other.id)

## The three below change a recipe that is being edited; what comes of it is judged when it is saved.
static func turn(steps: Array, id: String, earlier: String) -> String:
	var step: Dictionary = _named(steps,id)
	if earlier in step.after: step.after.erase(earlier)
	elif step.after.size() >= WAITS: return "A step can wait for at most eight steps."
	else: step.after.append(earlier)
	return ""

## What waited for the step then waits for what the step waited for.
static func remove(steps: Array, id: String) -> bool:
	var step: Dictionary = _named(steps,id)
	if steps.size() <= FEWEST or step.kind not in ["verify","inspect","draft"] or (step.kind != "inspect" and steps.filter(func(other: Dictionary) -> bool: return other.kind == step.kind).size() == 1): return false
	var next := {}
	for other: Dictionary in steps:
		if id not in other.after: continue
		var waits := []
		for earlier: String in other.after:
			for one: String in (step.after if earlier == id else [earlier]):
				if one not in waits: waits.append(one)
		if waits.size() > WAITS: return false
		next[other.id] = waits
	steps.erase(step)
	for other: Dictionary in steps:
		if next.has(other.id): other.after = next[other.id]
	return true

static func removable(steps: Array, id: String) -> bool:
	return remove(steps.duplicate(true),id)

## Adds a step between the check and the review, or, for a draft, between the review and the collection.
## Its name comes back, or nothing when there is no room.
static func add(steps: Array, kind: String) -> String:
	var from := steps.filter(func(step: Dictionary) -> bool: return step.kind == ("review" if kind == "draft" else "check"))
	var to := steps.filter(func(step: Dictionary) -> bool: return step.kind == ("collect" if kind == "draft" else "review"))
	if from.is_empty() or to.is_empty() or steps.size() >= LIMIT or to[0].after.size() >= WAITS: return ""
	var id := kind
	var number := 2
	while steps.any(func(step: Dictionary) -> bool: return step.id == id):
		id = "%s-%d" % [kind,number]
		number += 1
	steps.append({"id":id, "kind":kind, "after":[from[0].id]})
	to[0].after.append(id)
	return id

static func _named(steps: Array, id: String) -> Dictionary:
	return steps[steps.find_custom(func(step: Dictionary) -> bool: return step.id == id)]

## What each step of a run came to: {id: {"status", "reason", ...}}, in the order in which it was settled.
## `made` is what the sample check found, and `decision` is null while the review waits.
static func settle(recipe: Dictionary, made: Dictionary, check: int, run: int, decision: Variant) -> Dictionary:
	var record := {}
	_advance(record,recipe,made,check,run)
	var review: String = recipe.steps.filter(func(step: Dictionary) -> bool: return step.kind == "review")[0].id
	if decision != null and record.get(review,{}).get("status") == "waiting":
		record[review] = {"status":{"approved":"done", "declined":"denied", "changed":"failed"}[decision], "reason":REASONS[decision]}
		_advance(record,recipe,made,check,run)
	return record

static func _advance(record: Dictionary, recipe: Dictionary, made: Dictionary, check: int, run: int) -> void:
	for step: Dictionary in recipe.steps:
		if record.has(step.id): continue
		var states: Array = step.after.map(func(id: String) -> String: return record.get(id,{}).get("status",""))
		if states.any(func(state: String) -> bool: return state in ["failed","denied","skipped"]):
			record[step.id] = {"status":"skipped", "reason":REASONS.skipped}
			continue
		if states.any(func(state: String) -> bool: return state != "done"): continue
		match step.kind:
			"check": record[step.id] = {"status":"done" if made.status == "review" else "failed", "reason":"The check came to: %s." % made.status}
			"inspect": record[step.id] = {"status":"done", "reason":"Made-up sample only; no network, and nothing written to an original."}
			"verify": record[step.id] = {"status":"done" if _verified(made) else "failed", "reason":"One missing link, all links there after the patch, and the others as they were."}
			"review": record[step.id] = {"status":"waiting", "reason":REASONS.waiting}
			"draft": record[step.id] = {"status":"done", "reason":"", "markdown":_markdown(made,check,run)}
			"collect": record[step.id] = {"status":"done", "reason":"Drafts collected: " + ", ".join(PackedStringArray(recipe.steps.filter(func(other: Dictionary) -> bool: return other.kind == "draft").map(func(other: Dictionary) -> String: return other.id)))}

static func _verified(made: Dictionary) -> bool:
	if made.after == null or made.after.size() != made.before.size() or not made.patch is String or made.patch.length() <= 20: return false
	if made.before.filter(func(link: Dictionary) -> bool: return not link.exists).size() != 1 or made.after.any(func(link: Dictionary) -> bool: return not link.exists): return false
	return range(made.before.size()).all(func(at: int) -> bool: return made.before[at].line == made.after[at].line and (not made.before[at].exists or made.before[at].target == made.after[at].target))

static func _markdown(made: Dictionary, check: int, run: int) -> String:
	return "\n".join(["# Documentation handoff","","Draft for human review. No changes were applied.","","- Verified receipt #%d" % check,
		"- Broken documentation links before: %d" % made.before.filter(func(link: Dictionary) -> bool: return not link.exists).size(),
		"- Links verified in the proposed copy: %d" % made.after.size(),"- Review approval recorded in workflow #%d" % run,""])

## How a run stands, from how its collection does.
static func standing(recipe: Dictionary, record: Dictionary) -> String:
	return {"done":"complete", "skipped":"blocked"}.get(record.get(recipe.steps[-1].id,{}).get("status",""),"waiting")

## Every recipe and every run, newest first, each run with its steps.
func view() -> Dictionary:
	var now: Variant = _rows()
	if now == null: return _failure(UNREADABLE)
	var recipes: Array = now.recipes.duplicate()
	recipes.reverse()
	var runs: Array = now.runs.map(func(row: Dictionary) -> Dictionary:
		var recipe: Dictionary = now.recipes[row.recipe - 1]
		var made := Checks.stage(Checks.readme(row.sample),Checks.SAMPLES[row.sample].docs)
		var record := settle(recipe,made,row.check,row.id,row.decision)
		return row.merged({"made":made, "record":record, "standing":standing(recipe,record)}))
	runs.reverse()
	return {"ok":true, "recipes":recipes, "runs":runs}

## Saves a recipe as a new one, or as the next revision of `parent`. No saved recipe changes.
func save(raw: Variant, parent: Variant = null) -> Dictionary:
	var now: Variant = _rows()
	if now == null: return _failure(UNREADABLE)
	var recipe: Variant = normalize(raw)
	if recipe is String: return _failure(recipe)
	if parent != null and (not parent is int or parent < 1 or parent > now.recipes.size()): return _failure("Graph version not found.")
	if now.recipes.size() >= RECIPES: return _failure("This world reached its graph version limit.")
	var revision: int = 1 if parent == null else now.recipes[parent - 1].revision + 1
	now.recipes.append(recipe.merged({"id":now.recipes.size() + 1, "parent":parent, "revision":revision}))
	return {"ok":true, "id":now.recipes.size(), "revision":revision} if _save(now) else _failure("Could not save the recipe.")

## Runs a recipe once on one sample, up to the review. `reviewed` is the fingerprint of what was shown.
func start(id: int, reviewed: String, sample: String) -> Dictionary:
	var now: Variant = _rows()
	if now == null: return _failure(UNREADABLE)
	if _workbench.board.paused: return _failure("Dispatch is paused. Resume it on the task board first.")
	if id < 1 or id > now.recipes.size(): return _failure("Graph version not found.")
	if fingerprint(now.recipes[id - 1]) != reviewed: return _failure("Preview and approve the exact workflow revision first.")
	if not Checks.SAMPLES.has(sample): return _failure("Choose one of the samples.")
	var made: Variant = _checks.another(sample)
	if made is String: return _failure(made)
	now.last += 1
	now.runs.append({"id":now.last, "recipe":id, "sample":sample, "digest":Night.digest(sample), "check":made.checks[-1].id, "decision":null})
	return {"ok":true, "id":now.last} if _save(now,made) else _failure("Could not save the run.")

## The person's yes or no to the evidence of a run whose review waits.
func decide(id: int, approved: bool) -> Dictionary:
	var now: Dictionary = view()
	if not now.ok: return now
	if approved and _workbench.board.paused: return _failure("Dispatch is paused. Resume it on the task board first.")
	var rows: Dictionary = _rows()
	for at in rows.runs.size():
		if rows.runs[at].id != id or now.runs[-1 - at].standing != "waiting": continue
		rows.runs[at].decision = "changed" if rows.runs[at].digest != Night.digest(rows.runs[at].sample) else ("approved" if approved else "declined")
		return {"ok":true, "decision":rows.runs[at].decision} if _save(rows) else _failure("Could not save the decision.")
	return _failure("This review is no longer pending.")

## Saves a draft the person just read as a new file beside the local profile.
func save_draft(id: int, step: String, reviewed: String) -> Dictionary:
	var now := view()
	if not now.ok: return now
	for run: Dictionary in now.runs:
		if run.id == id and run.standing == "complete" and run.record.get(step,{}).get("markdown") == reviewed:
			return LocalReport.save(_profile,"workflow-draft-report-","workflow-%d-%s.md" % [id,step],reviewed)
	return _failure("Collect this run before exporting a draft.")

func clear() -> Dictionary:
	var now: Variant = _rows()
	if now == null: return _failure(UNREADABLE)
	now.recipes = []
	now.runs = []
	return {"ok":true} if _save(now) else _failure("Could not save the workflows.")

## This part of the profile without its runs, which name saved checks; nothing where there is none.
func cleared() -> Dictionary:
	var now: Variant = _rows()
	if now == null or not _profile.state.has(SECTION): return {}
	now.runs = []
	return {SECTION:_packed(now)}

func _save(now: Dictionary, made: Variant = null) -> bool:
	var sections := {SECTION:_packed(now)}
	if made != null: sections[Checks.SECTION] = made
	return _profile.set_values(sections) == OK

static func _packed(now: Dictionary) -> Dictionary:
	return {"last":now.last, "recipes":now.recipes.map(func(row: Dictionary) -> Dictionary: return {"parent":row.parent, "name":row.name, "steps":row.steps}), "runs":now.runs}

## A checked copy of what is saved, oldest first, or null when it cannot be read.
func _rows() -> Variant:
	var raw: Variant = _profile.state.get(SECTION,{"last":0, "recipes":[], "runs":[]})
	if not raw is Dictionary or raw.size() != 3 or not raw.get("recipes") is Array or not raw.get("runs") is Array or raw.recipes.size() > RECIPES or raw.runs.size() > Checks.LIMIT: return null
	var last := Night.whole(raw.get("last"),0,1000000000)
	var recipes := []
	for saved: Variant in raw.recipes:
		if not saved is Dictionary or saved.size() != 3 or not saved.has("parent"): return null
		var parent: Variant = saved.parent
		if parent != null:
			parent = Night.whole(parent,1,recipes.size())
			if parent < 0: return null
		var recipe: Variant = normalize({"name":saved.get("name"), "steps":saved.get("steps")})
		if recipe is String or recipe != {"name":saved.name, "steps":saved.steps}: return null
		recipes.append(recipe.merged({"id":recipes.size() + 1, "parent":parent, "revision":1 if parent == null else recipes[parent - 1].revision + 1}))
	var runs := []
	for saved: Variant in raw.runs:
		if not saved is Dictionary or saved.size() != 6 or not saved.has("decision"): return null
		var id := Night.whole(saved.get("id"),1 if runs.is_empty() else runs[-1].id + 1,last)
		var recipe := Night.whole(saved.get("recipe"),1,recipes.size())
		var check := Night.whole(saved.get("check"),1,Checks.LIMIT)
		if id < 0 or recipe < 0 or check < 0 or not saved.get("sample") is String or not Checks.SAMPLES.has(saved.sample) or not Night.is_digest(saved.get("digest")): return null
		if saved.decision != null and (not saved.decision is String or saved.decision not in DECISIONS): return null
		runs.append({"id":id, "recipe":recipe, "sample":saved.sample, "digest":saved.digest, "check":check, "decision":saved.decision})
	return null if last < 0 else {"last":last, "recipes":recipes, "runs":runs}

func _failure(message: String) -> Dictionary:
	return {"ok":false, "error":message}
