extends RefCounted

const Exact = preload("res://src/exact_text.gd")
const CustomCrew = preload("res://src/custom_crew.gd")
const CREW := {"june":"June", "kit":"Kit", "moss":"Moss"}
const MALL := "mall"
const RIDERS := ["you", "june", "kit", "moss"]
const OFF_STAFF := "A sub-agent off staff boards no train. Rehire them in the HR Department first."
const RIDE_SECONDS := 12.0
const UNREADABLE := "The saved travel record uses a format this build cannot read. Nothing was changed."
var registry: RefCounted
var profile: RefCounted
var ledger: Dictionary
var roster: RefCounted
var anchors := {}
## True when the profile holds a travel record in another format. It is never saved over.
var unreadable := false
## What the record says of travelers and sites this build does not know, from a newer build or a roster
## it cannot read, or of worlds it does not know. It is saved again as it was.
var _others := {"visitors":{},"log":[],"sites":{}}
## Where a known traveler stands here while the record has them in a place this build does not know.
var _shown := {}

func _init(p: RefCounted, world_registry: RefCounted) -> void:
	profile = p
	roster = CustomCrew.new(profile)
	registry = world_registry
	ledger = {"schema":1,"visitors":{},"log":[],"sites":{}}
	for id: String in rider_ids():
		ledger.visitors[id] = {"world":MALL,"ride":{}}
	var old: Dictionary = profile.state.multiverse
	if not Exact.is_number(old.get("schema"),1):
		# An empty record is a new profile. Anything else was saved by a build with another travel format.
		unreadable = not old.is_empty()
		return
	if old.get("visitors") is Dictionary:
		for id: String in rider_ids():
			var row: Variant = old.visitors.get(id)
			if row is Dictionary and row.get("world") is String and not registry.world(row.world).is_empty():
				ledger.visitors[id].world = row.world
				var ride: Variant = row.get("ride")
				if ride is Dictionary and ride.get("to") is String and registry.can_travel(row.world,ride.to) and (
						ride.get("started") is float or ride.get("started") is int) and (
						ride.get("arrives") is float or ride.get("arrives") is int):
					var arrived_at: float = float(ride.arrives)
					var departed: float = float(ride.started)
					if is_finite(arrived_at) and is_finite(departed) and absf(arrived_at - departed - RIDE_SECONDS) < .01:
						ledger.visitors[id].ride = {"to":ride.to,"started":departed,"arrives":arrived_at}
		# A place or a ride this build does not know is kept too, until that traveler goes somewhere here.
		for id: Variant in old.visitors:
			var row: Variant = old.visitors[id]
			if not ledger.visitors.has(id): _others.visitors[id] = row
			elif not (row is Dictionary and row.get("world") is String and row.world == ledger.visitors[id].world
					and row.get("ride",{}) is Dictionary and row.get("ride",{}).is_empty() == ledger.visitors[id].ride.is_empty()):
				_others.visitors[id] = row
				_shown[id] = ledger.visitors[id].duplicate(true)
	if old.get("log") is Array:
		for row: Variant in old.log.slice(-40):
			if row is Dictionary and row.get("rider") in rider_ids() and row.get("name") in ["departed","arrived","cancelled"] and row.get("world") is String and not registry.world(row.world).is_empty() and (row.get("at") is float or row.get("at") is int):
				ledger.log.append(row.duplicate(true))
			else: _others.log.append(row)
	if old.get("sites") is Dictionary:
		for id: String in ["east-garden","quiet-stack","observatory"]:
			var value: Variant = old.sites.get(id)
			if value is String and value.length() <= 2000: ledger.sites[id] = value
		for id: Variant in old.sites:
			if not ledger.sites.has(id): _others.sites[id] = old.sites[id]

func rider_ids() -> Array:
	var ids := RIDERS.duplicate()
	for member: Dictionary in roster.members(): ids.append(member.id)
	return ids

func rider_label(id: String) -> String:
	if id == "you": return "You"
	if CREW.has(id): return CREW[id]
	for member: Dictionary in roster.members():
		if member.id == id: return member.name
	return "Unknown traveler"

## A sub-agent off staff keeps their place, their journeys and a train they are on, and boards no other.
func may_board(id: String) -> bool:
	return id in RIDERS or roster.on_staff(id)

func visitor(id: String) -> Dictionary:
	if ledger.visitors.has(id): return ledger.visitors[id].duplicate(true)
	if roster.has(id): return {"world":MALL,"ride":{}}
	return {}

func board(id: String, destination: String, now: float, ticks: int = -1) -> Dictionary:
	var rider := visitor(id)
	if rider.is_empty() or not is_finite(now) or now < 0: return {"error":"Unknown traveler or invalid system time."}
	if not may_board(id): return {"error":OFF_STAFF}
	if not rider.ride.is_empty(): return {"error":"This traveler already has a train journey."}
	if not registry.can_travel(rider.world, destination):
		return {"error":"Travel must use a registered connection."}
	var next: Dictionary = ledger.duplicate(true)
	next.visitors[id] = {"world":rider.world,"ride":{"to":destination,"started":now,"arrives":now + RIDE_SECONDS}}
	_event(next,id,"departed",rider.world,now)
	var saved := _write(next)
	if saved.get("ok",false):
		anchors.erase(id)
		if ticks >= 0: anchors[id] = {"ticks":ticks,"elapsed":0.0}
	return saved

func remaining(id: String, now: float, ticks: int = -1) -> float:
	var ride: Dictionary = visitor(id).get("ride",{})
	if ride.is_empty(): return 0.0
	if not is_finite(now) or now < 0: return RIDE_SECONDS
	var elapsed := clampf(now - float(ride.started),0.0,RIDE_SECONDS)
	if ticks >= 0:
		# Recover elapsed against the system clock once after restart, then use
		# process-monotonic ticks so wall-clock corrections cannot move a live train.
		if not anchors.has(id): anchors[id] = {"ticks":ticks,"elapsed":elapsed}
		var anchor: Dictionary = anchors[id]
		elapsed = float(anchor.elapsed) + float(maxi(0,ticks - int(anchor.ticks))) / 1000.0
	return clampf(RIDE_SECONDS - elapsed,0.0,RIDE_SECONDS)

func cancel(id: String, expected_started: float, now: float, ticks: int = -1) -> Dictionary:
	var rider := visitor(id)
	if rider.is_empty() or not is_finite(now) or now < 0: return {"error":"Unknown traveler or invalid system time."}
	var ride: Dictionary = rider.ride
	if ride.is_empty() or float(ride.started) != expected_started:
		return {"error":"The selected trip changed; open its current ticket."}
	if remaining(id,now,ticks) <= 0:
		return {"error":"This train is already due. Wait for arrival to finish saving."}
	var next: Dictionary = ledger.duplicate(true)
	next.visitors[id].ride = {}
	_event(next,id,"cancelled",rider.world,now)
	var saved := _write(next)
	if saved.get("ok",false): anchors.erase(id)
	return saved

func reconcile(now: float, ticks: int = -1) -> Dictionary:
	if not is_finite(now) or now < 0: return {"error":"Invalid system time."}
	var arrived: Array[String] = []
	for id: String in rider_ids():
		var ride: Dictionary = visitor(id).ride
		if not ride.is_empty() and remaining(id,now,ticks) <= 0: arrived.append(id)
	if arrived.is_empty(): return {"arrived":arrived}
	var next: Dictionary = ledger.duplicate(true)
	for id: String in arrived:
		var row: Dictionary = next.visitors[id]
		var ride: Dictionary = row.ride
		row.world = ride.to
		row.ride = {}
		_event(next,id,"arrived",row.world,now if ticks >= 0 else float(ride.arrives))
	var written := _write(next)
	if written.has("error"): return written
	for id: String in arrived: anchors.erase(id)
	return {"arrived":arrived}

func record_site(site: String, notes: String) -> Dictionary:
	# The journal is kept wherever the traveler is: it opens from the World Directory at the mall too.
	if site not in ["east-garden","quiet-stack","observatory"]:
		return {"error":"Only a listed SOMNIA research site can be edited."}
	if notes.length() > 2000: return {"error":"The journal limit is 2,000 characters."}
	var next: Dictionary = ledger.duplicate(true)
	next.sites[site] = notes
	return _write(next)

func _event(data: Dictionary, id: String, action: String, world_id: String, at: float) -> void:
	data.log.append({"rider":id,"name":action,"world":world_id,"at":at})
	if data.log.size() > 40: data.log.pop_front()

## A trip without a time that can be compared stays where it is, behind the one before it.
static func _before(row: Variant, at: float) -> bool:
	return not row is Dictionary or not (row.get("at") is float or row.get("at") is int) or row.at <= at

func _write(data: Dictionary) -> Dictionary:
	if unreadable: return {"error":UNREADABLE}
	var kept: Dictionary = data.duplicate(true)
	for id: Variant in _others.visitors:
		if not kept.visitors.has(id) or kept.visitors[id] == _shown.get(id): kept.visitors[id] = _others.visitors[id]
	kept.sites.merge(_others.sites)
	kept.log = []
	var unknown: Array = _others.log.duplicate()
	for row: Dictionary in data.log:
		while not unknown.is_empty() and _before(unknown[0],row.at): kept.log.append(unknown.pop_front())
		kept.log.append(row)
	kept.log = (kept.log + unknown).slice(-40)
	var result: Error = profile.set_value("multiverse","",kept)
	if result != OK: return {"error":"Could not save the travel ledger: " + error_string(result)}
	ledger = data
	for id: String in _shown.keys():
		if data.visitors[id] != _shown[id]: _shown.erase(id)
	return {"ok":true}
