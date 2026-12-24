extends RefCounted
## Closing Shift's sample documentation check, as in the Electron edition's src/core/shift.js: find the
## one link that leads nowhere, and propose a patch when exactly one guide can stand in for it. The
## three samples and the Academy's three examples are fixed texts in this file. No file is read or
## written, there is no shell, network or model, and a patch is only shown. What is saved is which
## sample was checked and which guide was chosen; the evidence is worked out again each time.

const Exact = preload("res://src/exact_text.gd")
const LocalReport = preload("res://src/local_report.gd")
const SECTION := "guide_checks"
const LIMIT := 12
const FULL := "12 checks are kept. Clear them before the next one."
const UNREADABLE := "The saved guide checks cannot be read by this build, so they are left as they are."
const README := "# Closing Shift\n\nThe service desk opens at 11.\n[Opening checklist](%s)\n"
const STARTED := "# Getting Started\n\nWalk from the atrium to the shop.\n"
const SAMPLES := {
	"single":{"label":"Relay Electronics", "missing":"docs/start.md", "docs":{"docs/getting-started.md":STARTED}},
	"two":{"label":"After Hours Annex", "missing":"docs/start.md", "docs":{"docs/getting-started.md":STARTED, "docs/quick-start.md":"# Quick Start\n\nOpen the directory to find Customer Service.\n"}},
	"varied":{"label":"Directory Workshop", "missing":"docs/old-directory.md", "docs":{"docs/orientation.md":STARTED, "docs/repair-notes.md":"# Maintenance Notes\n\nFor the facilities team only.\n"}},
}
## Each example, and what the check must make of it: its verdict, how many links lead nowhere, and
## the whole text it must propose, if any.
const HOLDOUTS := [
	{"id":"observatory-renamed-guide", "label":"A renamed guide", "readme":"# Observatory\n\n[Status](docs/status.md) and [Visitor orientation](docs/retired.md)\n",
		"docs":{"docs/status.md":"# Status\n", "docs/visitor-orientation.md":"# Quick Start\n"},
		"expected":"# Observatory\n\n[Status](docs/status.md) and [Visitor orientation](docs/visitor-orientation.md)\n", "status":"review", "missing":1},
	{"id":"greenhouse-ambiguous-guides", "label":"Two guides that fit", "readme":"# Greenhouse\n\n[Entry](docs/retired.md)\n",
		"docs":{"docs/house-a.md":"# Getting Started\n", "docs/house-b.md":"# Quick Start\n"}, "expected":null, "status":"choice", "missing":1},
	{"id":"weather-station-multiple-missing", "label":"Two links that lead nowhere", "readme":"# Weather station\n\n[Reset](docs/retired-reset.md)\n[Prep](docs/retired-prep.md)\n",
		"docs":{"docs/walkthrough.md":"# Getting Started\n"}, "expected":null, "status":"blocked", "missing":2},
]

static var _link := RegEx.create_from_string("(?<!!)\\[[^\\]\\n]+\\]\\((docs/[a-z][a-z0-9-]{0,60}\\.md)\\)")
static var _title := RegEx.create_from_string("^# (Getting Started|Quick Start)\\s*$")

var _profile: RefCounted
var _workbench: RefCounted

func _init(profile: RefCounted, workbench: RefCounted) -> void:
	_profile = profile
	_workbench = workbench

static func readme(sample: String) -> String:
	return README % SAMPLES[sample].missing

## Every link to a guide, with its line, whether the guide is there, and where its address starts.
static func links(text: String, docs: Dictionary) -> Array:
	var found := []
	var lines := text.split("\n")
	for index in lines.size():
		for link: RegExMatch in _link.search_all(lines[index]):
			found.append({"line":index + 1, "target":link.get_string(1), "exists":docs.has(link.get_string(1)), "offset":link.get_start(1)})
	return found

## The verdict on one text and its guides: "review" with a patch, "choice" when several guides fit
## and none was chosen, or "blocked". A guide that does not fit is an empty answer.
static func stage(text: String, docs: Dictionary, choice: Variant = null) -> Dictionary:
	var before := links(text,docs)
	var broken := before.filter(func(link: Dictionary) -> bool: return not link.exists)
	var candidates := docs.keys().filter(func(path: String) -> bool: return _title.search(docs[path].split("\n")[0]) != null)
	candidates.sort()
	var staged := {"before":before, "after":null, "candidates":candidates, "patch":null, "proposed":null, "status":"blocked"}
	if broken.size() != 1 or candidates.is_empty(): return staged
	if choice != null and choice not in candidates: return {}
	if candidates.size() > 1 and choice == null:
		staged.status = "choice"
		return staged
	var target: String = candidates[0] if choice == null else choice
	var at: int = broken[0].line - 1
	var lines := text.split("\n")
	var old := lines[at]
	lines[at] = old.left(broken[0].offset) + target + old.substr(broken[0].offset + broken[0].target.length())
	var proposed := "\n".join(lines)
	staged.after = links(proposed,docs)
	if staged.after.size() != before.size() or staged.after.any(func(link: Dictionary) -> bool: return not link.exists): return staged
	var lead := PackedStringArray([" " + lines[at - 1]] if at > 0 else [])
	var tail := PackedStringArray([" " + lines[at + 1]] if at + 1 < lines.size() - 1 else [])
	var span := "%d,%d" % [at + 1 - lead.size(),lead.size() + tail.size() + 1]
	var patch := PackedStringArray(["diff --git a/README.md b/README.md","--- a/README.md","+++ b/README.md","@@ -%s +%s @@" % [span,span]])
	patch.append_array(lead)
	patch.append_array(["-" + old,"+" + lines[at]])
	patch.append_array(tail)
	staged.patch = "\n".join(patch) + "\n"
	staged.proposed = proposed
	staged.status = "review"
	return staged

## The check itself, held to three examples whose answers are written above. Nothing is saved.
static func holdouts() -> Array:
	return HOLDOUTS.map(func(example: Dictionary) -> Dictionary:
		var made := stage(example.readme,example.docs)
		var missing: int = made.before.filter(func(link: Dictionary) -> bool: return not link.exists).size()
		var ok: bool = made.status == example.status and missing == example.missing and made.proposed == example.expected and (made.patch == null) == (example.expected == null)
		return {"id":example.id, "label":example.label, "status":made.status, "ok":ok})

## Every saved check, newest first, with its evidence.
func view() -> Dictionary:
	var rows: Variant = _rows()
	if rows == null: return _failure(UNREADABLE)
	var told := []
	for row: Dictionary in rows:
		var made := row.merged(stage(readme(row.sample),SAMPLES[row.sample].docs,row.choice))
		made["chosen"] = null
		for later: Dictionary in rows:
			if later.parent == row.id: made.chosen = later.id
		told.push_front(made)
	return {"ok":true, "checks":told}

func run(sample: String) -> Dictionary:
	if not SAMPLES.has(sample): return _failure("Choose one of the samples.")
	return _add(sample,null,null)

## A guide for a check that found several. Asking for the same one again changes nothing.
func choose(id: int, guide: String) -> Dictionary:
	var now := view()
	if not now.ok: return now
	for row: Dictionary in now.checks:
		if row.id != id: continue
		if row.status != "choice" or guide not in row.candidates: break
		for later: Dictionary in now.checks:
			if later.parent == id: return {"ok":true, "id":later.id} if later.choice == guide else _failure("A different choice was already saved.")
		return _add(row.sample,id,guide)
	return _failure("That choice does not match this check.")

## Saves the patch the user just read as a new file beside the local profile, for Git to apply to a copy of
## that README. Nothing is ever applied here, and an earlier file is never overwritten.
func save_patch(id: int, reviewed: String) -> Dictionary:
	var now := view()
	if not now.ok: return now
	for row: Dictionary in now.checks:
		if row.id == id and row.patch == reviewed: return LocalReport.save(_profile,"guide-patch-report-","closing-shift.patch",reviewed)
	return _failure("This patch is not the one of a saved check.")

## Clears the checks, together with other parts of the profile that name them.
func clear(others: Dictionary = {}) -> Dictionary:
	if _rows() == null: return _failure(UNREADABLE)
	return {"ok":true} if _profile.set_values(others.merged({SECTION:{"checks":[]}})) == OK else _failure("Could not save the checks.")

func _add(sample: String, parent: Variant, choice: Variant) -> Dictionary:
	if _rows() != null and _workbench.board.paused: return _failure("Dispatch is paused. Resume it on the task board first.")
	var made: Variant = another(sample,parent,choice)
	if made is String: return _failure(made)
	return {"ok":true, "id":made.checks[-1].id} if _profile.set_value(SECTION,"",made) == OK else _failure("Could not save the check.")

## The checks with one more at their end, for guide_night.gd to save together with its own part, or
## why there cannot be one more.
func another(sample: String, parent: Variant = null, choice: Variant = null) -> Variant:
	var rows: Variant = _rows()
	if rows == null: return UNREADABLE
	if rows.size() >= LIMIT: return FULL
	rows.append({"id":rows.size() + 1, "sample":sample, "parent":parent, "choice":choice})
	return {"checks":rows}

## A checked copy of what is saved, oldest first, or null when it cannot be read.
func _rows() -> Variant:
	var raw: Variant = _profile.state.get(SECTION,{"checks":[]})
	if not raw is Dictionary or raw.size() != 1 or not raw.get("checks") is Array or raw.checks.size() > LIMIT: return null
	var rows := []
	for saved: Variant in raw.checks:
		var id := rows.size() + 1
		if not saved is Dictionary or saved.size() != 4 or not Exact.is_number(saved.get("id"),id) or not saved.get("sample") is String or not SAMPLES.has(saved.sample): return null
		if not saved.has("parent") or not saved.has("choice"): return null
		var parent: Variant = null
		if saved.parent != null or saved.choice != null:
			for row: Dictionary in rows:
				if Exact.is_number(saved.parent,row.id) and row.sample == saved.sample and row.parent == null: parent = row.id
			if parent == null or not saved.choice is String: return null
			if rows.any(func(row: Dictionary) -> bool: return row.parent == parent): return null
			if stage(readme(saved.sample),SAMPLES[saved.sample].docs).status != "choice" or stage(readme(saved.sample),SAMPLES[saved.sample].docs,saved.choice).is_empty(): return null
		rows.append({"id":id, "sample":saved.sample, "parent":parent, "choice":saved.choice})
	return rows

func _failure(message: String) -> Dictionary:
	return {"ok":false, "error":message}
