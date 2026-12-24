extends RefCounted
## The Research Lab: four experiments on fixed samples, a port of the Electron edition's
## src/core/colony-research.js. tests/fixtures/research-parity.json holds both editions to the
## same evidence. An experiment reads and writes nothing of the person's: it starts no model and no
## task, and its samples are the lists below. Only which result was made, and which was kept, is
## saved; its evidence is worked out again from the version it was made with. Not ported: the
## timings, and the places in the Electron edition that use a kept result.

const Exact = preload("res://src/exact_text.gd")
const SECTION := "research_lab"
const VERSION := 1
const UNREADABLE := "The saved research uses a format this build cannot read. Nothing was changed."
const CHANGED := "The research result changed. Open the current result first."
const PROGRAMS := {
	"memory": {"title":"Memory retrieval", "artifact":"Archive search preset",
		"scope":"Ten fixed questions against ten made-up lines, ranked by the words they share. Your Archive is not read."},
	"automation": {"title":"Automation recovery", "artifact":"Review-gated workflow recipe",
		"scope":"A scratch list meets missing, unapproved and repeated requests, and one interrupted after its effect. Nothing is sent.",
		"copy":"Manual trigger only. Review the requested input before work; after an interruption, inspect the receipt before retrying. Never repeat an external action automatically."},
	"transit": {"title":"Transit layout", "artifact":"Botanical ⇄ Hypernet walking shortcut (simulation)",
		"scope":"The same six simulated trips on two layouts, by distance and by who passes through. The mall's own layout stays as it is."},
	"crew": {"title":"Crew review", "artifact":"Reviewer pairing checklist",
		"scope":"Fixed review tags check five made-up issues. These are checklists, not the work of an agent.",
		"copy":"Reviewer A: check both original and renamed links. Reviewer B: check heading order, table of contents and review ownership. Compare findings before accepting."},
}
const SOURCES := [
	["directory","brass directory maps mall fountain","brass directory"],
	["plant","violet orchid garden lamp","violet orchid"],
	["elevator","freight elevator safety schedule","freight elevator"],
	["marker","garden fountain afterhours switch","garden fountain"],
	["poster","midnight cinema poster train","midnight cinema"],
	["manual","elevator brass lock inspection","brass lock"],
	["dome","planetarium skylight shutter wiring","planetarium skylight"],
	["tickets","transit punched ticket silver","punched ticket"],
	["transfer","glass shuttle transfer hours","glass shuttle"],
	["bridge","service bridge west platform","service bridge"],
]
const ISSUES := [
	["link","README contains a link to a removed guide","links"],
	["heading","The guide skips an outline level","structure"],
	["owner","A change has no designated reviewer","ownership"],
	["stale","A cross-reference points to a renamed file","links"],
	["toc","The index and outline disagree","structure"],
]
const WALKS := [["residential","nexus",5],["botanical","nexus",6],["hypernet","nexus",5],["residential","botanical",4]]
const SHORTCUT := ["botanical","hypernet",3]
const TRIPS := [["residential","hypernet"],["botanical","hypernet"],["botanical","hypernet"],["hypernet","residential"],["botanical","nexus"],["hypernet","botanical"]]

var _profile: RefCounted

func _init(profile: RefCounted) -> void:
	_profile = profile

## Every program with its current result and the kept one, each with its evidence. Saves nothing.
func view() -> Dictionary:
	var rows: Variant = _rows()
	if rows == null: return _failure(UNREADABLE)
	var programs: Array[Dictionary] = []
	for id: String in PROGRAMS:
		var row: Dictionary = rows.get(id,{})
		var program: Dictionary = PROGRAMS[id].duplicate()
		program.merge({"id":id, "report":{}, "kept":{}})
		for part: String in ["report","kept"]:
			if not row.has(part): continue
			program[part] = evidence(id)
			program[part].merge(row[part])
		programs.append(program)
	return {"ok":true, "programs":programs}

## Where the garden shortcut leads from this district while the transit layout is kept, or nothing.
func shortcut(district: String) -> String:
	var rows: Variant = _rows()
	if rows == null or not rows.get("transit",{}).has("kept"): return ""
	return {"botanical":"hypernet", "hypernet":"botanical"}.get(district,"")

## Make a result. A kept one stays until it is rolled back or another is kept.
func run(id: String) -> Dictionary:
	return _change(id,func(row: Dictionary) -> bool:
		row.report = {"id":Crypto.new().generate_random_bytes(8).hex_encode(), "version":VERSION}
		return true)

func keep(id: String, result: String) -> Dictionary:
	return _change(id,func(row: Dictionary) -> bool:
		if row.get("report",{}).get("id") != result: return false
		row.kept = row.report.duplicate()
		return true)

func discard(id: String, result: String) -> Dictionary:
	return _change(id,func(row: Dictionary) -> bool:
		if row.get("report",{}).get("id") != result: return false
		return row.erase("report"))

func roll_back(id: String, result: String) -> Dictionary:
	return _change(id,func(row: Dictionary) -> bool:
		if row.get("kept",{}).get("id") != result: return false
		return row.erase("kept"))

## What an experiment finds: two ways of doing one thing, and every case of both.
static func evidence(id: String) -> Dictionary:
	match id:
		"memory": return _compare("Top result","Top three results",_retrieval(1),_retrieval(3))
		"automation": return _compare("Naive retry","Reviewed + idempotent retry",_retries(false),_retries(true))
		"transit": return _compare("Original concourse","Garden shortcut",_walks(WALKS),_walks(WALKS + [SHORTCUT]))
		"crew":
			var one := _review(["links"])
			var pair := _review(["links","structure","ownership"])
			var found := _compare("One reviewer: links","Pair: links + structure + ownership",one,pair)
			found.cases.append({"label":"Review effort (scripted)", "source":null, "expected":null,
				"baseline":["5 criterion checks","%d issues missed" % (one.size() - int(found.baseline_passed))],
				"variant":["15 criterion checks across two roles","%d issues missed" % (pair.size() - int(found.variant_passed))],
				"baseline_ok":null, "variant_ok":null})
			return found
	return {}

static func _compare(baseline: String, variant: String, first: Array, second: Array) -> Dictionary:
	var cases := []
	var passed := [0,0]
	for index in first.size():
		var a: Dictionary = first[index]
		var b: Dictionary = second[index]
		passed[0] += int(a.ok)
		passed[1] += int(b.ok)
		cases.append({"label":a.label, "source":a.get("source"), "expected":a.get("expected"), "baseline":a.hits, "variant":b.hits, "baseline_ok":a.ok, "variant_ok":b.ok})
	return {"baseline":baseline, "variant":variant, "baseline_passed":passed[0], "variant_passed":passed[1], "cases":cases}

## The ten questions, each answered with at most `limit` of the ten lines. The rank is the one the
## Electron edition's index gives (BM25 with k1 1.2 and b 0.75), and equal lines go by name.
static func _retrieval(limit: int) -> Array:
	var length := 0.0
	for source: Array in SOURCES: length += source[1].split(" ").size()
	length /= SOURCES.size()
	var rows := []
	for asked: Array in SOURCES:
		var ranked := []
		for source: Array in SOURCES:
			var words: PackedStringArray = source[1].split(" ")
			var score := 0.0
			for word: String in asked[2].split(" "):
				var here := float(words.count(word))
				if here == 0.0: continue
				var lines := SOURCES.filter(func(other: Array) -> bool: return word in other[1].split(" ")).size()
				var weight := maxf(log((SOURCES.size() - lines + 0.5) / (lines + 0.5)),0.000001)
				score += weight * here * 2.2 / (here + 1.2 * (0.25 + 0.75 * words.size() / length))
			if score > 0.0: ranked.append([score,source[0]])
		ranked.sort_custom(func(a: Array, b: Array) -> bool: return a[1] < b[1] if is_equal_approx(a[0],b[0]) else a[0] > b[0])
		var hits := ranked.slice(0,limit).map(func(row: Array) -> String: return row[1])
		rows.append({"label":asked[2], "source":asked[1], "expected":asked[0], "hits":hits, "ok":asked[0] in hits})
	return rows

## Six requests against a scratch list of effects, that never leaves this function.
static func _retries(gated: bool) -> Array:
	var effects := PackedStringArray()
	var rows := []
	for step: Array in [["Valid input","a",true,false,true],["Missing input","",true,false,true],["Unapproved input","b",false,false,gated],
			["Interrupted after simulated effect","c",true,true,true],["Retry same fixture","c",true,false,true],["Duplicate approval","a",true,false,true]]:
		var said := "Interrupted after effect" if step[3] else "Complete"
		if step[1] == "": said = "Invalid input: no effect"
		elif gated and not step[2]: said = "Held for review"
		elif not gated: effects.append("%s:%d" % [step[1],effects.size()])
		elif step[1] not in effects: effects.append(step[1])
		rows.append({"label":step[0], "hits":[said], "ok":step[4]})
	rows.append({"label":"Unique effects", "hits":["%d writes total; expected 2" % effects.size()], "ok":effects.size() == 2})
	return rows

## The six trips, each by its shortest way, in tiles.
static func _walks(ways: Array) -> Array:
	var rows := []
	var passed := {}
	var tiles := 0
	for trip: Array in TRIPS:
		var open := [[0,[trip[0]]]]
		var seen := {}
		while not open.is_empty():
			var nearest := 0
			for index in open.size():
				if open[index][0] < open[nearest][0]: nearest = index
			var walked: Array = open.pop_at(nearest)
			var at: String = walked[1][-1]
			if seen.has(at): continue
			seen[at] = true
			if at == trip[1]:
				for place: String in walked[1].slice(1,-1): passed[place] = passed.get(place,0) + 1
				tiles += walked[0]
				rows.append({"label":"%s to %s" % trip, "hits":[" → ".join(PackedStringArray(walked[1])),"%d tiles" % walked[0]], "ok":true})
				break
			for way: Array in ways:
				if at == way[0]: open.append([walked[0] + way[2],walked[1] + [way[1]]])
				elif at == way[1]: open.append([walked[0] + way[2],walked[1] + [way[0]]])
	var most := 0
	for count: int in passed.values(): most = maxi(most,count)
	rows.append({"label":"Shift totals", "hits":["%d walking tiles" % tiles,"Peak intermediate footfall: %d" % most], "ok":true})
	return rows

static func _review(kinds: Array) -> Array:
	return ISSUES.map(func(issue: Array) -> Dictionary:
		return {"label":issue[0], "source":issue[1], "expected":issue[2], "hits":[issue[2]] if issue[2] in kinds else [], "ok":issue[2] in kinds})

func _change(id: String, act: Callable) -> Dictionary:
	if not PROGRAMS.has(id): return _failure("Choose a research program.")
	var rows: Variant = _rows()
	if rows == null: return _failure(UNREADABLE)
	var row: Dictionary = rows.get(id,{})
	if not act.call(row): return _failure(CHANGED)
	if row.is_empty(): rows.erase(id)
	else: rows[id] = row
	return {"ok":true} if _profile.set_value(SECTION,"",rows) == OK else _failure("Could not save the research.")

## A checked copy of what is saved, or null when it cannot be read.
func _rows() -> Variant:
	var raw: Variant = _profile.state.get(SECTION,{})
	if not raw is Dictionary: return null
	var rows := {}
	for id: Variant in raw:
		var row: Variant = raw[id]
		if not PROGRAMS.has(id) or not row is Dictionary or row.is_empty(): return null
		rows[id] = {}
		for part: Variant in row:
			var made: Variant = row[part]
			if part not in ["report","kept"] or not made is Dictionary or made.size() != 2 or not Exact.is_number(made.get("version"),VERSION): return null
			var name: Variant = made.get("id")
			if not name is String or name.length() != 16 or not name.is_valid_hex_number(): return null
			rows[id][part] = {"id":name, "version":VERSION}
	return rows

func _failure(message: String) -> Dictionary:
	return {"ok":false, "error":message}
