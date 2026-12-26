extends SceneTree
## External-only headless source gate; intentionally outside the packaged project.
const Archive = preload("res://archive.tscn")
const City = preload("res://city.gd")
const Assets = preload("res://city_assets.gd")
const SEEDS := [0,42,9999]
const DECOR := ["original","quiet-plaza","open-skyline","minimal"]
var failures := PackedStringArray()

func _initialize() -> void:
	call_deferred("_test")

func need(ok: bool,message: String) -> void:
	if not ok: failures.append(message)

func count_tree(node: Node) -> int:
	var count := 1
	for child: Node in node.get_children(): count += count_tree(child)
	return count

func settle() -> void:
	await process_frame
	await physics_frame
	await process_frame

func _test() -> void:
	root.size = Vector2i(960,600)
	var args := OS.get_cmdline_user_args()
	var expected_invalid := args.has("invalid-registry")
	var reopen := args.has("reopen")
	var save := "user://" + City.SAVE
	var prior := FileAccess.get_file_as_string(save) if FileAccess.file_exists(save) else ""
	var loaded: Array = []
	var released: Array = []
	var route_usec: Array = []
	var warm_objects := 0
	for cycle in 4:
		var t := Time.get_ticks_usec()
		var scene = Archive.instantiate()
		root.add_child(scene)
		await settle()
		var city = scene.city
		if expected_invalid:
			need(city.registry.is_empty() and city.kiosks.is_empty(),"Tampered bundle did not refuse its actual kiosk registrations.")
			scene.free()
			await settle()
			break
		need(city.registry.get("buildings",[]).size() == 12 and city.generated_blocks.size() == 4,"Bounded registered geometry missing.")
		if reopen or cycle > 0:
			need(city.seed == 9999 and city.decor == "minimal","Explicit v2 layout did not reopen.")
		var nodes := count_tree(scene)
		for seed in SEEDS:
			need(city.preview_layout(seed),"Valid seed refused.")
			for decor in DECOR:
				need(city.preview_decor(decor),"Valid decor refused.")
				need(count_tree(scene) == nodes,"Seed or decor changes altered live scene node count.")
		# Each fixed transfer passes the existing panel and collision gate; same routes every cycle.
		var route_start := Time.get_ticks_usec()
		for repeat in 3:
			for target in ["arrival","courtyard","arrival","central.archive","central.core","central.crew","central.update","memory.notebook","technology.core","agent.crew","research.evidence","enterprise.operations","commercial.assets","forgotten.reflection","transit.station"]:
				scene._open_city_map()
				await settle()
				need(scene.city_map_panel.visible and scene.city_map_panel.get_global_rect().end.y <= root.get_visible_rect().end.y,"Map inaccessible at compact viewport.")
				scene._travel_city_kiosk(target)
				await settle()
				need(not scene.city_map_panel.visible and scene.directory_button.has_focus(),"Transfer or focus restoration failed.")
		route_usec.append(Time.get_ticks_usec()-route_start)
		need(scene.observer_request == null and scene.crew_live_request == null and not scene.update_checker.waiting,"Unrequested operation began.")
		need(count_tree(scene) == nodes,"Repeated routes grew scene tree.")
		need(not FileAccess.file_exists(scene.NOTE) and not FileAccess.file_exists(scene.Traveler.CARD),"Route wrote a profile.")
		if cycle == 0 and not reopen:
			need(prior.is_empty() and not FileAccess.file_exists(save),"Preview wrote layout.")
			need(city.save_layout(),"Explicit layout save refused.")
			prior = FileAccess.get_file_as_string(save)
		need(FileAccess.get_file_as_string(save) == prior,"Repeat routes or reopen changed saved bytes.")
		need(Assets.load_model("../not-allowed") == null and Assets.scenes.size() <= 4,"Asset allowlist/cache exceeded bound.")
		loaded.append({"scene_nodes":nodes,"tree_nodes":get_node_count(),"objects":int(Performance.get_monitor(Performance.OBJECT_COUNT)),"resources":int(Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT)),"asset_cache":Assets.scenes.size(),"cycle_usec":Time.get_ticks_usec()-t})
		scene.free()
		scene = null
		city = null
		await settle()
		var remaining := int(Performance.get_monitor(Performance.OBJECT_COUNT))
		released.append({"tree_nodes":get_node_count(),"objects":remaining,"resources":int(Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT))})
		if cycle == 0:
			warm_objects = remaining
		else:
			need(released[-1].tree_nodes == released[0].tree_nodes,"Scene teardown left nodes behind.")
			need(remaining <= warm_objects + 32,"Repeated scene teardown grew object count beyond bounded cache allowance.")
	if not expected_invalid:
		need(loaded.size() == 4 and route_usec.size() == 4,"Measurement cycles incomplete.")
		print("CITY_GATE_METRICS ",JSON.stringify({"loaded":loaded,"released":released,"route_usec":route_usec,"reopen":reopen}))
	for failure in failures: printerr(failure)
	if failures.is_empty(): print("GODOT_CITY_MEASURE_OK")
	quit(0 if failures.is_empty() else 1)
