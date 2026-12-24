extends RefCounted
## The optional case of the missing Platform 13: fixed fiction from data/platform13.json and a few
## saved numbers of progress, as in the Electron edition's src/core/casebook.js. It reads no other
## file, no clock and no network, and starts nothing. A profile that never opened the case has
## nothing of it, and one part this build cannot read is told and left alone.

const Exact = preload("res://src/exact_text.gd")
const SECTION := "casebook"
const TICKETS := ["booth","taken","placed"]
const START := {"ticket":"booth", "lead_where":0, "lead_when":0, "lead_how":0, "rode":0, "ending":null, "shelved":0}
const UNREADABLE := "The saved case cannot be read by this build, so it is left as it is."
const FOR_THE_TICKET := "The directory lists twelve districts. The ticket is the size of the blank strip between Botanical and Hypernet."
const FOR_THE_TRAIN := "Three things are in the casebook: a map fragment, a time stamp and a punched ticket. The rain garden lookout is where it rains indoors."

static var _story: Dictionary

var _profile: RefCounted

func _init(profile: RefCounted) -> void:
	_profile = profile

static func story() -> Dictionary:
	if _story.is_empty(): _story = JSON.parse_string(FileAccess.get_file_as_string("res://data/platform13.json"))
	return _story

## The saved case, the untouched one when there is none, or null when it cannot be read.
func row() -> Variant:
	return read(_profile.state.get(SECTION,START))

static func read(raw: Variant) -> Variant:
	if not raw is Dictionary or raw.size() != START.size() or not raw.get("ticket") in TICKETS: return null
	var checked := {"ticket":raw.ticket}
	for lead: Dictionary in story().leads:
		var solved: Variant = _whole(raw.get("lead_" + lead.id),lead.steps.size())
		if solved == null: return null
		checked["lead_" + lead.id] = solved
	for flag: String in ["rode","shelved"]:
		checked[flag] = _whole(raw.get(flag),1)
		if checked[flag] == null: return null
	if not raw.has("ending") or (raw.ending != null and (not raw.ending is String or not story().endings.has(raw.ending))): return null
	checked["ending"] = raw.ending
	return checked

static func _whole(number: Variant, most: int) -> Variant:
	for value in most + 1:
		if Exact.is_number(number,value): return value
	return null

## What can be done now, and in which district. A choice is listed without its answer.
static func open(now: Dictionary) -> Array:
	if now.shelved: return []
	if now.ticket == "booth": return [_move("hypernet",null,"Take the ticket from the booth","A ticket is waiting at the ticket booth.",null)]
	if now.ticket == "taken": return [_move("nexus",null,"Place the ticket over the directory",FOR_THE_TICKET,null)]
	var moves := []
	for lead: Dictionary in story().leads:
		if now["lead_" + lead.id] == lead.steps.size(): continue
		var next: Dictionary = lead.steps[now["lead_" + lead.id]]
		moves.append(_move(next.at,lead.id,next.label,next.prompt,next.options))
	if moves.is_empty(): moves.append(_move("botanical",null,"Replay closing time again" if now.rode else "Replay closing time",FOR_THE_TRAIN,null))
	return moves

static func _move(at: String, lead: Variant, label: String, prompt: String, options: Variant) -> Dictionary:
	return {"at":at, "n":story().places[at][0], "place":story().places[at][1], "lead":lead, "label":label, "prompt":prompt, "options":options}

## One move in the case, from one state to the next. A wrong pick changes nothing and costs nothing.
static func step(now: Dictionary, input: Dictionary) -> Dictionary:
	match input.get("do"):
		"shelve": return _to(now,{"shelved":1},"The case is put away. Nothing is lost; reopen it from the casebook.")
		"reopen": return _to(now,{"shelved":0},"The case is open again.")
		"reset": return _to(now,START,"The case starts over. The ticket is back at the booth.")
	if now.shelved: return _no("The case is put away. Reopen it from the casebook first.")
	if input.get("do") == "end":
		if not now.rode: return _no("The stop is decided after the last train. Replay closing time first.")
		if not story().endings.has(input.get("choice")): return _no("Choose the night market or the quiet garden.")
		return _to(now,{"ending":input.choice},story().endings[input.choice][1])
	if input.get("do") != "act": return _no("That is not part of the case.")
	if not story().places.has(input.get("at")): return _no("Name a district.")
	var here := open(now).filter(func(move: Dictionary) -> bool: return move.at == input.at)
	if here.is_empty(): return _no("Nothing in the case waits at %s right now." % story().places[input.at][1])
	if now.ticket == "booth": return _to(now,{"ticket":"taken"},"You take the ticket from the booth. It is dated tomorrow. It is always dated tomorrow.")
	if now.ticket == "taken": return _to(now,{"ticket":"placed"},"You lay the ticket over the directory. The blank strip between Botanical and Hypernet turns silver. Three leads open: Where, When and How, in any order.")
	if here[0].lead == null: return _to(now,{"rode":1},"Closing time replays at the rain garden lookout. The train toward 12 is boarding, and the scene is in the casebook.")
	var lead: Dictionary = story().leads.filter(func(one: Dictionary) -> bool: return one.id == here[0].lead)[0]
	var at: int = now["lead_" + lead.id]
	var found: Dictionary = lead.steps[at]
	if found.options != null:
		if not found.options.any(func(option: Dictionary) -> bool: return option.id == input.get("pick")): return _no("Pick one of the choices shown.")
		if input.pick != found.answer: return _to(now,{},"Not that one. Nothing is lost; look again.")
	var said: String = found.found
	if at + 1 == lead.steps.size(): said += " In the casebook: %s." % str(lead.item[0]).to_lower()
	return _to(now,{"lead_" + lead.id:at + 1},said)

static func _to(now: Dictionary, change: Dictionary, said: String) -> Dictionary:
	return {"ok":true, "row":now.merged(change,true), "said":said}

static func _no(message: String) -> Dictionary:
	return {"ok":false, "error":message}

## The scene at the end, whole: nothing in it is timed and nothing waits. June lends the voice, as
## the first of the crew does in the Electron edition.
static func scene() -> Array:
	return ["Closing time, replayed. The last train toward 12 pulls in at the rain garden lookout, where it rains indoors.",
		"You hold the ticket blank side up. The reader takes it.",
		"The cabin lights go out for 47 seconds of story time. None of yours: nothing is timed and nothing waits.",
		"You put a hand to the wet window. The doors open onto a food court.",
		"A woman in a paper crown lowers her sign. She has June’s voice.",
		"“You’re here. We’ve been waiting thirteen years.”"]

## Takes the move and saves it. What changes nothing saves nothing.
func act(input: Dictionary) -> Dictionary:
	var now: Variant = row()
	if now == null: return _no(UNREADABLE)
	var result := step(now,input)
	if not result.ok or result.row == now: return result
	return result if _profile.set_value(SECTION,"",result.row) == OK else _no("Could not save the case.")
