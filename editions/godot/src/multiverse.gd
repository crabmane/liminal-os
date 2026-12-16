extends RefCounted

const CREW := {"june":"June", "kit":"Kit", "moss":"Moss"}
const MALL := "mall"
const RIDERS := ["you", "june", "kit", "moss"]
const RIDE_SECONDS := 12.0
var registry: RefCounted
var profile: RefCounted
var ledger: Dictionary

func _init(p: RefCounted, world_registry: RefCounted) -> void:
	profile = p
	registry = world_registry
	ledger = {"schema":1,"visitors":{},"log":[],"sites":{}}
	for id: String in RIDERS:
		ledger.visitors[id] = {"world":MALL,"ride":{}}
	var old: Dictionary = profile.state.multiverse
	if old.get("schema") != 1: return
	if old.get("visitors") is Dictionary:
		for id: String in RIDERS:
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
	if old.get("log") is Array:
		for row: Variant in old.log.slice(-40):
			if row is Dictionary and row.get("rider") in RIDERS and row.get("name") in ["departed","arrived"] and row.get("world") is String and not registry.world(row.world).is_empty() and (row.get("at") is float or row.get("at") is int):
				ledger.log.append(row.duplicate(true))
	if old.get("sites") is Dictionary:
		for id: String in ["east-garden","quiet-stack","observatory"]:
			var value: Variant = old.sites.get(id)
			if value is String and value.length() <= 2000: ledger.sites[id] = value

func visitor(id: String) -> Dictionary:
	return ledger.visitors.get(id,{}).duplicate(true)

func board(id: String, destination: String, now: float) -> Dictionary:
	var rider := visitor(id)
	if rider.is_empty() or not is_finite(now) or now < 0: return {"error":"Unknown traveler or invalid system time."}
	if not rider.ride.is_empty(): return {"error":"This traveler already has a train journey."}
	if not registry.can_travel(rider.world, destination):
		return {"error":"Travel must use a registered connection."}
	var next: Dictionary = ledger.duplicate(true)
	next.visitors[id].ride = {"to":destination,"started":now,"arrives":now + RIDE_SECONDS}
	_event(next,id,"departed",rider.world,now)
	return _write(next)

func reconcile(now: float) -> Dictionary:
	if not is_finite(now) or now < 0: return {"error":"Invalid system time."}
	var arrived: Array[String] = []
	for id: String in RIDERS:
		var ride: Dictionary = ledger.visitors[id].ride
		if not ride.is_empty() and now >= float(ride.arrives): arrived.append(id)
	if arrived.is_empty(): return {"arrived":arrived}
	var next: Dictionary = ledger.duplicate(true)
	for id: String in arrived:
		var row: Dictionary = next.visitors[id]
		var ride: Dictionary = row.ride
		row.world = ride.to
		row.ride = {}
		_event(next,id,"arrived",row.world,float(ride.arrives))
	var written := _write(next)
	if written.has("error"): return written
	return {"arrived":arrived}

func record_site(site: String, notes: String) -> Dictionary:
	if site not in ["east-garden","quiet-stack","observatory"] or visitor("you").world != "somnia" or not visitor("you").ride.is_empty():
		return {"error":"Only a visited SOMNIA research site can be edited."}
	if notes.length() > 2000: return {"error":"The journal limit is 2,000 characters."}
	var next: Dictionary = ledger.duplicate(true)
	next.sites[site] = notes
	return _write(next)

func _event(data: Dictionary, id: String, action: String, world_id: String, at: float) -> void:
	data.log.append({"rider":id,"name":action,"world":world_id,"at":at})
	if data.log.size() > 40: data.log.pop_front()

func _write(data: Dictionary) -> Dictionary:
	var result: Error = profile.set_value("multiverse","",data)
	if result != OK: return {"error":"Could not save the travel ledger: " + error_string(result)}
	ledger = data
	return {"ok":true}
