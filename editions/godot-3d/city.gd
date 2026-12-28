extends Node3D
## Fixed, offline spatial registry. Operational authority remains in existing
## Archive/CORE/Crew/Update tools. Decorative towers never imply activity.
const REGISTRY := "res://city-layout.json"
const REGISTRY_SHA256 := "03a1321ffc397fbdc268d8ecfa24139116756efae6355f61041135eb004d6957"
const REGISTRY_LIMIT := 8192
const SAVE := "city-layout-v1.json"
const START := Vector3(0,0.9,80)
const THRESHOLD := 47.0
const COURTYARD_START := Vector3(0,0.9,111)
const COURTYARD_THRESHOLD := 87.0
const MEMORY_START := Vector3(34,0.9,119)
const MEMORY_PASSAGE_X := 10.0
const MEMORY_SERVICE := "notebook"
const RECOVERY_CABINET := Vector3(39.48,1.42,114.55)
var recovery_cabinet: Node3D
# Original passive shelving detail, independent of the four remembered
# high-detail requests. No new nodes or storage semantics.
const MemoryShelving=preload("res://memory_shelving.gd")
var _memory_shelf_targets: Dictionary={}
var _memory_shelf_mesh: ArrayMesh
var _memory_shelves_refused:=false
# The same original passive two-node refinement, only the two actual
# evidence/operations registered terminals. No new kiosk or status model.
const WorkConsoleMesh=preload("res://work_console_mesh.gd")
var _work_console_targets:Dictionary={}
var _work_console_meshes:Array[ArrayMesh]=[]
var _work_console_active:=""
var _work_console_refused:=""
const TECHNOLOGY_START := Vector3(-34,0.9,119)
const TECHNOLOGY_SERVICE := "core-observer"
const DEVICE_TERMINAL := Vector3(-39.45,1.5,114.5)
var device_terminal: Node3D
# Original bounded scenery only; existing manual device/CORE tools
# retain their routes, labels and permission boundaries.
const TechnologyRackMesh=preload("res://technology_rack_mesh.gd")
var _technology_rack_targets:Dictionary={}
var _technology_rack_meshes:Dictionary={}
var _technology_rack_refused:=false
const AGENT_START := Vector3(-4,0.9,153)
const AGENT_SERVICE := "crew-workplace"
const HISTORY_STATION := Vector3(-6.6,1.5,157.45)
var history_station: Node3D
# Original unassigned office furniture; never occupancy, storage or activity.
const AgentCubicleMesh=preload("res://agent_cubicle_mesh.gd")
var _agent_cubicle_targets:Dictionary={}
var _agent_cubicle_meshes:Dictionary={}
var _agent_cubicle_refused:=false
const RESEARCH_START := Vector3(10,0.9,153)
const RESEARCH_SERVICE := "evidence-review"
const ENTERPRISE_START := Vector3(40,0.9,151)
const ENTERPRISE_SERVICE := "operations-report"
# Existing north tabletop: x=33, y=.85+.07, z=144.2±.8.
# The same passive pinned local radio model sits inside its front edge.
const ENTERPRISE_RADIO := Vector3(33,.92,144.82)
var enterprise_radio_status: Label3D
const RETAIL_START := Vector3(36,0.9,23)
const RETAIL_SERVICE := "asset-catalogue"
const CURTAIN_START := Vector3(-36,0.9,23)
const CURTAIN_SERVICE := "reflection-journal"
const TRANSIT_START := Vector3(24,0.9,98)
const TRANSIT_SERVICE := "visitor-transfer"
# Optional original station wall kit: passive procedural resources, MIT.
var _transit_detail: Node3D
const TransitSurfaces=preload("res://atrium_surfaces.gd")
const TransitArchitecture=preload("res://atrium_architecture.gd")
var _transit_high_targets: Dictionary={}
var _transit_high_materials: Dictionary={}
var _transit_fixture_sources: Dictionary={}
var _transit_high_frames: Node3D
var _transit_frame_nodes: Array[MeshInstance3D]=[]
var _transit_frame_mesh: ArrayMesh
var _transit_frame_material: StandardMaterial3D
var _transit_high_active:=false
# Optional fixed Central plaza materials; no generated facade, route,
# registry, mesh, collision or persistence change.
var _central_targets:Dictionary={}
var _central_fixtures:Dictionary={}
var _central_materials:Dictionary={}
var _central_lights:Array[SpotLight3D]=[]
var _central_active:=false
# Fixed original imported surface slots, never mutate their shared mesh.
const CURTAIN_DRAPE_SLOTS:=["CURTAIN_Brass","CURTAIN_DarkTrim","CURTAIN_FoldShadow","CURTAIN_HemTeal","CURTAIN_Maroon","CURTAIN_Wine"]
const CURTAIN_SEAT_SLOTS:=["SEATING_Arm","SEATING_Back","SEATING_Brass","SEATING_Dark","SEATING_Plinth","SEATING_Seam","SEATING_Upholstery"]
const CURTAIN_KEEP:=["CURTAIN_DarkTrim","SEATING_Dark","SEATING_Plinth"]
var _curtain_models:Dictionary={}
var _curtain_lights:Dictionary={}
var _curtain_plans:Dictionary={}
var _curtain_pins:Array=[]
var _curtain_high_active:=false
# One bounded local station lift; registry lower service coordinate stays fixed.
const LIFT_LOWER := Vector3(28,0.9,101.5)
const LIFT_UPPER := Vector3(28,5.2,101.5)
const BROADCAST_START := Vector3(28,0.9,71)
const BROADCAST_SERVICE := "broadcast-status"
const GENERATION_VERSION := 1
const CENTRAL_TRANSFER := Vector3(1,0.9,83)
const COURTYARD_TRANSFER := Vector3(1,0.9,112)
const DEFAULT_SEED := 42
const RETAIL_LAYOUTS := ["original","display-counters","quiet-seating"]
const RETAIL_LAYOUT_LABELS := ["Original aisle","Display counters","Quiet seating"]
const DECOR_OPTIONS := ["original","quiet-plaza","open-skyline","minimal"]
const DECOR_LABELS := ["Original street and skyline","Quiet plaza (no street props)","Open skyline (no backdrop props)","Minimal (no modular props)"]
const PALETTE := ["#637574","#7b8078","#7f8e85","#898071","#536a6a"]
const ROUTES := ["archive","core","crew","update"]
var registry: Dictionary = {}
var kiosks: Dictionary = {}
var seed := DEFAULT_SEED
var saved_seed := DEFAULT_SEED
var decor := "original"
var saved_decor := "original"
var retail_layout := "original"
var saved_retail_layout := "original"
var retail_furniture: Dictionary = {}
var _retail_rollback: Dictionary = {}
var loaded_bytes := PackedByteArray()
var had_saved_layout := false
var layout_refused := false
var state_message := ""
var crew_observation_sign: Label3D
var agent_observation_sign: Label3D
var generated_blocks: Array[StaticBody3D] = []
var facade_materials: Array[StandardMaterial3D] = []
var retail_shelves: Array[MeshInstance3D] = []

static func _keys(value: Variant, fields: Array) -> bool:
	if not value is Dictionary or value.size() != fields.size(): return false
	for field in fields:
		if not value.has(field): return false
	return true

static func _integer(value: Variant, low: int, high: int) -> bool:
	if not (value is int or value is float): return false
	return is_finite(float(value)) and value == int(value) and value >= low and value <= high

static func _label_ok(value: Variant) -> bool:
	return value is String and not value.is_empty() and value.length() <= 48 and not value.contains("\n") and not value.contains("\r")

static func decode_registry(text: String) -> Dictionary:
	var bytes := text.to_utf8_buffer()
	if bytes.is_empty() or bytes.size() > REGISTRY_LIMIT: return {}
	var pin := HashingContext.new()
	if pin.start(HashingContext.HASH_SHA256) != OK or pin.update(bytes) != OK or pin.finish().hex_encode() != REGISTRY_SHA256: return {}
	var value: Variant = JSON.parse_string(text)
	if not _keys(value,["version","id","coordinateSystem","defaultSeed","districts","buildings"]): return {}
	if not _integer(value.version,10,10) or value.id != "liminal-infinite-city" or value.coordinateSystem != "godot-meters-xz" or value.defaultSeed != DEFAULT_SEED: return {}
	if not value.districts is Array or value.districts.size() != 12 or not value.buildings is Array or value.buildings.size() != 13: return {}
	var district_ids := {}
	for d in value.districts:
		if not _keys(d,["id","name","status"]) or not d.id is String or not d.id in ["central","enterprise","agent","research","memory","technology","creative","commercial","residential","entertainment","transit","forgotten"] or district_ids.has(d.id) or not _label_ok(d.name): return {}
		if d.status != ("playable-source" if d.id in ["central","memory","technology","agent","research","enterprise","commercial","forgotten","transit","entertainment"] else "planned"): return {}
		district_ids[d.id] = true
	var services := {}
	var positions := {}
	for b in value.buildings:
		if not _keys(b,["id","district","name","service","x","z"]) or not b.service in ROUTES+[MEMORY_SERVICE,TECHNOLOGY_SERVICE,AGENT_SERVICE,RESEARCH_SERVICE,ENTERPRISE_SERVICE,RETAIL_SERVICE,CURTAIN_SERVICE,TRANSIT_SERVICE,BROADCAST_SERVICE] or services.has(b.service): return {}
		if not _label_ok(b.name): return {}
		if b.service == MEMORY_SERVICE:
			if b.id != "memory.notebook" or b.district != "memory" or b.x != MEMORY_START.x or b.z != MEMORY_START.z-1: return {}
		elif b.service == TECHNOLOGY_SERVICE:
			if b.id != "technology.core" or b.district != "technology" or b.x != TECHNOLOGY_START.x or b.z != TECHNOLOGY_START.z-1: return {}
		elif b.service == AGENT_SERVICE:
			if b.id != "agent.crew" or b.district != "agent" or b.x != AGENT_START.x or b.z != AGENT_START.z-1: return {}
		elif b.service == RESEARCH_SERVICE:
			if b.id != "research.evidence" or b.district != "research" or b.x != RESEARCH_START.x or b.z != RESEARCH_START.z-1: return {}
		elif b.service == ENTERPRISE_SERVICE:
			if b.id != "enterprise.operations" or b.district != "enterprise" or b.x != ENTERPRISE_START.x or b.z != ENTERPRISE_START.z-1: return {}
		elif b.service == RETAIL_SERVICE:
			if b.id != "commercial.assets" or b.district != "commercial" or b.x != RETAIL_START.x or b.z != RETAIL_START.z-1: return {}
		elif b.service == CURTAIN_SERVICE:
			if b.id != "forgotten.reflection" or b.district != "forgotten" or b.x != CURTAIN_START.x or b.z != CURTAIN_START.z-1: return {}
		elif b.service == TRANSIT_SERVICE:
			if b.id != "transit.station" or b.district != "transit" or b.x != TRANSIT_START.x or b.z != TRANSIT_START.z-1: return {}
		elif b.service == BROADCAST_SERVICE:
			if b.id != "entertainment.broadcast" or b.district != "entertainment" or b.x != BROADCAST_START.x or b.z != BROADCAST_START.z-1: return {}
		else:
			if b.id != "central." + b.service or b.district != "central": return {}
			if not _integer(b.x,-6,6) or not _integer(b.z,60,72) or not int(b.x) in [-6,6] or not int(b.z) in [60,72]: return {}
		var spot := Vector2(int(b.x),int(b.z))
		if positions.has(spot): return {}
		positions[spot] = true
		services[b.service] = true
	return value

static func decode_layout(text: String) -> Dictionary:
	if text.to_utf8_buffer().size() > 128: return {}
	var value: Variant = JSON.parse_string(text)
	if not value is Dictionary or not _integer(value.get("seed"),0,9999): return {}
	var normalized := {"version":1,"seed":int(value.seed)}
	if _keys(value,["version","seed"]) and _integer(value.version,1,1):
		if text != JSON.stringify(normalized): return {}
		return {"seed":normalized.seed,"decor":"original"}
	if _keys(value,["version","seed","decor"]) and _integer(value.version,2,2) and value.decor is String and value.decor in DECOR_OPTIONS:
		normalized = {"version":2,"seed":int(value.seed),"decor":value.decor}
		if text != JSON.stringify(normalized): return {}
		return {"seed":normalized.seed,"decor":normalized.decor}
	if not _keys(value,["version","seed","decor","retail"]) or not _integer(value.version,3,3) or not value.decor is String or not value.decor in DECOR_OPTIONS or not value.retail is String or not value.retail in RETAIL_LAYOUTS: return {}
	normalized = {"version":3,"seed":int(value.seed),"decor":value.decor,"retail":value.retail}
	if text != JSON.stringify(normalized): return {}
	return {"seed":normalized.seed,"decor":normalized.decor,"retail":normalized.retail}

static func decode_seed(text: String) -> int:
	var found := decode_layout(text)
	return found.get("seed",-1)

static func _read_layout(file: FileAccess) -> Dictionary:
	if file == null or file.get_length() > 128: return {}
	var length := file.get_length()
	var bytes := file.get_buffer(length)
	if bytes.size() != length or file.get_length() != length: return {}
	var text := bytes.get_string_from_utf8()
	if bytes != text.to_utf8_buffer(): return {}
	var found := decode_layout(text)
	if found.is_empty(): return {}
	found.bytes = bytes
	return found

static func read_registry() -> Dictionary:
	var file := FileAccess.open(REGISTRY,FileAccess.READ)
	if file == null: return {}
	var length := file.get_length()
	if length < 1 or length > REGISTRY_LIMIT:
		file.close()
		return {}
	var bytes := file.get_buffer(length)
	var unchanged := file.get_length() == length
	file.close()
	if bytes.size() != length or not unchanged: return {}
	var text := bytes.get_string_from_utf8()
	if text.to_utf8_buffer() != bytes: return {}
	return decode_registry(text)

func _ready() -> void:
	registry = read_registry()
	_load_layout()
	_build()

func _load_layout() -> void:
	var dir := DirAccess.open("user://")
	if dir == null:
		layout_refused = true
		state_message = "Local layout storage is unavailable."
		return
	if dir.is_link(SAVE) or dir.dir_exists(SAVE):
		layout_refused = true
		state_message = "Existing layout is not an ordinary file; save refused."
		return
	if not dir.file_exists(SAVE):
		state_message = "Default layout. Nothing saved."
		return
	var file := FileAccess.open("user://" + SAVE,FileAccess.READ)
	var found := _read_layout(file)
	if file != null: file.close()
	if found.is_empty():
		layout_refused = true
		state_message = "Existing layout invalid; kept unchanged. Save refused."
		return
	seed = found.seed
	saved_seed = seed
	decor = found.decor
	saved_decor = decor
	retail_layout = found.get("retail","original")
	saved_retail_layout = retail_layout
	loaded_bytes = found.bytes
	had_saved_layout = true
	state_message = "Saved local layout loaded."

func preview_layout(next_seed: int) -> bool:
	if not _integer(next_seed,0,9999): return false
	seed = next_seed
	_tint_facades()
	_refresh_generated()
	_refresh_retail_palette()
	return true

func preview_decor(next: String) -> bool:
	if not next in DECOR_OPTIONS: return false
	decor = next
	_apply_decor()
	return true

func _apply_decor() -> void:
	# Only reviewed render-only nodes, never registered kiosks or primitive city collision.
	# Every transform and original asset pin stays fixed. Minimal hides the modular inlays.
	var detail := get_node_or_null("FacadeDetail") as Node3D
	if detail != null and detail.get_meta("decorative_only",false): detail.visible = decor != "minimal"
	var kit := get_node_or_null("CityKit")
	if kit == null: return
	for prop in ["StreetEast","StreetWest","OfficeBackdrop","HotelBackdrop"]:
		var model := kit.get_node_or_null(prop) as Node3D
		if model == null or not model.get_meta("decorative_only",false): continue
		var street: bool = prop in ["StreetEast","StreetWest"]
		model.visible = decor == "original" or (street and decor == "open-skyline") or (not street and decor == "quiet-plaza")

func _prior_unchanged(dir: DirAccess) -> bool:
	if layout_refused or dir == null or dir.is_link(SAVE) or dir.dir_exists(SAVE): return false
	if dir.file_exists(SAVE) != had_saved_layout: return false
	if not had_saved_layout: return true
	var prior := FileAccess.open("user://" + SAVE,FileAccess.READ)
	if prior == null: return false
	var observed := _read_layout(prior)
	prior.close()
	return not observed.is_empty() and observed.bytes == loaded_bytes

## A data-only export of the previously verified on-disk save, never a
## current cosmetic preview. Normalize legacy v1/v2 to the existing v3
## share representation without changing the file.
func saved_layout_share() -> String:
	if not kiosks.has(RETAIL_SERVICE) or not had_saved_layout or not _prior_unchanged(DirAccess.open("user://")): return ""
	var source: String = loaded_bytes.get_string_from_utf8()
	if source.to_utf8_buffer()!=loaded_bytes: return ""
	var found := decode_layout(source)
	if found.is_empty(): return ""
	return JSON.stringify({"version":3,"seed":found.seed,"decor":found.decor,"retail":found.get("retail","original")})

## Validate every shared field and the existing save/visitor state before
## changing any preview. Only existing cosmetic fields and geometry apply.
func preview_shared_layout(source: String,visitor: CharacterBody3D) -> Dictionary:
	if source.is_empty() or source.length()>128 or source.to_utf8_buffer().size()>128:
		return {"error":"Invalid layout text. Use at most 128 UTF-8 bytes."}
	for i in source.length():
		if source.unicode_at(i)<32 or source.unicode_at(i)>126:
			return {"error":"Invalid layout text. Use exact compact canonical layout JSON."}
	# Reject malformed syntax quietly before the existing strict decoder.
	if JSON.new().parse(source)!=OK: return {"error":"Invalid layout text or malformed JSON."}
	var found := decode_layout(source)
	if found.is_empty(): return {"error":"Invalid layout text or unsupported canonical layout schema."}
	if not kiosks.has(RETAIL_SERVICE) or not _prior_unchanged(DirAccess.open("user://")):
		return {"error":"Preview refused: local layout unavailable, invalid or changed since load."}
	if not retail_preview_ready(visitor):
		return {"error":"Preview refused: move clear of furniture, then reopen the catalogue."}
	var candidate: String=found.get("retail","original")
	if candidate!=retail_layout and not _retail_candidate_clear(candidate,visitor.global_position):
		return {"error":"Preview refused: candidate furniture would obstruct the visitor."}
	# All three inputs are now strictly validated and stable in this call.
	# Existing preview methods update only fixed local cosmetic state.
	if candidate!=retail_layout and not preview_retail_layout(candidate,visitor.global_position):
		return {"error":"Preview refused: furniture clearance changed."}
	preview_layout(found.seed)
	preview_decor(found.decor)
	return {"seed":seed,"decor":decor,"retail":retail_layout}

func save_layout() -> bool:
	# Only an explicit menu action persists the bounded cosmetic layout.
	# Godot's path operations are not an OS sandbox for same-user race attacks.
	var dir := DirAccess.open("user://")
	if not _integer(seed,0,9999) or not decor in DECOR_OPTIONS or not retail_layout in RETAIL_LAYOUTS or not _prior_unchanged(dir): return false
	var pending := SAVE + ".tmp"
	if dir.file_exists(pending) or dir.dir_exists(pending) or dir.is_link(pending): return false
	var path := "user://" + pending
	var bytes := JSON.stringify({"version":2,"seed":seed,"decor":decor}) if retail_layout == "original" else JSON.stringify({"version":3,"seed":seed,"decor":decor,"retail":retail_layout})
	var file := FileAccess.open(path,FileAccess.WRITE)
	if file == null: return false
	file.store_string(bytes)
	file.flush()
	var ok := file.get_error() == OK
	file.close()
	if ok and _prior_unchanged(dir): ok = dir.rename(pending,SAVE) == OK
	else: ok = false
	if not ok:
		dir.remove(pending)
		return false
	if FileAccess.get_file_as_string("user://" + SAVE) != bytes: return false
	saved_seed = seed
	saved_decor = decor
	saved_retail_layout = retail_layout
	loaded_bytes = bytes.to_utf8_buffer()
	had_saved_layout = true
	state_message = "Cosmetic layout saved locally. No operational state changed."
	return true

func interact_at(position: Vector3) -> String:
	for service in ROUTES+[MEMORY_SERVICE,TECHNOLOGY_SERVICE,AGENT_SERVICE,RESEARCH_SERVICE,ENTERPRISE_SERVICE,RETAIL_SERVICE,CURTAIN_SERVICE,TRANSIT_SERVICE,BROADCAST_SERVICE]:
		if kiosks.has(service) and position.distance_to(kiosks[service]) < 2.1: return service
	return ""

## Physical signs are a navigation affordance only, not registered services.
func near_transfer_stop(position: Vector3) -> bool:
	return position.is_finite() and (position.distance_to(CENTRAL_TRANSFER) < 1.65 or position.distance_to(COURTYARD_TRANSFER) < 1.65)

func _build_transfer_stops() -> void:
	var stops := Node3D.new()
	stops.name = "FixedTransferStops"
	add_child(stops)
	for item in [{"id":"CentralTransfer","position":CENTRAL_TRANSFER},{"id":"CourtyardTransfer","position":COURTYARD_TRANSFER}]:
		var marker := Node3D.new()
		marker.name = item.id
		marker.position = Vector3(2.5,0,item.position.z)
		stops.add_child(marker)
		# A real solid signpost and a fixed transfer label facing the walking lane.
		_box(Vector3(0,0.65,0),Vector3(0.45,1.3,0.7),Color("#51696b"),true,false,marker)
		_box(Vector3(0,1.47,0),Vector3(0.25,0.8,1.65),Color("#344a4d"),true,false,marker)
		_sign("FIXED TRANSFER  ·  F\nCHOOSE DESTINATION",marker.position+Vector3(-0.15,1.47,0),0.005,-PI/2)

func _build() -> void:
	# A continuous outdoor plaza, closed outer collision boundary. The central
	# road is decoration only; vehicles and transit are not implemented here.
	_central_register(_box(Vector3(0,-0.15,67),Vector3(36,0.3,40),Color("#4e595b"),true),"paving")
	_central_register(_box(Vector3(0,0.012,67),Vector3(5.5,0.024,39.5),Color("#353e42")),"asphalt")
	for side in [-1,1]:
		_central_register(_box(Vector3(side*18,2.1,67),Vector3(0.4,4.2,40),Color("#536060"),true),"plaster")
		# Crew wall spans x=-9..9; close the extra width of the plaza.
		_central_register(_box(Vector3(side*13.5,2.1,47),Vector3(9,4.2,0.4),Color("#68716e"),true),"plaster")
		_box(Vector3(side*3.05,0.026,67),Vector3(0.38,0.052,39.5),Color("#a1a18e"))
		_box(Vector3(side*9.3,0.02,67),Vector3(0.16,0.04,39.5),Color("#b2a88c"))
		for i in range(3):
			var z := 55.0+i*12.5
			var height := 7.0 + float((i + (1 if side > 0 else 0))%3)*2
			_central_register(_box(Vector3(side*13.6,height*0.5,z),Vector3(7.0,height,9.5),Color("#596663"),true),"plaster")
			# Repeated façade bands/columns are original primitive geometry.
			for row in range(3):
				var y := 1.55 + row*2
				var band := _box(Vector3(side*10.05,y,z),Vector3(0.09,0.62,8.6),Color("#657776"))
				facade_materials.append(band.material_override)
				for n in range(3):
					_box(Vector3(side*10.00,y,z-3.1+n*3.1),Vector3(0.12,0.8,0.21),Color("#b1ada0"))
			_central_register(_box(Vector3(side*13.6,height+0.2,z),Vector3(7.4,0.4,9.8),Color("#7c837b")),"plaster")
			_box(Vector3(side*8.5,0.35,z+4.4),Vector3(1.7,0.7,0.6),Color("#555e59"),true)
			_box(Vector3(side*7.6,2.6,z-4.6),Vector3(0.16,5.2,0.16),Color("#63716d"),true)
			var fixture:=_box(Vector3(side*7.6,5.12,z-4.6),Vector3(0.56,0.18,0.72),Color("#c7caad"),false,true)
			if i==1: _central_fixtures[fixture]=_central_snapshot(fixture)
	# Split the former north wall around one bounded walking passage.
	for side in [-1,1]:
		_central_register(_box(Vector3(side*10.5,2.1,87),Vector3(15,4.2,0.4),Color("#586a67"),true),"plaster")
	_build_courtyard()
	if not registry.is_empty():
		_build_memory_annex()
		_build_technology_annex()
		_build_agent_annex()
		_build_research_annex()
		_build_enterprise_annex()
		_build_retail_annex()
		_build_curtain_annex()
		_build_transit_annex()
		_build_broadcast_annex()
	_build_transfer_stops()
	for i in range(8):
		_box(Vector3(0,0.028,49.5+i*5),Vector3(0.12,0.056,1.2),Color("#949b91"))
	_sign("CITY CENTRAL / 01",Vector3(0,3.9,47.24),0.012)
	_sign("MALL / CREW PASSAGE",Vector3(0,2.75,47.26),0.006)
	_sign("COURTYARD PASSAGE · EXPLORATION ONLY",Vector3(0,3.15,86.76),0.009,PI)
	for building in registry.get("buildings",[]):
		var service: String = building.service
		var at := Vector3(building.x,0,building.z)
		kiosks[service] = at
		var kiosk := Node3D.new()
		kiosk.name = building.id.replace(".","_")
		kiosk.set_meta("building_id",building.id)
		kiosk.position = at
		add_child(kiosk)
		var body_visual := _box(Vector3(0,0.65,0),Vector3(1.4,1.3,0.52),Color("#394b49"),true,false,kiosk)
		# Only the registered local Memory notebook gets the pinned passive
		# cabinet. Keep its exact original solid and signs; failure restores
		# the same generic body/display as all other kiosks.
		var cabinet: Node3D
		if service == MEMORY_SERVICE:
			var packed := preload("res://archive_catalogue_asset.gd").load_catalogue()
			if packed != null: cabinet = packed.instantiate() as Node3D
		if cabinet != null:
			cabinet.name = "MemoryCatalogue"
			cabinet.set_meta("decorative_only",true)
			kiosk.add_child(cabinet)
			body_visual.hide()
		else:
			var display_visual:=_box(Vector3(0,1.3,0.28),Vector3(1.20,0.48,0.06),Color("#8bb2a4"),false,true,kiosk)
			if service in [RESEARCH_SERVICE,ENTERPRISE_SERVICE]:
				var body:=body_visual.get_parent() as StaticBody3D
				var hit:=body.get_child(1) as CollisionShape3D
				_work_console_targets[service]={"kiosk":kiosk,"id":building.id,"at":at,"body":body,"hit":hit,"shape":hit.shape,"body_pose":body.transform,"hit_pose":hit.transform,"visuals":[{"node":body_visual,"transform":body_visual.transform,"pose":body_visual.global_transform,"mesh":body_visual.mesh,"material":body_visual.material_override},{"node":display_visual,"transform":display_visual.transform,"pose":display_visual.global_transform,"mesh":display_visual.mesh,"material":display_visual.material_override}]}
		_sign(building.name.to_upper(),at+Vector3(0,1.92,0.31),0.006)
		_sign("F · "+("LOCAL NOTE" if service in ["archive",MEMORY_SERVICE,CURTAIN_SERVICE] else ("MANUAL METADATA" if service == "update" else ("PASTED TEXT" if service == RESEARCH_SERVICE else ("PASTED COUNTS" if service == ENTERPRISE_SERVICE else ("BUNDLED KIT" if service == RETAIL_SERVICE else ("LOCAL TRANSFER" if service == TRANSIT_SERVICE else ("MANUAL STATUS" if service == BROADCAST_SERVICE else "READ ONLY"))))))),at+Vector3(0,1.63,0.31),0.004)
		if service in ["crew",AGENT_SERVICE]:
			var observation := Label3D.new()
			observation.name = "CrewObservation"
			observation.font_size = 32
			observation.pixel_size = 0.004
			observation.outline_size = 4
			observation.position = Vector3(0,2.45,0.32)
			kiosk.add_child(observation)
			if service == "crew": crew_observation_sign = observation
			else: agent_observation_sign = observation
			clear_crew_observation()
	_tint_facades()
	preload("res://city_assets.gd").decorate(self)
	preload("res://city_facade_detail.gd").decorate(self)
	_apply_decor()

## Verify exact mounted owners, signed registry position, and unchanged
## collision before allocating any detail. No other terminal is eligible.
func _work_console_sources_ok(service:String,active:bool) -> bool:
	if service not in [RESEARCH_SERVICE,ENTERPRISE_SERVICE] or registry.is_empty() or _work_console_targets.size()!=2 or not _work_console_targets.has(service): return false
	var spec:Dictionary=_work_console_targets[service]
	if not is_instance_valid(spec.kiosk) or spec.kiosk.get_parent()!=self or spec.kiosk.name!=spec.id.replace(".","_") or spec.kiosk.get_meta("building_id","")!=spec.id or spec.kiosk.transform!=Transform3D(Basis.IDENTITY,spec.at) or kiosks.get(service)!=spec.at: return false
	if not is_instance_valid(spec.body) or not is_instance_valid(spec.hit) or spec.body.get_parent()!=spec.kiosk or spec.body.get_child_count()!=2 or spec.hit.get_parent()!=spec.body or spec.body.transform!=spec.body_pose or spec.hit.transform!=spec.hit_pose or spec.hit.shape!=spec.shape or not spec.shape is BoxShape3D or spec.shape.size!=WorkConsoleMesh.BODY_SIZE or spec.hit.disabled or spec.body.collision_layer!=1 or spec.body.collision_mask!=1: return false
	if active and (_work_console_active!=service or _work_console_meshes.size()!=2): return false
	for i in 2:
		var saved:Dictionary=spec.visuals[i]
		var visual:Variant=saved.node
		if not is_instance_valid(visual) or visual.get_parent()!=(spec.body if i==0 else spec.kiosk) or not visual.is_visible_in_tree() or visual.transform!=saved.transform or visual.global_transform!=saved.pose: return false
		if not saved.mesh is BoxMesh or saved.mesh.size!=(WorkConsoleMesh.BODY_SIZE if i==0 else WorkConsoleMesh.DISPLAY_SIZE) or visual.mesh!=(_work_console_meshes[i] if active else saved.mesh) or visual.material_override!=(null if active else saved.material): return false
	return true

func _release_work_console() -> void:
	if _work_console_meshes.size()==2 and _work_console_targets.has(_work_console_active):
		var spec:Dictionary=_work_console_targets[_work_console_active]
		for i in 2:
			var saved:Dictionary=spec.visuals[i]
			var visual:Variant=saved.node
			if is_instance_valid(visual) and visual.mesh==_work_console_meshes[i]:
				# Restore only the mesh and cleared override we still own.
				if visual.material_override==null: visual.material_override=saved.material
				visual.mesh=saved.mesh
	_work_console_meshes.clear()
	_work_console_active=""

func apply_work_console(service:String) -> bool:
	if service not in [RESEARCH_SERVICE,ENTERPRISE_SERVICE] or not TransitSurfaces.available():
		_release_work_console()
		_work_console_refused=""
		return false
	if _work_console_active!="" and _work_console_active!=service: _release_work_console()
	if _work_console_refused!=service: _work_console_refused=""
	if _work_console_refused==service: return false
	if not _work_console_sources_ok(service,_work_console_active==service):
		_release_work_console()
		_work_console_refused=service
		return false
	if _work_console_active==service: return true
	var body:=WorkConsoleMesh.body()
	var screen:=WorkConsoleMesh.display()
	if body==null or screen==null or not _work_console_sources_ok(service,false):
		_work_console_refused=service
		return false
	_work_console_meshes.assign([body,screen])
	_work_console_active=service
	var spec:Dictionary=_work_console_targets[service]
	for i in 2:
		var visual:MeshInstance3D=spec.visuals[i].node
		visual.mesh=_work_console_meshes[i]
		visual.material_override=null
	return true

## One fixed-generation neighborhood. IDs/footprints are independent of seed;
## only bounded tower heights and tints change. No service or activity is assigned.
func _build_courtyard() -> void:
	var chunk := Node3D.new()
	chunk.name = "CourtyardV1"
	add_child(chunk)
	_box(Vector3(0,-0.15,97.5),Vector3(6,0.3,21),Color("#535d60"),true,false,chunk)
	_box(Vector3(0,-0.15,118),Vector3(20,0.3,20),Color("#535d60"),true,false,chunk)
	for side in [-1,1]:
		if side == 1 and not registry.is_empty():
			for z in [91.25,103.75]:
				_box(Vector3(3,2.1,z),Vector3(0.4,4.2,8.5),Color("#586a67"),true,false,chunk)
		else:
			_box(Vector3(side*3,2.1,97.5),Vector3(0.4,4.2,21),Color("#586a67"),true,false,chunk)
		_box(Vector3(side*6.5,2.1,108),Vector3(7,4.2,0.4),Color("#586a67"),true,false,chunk)
		# Both side passages lead to fixed indoor annexes only on exact registry.
		# When registry validation fails both original sealed walls remain.
		if not registry.is_empty():
			for z in [112.0,124.0]:
				_box(Vector3(side*10,2.1,z),Vector3(0.4,4.2,8),Color("#586a67"),true,false,chunk)
		else:
			_box(Vector3(side*10,2.1,118),Vector3(0.4,4.2,20),Color("#586a67"),true,false,chunk)
	# Keep the original central walk/outer wall intact at X=0. The north
	# walkways open separate Agent and Research bays centered at X=-4 and +6.
	if registry.is_empty():
		_box(Vector3(0,2.1,128),Vector3(20,4.2,0.4),Color("#586a67"),true,false,chunk)
	else:
		_box(Vector3(-8,2.1,128),Vector3(4,4.2,0.4),Color("#586a67"),true,false,chunk)
		_box(Vector3(1,2.1,128),Vector3(6,4.2,0.4),Color("#586a67"),true,false,chunk)
		_box(Vector3(9,2.1,128),Vector3(2,4.2,0.4),Color("#586a67"),true,false,chunk)
	for i in range(4):
		var side := -1 if i < 2 else 1
		var visual := _box(Vector3(side*7.25,3,114+(i%2)*8),Vector3(4,6,5),Color("#596663"),true,false,chunk)
		var body := visual.get_parent() as StaticBody3D
		body.name = "courtyard_v1_block_%d" % i
		generated_blocks.append(body)
	_sign("COURTYARD V1 · EXPLORATION ONLY",Vector3(0,3.4,127.7),0.007,PI)
	_sign("CENTRAL PLAZA RETURN",Vector3(0,3.4,108.1),0.007)
	_refresh_generated()

## A distinct quiet reading hall, joined to the courtyard by a fixed indoor
## corridor. Shelves and lamps are decorative; the only registered service is
## the existing local traveler notebook. No books/AI memory are simulated.
static func in_memory(position: Vector3) -> bool:
	return position.is_finite() and position.y >= 0.0 and position.y <= 3.0 and ((position.x > MEMORY_PASSAGE_X and position.x < 24.0 and absf(position.z-118.0) < 2.0) or (position.x >= 24.0 and position.x < 40.0 and absf(position.z-118.0) < 8.0))

func _build_memory_annex() -> void:
	var hall := Node3D.new()
	hall.name = "MemoryAnnex"
	add_child(hall)
	# Floor, roof, paired corridor walls, solid paneled hall boundary.
	_box(Vector3(17,-0.15,118),Vector3(14,0.3,4),Color("#66665c"),true,false,hall)
	_box(Vector3(17,4.1,118),Vector3(14,0.4,4),Color("#485350"),true,false,hall)
	_box(Vector3(32,-0.15,118),Vector3(16,0.3,16),Color("#727369"),true,false,hall)
	_box(Vector3(32,4.1,118),Vector3(16,0.4,16),Color("#485350"),true,false,hall)
	for side in [-1,1]:
		_box(Vector3(17,2.1,118+side*2),Vector3(14,4.2,0.4),Color("#727670"),true,false,hall)
		_box(Vector3(32,2.1,118+side*8),Vector3(16,4.2,0.4),Color("#727670"),true,false,hall)
		_box(Vector3(24,2.1,118+side*5),Vector3(0.4,4.2,6),Color("#727670"),true,false,hall)
		# Original solid shelves against the far walls; shelves have no data.
		for x in [27.0,32.0,37.0]:
			var shelf:=_box(Vector3(x,1.0,118+side*6.7),MemoryShelving.SIZE,Color("#404c4b"),true,false,hall)
			var body:=shelf.get_parent() as StaticBody3D
			var hit:=body.get_child(1) as CollisionShape3D
			_memory_shelf_targets[shelf]={"body":body,"hit":hit,"shape":hit.shape,"pose":shelf.global_transform,"local":shelf.transform,"body_pose":body.transform,"hit_pose":hit.transform,"mesh":shelf.mesh,"material":shelf.material_override}
			for level in [0.3,0.9,1.5]:
				_box(Vector3(x,level,118+side*6.25),Vector3(3.55,0.08,0.16),Color("#9b9a89"),false,false,hall)
	_box(Vector3(40,2.1,118),Vector3(0.4,4.2,16),Color("#727670"),true,false,hall)
	# Subdued fluorescent fixtures and soft practical interior light.
	for x in [15.0,21.0,28.0,34.0,38.0]:
		_box(Vector3(x,3.83,118),Vector3(2.4,0.14,0.35),Color("#d1d2b6"),false,true,hall)
		var lamp := OmniLight3D.new()
		lamp.light_color = Color("#c5d2c6")
		lamp.light_energy = 0.9
		lamp.omni_range = 7.0
		lamp.position = Vector3(x,3.5,118)
		hall.add_child(lamp)
	_sign("MEMORY DISTRICT / READING ANNEX",Vector3(10.4,3.3,118),0.006,-PI/2)
	_sign("COURTYARD RETURN",Vector3(24.24,3.3,118),0.005,PI/2)
	_sign("TRAVELER NOTEBOOK · LOCAL ONLY",Vector3(39.6,3.2,118),0.007,-PI/2)
	_sign("NO SHARED OR AI MEMORY IN THIS ANNEX",Vector3(39.58,2.75,118),0.005,-PI/2)
	# Original MIT wall archive cabinet; passive geometry only. It has
	# no data, file objects, keys or storage beyond the existing note tool.
	var cabinet:=Node3D.new()
	cabinet.name="NotebookRecoveryCabinet"
	cabinet.position=RECOVERY_CABINET
	hall.add_child(cabinet)
	recovery_cabinet=cabinet
	_box(Vector3.ZERO,Vector3(.46,1.02,1.30),Color("#5b655e"),false,false,cabinet)
	for y:float in [-.30,0,.30]:
		_box(Vector3(-.25,y,0),Vector3(.06,.25,1.17),Color("#7e8876"),false,false,cabinet)
		_box(Vector3(-.294,y,.27),Vector3(.06,.07,.32),Color("#9d9278"),false,false,cabinet)
	_sign("LOCAL NOTE RECOVERY",Vector3(-.287,.02,-.11),.0016,-PI/2,cabinet)
	_sign("V · OPEN RECOVERY",Vector3(-.287,.32,-.11),.0016,-PI/2,cabinet)

## The six original visual owners and unchanged solid footprint must all
## still be mounted. Never mutate unrelated assets or allocate on refusal.
func _memory_shelf_sources_ok(active: bool) -> bool:
	var hall:=get_node_or_null("MemoryAnnex") as Node3D
	if hall==null or hall.transform!=Transform3D.IDENTITY or registry.is_empty() or not kiosks.has(MEMORY_SERVICE) or _memory_shelf_targets.size()!=6: return false
	for shelf in _memory_shelf_targets:
		if not is_instance_valid(shelf): return false
		var spec:Dictionary=_memory_shelf_targets[shelf]
		if not is_instance_valid(spec.body) or not is_instance_valid(spec.hit) or spec.body.get_parent()!=hall or spec.body.get_child_count()!=2 or shelf.get_parent()!=spec.body or spec.hit.get_parent()!=spec.body or not shelf.is_visible_in_tree(): return false
		if shelf.global_transform!=spec.pose or shelf.transform!=spec.local or spec.body.transform!=spec.body_pose or spec.hit.transform!=spec.hit_pose or spec.hit.shape!=spec.shape or not spec.shape is BoxShape3D or spec.shape.size!=MemoryShelving.SIZE or spec.hit.disabled or spec.body.collision_layer!=1 or spec.body.collision_mask!=1: return false
		if not spec.mesh is BoxMesh or spec.mesh.size!=MemoryShelving.SIZE or shelf.mesh!=(_memory_shelf_mesh if active else spec.mesh) or shelf.material_override!=(null if active else spec.material): return false
	return true

func _release_memory_shelves() -> void:
	if _memory_shelf_mesh==null: return
	for shelf in _memory_shelf_targets:
		# Release only our actual installed mesh and cleared override. Respect
		# an independent replacement mesh or subsequently selected material.
		if is_instance_valid(shelf) and shelf.mesh==_memory_shelf_mesh:
			var spec:Dictionary=_memory_shelf_targets[shelf]
			if shelf.material_override==null: shelf.material_override=spec.material
			shelf.mesh=spec.mesh
	_memory_shelf_mesh=null

func apply_memory_shelves(eligible: bool) -> bool:
	if not eligible or not TransitSurfaces.available():
		_release_memory_shelves()
		_memory_shelves_refused=false
		return false
	if _memory_shelves_refused: return false
	if not _memory_shelf_sources_ok(_memory_shelf_mesh!=null):
		_release_memory_shelves()
		_memory_shelves_refused=true
		return false
	if _memory_shelf_mesh!=null: return true
	var mesh:=MemoryShelving.build()
	if mesh==null or not _memory_shelf_sources_ok(false):
		_memory_shelves_refused=true
		return false
	_memory_shelf_mesh=mesh
	for shelf in _memory_shelf_targets:
		shelf.mesh=mesh
		shelf.material_override=null
	return true

func can_use_recovery_cabinet(visitor: Vector3,heading: Vector3) -> bool:
	if registry.is_empty() or not kiosks.has(MEMORY_SERVICE) or not is_instance_valid(recovery_cabinet) or get_node_or_null("MemoryAnnex/NotebookRecoveryCabinet")!=recovery_cabinet or not recovery_cabinet.is_visible_in_tree() or recovery_cabinet.global_transform!=Transform3D(Basis.IDENTITY,RECOVERY_CABINET) or not in_memory(visitor) or not heading.is_finite(): return false
	if visitor.y<.55 or visitor.y>1.25: return false
	var offset:=Vector3(RECOVERY_CABINET.x-visitor.x,0,RECOVERY_CABINET.z-visitor.z)
	var forward:=Vector3(heading.x,0,heading.z)
	return visitor.x<RECOVERY_CABINET.x-.35 and offset.length()<=2.0 and forward.length_squared()>.01 and forward.normalized().dot(offset.normalized())>=.65


## A restrained service corridor and roofed observation room. Racks are
## geometry only, never inventory, utilization or a network connection.
static func in_technology(position: Vector3) -> bool:
	return position.is_finite() and position.y >= 0.0 and position.y <= 3.0 and ((position.x < -10.0 and position.x > -24.0 and absf(position.z-118.0) < 2.0) or (position.x <= -24.0 and position.x > -40.0 and absf(position.z-118.0) < 8.0))

func _build_technology_annex() -> void:
	var hall := Node3D.new()
	hall.name = "TechnologyAnnex"
	add_child(hall)
	_box(Vector3(-17,-0.15,118),Vector3(14,0.3,4),Color("#525e60"),true,false,hall)
	_box(Vector3(-17,4.1,118),Vector3(14,0.4,4),Color("#424e51"),true,false,hall)
	_box(Vector3(-32,-0.15,118),Vector3(16,0.3,16),Color("#6d7776"),true,false,hall)
	_box(Vector3(-32,4.1,118),Vector3(16,0.4,16),Color("#424e51"),true,false,hall)
	for side in [-1,1]:
		_box(Vector3(-17,2.1,118+side*2),Vector3(14,4.2,0.4),Color("#7b8380"),true,false,hall)
		_box(Vector3(-32,2.1,118+side*8),Vector3(16,4.2,0.4),Color("#7b8380"),true,false,hall)
		_box(Vector3(-24,2.1,118+side*5),Vector3(0.4,4.2,6),Color("#7b8380"),true,false,hall)
		for x in [-27.0,-32.0,-37.0]:
			_technology_rack_register(_box(Vector3(x,1.35,118+side*6.6),TechnologyRackMesh.CASE_SIZE,Color("#414c50"),true,false,hall),"case")
			for tier in range(6):
				_technology_rack_register(_box(Vector3(x,0.3+tier*0.4,118+side*5.95),TechnologyRackMesh.TIER_SIZE,Color("#697475"),false,false,hall),"tier")
	_box(Vector3(-40,2.1,118),Vector3(0.4,4.2,16),Color("#7b8380"),true,false,hall)
	for x in [-15.0,-21.0,-28.0,-34.0,-38.0]:
		_box(Vector3(x,3.83,118),Vector3(2.4,0.14,0.35),Color("#ced7d1"),false,true,hall)
		var lamp := OmniLight3D.new()
		lamp.light_color = Color("#c6d0cb")
		lamp.light_energy = 0.8
		lamp.omni_range = 7.0
		lamp.position = Vector3(x,3.5,118)
		hall.add_child(lamp)
	_sign("TECHNOLOGY DISTRICT / CORE",Vector3(-10.4,3.3,118),0.006,PI/2)
	_sign("COURTYARD RETURN",Vector3(-24.24,3.3,118),0.005,-PI/2)
	_sign("CORE OBSERVATION · MANUAL READ ONLY",Vector3(-39.6,3.2,118),0.006,PI/2)
	_sign("DECORATIVE RACKS · NO DEVICE TELEMETRY",Vector3(-39.58,2.75,118),0.005,PI/2)
	# Original shallow wall console (visual only), deliberately distinct
	# from the signed CORE kiosk and the decorative server racks.
	var terminal := Node3D.new()
	terminal.name = "LocalDeviceTerminal"
	terminal.position=DEVICE_TERMINAL
	hall.add_child(terminal)
	device_terminal=terminal
	_box(Vector3.ZERO,Vector3(.6,.84,1.24),Color("#484d4b"),false,false,terminal)
	_box(Vector3(.32,.06,0),Vector3(.04,.5,1.04),Color("#2c3939"),false,false,terminal)
	_box(Vector3(.32,-.31,0),Vector3(.04,.12,.9),Color("#9b937d"),false,false,terminal)
	_sign("LOCAL CPU / MEMORY",Vector3(.36,.08,0),.0018,PI/2,terminal)
	_sign("R · OPEN MANUAL READ",Vector3(.36,-.1,0),.0018,PI/2,terminal)

## Track only the existing passive rack visual owners; all original
## collision bodies, signs, device terminals and registry IDs stay intact.
func _technology_rack_register(visual:MeshInstance3D,kind:String) -> void:
	var parent:=visual.get_parent() as Node3D
	var hit:CollisionShape3D=parent.get_child(1) as CollisionShape3D if kind=="case" else null
	var size:=TechnologyRackMesh.CASE_SIZE if kind=="case" else TechnologyRackMesh.TIER_SIZE
	_technology_rack_targets[visual]={"kind":kind,"size":size,"parent":parent,"pose":visual.transform,"world":visual.global_transform,"parent_pose":parent.transform,"mesh":visual.mesh,"material":visual.material_override,"hit":hit,"shape":hit.shape if hit!=null else null,"hit_pose":hit.transform if hit!=null else Transform3D.IDENTITY}

func _technology_rack_sources_ok(active:bool) -> bool:
	var hall:=get_node_or_null("TechnologyAnnex") as Node3D
	if hall==null or hall.transform!=Transform3D.IDENTITY or registry.is_empty() or not kiosks.has(TECHNOLOGY_SERVICE) or _technology_rack_targets.size()!=42:return false
	var cases:=0
	for visual in _technology_rack_targets:
		if not is_instance_valid(visual):return false
		var spec:Dictionary=_technology_rack_targets[visual]
		if not is_instance_valid(spec.parent) or visual.get_parent()!=spec.parent or not visual.is_visible_in_tree() or visual.transform!=spec.pose or visual.global_transform!=spec.world or spec.parent.transform!=spec.parent_pose:return false
		if spec.kind=="case":
			cases+=1
			if not spec.parent is StaticBody3D or spec.parent.get_parent()!=hall or spec.parent.get_child_count()!=2 or not is_instance_valid(spec.hit) or spec.hit.get_parent()!=spec.parent or spec.hit.transform!=spec.hit_pose or spec.hit.disabled or spec.hit.shape!=spec.shape or not spec.shape is BoxShape3D or spec.shape.size!=spec.size or spec.parent.collision_layer!=1 or spec.parent.collision_mask!=1:return false
		elif spec.kind!="tier" or spec.parent!=hall:return false
		if not spec.mesh is BoxMesh or spec.mesh.size!=spec.size or visual.mesh!=(_technology_rack_meshes.get(spec.kind) if active else spec.mesh) or visual.material_override!=(null if active else spec.material):return false
	return cases==6

func _release_technology_racks() -> void:
	if _technology_rack_meshes.is_empty():return
	for visual in _technology_rack_targets:
		var spec:Dictionary=_technology_rack_targets[visual]
		# Do not restore over an independently replaced mesh or override.
		if is_instance_valid(visual) and visual.mesh==_technology_rack_meshes.get(spec.kind):
			if visual.material_override==null:visual.material_override=spec.material
			visual.mesh=spec.mesh
	_technology_rack_meshes.clear()

func apply_technology_racks(eligible:bool) -> bool:
	if not eligible or not TransitSurfaces.available():
		_release_technology_racks()
		_technology_rack_refused=false
		return false
	if _technology_rack_refused:return false
	if not _technology_rack_sources_ok(not _technology_rack_meshes.is_empty()):
		_release_technology_racks()
		_technology_rack_refused=true
		return false
	if not _technology_rack_meshes.is_empty():return true
	var casing:=TechnologyRackMesh.casing()
	var tier:=TechnologyRackMesh.tier()
	if casing==null or tier==null or not _technology_rack_sources_ok(false):
		_technology_rack_refused=true
		return false
	_technology_rack_meshes={"case":casing,"tier":tier}
	for visual in _technology_rack_targets:
		visual.mesh=_technology_rack_meshes[_technology_rack_targets[visual].kind]
		visual.material_override=null
	return true

## World-space proximity and facing, without adding a collider or a
## registry destination. The existing CORE approach remains unchanged.
func can_use_device_terminal(visitor: Vector3,heading: Vector3) -> bool:
	if registry.is_empty() or not kiosks.has(TECHNOLOGY_SERVICE) or not is_instance_valid(device_terminal) or get_node_or_null("TechnologyAnnex/LocalDeviceTerminal")!=device_terminal or not device_terminal.is_visible_in_tree() or device_terminal.global_transform!=Transform3D(Basis.IDENTITY,DEVICE_TERMINAL) or not in_technology(visitor) or not heading.is_finite(): return false
	if visitor.y<.55 or visitor.y>1.25: return false
	var offset:=Vector3(DEVICE_TERMINAL.x-visitor.x,0,DEVICE_TERMINAL.z-visitor.z)
	var forward:=Vector3(heading.x,0,heading.z)
	return visitor.x>DEVICE_TERMINAL.x+.35 and offset.length()<=2.0 and forward.length_squared()>.01 and forward.normalized().dot(offset.normalized())>=.65


## Fixed north office wing. Empty cubicles are original architecture;
## no desk claims, resident assignments, agent placement or fake activity.
static func in_agent_annex(position: Vector3) -> bool:
	return position.is_finite() and position.y >= 0.0 and position.y <= 3.0 and ((position.z > 128.0 and position.z < 142.0 and absf(position.x+4.0) < 2.0) or (position.z >= 142.0 and position.z < 158.0 and absf(position.x+4.0) < 8.0))

func _build_agent_annex() -> void:
	var hall := Node3D.new()
	hall.name = "AgentAnnex"
	add_child(hall)
	_box(Vector3(-4,-0.15,135),Vector3(4,0.3,14),Color("#716d5f"),true,false,hall)
	_box(Vector3(-4,4.1,135),Vector3(4,0.4,14),Color("#535650"),true,false,hall)
	_box(Vector3(-4,-0.15,150),Vector3(16,0.3,16),Color("#756f65"),true,false,hall)
	_box(Vector3(-4,4.1,150),Vector3(16,0.4,16),Color("#535650"),true,false,hall)
	for side in [-1,1]:
		_box(Vector3(-4+side*2,2.1,135),Vector3(0.4,4.2,14),Color("#898579"),true,false,hall)
		_box(Vector3(-4+side*8,2.1,150),Vector3(0.4,4.2,16),Color("#898579"),true,false,hall)
		_box(Vector3(-4+side*5,2.1,142),Vector3(6,4.2,0.4),Color("#898579"),true,false,hall)
		for z in [145.0,150.0,155.0]:
			# Solid empty desk and partition; no assigned occupant or computer claim.
			_agent_cubicle_register(_box(Vector3(-4+side*6.4,0.4,z),AgentCubicleMesh.DESK_SIZE,Color("#8c8775"),true,false,hall),"desk")
			_agent_cubicle_register(_box(Vector3(-4+side*5.4,0.85,z+1.25),AgentCubicleMesh.PARTITION_SIZE,Color("#676e67"),true,false,hall),"partition")
			_agent_cubicle_register(_box(Vector3(-4+side*6.6,0.85,z),AgentCubicleMesh.TOP_SIZE,Color("#bbb39f"),false,false,hall),"top")
	_box(Vector3(-4,2.1,158),Vector3(16,4.2,0.4),Color("#898579"),true,false,hall)
	for z in [132.0,138.0,145.0,150.0,155.0]:
		_box(Vector3(-4,3.83,z),Vector3(2.4,0.14,0.35),Color("#d3d0bb"),false,true,hall)
		var lamp := OmniLight3D.new()
		lamp.light_color = Color("#dbd4c5")
		lamp.light_energy = 0.85
		lamp.omni_range = 7.0
		lamp.position = Vector3(-4,3.5,z)
		hall.add_child(lamp)
	_sign("AGENT DISTRICT / CREW ANNEX",Vector3(-4,3.25,128.35),0.005,PI)
	_sign("COURTYARD RETURN",Vector3(-4,3.3,142.24),0.005)
	_sign("CREW ROSTER · MANUAL READ ONLY",Vector3(-4,3.22,157.65),0.006,PI)
	_sign("UNASSIGNED DESKS · NO LIVE OCCUPANCY",Vector3(-4,2.77,157.65),0.005,PI)
	# Original wall-mounted archive card reader; static appearance only.
	# Separate from the signed crew kiosk, no new route or hardware reading.
	var station:=Node3D.new()
	station.name="WorkHistoryStation"
	station.position=HISTORY_STATION
	hall.add_child(station)
	history_station=station
	_box(Vector3.ZERO,Vector3(1.32,.88,.32),Color("#716b59"),false,false,station)
	_box(Vector3(0,.09,-.18),Vector3(1.13,.48,.04),Color("#333d38"),false,false,station)
	_box(Vector3(0,-.29,-.2),Vector3(1.05,.16,.08),Color("#b0a78b"),false,false,station)
	for x in [-.39,-.13,.13,.39]:
		_box(Vector3(x,-.29,-.247),Vector3(.18,.055,.008),Color("#514b42"),false,false,station)
	_sign("WORK HISTORY REVIEW",Vector3(0,.15,-.207),.0018,PI,station)
	_sign("H · OPEN MANUAL REVIEW",Vector3(0,-.03,-.207),.0018,PI,station)

## Track only the six original desks, worktops and privacy partitions.
## Their original solid volumes and real Crew/History routes remain authoritative.
func _agent_cubicle_register(visual:MeshInstance3D,kind:String) -> void:
	var parent:=visual.get_parent() as Node3D
	var hit:CollisionShape3D=parent.get_child(1) as CollisionShape3D if kind!="top" else null
	var size:=AgentCubicleMesh.DESK_SIZE if kind=="desk" else (AgentCubicleMesh.TOP_SIZE if kind=="top" else AgentCubicleMesh.PARTITION_SIZE)
	_agent_cubicle_targets[visual]={"kind":kind,"size":size,"parent":parent,"pose":visual.transform,"world":visual.global_transform,"parent_pose":parent.transform,"mesh":visual.mesh,"material":visual.material_override,"hit":hit,"shape":hit.shape if hit!=null else null,"hit_pose":hit.transform if hit!=null else Transform3D.IDENTITY}

func _agent_cubicle_sources_ok(active:bool) -> bool:
	var hall:=get_node_or_null("AgentAnnex") as Node3D
	if hall==null or hall.transform!=Transform3D.IDENTITY or registry.is_empty() or not kiosks.has(AGENT_SERVICE) or _agent_cubicle_targets.size()!=18:return false
	var counts:Dictionary={"desk":0,"top":0,"partition":0}
	for visual in _agent_cubicle_targets:
		if not is_instance_valid(visual):return false
		var spec:Dictionary=_agent_cubicle_targets[visual]
		if not is_instance_valid(spec.parent) or visual.get_parent()!=spec.parent or not visual.is_visible_in_tree() or visual.transform!=spec.pose or visual.global_transform!=spec.world or spec.parent.transform!=spec.parent_pose:return false
		if not counts.has(spec.kind):return false
		counts[spec.kind]+=1
		if spec.kind=="desk" or spec.kind=="partition":
			if not spec.parent is StaticBody3D or spec.parent.get_parent()!=hall or spec.parent.get_child_count()!=2 or not is_instance_valid(spec.hit) or spec.hit.get_parent()!=spec.parent or spec.hit.transform!=spec.hit_pose or spec.hit.disabled or spec.hit.shape!=spec.shape or not spec.shape is BoxShape3D or spec.shape.size!=spec.size or spec.parent.collision_layer!=1 or spec.parent.collision_mask!=1:return false
		elif spec.parent!=hall:return false
		if not spec.mesh is BoxMesh or spec.mesh.size!=spec.size or visual.mesh!=(_agent_cubicle_meshes.get(spec.kind) if active else spec.mesh) or visual.material_override!=(null if active else spec.material):return false
	return counts.values()==[6,6,6]

func _release_agent_cubicles() -> void:
	if _agent_cubicle_meshes.is_empty():return
	for visual in _agent_cubicle_targets:
		var spec:Dictionary=_agent_cubicle_targets[visual]
		if is_instance_valid(visual) and visual.mesh==_agent_cubicle_meshes.get(spec.kind):
			# Do not overwrite another owner's independent material/mesh.
			if visual.material_override==null:visual.material_override=spec.material
			visual.mesh=spec.mesh
	_agent_cubicle_meshes.clear()

func apply_agent_cubicles(eligible:bool) -> bool:
	if not eligible or not TransitSurfaces.available():
		_release_agent_cubicles()
		_agent_cubicle_refused=false
		return false
	if _agent_cubicle_refused:return false
	if not _agent_cubicle_sources_ok(not _agent_cubicle_meshes.is_empty()):
		_release_agent_cubicles()
		_agent_cubicle_refused=true
		return false
	if not _agent_cubicle_meshes.is_empty():return true
	var desk:=AgentCubicleMesh.desk()
	var top:=AgentCubicleMesh.top()
	var partition:=AgentCubicleMesh.partition()
	if desk==null or top==null or partition==null or not _agent_cubicle_sources_ok(false):
		_agent_cubicle_refused=true
		return false
	_agent_cubicle_meshes={"desk":desk,"top":top,"partition":partition}
	for visual in _agent_cubicle_targets:
		visual.mesh=_agent_cubicle_meshes[_agent_cubicle_targets[visual].kind]
		visual.material_override=null
	return true

func can_use_history_station(visitor: Vector3,heading: Vector3) -> bool:
	if registry.is_empty() or not kiosks.has(AGENT_SERVICE) or not is_instance_valid(history_station) or get_node_or_null("AgentAnnex/WorkHistoryStation")!=history_station or not history_station.is_visible_in_tree() or history_station.global_transform!=Transform3D(Basis.IDENTITY,HISTORY_STATION) or not in_agent_annex(visitor) or not heading.is_finite(): return false
	if visitor.y<.55 or visitor.y>1.25: return false
	var offset:=Vector3(HISTORY_STATION.x-visitor.x,0,HISTORY_STATION.z-visitor.z)
	var forward:=Vector3(heading.x,0,heading.z)
	return visitor.z<HISTORY_STATION.z-.35 and offset.length()<=2.0 and forward.length_squared()>.01 and forward.normalized().dot(offset.normalized())>=.65


## A quiet laboratory reading room, connected to a separate north-east
## bay. Static desks illuminate only the room, never a research activity.
static func in_research_annex(position: Vector3) -> bool:
	return position.is_finite() and position.y >= 0.0 and position.y <= 3.0 and ((position.z > 128.0 and position.z < 142.0 and absf(position.x-6.0) < 2.0) or (position.z >= 142.0 and position.z < 158.0 and position.x > 4.0 and position.x < 16.0))

func _build_research_annex() -> void:
	var hall := Node3D.new()
	hall.name = "ResearchAnnex"
	add_child(hall)
	_box(Vector3(6,-0.15,135),Vector3(4,0.3,14),Color("#77796e"),true,false,hall)
	_box(Vector3(6,4.1,135),Vector3(4,0.4,14),Color("#515b58"),true,false,hall)
	_box(Vector3(10,-0.15,150),Vector3(12,0.3,16),Color("#81877e"),true,false,hall)
	_box(Vector3(10,4.1,150),Vector3(12,0.4,16),Color("#515b58"),true,false,hall)
	for side in [-1,1]:
		_box(Vector3(6+side*2,2.1,135),Vector3(0.4,4.2,14),Color("#8b9489"),true,false,hall)
		# AgentAnnex and ResearchAnnex are built together only from the
		# pinned registry. Its existing east wall at X=4 is our west wall.
		# Keep that one solid body; avoid coincident render/collision surfaces.
		if side == 1:
			# Fixed east opening to Enterprise corridor. Both annexes
			# exist only when the same exact bundled v6 contract is accepted.
			for z in [145.0,155.0]:
				_box(Vector3(16,2.1,z),Vector3(0.4,4.2,6),Color("#8b9489"),true,false,hall)
	_box(Vector3(12,2.1,142),Vector3(8,4.2,0.4),Color("#8b9489"),true,false,hall)
	_box(Vector3(10,2.1,158),Vector3(12,4.2,0.4),Color("#8b9489"),true,false,hall)
	for z in [146.5,153.8]:
		_box(Vector3(14.2,0.42,z),Vector3(2.2,0.84,2.8),Color("#536565"),true,false,hall)
		_box(Vector3(14.2,0.87,z),Vector3(2.3,0.14,2.9),Color("#b0b6aa"),false,false,hall)
		_box(Vector3(14.9,1.3,z),Vector3(0.22,0.75,2.4),Color("#798582"),true,false,hall)
	# Keep the path from corridor around kiosk and back unobstructed.
	for z in [132.0,138.0,145.0,150.0,155.0]:
		var x := 6.0 if z < 142.0 else 10.0
		_box(Vector3(x,3.83,z),Vector3(2.4,0.14,0.35),Color("#d3d9d5"),false,true,hall)
		var lamp := OmniLight3D.new()
		lamp.light_color = Color("#d0dcd5")
		lamp.light_energy = 0.85
		lamp.omni_range = 7.0
		lamp.position = Vector3(x,3.5,z)
		hall.add_child(lamp)
	_sign("RESEARCH DISTRICT / EVIDENCE ANNEX",Vector3(6,3.25,128.35),0.0048,PI)
	_sign("COURTYARD RETURN",Vector3(6,3.3,142.24),0.005)
	_sign("PASTED SOURCE REVIEW · LOCAL ONLY",Vector3(10,3.22,157.65),0.006,PI)
	_sign("NO VERIFIED FACTS OR AUTOMATIC RESEARCH",Vector3(10,2.77,157.65),0.005,PI)

## The administrative reporting annex joins the Research east bay.
## Empty furnishings do not indicate live business operations or staff.
static func in_enterprise_annex(position: Vector3) -> bool:
	return position.is_finite() and position.y >= 0.0 and position.y <= 3.0 and ((position.x > 16.0 and position.x < 30.0 and absf(position.z-150.0) < 2.0) or (position.x >= 30.0 and position.x < 46.0 and absf(position.z-150.0) < 8.0))

func _build_enterprise_annex() -> void:
	var hall := Node3D.new()
	hall.name = "EnterpriseAnnex"
	add_child(hall)
	_box(Vector3(23,-0.15,150),Vector3(14,0.3,4),Color("#74736a"),true,false,hall)
	_box(Vector3(23,4.1,150),Vector3(14,0.4,4),Color("#53524b"),true,false,hall)
	_box(Vector3(38,-0.15,150),Vector3(16,0.3,16),Color("#827b6a"),true,false,hall)
	_box(Vector3(38,4.1,150),Vector3(16,0.4,16),Color("#53524b"),true,false,hall)
	for side in [-1,1]:
		_box(Vector3(23,2.1,150+side*2),Vector3(14,4.2,0.4),Color("#8b8577"),true,false,hall)
		_box(Vector3(38,2.1,150+side*8),Vector3(16,4.2,0.4),Color("#8b8577"),true,false,hall)
		_box(Vector3(30,2.1,150+side*5),Vector3(0.4,4.2,6),Color("#8b8577"),true,false,hall)
		for x in [33.0,43.0]:
			_box(Vector3(x,0.4,150+side*5.8),Vector3(3.1,0.8,1.5),Color("#635f54"),true,false,hall)
			_box(Vector3(x,0.85,150+side*5.8),Vector3(3.2,0.14,1.6),Color("#bab29e"),false,false,hall)
	_box(Vector3(46,2.1,150),Vector3(0.4,4.2,16),Color("#8b8577"),true,false,hall)
	for x in [20.0,26.0,33.0,39.0,44.0]:
		_box(Vector3(x,3.83,150),Vector3(2.4,0.14,0.35),Color("#ddd2bd"),false,true,hall)
		var lamp := OmniLight3D.new()
		lamp.light_color = Color("#ddd5c7")
		lamp.light_energy = 0.85
		lamp.omni_range = 7.0
		lamp.position = Vector3(x,3.5,150)
		hall.add_child(lamp)
	_sign("ENTERPRISE / OPERATIONS ANNEX",Vector3(16.35,3.25,150),0.005,-PI/2)
	_sign("RESEARCH RETURN",Vector3(30.24,3.3,150),0.005,PI/2)
	_sign("PASTED AGGREGATE COUNTS",Vector3(45.65,3.22,150),0.006,-PI/2)
	_sign("HISTORICAL · NOT LIVE OR VERIFIED",Vector3(45.65,2.77,150),0.005,-PI/2)
	# The exact existing original radio is reused. No new audio node,
	# furniture body, trigger, or registered service is introduced.
	var radio_scene:=preload("res://lounge_radio_asset.gd").load_radio()
	var radio: Node3D=radio_scene.instantiate() as Node3D if radio_scene!=null else null
	if radio!=null:
		radio.name="EnterpriseLoungeRadio"
		radio.position=ENTERPRISE_RADIO
		radio.set_meta("decorative_only",true)
		hall.add_child(radio)
		enterprise_radio_status=Label3D.new()
		enterprise_radio_status.name="EnterpriseRadioStatus"
		enterprise_radio_status.font_size=42
		enterprise_radio_status.pixel_size=.004
		enterprise_radio_status.outline_size=6
		enterprise_radio_status.modulate=Color("#e3d9c6")
		enterprise_radio_status.position=ENTERPRISE_RADIO+Vector3(0,.70,.03)
		enterprise_radio_status.set_meta("decorative_only",true)
		hall.add_child(enterprise_radio_status)
		set_enterprise_radio_status("")

## Only the actual mounted, checked-pinned radio front; this is an
## interaction affordance for the existing player, not a new City route.
func can_use_enterprise_radio(visitor: Vector3,heading: Vector3) -> bool:
	if not kiosks.has(ENTERPRISE_SERVICE) or not in_enterprise_annex(visitor) or not heading.is_finite(): return false
	var radio:=get_node_or_null("EnterpriseAnnex/EnterpriseLoungeRadio") as Node3D
	if radio==null or not radio.is_visible_in_tree() or not radio.position.is_equal_approx(ENTERPRISE_RADIO): return false
	var delta:=visitor-radio.global_position
	if delta.y<-.10 or delta.y>1.4 or delta.z<.40 or absf(delta.x)>.85: return false
	var toward:=Vector3(-delta.x,0,-delta.z)
	var forward:=Vector3(heading.x,0,heading.z)
	return toward.length_squared()<=1.6*1.6 and toward.length_squared()>.001 and forward.length_squared()>.001 and forward.normalized().dot(toward.normalized())>=.7

## The host supplies only the actual shared player's state_label. Never
## echo arbitrary metadata, user data, credentials, or pretend telemetry.
func set_enterprise_radio_status(state: String) -> void:
	if not is_instance_valid(enterprise_radio_status): return
	var display: String
	match state:
		"Stopped": display="STOPPED"
		"Paused": display="PAUSED"
		"Playing offline": display="PLAYING OFFLINE"
		"Unavailable · recording missing or invalid": display="UNAVAILABLE"
		_: display="STATUS UNAVAILABLE"
	var caption:="DREAM RADIO · F\n"+display
	if enterprise_radio_status.text!=caption: enterprise_radio_status.text=caption

## Bounded original retail aisle: fixed shelf footprints and stable IDs,
## seeded color accents; decorative merchandise is never real inventory.
static func in_retail_annex(position: Vector3) -> bool:
	return position.is_finite() and position.y >= 0.0 and position.y <= 3.0 and ((position.x > 9.0 and position.x < 23.0 and absf(position.z-22.0) < 2.0) or (position.x >= 23.0 and position.x < 43.0 and absf(position.z-22.0) < 8.0))

func _build_retail_annex() -> void:
	var hall := Node3D.new()
	hall.name = "RetailAnnex"
	add_child(hall)
	_box(Vector3(16,-0.15,22),Vector3(14,0.3,4),Color("#7b8074"),true,false,hall)
	_box(Vector3(16,4.1,22),Vector3(14,0.4,4),Color("#555b55"),true,false,hall)
	_box(Vector3(33,-0.15,22),Vector3(20,0.3,16),Color("#929486"),true,false,hall)
	_box(Vector3(33,4.1,22),Vector3(20,0.4,16),Color("#555b55"),true,false,hall)
	var fascia_model := preload("res://city_assets.gd").load_retail_fascia()
	for side in [-1,1]:
		_box(Vector3(16,2.1,22+side*2),Vector3(14,4.2,0.4),Color("#a5a396"),true,false,hall)
		_box(Vector3(33,2.1,22+side*8),Vector3(20,4.2,0.4),Color("#a5a396"),true,false,hall)
		_box(Vector3(23,2.1,22+side*5),Vector3(0.4,4.2,6),Color("#a5a396"),true,false,hall)
		# Original solid shelving bays, all kept outside the broad center aisle.
		for x in [27.0,33.0,39.0]:
			var shelf := _box(Vector3(x,1.1,22+side*5.8),Vector3(3.6,2.2,1.4),Color("#6d786f"),true,false,hall)
			var body := shelf.get_parent() as StaticBody3D
			body.name = "retail_v1_bay_%d" % retail_shelves.size()
			retail_shelves.append(shelf)
			var fascia: Node3D = fascia_model.instantiate() if fascia_model != null else null
			if fascia != null:
				fascia.name = "RetailFascia_%d" % (retail_shelves.size()-1)
				fascia.position = Vector3(x,0,22+side*5.04)
				fascia.rotation.y = 0.0 if side < 0 else PI
				fascia.set_meta("decorative_only",true)
				hall.add_child(fascia)
			else:
				for y in [0.35,0.95,1.55]:
					var trim := _box(Vector3(x,y,22+side*5.04),Vector3(3.5,0.12,0.18),Color("#bec1ac"),false,false,hall)
					trim.name = "RetailFasciaFallback_%d_%s" % [retail_shelves.size()-1,str(y)]
				var header := _box(Vector3(x,2.18,22+side*5.0),Vector3(3.5,0.3,0.18),Color("#8c9079"),false,false,hall)
				header.name = "RetailFasciaFallback_%d_Header" % (retail_shelves.size()-1)
	_box(Vector3(43,2.1,22),Vector3(0.4,4.2,16),Color("#a5a396"),true,false,hall)
	for x in [13.0,19.0,27.0,33.0,39.0]:
		_box(Vector3(x,3.83,22),Vector3(2.4,0.14,0.35),Color("#e3dfc5"),false,true,hall)
		var lamp := OmniLight3D.new()
		lamp.light_color = Color("#dddcc5")
		lamp.light_energy = 0.85
		lamp.omni_range = 7.0
		lamp.position = Vector3(x,3.5,22)
		hall.add_child(lamp)
	_sign("RETAIL / SAMPLE AISLE",Vector3(9.36,3.25,22),0.005,-PI/2)
	_sign("ATRIUM RETURN",Vector3(23.24,3.3,22),0.005,PI/2)
	_sign("BUNDLED CITY KIT · CATALOGUE",Vector3(42.65,3.22,22),0.006,-PI/2)
	_sign("DECORATIVE SHELVES · NO USER STORAGE",Vector3(42.65,2.77,22),0.005,-PI/2)
	_build_retail_furniture(hall)
	_apply_retail_furniture()
	_refresh_retail_palette()

## Fixed side-bay sets keep the center aisle, existing shelves, entrance and
## catalogue approach open. These are fictional furnishings, not inventory.
func _build_retail_furniture(hall: Node3D) -> void:
	var sets := Node3D.new()
	sets.name = "RetailFurniturePresets"
	hall.add_child(sets)
	for mode in RETAIL_LAYOUTS:
		if mode == "original": continue
		var group := Node3D.new()
		group.name = mode.replace("-","_")
		sets.add_child(group)
		var counters: bool = mode == "display-counters"
		var dimensions := Vector3(2.8,1.1,0.9) if counters else Vector3(2.6,0.55,0.9)
		var bodies: Array[StaticBody3D] = []
		for i in range(2):
			var at := Vector3(30.0 if i==0 else 39.0,dimensions.y*0.5,19.0 if (i==0)==counters else 25.0)
			var mesh := _box(at,dimensions,Color("#81776b") if counters else Color("#5d756c"),true,false,group)
			var body := mesh.get_parent() as StaticBody3D
			body.name = "%s_%d" % [group.name,i]
			bodies.append(body)
			_box(at+Vector3(0,dimensions.y*0.5,0),Vector3(dimensions.x,0.08,dimensions.z),Color("#c8b594") if counters else Color("#9aab91"),false,false,group)
		retail_furniture[mode] = {"group":group,"bodies":bodies,"size":dimensions}

func _apply_retail_furniture() -> void:
	for mode in retail_furniture:
		var entry: Dictionary = retail_furniture[mode]
		var active: bool = mode == retail_layout
		entry.group.visible = active
		for body in entry.bodies:
			body.collision_layer = 1 if active else 0

func _retail_candidate_clear(next: String, visitor_position: Vector3) -> bool:
	if not next in RETAIL_LAYOUTS or not visitor_position.is_finite() or not kiosks.has(RETAIL_SERVICE): return false
	if next != "original":
		if not retail_furniture.has(next): return false
		var candidate: Dictionary = retail_furniture[next]
		# Conservative capsule clearance (radius .28m plus margin); never
		# appear inside the actual visitor while a modal is open.
		for body in candidate.bodies:
			var size: Vector3 = candidate.size
			var delta: Vector3 = visitor_position-body.global_position
			if absf(delta.x) <= size.x*0.5+0.35 and absf(delta.z) <= size.z*0.5+0.35 and absf(delta.y) <= size.y*0.5+0.9:
				return false
	return true

func preview_retail_layout(next: String, visitor_position: Vector3) -> bool:
	if not _retail_candidate_clear(next,visitor_position): return false
	retail_layout = next
	_apply_retail_furniture()
	return true

## A rollback is narrower than a new preview: at modal opening capture the
## actual previously clear visitor position and exact active furniture mode.
## The normal modal freezes movement. A previously clear position close to an
## existing solid may be inside the larger conservative NEW placement margin.
func begin_retail_preview(visitor: CharacterBody3D) -> void:
	_retail_rollback.clear()
	if not is_instance_valid(visitor) or not kiosks.has(RETAIL_SERVICE) or not visitor.global_position.is_finite(): return
	_retail_rollback = {
		"visitor":weakref(visitor),"origin":visitor.global_position,"mode":retail_layout,
		"clear":not visitor.test_move(visitor.global_transform,Vector3.ZERO,null,0.001,true)
	}

func retail_preview_ready(visitor: CharacterBody3D) -> bool:
	if _retail_rollback.is_empty() or not is_instance_valid(visitor) or _retail_rollback.visitor.get_ref() != visitor or visitor.global_position != _retail_rollback.origin: return false
	# A contact with unrelated fixed geometry (e.g. catalogue kiosk) is
	# harmless when the same conservative furniture guard independently
	# proves the baseline safe to restore; Original only removes props.
	return _retail_rollback.clear or _retail_candidate_clear(_retail_rollback.mode,_retail_rollback.origin)

func restore_retail_preview(visitor: CharacterBody3D) -> bool:
	if _retail_rollback.is_empty() or not is_instance_valid(visitor) or _retail_rollback.visitor.get_ref() != visitor: return false
	var baseline: String = _retail_rollback.mode
	if not baseline in RETAIL_LAYOUTS or not kiosks.has(RETAIL_SERVICE): return false
	if baseline == retail_layout: return true
	if _retail_rollback.clear and visitor.global_position == _retail_rollback.origin:
		# Only reinstate the previously active, observed-clear geometry at
		# the same frozen position. Never bypass a NEW candidate's margin.
		retail_layout = baseline
		_apply_retail_furniture()
		return true
	return preview_retail_layout(baseline,visitor.global_position)

func end_retail_preview(visitor: CharacterBody3D) -> void:
	if not _retail_rollback.is_empty() and _retail_rollback.visitor.get_ref() == visitor: _retail_rollback.clear()

func _refresh_retail_palette() -> void:
	const RETAIL_PALETTE := ["#80938a","#949c7a","#79928e","#aa9483","#858b77"]
	for i in retail_shelves.size():
		var key := ("retail-v1:%d:%d" % [seed,i]).sha256_text().substr(0,8).hex_to_int()
		retail_shelves[i].material_override.albedo_color = Color(RETAIL_PALETTE[key%RETAIL_PALETTE.size()])

func _refresh_generated() -> void:
	for i in generated_blocks.size():
		var body := generated_blocks[i]
		var height := float(6 + (seed*17 + i*7 + GENERATION_VERSION*3)%8)
		body.position.y = height*0.5
		var visual := body.get_child(0) as MeshInstance3D
		(visual.mesh as BoxMesh).size.y = height
		visual.material_override.albedo_color = Color(PALETTE[(seed*17+i*13+7)%PALETTE.size()])
		(body.get_child(1).shape as BoxShape3D).size.y = height

## Readout only; never changes registry, agents, collision, or persisted state.
func clear_crew_observation() -> void:
	for sign in [crew_observation_sign,agent_observation_sign]:
		if sign != null:
			sign.text = "CREW STATUS · NO OBSERVATION"
			sign.modulate = Color("#a9b5b1")

func show_crew_observation(tasks: Dictionary, room: String) -> void:
	# Only the local room's physical display shows the explicitly read
	# snapshot; the other kiosk remains neutral. Never infer presence.
	var sign: Label3D = crew_observation_sign if room == "city" else (agent_observation_sign if room == "agent" else null)
	if sign == null: return
	sign.text = "SELECTED CREW · MANUAL SNAPSHOT\nQueued %d · Running %d · Waiting %d\nNOT LIVE PRESENCE" % [tasks.queued,tasks.running,tasks.waiting]
	sign.modulate = Color("#dce3d1")

func _tint_facades() -> void:
	for i in facade_materials.size():
		facade_materials[i].albedo_color = Color(PALETTE[(seed*17+i*13+7)%PALETTE.size()])

func _sign(words: String, at: Vector3, size: float, yaw: float = 0.0, parent: Node3D = self) -> void:
	var label := Label3D.new()
	label.text = words
	label.font_size = 56
	label.pixel_size = size
	label.modulate = Color("#dce3d1")
	label.outline_size = 6
	label.position = at
	label.rotation.y = yaw
	parent.add_child(label)

func _box(at: Vector3, dimensions: Vector3, tint: Color, solid: bool = false, unlit: bool = false, parent: Node3D = self) -> MeshInstance3D:
	var visual := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = dimensions
	visual.mesh = mesh
	var material := StandardMaterial3D.new()
	material.albedo_color = tint
	if unlit: material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	visual.material_override = material
	if solid:
		var body := StaticBody3D.new()
		body.position = at
		body.add_child(visual)
		var hit := CollisionShape3D.new()
		hit.shape = BoxShape3D.new()
		hit.shape.size = dimensions
		body.add_child(hit)
		parent.add_child(body)
	else:
		visual.position = at
		parent.add_child(visual)
	return visual

## A bounded original fictional theatre, entirely separate from operational data.
static func in_curtain_annex(position: Vector3) -> bool:
	return position.is_finite() and position.y >= 0.0 and position.y <= 3.0 and ((position.x < -9.0 and position.x > -23.0 and absf(position.z-22.0) < 2.0) or (position.x <= -23.0 and position.x > -43.0 and absf(position.z-22.0) < 8.0))

func _build_curtain_annex() -> void:
	var hall := Node3D.new()
	hall.name = "CurtainAnnex"
	add_child(hall)
	for area in [Vector3(-16,-0.15,22),Vector3(-33,-0.15,22)]:
		var size := Vector3(14,0.3,4) if area.x == -16 else Vector3(20,0.3,16)
		_box(area,size,Color("#344c4f"),true,false,hall)
		_box(Vector3(area.x,4.1,22),Vector3(size.x,0.4,size.z),Color("#46353e"),true,false,hall)
	var drape_scene := preload("res://city_assets.gd").load_curtain_drape()
	var bench_scene := preload("res://city_assets.gd").load_curtain_banquette()
	_curtain_pins=[drape_scene,bench_scene]
	for side in [-1,1]:
		_box(Vector3(-16,2.1,22+side*2),Vector3(14,4.2,0.4),Color("#62555b"),true,false,hall)
		_box(Vector3(-33,2.1,22+side*8),Vector3(20,4.2,0.4),Color("#5b3e54"),true,false,hall)
		_box(Vector3(-23,2.1,22+side*5),Vector3(0.4,4.2,6),Color("#62555b"),true,false,hall)
		# Mesh-only folded fabric from the separate fixed kit. Each mesh
		# remains inside the previous decorative box, facing the room.
		var wall_side := "North" if side<0 else "South"
		for i in range(20):
			if drape_scene!=null:
				var drape := drape_scene.instantiate() as Node3D
				if drape!=null:
					drape.name="CurtainDrape_%s_%02d" % [wall_side,i]
					drape.position=Vector3(-23.5-i,0.05,22+side*7.65)
					drape.rotation.y=0.0 if side<0 else PI
					drape.set_meta("curtain_kit_asset","CURTAIN_DRAPE")
					drape.set_meta("decorative_only",true)
					hall.add_child(drape)
					_curtain_register(drape,CURTAIN_DRAPE_SLOTS,268)
					continue
			# Exact previous render-only fold if the reviewed asset is unavailable.
			var fold := _box(Vector3(-23.5-i,2.05,22+side*7.65),Vector3(0.52,4.0,0.16),Color("#6b445e") if i%2==0 else Color("#4d3149"),false,false,hall)
			fold.name="CurtainFoldFallback_%s_%02d" % [wall_side,i]
		# Brass and teal geometric parallel floor bands, not a copied set.
		for j in range(8):
			var tile := _box(Vector3(-25-j*2.2,0.012,22+side*3.3),Vector3(1.4,0.018,0.58),Color("#bca77a"),false,false,hall)
			tile.rotation.y = side*PI/6
		# Preserve the original solid waiting-room seat and its render fallback.
		var bench_visual := _box(Vector3(-31,0.45,22+side*5.5),Vector3(5,0.9,1.0),Color("#5c5363"),true,false,hall)
		bench_visual.get_parent().name="CurtainBenchCollider_%s" % wall_side
		if bench_scene!=null:
			var bench := bench_scene.instantiate() as Node3D
			if bench!=null:
				bench.name="CurtainBanquette_%s" % wall_side
				bench.position=Vector3(-31,0,22+side*5.5)
				bench.rotation.y=0.0 if side<0 else PI
				bench.set_meta("seating_kit_asset","CURTAIN_BANQUETTE")
				bench.set_meta("decorative_only",true)
				hall.add_child(bench)
				_curtain_register(bench,CURTAIN_SEAT_SLOTS,568)
				# The old physical body, shape and layer remain exactly as before.
				bench_visual.hide()
	_box(Vector3(-43,2.1,22),Vector3(0.4,4.2,16),Color("#5b3e54"),true,false,hall)
	for x in [-13.0,-19.0,-27.0,-33.0,-39.0]:
		_box(Vector3(x,3.83,22),Vector3(1.2,0.14,0.38),Color("#d5b68b"),false,true,hall)
		var lamp := OmniLight3D.new()
		lamp.light_color = Color("#d4b5a0")
		lamp.light_energy = 0.7
		lamp.omni_range = 7.0
		lamp.position = Vector3(x,3.5,22)
		hall.add_child(lamp)
		if x<=-27.0: _curtain_lights[lamp]={"transform":lamp.global_transform,"shadow":lamp.shadow_enabled}
	_sign("CURTAIN ARCHIVE / REFLECTION",Vector3(-9.36,3.25,22),0.005,PI/2)
	_sign("ATRIUM RETURN",Vector3(-23.24,3.3,22),0.005,-PI/2)
	_sign("PERSONAL WRITING · FICTIONAL THEATRE",Vector3(-42.65,3.22,22),0.005,PI/2)

## Register only the actual verified original scene instances.
func _curtain_register(model:Node3D,names:Array,triangles:int) -> void:
	if model.get_child_count()!=1 or not model.get_child(0) is MeshInstance3D: return
	var visual:MeshInstance3D=model.get_child(0)
	if visual.mesh==null or visual.material_override!=null or visual.mesh.get_surface_count()!=names.size() or visual.mesh.get_faces().size()!=triangles*3: return
	var originals:Array[StandardMaterial3D]=[]
	var colors:Array[Color]=[]
	var rough:Array[float]=[]
	var metal:Array[float]=[]
	for j:int in names.size():
		var mat:=visual.mesh.surface_get_material(j) as StandardMaterial3D
		if mat==null or mat.resource_name!=names[j] or visual.get_surface_override_material(j)!=null or mat.albedo_texture!=null or mat.emission_enabled: return
		originals.append(mat)
		colors.append(mat.albedo_color)
		rough.append(mat.roughness)
		metal.append(mat.metallic)
	_curtain_models[visual]={"model":model,"root_transform":model.global_transform,"transform":visual.global_transform,"mesh":visual.mesh,"originals":originals,"colors":colors,"rough":rough,"metal":metal,"names":names,"triangles":triangles}

func _curtain_high_restore() -> void:
	if _curtain_high_active:
		for visual:MeshInstance3D in _curtain_plans:
			if not is_instance_valid(visual): continue
			for j:int in _curtain_plans[visual]:
				if j<visual.get_surface_override_material_count() and visual.get_surface_override_material(j)==_curtain_plans[visual][j]:
					visual.set_surface_override_material(j,null)
		for lamp:OmniLight3D in _curtain_lights:
			if is_instance_valid(lamp) and lamp.shadow_enabled: lamp.shadow_enabled=_curtain_lights[lamp].shadow
	_curtain_high_active=false

func _curtain_high_release() -> void:
	_curtain_high_restore()
	_curtain_plans.clear()

func _curtain_high_sources_ok(hall:Node3D,applied:bool) -> bool:
	if hall==null or hall.get_parent()!=self or hall.transform!=Transform3D.IDENTITY or not hall.is_visible_in_tree() or registry.is_empty() or not kiosks.has(CURTAIN_SERVICE) or _curtain_models.size()!=42 or _curtain_lights.size()!=3: return false
	for visual:MeshInstance3D in _curtain_models:
		if not is_instance_valid(visual): return false
		var spec:Dictionary=_curtain_models[visual]
		var model:Node3D=spec.model
		if not is_instance_valid(model) or model.get_parent()!=hall or model.get_child_count()!=1 or visual.get_parent()!=model or not visual.is_visible_in_tree() or model.global_transform!=spec.root_transform or visual.global_transform!=spec.transform or visual.mesh!=spec.mesh or visual.material_override!=null or visual.mesh.get_surface_count()!=spec.names.size(): return false
		for j:int in spec.names.size():
			var base:=visual.mesh.surface_get_material(j) as StandardMaterial3D
			if base==null or base!=spec.originals[j] or base.resource_name!=spec.names[j] or base.albedo_color!=spec.colors[j] or base.roughness!=spec.rough[j] or base.metallic!=spec.metal[j] or base.albedo_texture!=null or base.emission_enabled or visual.get_surface_override_material(j)!=(_curtain_plans.get(visual,{}).get(j) if applied else null): return false
	for lamp:OmniLight3D in _curtain_lights:
		if not is_instance_valid(lamp) or lamp.get_parent()!=hall or not lamp.is_visible_in_tree() or lamp.global_transform!=_curtain_lights[lamp].transform or lamp.light_color!=Color("#d4b5a0") or not is_equal_approx(lamp.light_energy,.7) or not is_equal_approx(lamp.omni_range,7.0) or lamp.shadow_enabled!=(true if applied else _curtain_lights[lamp].shadow): return false
	return true

# Same exact two pin checks reused by the explicit shared request.
# No disk probing occurs merely by opening or observing graphics settings.
func curtain_high_pins_current() -> bool:
	var assets=preload("res://city_assets.gd")
	return _curtain_pins.size()==2 and _curtain_pins[0]!=null and _curtain_pins[1]!=null and assets.load_curtain_drape()==_curtain_pins[0] and assets.load_curtain_banquette()==_curtain_pins[1]

func apply_curtain_high(enabled:Variant,context:bool) -> bool:
	if not enabled is bool: return false
	if not enabled or not TransitSurfaces.available():
		_curtain_high_release()
		return not enabled
	if not context:
		_curtain_high_restore()
		return true
	if not _curtain_high_sources_ok(get_node_or_null("CurtainAnnex") as Node3D,_curtain_high_active):
		_curtain_high_release()
		return false
	if _curtain_high_active: return true
	# Revalidate fixed raw files on explicit selection or context resume;
	# never poll disk/frame or accept a stale cached decode.
	if not curtain_high_pins_current():
		_curtain_high_release()
		return false
	if _curtain_plans.is_empty():
		var textures:Dictionary={}
		for kind:String in ["fabric","metal"]:
			var maps:=TransitSurfaces.textures(kind)
			if maps.is_empty(): return false
			textures[kind]=maps
		var by_source:Dictionary={}
		var plans:Dictionary={}
		for visual:MeshInstance3D in _curtain_models:
			var spec:Dictionary=_curtain_models[visual]
			var slots:Dictionary={}
			for j:int in spec.names.size():
				if spec.names[j] in CURTAIN_KEEP: continue
				var base:StandardMaterial3D=spec.originals[j]
				var kind:="metal" if spec.names[j].ends_with("_Brass") else "fabric"
				if not by_source.has(base):
					var finish:=TransitSurfaces.finish(base,kind,textures[kind])
					if finish==null: return false
					finish.albedo_color=base.albedo_color
					by_source[base]=finish
				slots[j]=by_source[base]
			if slots.size()!=5: return false
			plans[visual]=slots
		if plans.size()!=42 or by_source.size()!=10: return false
		_curtain_plans=plans
	if not _curtain_high_sources_ok(get_node_or_null("CurtainAnnex") as Node3D,false):
		_curtain_high_release()
		return false
	for visual:MeshInstance3D in _curtain_plans:
		for j:int in _curtain_plans[visual]: visual.set_surface_override_material(j,_curtain_plans[visual][j])
	for lamp:OmniLight3D in _curtain_lights: lamp.shadow_enabled=true
	_curtain_high_active=true
	return true

## Original bounded station; the hall is a route terminal, no operational telemetry.
static func in_transit_annex(position: Vector3) -> bool:
	return position.is_finite() and position.y >= 0.0 and position.y <= 3.0 and ((position.x > 3.0 and position.x < 13.0 and absf(position.z-97.5) < 2.0) or (position.x >= 13.0 and position.x < 31.0 and absf(position.z-97.5) < 7.0))

static func in_transit_lift_hall(position: Vector3) -> bool:
	return position.is_finite() and position.y >= 0.0 and position.y <= 3.0 and position.x >= 13.0 and position.x < 31.0 and absf(position.z-97.5) < 7.0

static func in_transit_landing(position: Vector3) -> bool:
	# Walkable rooftop deck uses the actual station roof's collision at y=4.3.
	return position.is_finite() and position.y >= 5.0 and position.y <= 5.4 and position.x > 24.0 and position.x < 30.0 and position.z > 99.0 and position.z < 104.0

func near_station_lift(position: Vector3) -> bool:
	return kiosks.has(TRANSIT_SERVICE) and ((in_transit_lift_hall(position) and position.distance_to(LIFT_LOWER) < 1.7) or (in_transit_landing(position) and position.distance_to(LIFT_UPPER) < 1.7))

func _transit_surface(visual: MeshInstance3D,kind: String) -> void:
	_transit_high_targets[visual]={"kind":kind,"original":visual.material_override,"mesh":visual.mesh,"parent":visual.get_parent(),"transform":visual.global_transform}

func _build_transit_annex() -> void:
	var hall := Node3D.new()
	hall.name = "TransitAnnex"
	add_child(hall)
	_box(Vector3(8,-0.15,97.5),Vector3(10,0.3,4),Color("#69706b"),true,false,hall)
	_box(Vector3(8,4.1,97.5),Vector3(10,0.4,4),Color("#4b5554"),true,false,hall)
	_transit_surface(_box(Vector3(22,-0.15,97.5),Vector3(18,0.3,14),Color("#7c8178"),true,false,hall),"terrazzo")
	_transit_surface(_box(Vector3(22,4.1,97.5),Vector3(18,0.4,14),Color("#495551"),true,false,hall),"plaster")
	for side in [-1,1]:
		_box(Vector3(8,2.1,97.5+side*2),Vector3(10,4.2,0.4),Color("#818e83"),true,false,hall)
		if side == -1:
			# Split only the south station wall for the bounded studio door.
			_transit_surface(_box(Vector3(17.5,2.1,90.5),Vector3(9,4.2,0.4),Color("#818e83"),true,false,hall),"plaster")
			_transit_surface(_box(Vector3(28.5,2.1,90.5),Vector3(5,4.2,0.4),Color("#818e83"),true,false,hall),"plaster")
		else:
			_transit_surface(_box(Vector3(22,2.1,97.5+side*7),Vector3(18,4.2,0.4),Color("#818e83"),true,false,hall),"plaster")
		_transit_surface(_box(Vector3(13,2.1,97.5+side*4.5),Vector3(0.4,4.2,5),Color("#818e83"),true,false,hall),"plaster")
		_box(Vector3(22,0.016,97.5+side*4.2),Vector3(16.8,0.025,0.20),Color("#c7b47d"),false,false,hall)
		_transit_surface(_box(Vector3(20,0.45,97.5+side*5.4),Vector3(4.8,0.9,0.8),Color("#536b63"),true,false,hall),"terrazzo")
	_transit_surface(_box(Vector3(31,2.1,97.5),Vector3(0.4,4.2,14),Color("#818e83"),true,false,hall),"plaster")
	for x in [5.0,11.0,17.0,23.0,29.0]:
		var diffuser:=_box(Vector3(x,3.83,97.5),Vector3(1.3,0.14,0.38),Color("#e4d9b5"),false,true,hall)
		# Only the three existing fixtures within the lower hall. The
		# two passage lamps are intentionally outside this quality scope.
		if x>=17.0:
			_transit_fixture_sources[diffuser]={"position":diffuser.position,"mesh":diffuser.mesh,"material":diffuser.material_override}
		var lamp := OmniLight3D.new()
		lamp.light_color = Color("#dfd8be")
		lamp.light_energy = 0.75
		lamp.omni_range = 7.0
		lamp.position = Vector3(x,3.5,97.5)
		hall.add_child(lamp)
	_sign("ETERNAL TRANSIT / LOCAL STATION",Vector3(3.36,3.25,97.5),0.005,-PI/2)
	_sign("CENTRAL PASSAGE RETURN",Vector3(13.24,3.3,97.5),0.005,PI/2)
	_sign("FICTIONAL TRANSFER · VISITOR ONLY",Vector3(30.65,3.22,97.5),0.005,-PI/2)
	_build_station_lift(hall)

## Optional original north-wall enamel and bronze kit. Geometry is
## entirely render-only, just inside the wall and above the existing bench.
## Three shared box meshes and two materials, no textures or external assets.
func _transit_detail_piece(group: Node3D,mesh: BoxMesh,material: StandardMaterial3D,at: Vector3) -> void:
	var visual:=MeshInstance3D.new()
	visual.mesh=mesh
	visual.material_override=material
	visual.position=at
	group.add_child(visual)

func apply_transit_detail(detail: bool,context: bool) -> bool:
	if not detail:
		if is_instance_valid(_transit_detail):
			_transit_detail.hide()
			if _transit_detail.get_parent()!=null: _transit_detail.get_parent().remove_child(_transit_detail)
			_transit_detail.queue_free()
		_transit_detail=null
		return true
	if not context:
		if is_instance_valid(_transit_detail): _transit_detail.hide()
		return true
	var hall:=get_node_or_null("TransitAnnex") as Node3D
	if registry.is_empty() or not kiosks.has(TRANSIT_SERVICE) or hall==null or not hall.is_visible_in_tree():
		if is_instance_valid(_transit_detail): _transit_detail.hide()
		return false
	if is_instance_valid(_transit_detail):
		if _transit_detail.get_parent()!=hall or _transit_detail.transform!=Transform3D.IDENTITY:
			_transit_detail.hide()
			return false
		_transit_detail.show()
		return true
	var group:=Node3D.new()
	group.name="OptionalTransitWallDetail"
	hall.add_child(group)
	_transit_detail=group
	var enamel:=StandardMaterial3D.new()
	enamel.albedo_color=Color("#c6c9b5")
	enamel.roughness=.34
	enamel.metallic=.08
	var bronze:=StandardMaterial3D.new()
	bronze.albedo_color=Color("#9b8862")
	bronze.roughness=.47
	bronze.metallic=.55
	var tile:=BoxMesh.new()
	tile.size=Vector3(1.24,.54,.06)
	var horizontal:=BoxMesh.new()
	horizontal.size=Vector3(10.52,.08,.08)
	var vertical:=BoxMesh.new()
	vertical.size=Vector3(.08,1.30,.08)
	for row:int in 2:
		for column:int in 8:
			_transit_detail_piece(group,tile,enamel,Vector3(16.15+column*1.3,1.48+row*.6,104.25))
	for y:float in [1.14,2.42]:
		_transit_detail_piece(group,horizontal,bronze,Vector3(20.70,y,104.24))
	for x:float in [15.44,25.96]:
		_transit_detail_piece(group,vertical,bronze,Vector3(x,1.78,104.24))
	return true

## The original small wall-kit remains its own existing lightweight
## operation. High detail reuses the same PBR helpers as Atrium here,
## with an independently owned and bounded lower-hall material plan.
## The original visual and collision nodes remain authoritative.
func _central_snapshot(visual:MeshInstance3D) -> Dictionary:
	return {"parent":visual.get_parent(),"transform":visual.global_transform,"mesh":visual.mesh,"dimensions":visual.mesh.size,"original":visual.material_override}

func _central_register(visual:MeshInstance3D,kind:String) -> void:
	var spec:=_central_snapshot(visual)
	spec.kind=kind
	_central_targets[visual]=spec

func _central_restore() -> void:
	if _central_active:
		for target:MeshInstance3D in _central_materials:
			if is_instance_valid(target) and target.material_override==_central_materials[target]:
				target.material_override=_central_targets[target].original
	_central_active=false
	for light:SpotLight3D in _central_lights:
		if is_instance_valid(light): light.hide()

func _central_release() -> void:
	_central_restore()
	_central_materials.clear()
	for light:SpotLight3D in _central_lights:
		if not is_instance_valid(light): continue
		# Never free an independently attached child.
		if light.get_child_count()!=0:
			light.light_energy=0.0
			light.shadow_enabled=false
			continue
		if light.get_parent()!=null: light.get_parent().remove_child(light)
		light.queue_free()
	_central_lights.clear()

func _central_sources_ok(applied:bool) -> bool:
	if transform!=Transform3D.IDENTITY or not is_visible_in_tree() or registry.is_empty() or _central_targets.size()!=20 or _central_fixtures.size()!=2: return false
	for visual:MeshInstance3D in _central_targets:
		if not _central_source_ok(visual,_central_targets[visual],_central_materials.get(visual) if applied else _central_targets[visual].original): return false
	for visual:MeshInstance3D in _central_fixtures:
		if not _central_source_ok(visual,_central_fixtures[visual],_central_fixtures[visual].original): return false
	return true

func _central_source_ok(visual:MeshInstance3D,spec:Dictionary,material:Material) -> bool:
	return is_instance_valid(visual) and is_ancestor_of(visual) and visual.is_visible_in_tree() and visual.get_parent()==spec.parent and visual.global_transform==spec.transform and visual.mesh==spec.mesh and visual.mesh is BoxMesh and visual.mesh.size==spec.dimensions and visual.material_override==material

func _central_lights_ok() -> bool:
	if _central_lights.size()!=2: return false
	var positions:Array=[]
	for fixture:MeshInstance3D in _central_fixtures:
		positions.append(_central_fixtures[fixture].transform.origin-Vector3(0,.14,0))
	for light:SpotLight3D in _central_lights:
		if not is_instance_valid(light) or light.get_parent()!=self or light.get_child_count()!=0 or not positions.has(light.position) or not light.rotation_degrees.is_equal_approx(Vector3(-90,0,0)) or light.scale!=Vector3.ONE or light.light_color!=Color("#f3dfbc") or not is_equal_approx(light.light_energy,1.25) or not is_equal_approx(light.spot_range,6.0) or not is_equal_approx(light.spot_angle,37.0) or not is_equal_approx(light.spot_attenuation,1.0) or not is_equal_approx(light.spot_angle_attenuation,1.0) or not light.shadow_enabled or light.light_negative: return false
		positions.erase(light.position)
	return positions.is_empty()

func apply_central_high(enabled:Variant,context:bool) -> bool:
	if not enabled is bool: return false
	if not enabled or not TransitSurfaces.available():
		_central_release()
		return not enabled
	if not context:
		_central_restore()
		return true
	if not _central_sources_ok(_central_active):
		_central_release()
		return false
	if _central_active:
		if _central_lights_ok() and _central_lights[0].is_visible_in_tree() and _central_lights[1].is_visible_in_tree(): return true
		_central_release()
		return false
	if _central_materials.is_empty() and _central_lights.is_empty():
		if has_node("OptionalCentralStreetLight0") or has_node("OptionalCentralStreetLight1"): return false
		var textures:Dictionary={}
		for kind in ["paving","asphalt","plaster"]:
			var maps:=TransitSurfaces.textures(kind)
			if maps.is_empty(): return false
			textures[kind]=maps
		var plans:Dictionary={}
		var by_color:Dictionary={}
		for target:MeshInstance3D in _central_targets:
			var spec:Dictionary=_central_targets[target]
			var kind:String=spec.kind
			var original:StandardMaterial3D=spec.original
			var key:=kind+":"+original.albedo_color.to_html()
			if not by_color.has(key):
				var finish:=TransitSurfaces.finish(original,kind,textures[kind])
				if finish==null: return false
				by_color[key]=finish
			plans[target]=by_color[key]
		_central_materials=plans
		for fixture:MeshInstance3D in _central_fixtures:
			var light:=SpotLight3D.new()
			light.name="OptionalCentralStreetLight%d"%_central_lights.size()
			light.position=_central_fixtures[fixture].transform.origin-Vector3(0,.14,0)
			light.rotation_degrees=Vector3(-90,0,0)
			light.light_color=Color("#f3dfbc")
			light.light_energy=1.25
			light.spot_range=6.0
			light.spot_angle=37.0
			light.spot_attenuation=1.0
			light.spot_angle_attenuation=1.0
			light.shadow_enabled=true
			light.set_meta("decorative_only",true)
			light.hide()
			_central_lights.append(light)
			add_child(light)
	if not _central_sources_ok(false) or not _central_lights_ok() or _central_materials.size()!=_central_targets.size():
		_central_release()
		return false
	for target:MeshInstance3D in _central_materials: target.material_override=_central_materials[target]
	for light:SpotLight3D in _central_lights: light.show()
	_central_active=true
	return true

func _transit_high_restore() -> void:
	if _transit_high_active:
		for target: MeshInstance3D in _transit_high_materials:
			if is_instance_valid(target) and target.material_override==_transit_high_materials[target]:
				target.material_override=_transit_high_targets[target].original
	_transit_high_active=false
	if is_instance_valid(_transit_high_frames): _transit_high_frames.hide()
	# A later independent reparent must not leave our owned fixture
	# rendering in another context when the lower-hall profile is suspended.
	for frame: MeshInstance3D in _transit_frame_nodes:
		if is_instance_valid(frame) and frame.get_parent()!=_transit_high_frames: frame.hide()

func _transit_high_release() -> void:
	_transit_high_restore()
	_transit_high_materials.clear()
	for frame: MeshInstance3D in _transit_frame_nodes:
		if not is_instance_valid(frame): continue
		frame.hide()
		if frame.get_child_count()!=0:
			# A foreign child is not ours to free. Remove only our
			# exact mesh/material and leave the other owner's subtree.
			if frame.mesh==_transit_frame_mesh: frame.mesh=null
			if frame.material_override==_transit_frame_material: frame.material_override=null
			continue
		if frame.get_parent()!=null: frame.get_parent().remove_child(frame)
		frame.queue_free()
	_transit_frame_nodes.clear()
	if is_instance_valid(_transit_high_frames):
		# Never delete an independently attached foreign child. A
		# nonempty relinquished group remains hidden; refuse a second
		# group with its name until the other owner removes it.
		if _transit_high_frames.get_child_count()==0:
			if _transit_high_frames.get_parent()!=null: _transit_high_frames.get_parent().remove_child(_transit_high_frames)
			_transit_high_frames.queue_free()
	_transit_high_frames=null
	_transit_frame_mesh=null
	_transit_frame_material=null

func _transit_high_sources_ok(hall: Node3D,applied: bool) -> bool:
	if hall.transform!=Transform3D.IDENTITY or _transit_high_targets.size()!=10 or _transit_fixture_sources.size()!=3: return false
	for target: MeshInstance3D in _transit_high_targets:
		if not is_instance_valid(target) or not hall.is_ancestor_of(target) or not target.is_visible_in_tree(): return false
		var spec: Dictionary=_transit_high_targets[target]
		if target.get_parent()!=spec.parent or target.global_transform!=spec.transform or target.mesh!=spec.mesh or target.material_override!=(_transit_high_materials.get(target) if applied else spec.original): return false
	for fixture: MeshInstance3D in _transit_fixture_sources:
		if not is_instance_valid(fixture) or fixture.get_parent()!=hall or not fixture.is_visible_in_tree(): return false
		var spec: Dictionary=_transit_fixture_sources[fixture]
		if fixture.position!=spec.position or fixture.rotation!=Vector3.ZERO or fixture.scale!=Vector3.ONE or fixture.mesh!=spec.mesh or fixture.material_override!=spec.material: return false
	return true

func _transit_high_frames_ok(hall: Node3D) -> bool:
	if not is_instance_valid(_transit_high_frames) or _transit_high_frames.get_parent()!=hall or _transit_high_frames.transform!=Transform3D.IDENTITY or _transit_high_frames.get_child_count()!=3 or _transit_frame_nodes.size()!=3: return false
	var positions: Array=[]
	for fixture: MeshInstance3D in _transit_fixture_sources: positions.append(_transit_fixture_sources[fixture].position)
	for child: Node in _transit_high_frames.get_children():
		if not child is MeshInstance3D or not child in _transit_frame_nodes or child.get_child_count()!=0 or child.mesh!=_transit_frame_mesh or child.material_override!=_transit_frame_material or not child.visible or child.rotation!=Vector3.ZERO or child.scale!=Vector3.ONE or child.cast_shadow!=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF or not positions.has(child.position): return false
		positions.erase(child.position)
	return positions.is_empty()

func apply_transit_high(enabled: Variant,context: bool) -> bool:
	if not enabled is bool: return false
	if not enabled or not TransitSurfaces.available():
		_transit_high_release()
		return not enabled
	if not context:
		_transit_high_restore()
		return true
	var hall:=get_node_or_null("TransitAnnex") as Node3D
	if registry.is_empty() or not kiosks.has(TRANSIT_SERVICE) or hall==null or not hall.is_visible_in_tree() or not is_instance_valid(_transit_detail) or not _transit_detail.is_visible_in_tree() or not _transit_high_sources_ok(hall,_transit_high_active):
		_transit_high_release()
		return false
	if _transit_high_active:
		if _transit_high_frames_ok(hall) and _transit_high_frames.is_visible_in_tree(): return true
		_transit_high_release()
		return false
	if _transit_high_materials.is_empty() and not is_instance_valid(_transit_high_frames):
		if hall.has_node("OptionalTransitFixtureFrames"): return false
		# Build every resource before touching the actual materials.
		var textures: Dictionary={}
		for kind in ["terrazzo","plaster","metal"]:
			var maps:=TransitSurfaces.textures(kind)
			if maps.is_empty(): return false
			textures[kind]=maps
		var by_color: Dictionary={}
		var plans: Dictionary={}
		for target: MeshInstance3D in _transit_high_targets:
			var spec: Dictionary=_transit_high_targets[target]
			var kind: String=spec.kind
			var original: StandardMaterial3D=spec.original
			var key:=kind+":"+original.albedo_color.to_html()
			if not by_color.has(key):
				var material:=TransitSurfaces.finish(original,kind,textures[kind])
				if material==null: return false
				by_color[key]=material
			plans[target]=by_color[key]
		var mesh:=TransitArchitecture.station_fixture_frame()
		var metal:=StandardMaterial3D.new()
		metal.albedo_color=Color("#838c88")
		var frame_mat:=TransitSurfaces.finish(metal,"metal",textures.metal)
		if mesh==null or frame_mat==null: return false
		var group:=Node3D.new()
		group.name="OptionalTransitFixtureFrames"
		group.set_meta("decorative_only",true)
		group.hide()
		for fixture: MeshInstance3D in _transit_fixture_sources:
			var visual:=MeshInstance3D.new()
			visual.mesh=mesh
			visual.material_override=frame_mat
			visual.position=_transit_fixture_sources[fixture].position
			visual.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			visual.set_meta("decorative_only",true)
			group.add_child(visual)
			_transit_frame_nodes.append(visual)
		_transit_high_materials=plans
		_transit_frame_mesh=mesh
		_transit_frame_material=frame_mat
		_transit_high_frames=group
		hall.add_child(group)
	if not _transit_high_frames_ok(hall) or _transit_high_materials.size()!=_transit_high_targets.size():
		_transit_high_release()
		return false
	for target: MeshInstance3D in _transit_high_materials: target.material_override=_transit_high_materials[target]
	_transit_high_frames.show()
	_transit_high_active=true
	return true

## Roof observation landing. The original solid station roof is its floor;
## four solid guard walls bound the upper visitor. No shaft cut, moving
## platform, gravity change, train or new registry service is introduced.
func _build_station_lift(hall: Node3D) -> void:
	var deck := Node3D.new()
	deck.name = "StationLiftLanding"
	hall.add_child(deck)
	_box(Vector3(27,4.316,101.5),Vector3(5.8,0.032,4.8),Color("#6b7975"),false,false,deck)
	for x: float in [24.0,30.0]:
		_box(Vector3(x,4.9,101.5),Vector3(0.24,1.2,5.24),Color("#65736e"),true,false,deck)
		_box(Vector3(x,5.52,101.5),Vector3(0.30,0.08,5.3),Color("#b4a888"),false,false,deck)
	for z: float in [99.0,104.0]:
		_box(Vector3(27,4.9,z),Vector3(6.24,1.2,0.24),Color("#65736e"),true,false,deck)
		_box(Vector3(27,5.52,z),Vector3(6.3,0.08,0.30),Color("#b4a888"),false,false,deck)
	# Flush render-only dock markers; lower station paths keep their collision.
	for y: float in [0.028,4.345]:
		_box(Vector3(28,y,101.5),Vector3(1.6,0.024,1.6),Color("#b5a684"),false,false,deck)
	_sign("LOCAL STATION LIFT  ·  F\nUPPER LANDING / INSTANT",Vector3(30.65,2.25,101.5),0.005,-PI/2)
	_sign("UPPER LANDING  ·  F AT LIFT\nLOWER STATION / INSTANT",Vector3(29.79,5.34,101.5),0.004,-PI/2)

## Bounded original late-night television studio. All screens are decoration;
## the signed kiosk alone opens the explicit status reader.
static func in_broadcast_annex(position: Vector3) -> bool:
	return position.is_finite() and position.y >= 0.0 and position.y <= 3.0 and ((position.z > 78.0 and position.z < 90.5 and absf(position.x-24.0) < 2.0) or (position.z >= 62.0 and position.z <= 78.0 and position.x > 20.0 and position.x < 36.0))

func _build_broadcast_annex() -> void:
	var hall := Node3D.new()
	hall.name = "BroadcastAnnex"
	add_child(hall)
	_box(Vector3(24,-0.15,84.25),Vector3(4,0.3,12.5),Color("#636a68"),true,false,hall)
	_box(Vector3(24,4.1,84.25),Vector3(4,0.4,12.5),Color("#45494a"),true,false,hall)
	_box(Vector3(28,-0.15,70),Vector3(16,0.3,16),Color("#505554"),true,false,hall)
	_box(Vector3(28,4.1,70),Vector3(16,0.4,16),Color("#3e4344"),true,false,hall)
	for side in [-1,1]:
		_box(Vector3(24+side*2,2.1,84.25),Vector3(0.4,4.2,12.5),Color("#85847a"),true,false,hall)
		_box(Vector3(28+side*8,2.1,70),Vector3(0.4,4.2,16),Color("#756e68"),true,false,hall)
	_box(Vector3(21,2.1,78),Vector3(2,4.2,0.4),Color("#756e68"),true,false,hall)
	_box(Vector3(31,2.1,78),Vector3(10,4.2,0.4),Color("#756e68"),true,false,hall)
	_box(Vector3(28,2.1,62),Vector3(16,4.2,0.4),Color("#756e68"),true,false,hall)
	# Preserve the existing collision bodies and original render fallback.
	# The separate pinned inactive CRT is mesh-only and stays within their union.
	var crt_scene := preload("res://city_assets.gd").load_broadcast_console()
	var cabinet_index := 0
	for z in [65.5,69.0,74.0]:
		var base := _box(Vector3(34.4,0.55,z),Vector3(1.6,1.1,2.4),Color("#444744"),true,false,hall)
		var top := _box(Vector3(34.4,1.65,z),Vector3(1.3,1.1,1.4),Color("#3d413f"),true,false,hall)
		var screen := _box(Vector3(33.71,1.68,z),Vector3(0.08,0.67,0.9),Color("#57645e"),false,false,hall)
		base.get_parent().name="BroadcastCabinetCollider_%02d" % cabinet_index
		top.get_parent().name="BroadcastMonitorCollider_%02d" % cabinet_index
		screen.name="BroadcastScreenFallback_%02d" % cabinet_index
		if crt_scene!=null:
			var console := crt_scene.instantiate() as Node3D
			if console!=null:
				console.name="BroadcastCRT_%02d" % cabinet_index
				console.position=Vector3(34.4,0,z)
				console.rotation.y=-PI/2
				console.set_meta("broadcast_kit_asset","BROADCAST_CRT")
				console.set_meta("decorative_only",true)
				hall.add_child(console)
				# Only visibility changes, never collider geometry or layer.
				base.hide()
				top.hide()
				screen.hide()
		cabinet_index+=1
	for z in [82.0,87.0,66.0,73.5]:
		var x := 24.0 if z > 78.0 else 28.0
		_box(Vector3(x,3.83,z),Vector3(1.5,0.14,0.42),Color("#d4cbb5"),false,true,hall)
		var lamp := OmniLight3D.new()
		lamp.light_color = Color("#d4cbb5")
		lamp.light_energy = 0.7
		lamp.omni_range = 7.0
		lamp.position = Vector3(x,3.5,z)
		hall.add_child(lamp)
	_sign("LATE NIGHT / BROADCAST STUDIO",Vector3(24,3.25,90.3),0.005)
	_sign("STATION RETURN",Vector3(24,3.25,77.8),0.005,PI)
	_sign("LOCAL CONNECTION STATUS · MANUAL READ",Vector3(28,3.2,62.25),0.005)
