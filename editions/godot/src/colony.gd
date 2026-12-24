extends RefCounted
## Greenhouse colony simulation: a small port of the Electron edition's colony.
## Everything here is a game: needs, duties, jobs, stock and events. The task board is read
## to see who has a task running and is never changed. Nothing runs in the background and
## looking saves nothing: the clock starts, the ticks owed since the last save are run, and a
## job changes only when asked. Factions (src/factions.gd) are formed only when asked, and are saved
## beside the colony. A task that ended for one of the crew is heard of once, when the colony next
## changes. Travelers on staff may join as guests, and one who leaves the staff leaves the colony.
## Each saved Crew chat reply is company for whoever gave it. Not ported: that the model is told of moods here.

const Exact = preload("res://src/exact_text.gd")
const Multiverse = preload("res://src/multiverse.gd")
const Workbench = preload("res://src/workbench.gd")
const Factions = preload("res://src/factions.gd")
const CustomCrew = preload("res://src/custom_crew.gd")
const SECTION := "colony_sim"
## What the colony has heard of, once there is any: the numbers of the ended tasks, and for each of the
## crew when the last crew chat reply was saved.
const HEARD := "colony_heard"
const TICK_SECONDS := 30.0
const CATCH_UP := 120
const EVENT_KEEP := 12
const EVENT_TEXT_LIMIT := 240
const TICK_LIMIT := 1.0e12
const JOBS := {"auto":"Role default", "hydroponics":"Hydroponics", "generator":"Generator", "workshop":"Workshop", "archive":"Archive"}
const ROLE_JOB := {"Archivist":"archive", "Engineer":"workshop", "Reviewer":"generator"}
const DUTIES := {"work":"on a real task", "job":"at their job", "rest":"resting", "socialize":"socializing", "wander":"wandering"}
const NEEDS := ["energy", "mood", "social"]
const STOCK := ["rations", "power", "parts"]
const UNREADABLE := "The saved colony uses a format this build cannot read. Nothing was changed."
const NOT_STARTED := "Start the colony clock first."
const NOT_FORMED := "Form the factions first."
const NOBODY := "Choose somebody in this colony."
const NO_GUEST := "Choose a traveler on staff who is not in this colony."

var _profile: RefCounted
var _board: RefCounted
## Seconds since 1970 on this device. Tests pass their own.
var clock: Callable

func _init(profile: RefCounted, board: RefCounted = null, time: Callable = Callable()) -> void:
	_profile = profile
	_board = board
	clock = time
	if not clock.is_valid():
		clock = func() -> float: return Time.get_unix_time_from_system()

## The colony as saved, with what is owed now. Saves nothing.
func view() -> Dictionary:
	var data := _snapshot()
	if data.is_empty(): return _failure(UNREADABLE)
	var started := _started()
	var owed := 0
	var dropped := 0
	var behind := false
	if started:
		var elapsed := float(clock.call()) - float(data.at)
		behind = elapsed < 0.0
		if not behind:
			var due := _due(elapsed)
			owed = mini(due,CATCH_UP)
			dropped = due - owed
	var busy := working()
	var rows: Array[Dictionary] = []
	for id: String in data.crew:
		var member: Dictionary = data.crew[id]
		rows.append({"id":id, "name":_named(data,id), "role":role(id), "guest":not Multiverse.CREW.has(id), "working":id in busy,
			"duty":member.duty, "job":member.job, "energy":member.energy, "mood":member.mood, "social":member.social})
	return {"ok":true, "started":started, "tick":data.tick, "stock":data.stock, "crew":rows, "events":data.events, "factions":data.factions,
		"waiting":_staff().filter(func(row: Dictionary) -> bool: return not data.crew.has(row.id)), "owed":owed, "dropped":dropped, "behind":behind}

## Save the starting colony and begin counting ticks from now.
func start() -> Dictionary:
	var data := _snapshot()
	if data.is_empty(): return _failure(UNREADABLE)
	if _started(): return {"ok":true}
	data.at = float(clock.call())
	# What ended before the colony began is no news to it.
	data.heard.tasks = _ended().map(func(job: Dictionary) -> int: return int(job.id))
	for id: String in data.crew: _talks(data.heard.talks,id)
	return _store(data,{"ok":true})

## Run the ticks owed since the last save: one for every 30 seconds, at most 120. With the
## device clock behind the last tick, nothing is run and the count starts again from now.
func catch_up() -> Dictionary:
	var data := _snapshot()
	if data.is_empty(): return _failure(UNREADABLE)
	if not _started(): return _failure(NOT_STARTED)
	var settled := _settle(data)
	var result := {"ok":true, "ticks":settled.ticks, "dropped":settled.dropped}
	return _store(data,result) if settled.changed else result

## Give one crew member a job. The ticks already owed are run with the old job first.
func assign_job(id: String, job: String) -> Dictionary:
	if not JOBS.has(job): return _failure("Choose a colony job.")
	var data := _snapshot()
	if data.is_empty(): return _failure(UNREADABLE)
	if not _started(): return _failure(NOT_STARTED)
	if not data.crew.has(id): return _failure(NOBODY)
	var settled := _settle(data)
	if data.crew[id].job == job and not settled.changed: return {"ok":true}
	data.crew[id].job = job
	return _store(data,{"ok":true})

## Take a traveler on staff into the colony, or let one go. It is a game: neither changes their
## work, their permissions or where they are.
func invite(id: String) -> Dictionary:
	return _of_factions(false,func(data: Dictionary) -> String:
		if data.crew.has(id) or not data.names.has(id): return NO_GUEST
		data.crew[id] = _newcomer()
		_talks(data.heard.talks,id)
		if not data.factions.is_empty(): Factions.welcome(data.factions,id)
		return "")

func see_off(id: String) -> Dictionary:
	return _of_factions(false,func(data: Dictionary) -> String:
		if Multiverse.CREW.has(id) or not data.crew.has(id): return NOBODY
		data.crew.erase(id)
		if not data.factions.is_empty(): data.factions.members.erase(id)
		return "")

## Give the colony its first three factions, each with one of the crew. The ticks already owed are
## run without them first.
func form_factions() -> Dictionary:
	return _of_factions(false,func(data: Dictionary) -> String:
		if not data.factions.is_empty(): return "The factions are formed already."
		data.factions = Factions.fresh()
		for id: String in data.crew:
			if not Multiverse.CREW.has(id): Factions.welcome(data.factions,id)
		return "")

func found_faction(name: String, motto: String) -> Dictionary:
	name = name.strip_edges()
	motto = motto.strip_edges()
	return _of_factions(true,func(data: Dictionary) -> String:
		var refused := Factions.refusal(data.factions,name,motto)
		if not refused.is_empty(): return refused
		Factions.add(data.factions,name,motto)
		_tell(data,"A new faction formed: %s." % name)
		return "")

func join_faction(id: String, faction: String) -> Dictionary:
	return _of_factions(true,func(data: Dictionary) -> String:
		if not data.crew.has(id): return NOBODY
		if not data.factions.list.any(func(row: Dictionary) -> bool: return row.id == faction): return "Choose a faction in this colony."
		data.factions.members[id] = faction
		return "")

## A truce is bought with rations, so it is a choice with a cost and not a free reset.
func host_feast(a: String, b: String) -> Dictionary:
	return _of_factions(true,func(data: Dictionary) -> String:
		if not data.factions.relations.has(Factions.pair(a,b)): return "Choose two different factions."
		if data.stock.rations < Factions.FEAST: return "A truce feast needs %d rations." % int(Factions.FEAST)
		data.stock.rations -= Factions.FEAST
		Factions.bump(data.factions,a,b,15.0)
		var two := Factions.pair(a,b).split("|")
		_tell(data,"You hosted a truce feast for %s and %s." % [Factions.name_of(data.factions,two[0]),Factions.name_of(data.factions,two[1])])
		return "")

## Runs the ticks owed, then `act` on the colony, and saves both together. `act` says why not.
func _of_factions(formed: bool, act: Callable) -> Dictionary:
	var data := _snapshot()
	if data.is_empty(): return _failure(UNREADABLE)
	if not _started(): return _failure(NOT_STARTED)
	if formed and data.factions.is_empty(): return _failure(NOT_FORMED)
	_settle(data)
	var refused: String = act.call(data)
	return _store(data,{"ok":true}) if refused.is_empty() else _failure(refused)

static func _tell(data: Dictionary, text: String) -> void:
	data.events.append({"tick":int(data.tick), "text":text})
	while data.events.size() > EVENT_KEEP: data.events.pop_front()

## Crew with a task running on the task board. Read only.
func working() -> Array[String]:
	var busy: Array[String] = []
	if _board == null: return busy
	for job: Variant in _board.tasks():
		if not job is Dictionary or job.get("state") != "running": continue
		var id := str(job.get("crew","")).to_lower()
		if id not in busy: busy.append(id)
	return busy

func _ended() -> Array:
	return [] if _board == null else _board.tasks().filter(func(job: Variant) -> bool: return job is Dictionary and job.get("state") in ["done","failed","cancelled"] and _whole(job.get("id")))

## Each task that ended since the last time is heard of once. A finished one lifts the mood of whoever did
## it, a failed one lowers it, and work handed on between two factions brings those closer. It tells
## what is on the task board and changes nothing there.
func _hear(data: Dictionary) -> bool:
	var ended := _ended()
	var news := false
	for job: Dictionary in ended:
		if int(job.id) in data.heard.tasks: continue
		news = true
		var id := str(job.get("crew","")).to_lower()
		if job.state == "cancelled" or not data.crew.has(id): continue
		var done: bool = job.state == "done"
		data.crew[id].mood = clampf(float(data.crew[id].mood) + (20.0 if done else -8.0),0.0,100.0)
		_tell(data,("%s %s: %s" % [_named(data,id),"finished a real task" if done else "hit a block in a real task",str(job.get("title",""))]).left(EVENT_TEXT_LIMIT))
		if done and not data.factions.is_empty(): _handed_on(data.factions,id,job)
	if news: data.heard.tasks = ended.map(func(job: Dictionary) -> int: return int(job.id))
	# Being talked to is company, as in Electron: 15 social and 2 mood for each saved crew chat reply.
	for id: String in data.crew:
		var talks := _talks(data.heard.talks,id)
		if talks == 0: continue
		news = true
		data.crew[id].social = clampf(float(data.crew[id].social) + 15.0 * talks,0.0,100.0)
		data.crew[id].mood = clampf(float(data.crew[id].mood) + 2.0 * talks,0.0,100.0)
	return news

## How many saved crew chat replies of this one are new, and marks them as heard of in `heard`. Only the
## times they were saved are kept, never a word of the chat. The clock may be set back, so the last one
## heard of is looked up and not compared.
func _talks(heard: Dictionary, id: String) -> int:
	var saved: Variant = _profile.state.get("crew_chat",{})
	var turns: Variant = saved.get(Multiverse.CREW.get(id,id),[]) if saved is Dictionary else []
	if not turns is Array: return 0
	var times: Array = turns.filter(func(turn: Variant) -> bool: return turn is Dictionary and _moment(turn.get("at"))).map(func(turn: Dictionary) -> String: return turn.at)
	if times.is_empty(): return 0
	var count := times.size() - 1 - times.rfind(heard.get(id,""))
	heard[id] = times.back()
	return count

static func _moment(value: Variant) -> bool:
	return value is String and not value.is_empty() and value.length() <= 40

func _handed_on(factions: Dictionary, id: String, job: Dictionary) -> void:
	for earlier: Dictionary in _ended():
		var from := str(earlier.get("crew","")).to_lower()
		if earlier.id == job.get("after") and factions.members.has(from): Factions.bump(factions,factions.members[from],factions.members[id],6.0)

static func role(id: String) -> String:
	return str(Workbench.CREW.get(Multiverse.CREW.get(id,""),"Traveler"))

static func _named(data: Dictionary, id: String) -> String:
	return str(data.get("names",Multiverse.CREW).get(id,Multiverse.CREW.get(id,id)))

func _staff() -> Array[Dictionary]:
	return CustomCrew.new(_profile).staff()

static func job_of(id: String, job: String) -> String:
	return str(ROLE_JOB.get(role(id),"archive")) if job == "auto" else job

## One tick on plain data: duties and jobs, upkeep, moods, then at most one seeded event.
## A real task always wins over a simulated duty. Without factions the whole crew is one company.
## `drawn` holds the numbers behind the event; only a test passes its own.
static func step(data: Dictionary, busy: Array, drawn: Array = []) -> void:
	var tick := int(data.tick)
	var draws: Array = [_draw(tick,0),_draw(tick,1),_draw(tick,2)] if drawn.is_empty() else drawn
	var crew: Dictionary = data.crew
	var stock: Dictionary = data.stock
	var factions: Dictionary = data.get("factions",{})
	var together := []
	var said: Array[String] = []
	var at_work := 0
	for id: String in crew:
		var member: Dictionary = crew[id]
		if id in busy:
			at_work += 1
			member.duty = "work"
			member.energy -= 3.0
			member.social -= 1.0
			continue
		if member.duty == "rest" and member.energy < 90.0: member.duty = "rest"
		elif member.energy < 25.0: member.duty = "rest"
		elif member.social < 25.0: member.duty = "socialize"
		elif member.mood < 15.0: member.duty = "wander"
		else: member.duty = "job"
		match member.duty:
			"rest":
				member.energy += 8.0
			"socialize":
				member.social += 10.0
				member.mood += 1.0
				together.append(id)
			"wander":
				member.mood += 4.0
				member.energy -= 1.0
			_:
				member.energy -= 2.0
				member.social -= 1.0
				match job_of(id,member.job):
					"hydroponics": stock.rations += 3.0
					"generator": stock.power += 4.0
					"workshop": stock.parts += 1.0
					_:
						for other: String in crew:
							if factions.is_empty() or factions.members[other] == factions.members[id]: crew[other].mood += 1.0
	if not factions.is_empty(): Factions.met(factions,together)
	var count := float(crew.size())
	stock.rations -= 0.5 * count
	stock.power -= 0.5 * count + float(at_work)
	for id: String in crew:
		var member: Dictionary = crew[id]
		member.mood += 1.0 if factions.is_empty() else Factions.company(factions,id)
		if stock.rations <= 0.0: member.mood -= 3.0
		if stock.power <= 0.0:
			member.mood -= 2.0
			member.energy -= 1.0
		if member.energy < 15.0: member.mood -= 2.0
		if member.social < 15.0: member.mood -= 1.0
		member.social -= 1.0
	if draws[0] < 0.06:
		var roll: float = draws[1]
		if roll < 0.25:
			stock.rations += 15.0
			stock.parts += 2.0
			said.append("A supply drop docked: rations and spare parts.")
		elif roll < 0.4:
			stock.power -= 10.0
			said.append("A power surge tripped the breakers.")
		elif roll < 0.55:
			if stock.parts >= 2.0:
				stock.parts -= 2.0
				said.append("A pump broke down; spare parts fixed it.")
			else:
				stock.power -= 15.0
				for id: String in crew: crew[id].mood -= 3.0
				said.append("A pump broke down and there were no parts to fix it.")
		elif roll < 0.75:
			var ids: Array = crew.keys()
			var lucky: String = ids[mini(ids.size() - 1,int(draws[2] * ids.size()))]
			crew[lucky].mood += 15.0
			said.append(_named(data,lucky) + " had a burst of inspiration.")
		elif not factions.is_empty():
			var between := Factions.event(factions,crew,roll,draws[2])
			if not between.is_empty(): said.append(between)
	for id: String in crew:
		for need: String in NEEDS: crew[id][need] = clampf(float(crew[id][need]),0.0,100.0)
	for kind: String in STOCK: stock[kind] = clampf(float(stock[kind]),0.0,999.0)
	data.tick = tick + 1
	for text: String in said: data.events.append({"tick":tick + 1, "text":text})
	while data.events.size() > EVENT_KEEP: data.events.pop_front()

## A number from 0 up to 1 that depends only on the tick and which draw it is.
static func _draw(tick: int, which: int) -> float:
	return float(("colony-sim-v1:%d:%d" % [tick,which]).sha256_text().left(8).hex_to_int()) / 4294967296.0

func _due(elapsed: float) -> int:
	return int(minf(floorf(elapsed / TICK_SECONDS),1.0e9))

func _settle(data: Dictionary) -> Dictionary:
	var news := _hear(data)
	var now := float(clock.call())
	var elapsed := now - float(data.at)
	if elapsed < 0.0:
		data.at = now
		return {"ticks":0, "dropped":0, "changed":true}
	var due := _due(elapsed)
	var ticks := mini(due,CATCH_UP)
	var busy := working()
	for index in ticks: step(data,busy)
	# After a long absence the rest is dropped and the count starts again. Otherwise the part
	# of a tick already waited is kept.
	data.at = now if due > CATCH_UP else float(data.at) + float(ticks) * TICK_SECONDS
	return {"ticks":ticks, "dropped":due - ticks, "changed":ticks > 0 or news}

func _started() -> bool:
	var raw: Variant = _profile.state.get(SECTION,{})
	return raw is Dictionary and not raw.is_empty()

static func _newcomer() -> Dictionary:
	return {"energy":80.0, "mood":60.0, "social":60.0, "duty":"job", "job":"auto"}

static func _fresh() -> Dictionary:
	var crew := {}
	for id: String in Multiverse.CREW: crew[id] = _newcomer()
	return {"version":1, "tick":0, "at":0.0, "stock":{"rations":40.0, "power":40.0, "parts":6.0}, "crew":crew, "events":[], "factions":{}, "heard":{"tasks":[], "talks":{}}}

static func _number(value: Variant, low: float, high: float) -> bool:
	return (value is float or value is int) and is_finite(float(value)) and float(value) >= low and float(value) <= high

static func _whole(value: Variant) -> bool:
	return _number(value,1.0,TICK_LIMIT) and float(value) == floorf(float(value))

## A checked copy of the saved colony, the starting colony when none is saved, or nothing
## when what is saved cannot be read.
func _snapshot() -> Dictionary:
	var raw: Variant = _profile.state.get(SECTION,{})
	var heard: Variant = _read_heard()
	if not raw is Dictionary or heard == null: return {}
	var names := Multiverse.CREW.duplicate()
	for row: Dictionary in _staff(): names[row.id] = row.name
	if raw.is_empty():
		if not _profile.state.get(Factions.SECTION,{}) is Dictionary or not _profile.state.get(Factions.SECTION,{}).is_empty() or heard != {"tasks":[], "talks":{}}: return {}
		return _fresh().merged({"names":names})
	if raw.size() != 6 or not (Exact.is_number(raw.get("version"),1) or Exact.is_number(raw.get("version"),2)): return {}
	var tick: Variant = raw.get("tick")
	var kept: Variant = raw.get("stock")
	var saved: Variant = raw.get("crew")
	var told: Variant = raw.get("events")
	if not _number(tick,0.0,TICK_LIMIT) or float(tick) != floorf(float(tick)) or not _number(raw.get("at"),0.0,1.0e12): return {}
	if not kept is Dictionary or kept.size() != STOCK.size() or not saved is Dictionary or not _company(saved,int(raw.version)): return {}
	var formed: Variant = Factions.read(_profile.state.get(Factions.SECTION,{}),saved.keys())
	if formed == null: return {}
	if not told is Array or told.size() > EVENT_KEEP: return {}
	var data := {"version":1, "tick":int(tick), "at":float(raw.at), "stock":{}, "crew":{}, "events":[], "factions":formed, "heard":heard, "names":names}
	for kind: String in STOCK:
		if not _number(kept.get(kind),0.0,999.0): return {}
		data.stock[kind] = float(kept[kind])
	# In the order of the staff, since a saved file keeps no order of its own.
	var ids: Array = names.keys().filter(func(id: String) -> bool: return saved.has(id)) + saved.keys().filter(func(id: String) -> bool: return not names.has(id))
	for id: String in ids:
		var member: Variant = saved.get(id)
		if not member is Dictionary or member.size() != NEEDS.size() + 2 or not member.get("duty") is String or not DUTIES.has(member.duty) or not member.get("job") is String or not JOBS.has(member.job): return {}
		var row := {"duty":member.duty, "job":member.job}
		for need: String in NEEDS:
			if not _number(member.get(need),0.0,100.0): return {}
			row[need] = float(member[need])
		if names.has(id): data.crew[id] = row
		elif not formed.is_empty(): formed.members.erase(id)
	for event: Variant in told:
		if not event is Dictionary or event.size() != 2 or not _number(event.get("tick"),0.0,TICK_LIMIT) or not event.get("text") is String or event.text.length() > EVENT_TEXT_LIMIT: return {}
		data.events.append({"tick":int(event.tick), "text":event.text})
	return data

## Whether these can be the crew of a colony of this version: the first three alone, or with guests.
func _company(saved: Dictionary, version: int) -> bool:
	if not saved.has_all(Multiverse.CREW.keys()): return false
	var guests := saved.keys().filter(func(id: Variant) -> bool: return not Multiverse.CREW.has(id))
	if version == 1: return guests.is_empty()
	return not guests.is_empty() and guests.size() <= CustomCrew.LIMIT and guests.all(CustomCrew._valid_id) and not CustomCrew.new(_profile).unreadable()

## What was heard of, or null when that part cannot be read.
func _read_heard() -> Variant:
	var raw: Variant = _profile.state.get(HEARD,{})
	if not raw is Dictionary: return null
	var heard := {"tasks":[], "talks":{}}
	for part: Variant in raw:
		if not part in heard or typeof(raw[part]) != typeof(heard[part]) or raw[part].is_empty(): return null
	if not raw.get("tasks",[]).all(_whole): return null
	heard.tasks = raw.get("tasks",[]).map(func(id: Variant) -> int: return int(id))
	for id: Variant in raw.get("talks",{}):
		if not (Multiverse.CREW.has(id) or CustomCrew._valid_id(id)) or not _moment(raw.talks[id]): return null
		heard.talks[id] = raw.talks[id]
	return heard

func _store(data: Dictionary, result: Dictionary) -> Dictionary:
	var factions: Dictionary = data.factions
	var heard: Dictionary = data.heard
	for id: String in heard.talks.keys():
		if not data.crew.has(id): heard.talks.erase(id)
	for part: String in heard.keys():
		if heard[part].is_empty(): heard.erase(part)
	data.erase("factions")
	data.erase("heard")
	data.erase("names")
	data.version = 1 if data.crew.size() == Multiverse.CREW.size() else 2
	var parts := {SECTION:data}
	if not factions.is_empty(): parts[Factions.SECTION] = factions
	if not heard.is_empty(): parts[HEARD] = heard
	var err: Error = _profile.set_values(parts)
	if err != OK:
		return _failure("Could not save the colony.")
	return result

func _failure(message: String) -> Dictionary:
	return {"ok":false, "error":message}
