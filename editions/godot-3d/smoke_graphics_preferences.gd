extends SceneTree
## Actual isolated application profile tests. Every mutating case requires
## the disposable marker created by the Python harness.
const Preferences=preload("res://graphics_preferences.gd")
const MARKER:="user://.graphics-preference-test"
const NAME:="user://display-v1.json"
const ALL:={"atrium":true,"transit":true,"central":true,"curtain":true}
const THREE:={"atrium":true,"transit":true,"central":false,"curtain":true}
const OTHER:={"atrium":false,"transit":true,"central":true,"curtain":false}
var failures:Array[String]=[]

func need(ok:bool,copy:String) -> void:
	if not ok: failures.append(copy)

func _initialize() -> void:
	call_deferred("_test")

func key(code:Key,shift:=false) -> void:
	for down:bool in [true,false]:
		var event:=InputEventKey.new()
		event.keycode=code
		event.physical_keycode=code
		event.pressed=down
		event.shift_pressed=shift
		root.push_input(event)

func settle() -> void:
	await process_frame
	await process_frame

func open_graphics(archive:Node) -> void:
	archive._open_directory()
	await settle()
	key(KEY_TAB,true)
	need(archive.graphics_profile_entry.has_focus(),"Conventional Graphics keyboard route unavailable.")
	key(KEY_ENTER)
	await settle()
	need(archive.graphics_profile_panel.is_open() and archive.session_panel==archive.graphics_profile_panel,"Settings review owner missing.")

func close_graphics(archive:Node) -> void:
	key(KEY_ESCAPE)
	await settle()
	need(archive.directory_panel.is_visible_in_tree() and archive.graphics_profile_entry.has_focus(),"Back lost exact directory focus.")
	key(KEY_ESCAPE)
	await settle()

func requested(archive:Node) -> Dictionary:
	return {"atrium":archive._atrium_surface_detail,"transit":archive._transit_quality_mode==2,"central":archive._central_surface_detail,"curtain":archive._curtain_surface_detail}

func no_maps(archive:Node) -> bool:
	return archive.atrium._surface_materials.is_empty() and archive.atrium._bevel_meshes.is_empty() and archive.city._transit_high_materials.is_empty() and archive.city._transit_high_frames==null and archive.city._central_materials.is_empty() and archive.city._central_lights.is_empty() and archive.city._curtain_plans.is_empty()

func no_active(archive:Node) -> bool:
	return not (archive.atrium._surface_active or archive.city._transit_high_active or archive.city._central_active or archive.city._curtain_high_active)

func canonical_vectors() -> void:
	for mask:int in 16:
		var values:=Preferences.defaults()
		for i:int in Preferences.ROOMS.size(): values[Preferences.ROOMS[i]]=(mask & (1<<i))!=0
		var bytes:=Preferences.encode(values)
		need(bytes.size()<=Preferences.LIMIT and Preferences.decode(bytes)==values,"Canonical four bool vector failed.")
	for bad:Variant in [null,[],{},{"atrium":true,"central":true,"curtain":true},{"atrium":true,"central":true,"curtain":true,"transit":1},{"atrium":true,"central":true,"curtain":true,"transit":true,"extra":true}]:
		need(Preferences.encode(bad).is_empty(),"Invalid preference request accepted.")
	var exact:=Preferences.encode(ALL).get_string_from_utf8()
	for bad:String in ["",exact+"\n",exact.replace('"atrium":true','"atrium":true,"atrium":true'),exact.replace('"transit":true','"transit":1'),exact.replace("liminal-3d-display/1","liminal-3d-display/2"),exact.replace('"curtain":true','"curtain":true,"extra":false'),"x".repeat(129)]:
		need(Preferences.decode(bad.to_utf8_buffer()).is_empty(),"Noncanonical saved record accepted.")
	need(Preferences.decode(PackedByteArray([255,254,0])).is_empty(),"Malformed UTF-8 accepted.")

func _test() -> void:
	var args:=OS.get_cmdline_user_args()
	if "path" in args:
		print("GRAPHICS_PROFILE_ROOT ",ProjectSettings.globalize_path("user://"))
		quit(0)
		return
	if FileAccess.get_file_as_string(MARKER)!="disposable graphics preferences fixture":
		printerr("Refusing unmarked test profile.")
		quit(1)
		return
	var old_low:=OS.low_processor_usage_mode
	OS.low_processor_usage_mode="low" in args
	canonical_vectors()
	var archive:Node=load("res://archive.tscn").instantiate()
	root.add_child(archive)
	await settle()
	var panel:Control=archive.graphics_profile_panel
	var city:Node=archive.city
	need(archive.active_room=="archive" and no_maps(archive) and no_active(archive),"High maps allocated at application startup.")
	need(not archive._remember_graphics_profile(),"Hidden Remember accepted.")
	if "write" in args:
		need(not archive.graphics_preferences.has_saved() and requested(archive)==Preferences.defaults(),"Missing profile did not start original.")
		await open_graphics(archive)
		need(panel.status.text.contains("No remembered graphics") and panel.remember_button.is_visible_in_tree(),"Remember state unavailable on first launch.")
		for size:Vector2i in [Vector2i(600,960),Vector2i(960,600)]:
			root.size=size
			await settle()
			for item:Control in [panel.status,panel.high_button,panel.reset_button,panel.remember_button,panel.close_button]:
				need(root.get_visible_rect().encloses(item.get_global_rect()),"Remember panel clipped compact.")
		panel.high_button.grab_focus();key(KEY_ENTER)
		need(requested(archive)==ALL and no_maps(archive) and not FileAccess.file_exists(NAME),"Group request implicitly remembered or allocated maps.")
		await close_graphics(archive)
		archive._visit("city")
		await settle()
		need(city._central_active,"Actual Central request did not activate.")
		archive.central_surface_toggle.grab_focus();key(KEY_ENTER)
		await settle()
		need(requested(archive)==THREE and city._central_materials.is_empty(),"Manual Central override failed.")
		await open_graphics(archive)
		panel.high_button.grab_focus()
		key(KEY_TAB);need(panel.reset_button.has_focus(),"Reset focus displaced.")
		key(KEY_TAB);need(panel.remember_button.has_focus(),"Remember not reachable from Reset.")
		key(KEY_ENTER)
		need(archive.graphics_preferences.has_saved() and archive.graphics_preferences.requests()==THREE and FileAccess.get_file_as_bytes(NAME)==Preferences.encode(THREE) and panel.status.text.contains("Remembered high requests: 3 / 4") and not DirAccess.open("user://").dir_exists(Preferences.PENDING),"Explicit Remember did not commit exact canonical bytes/readback.")
		var old:Button=panel.remember_button
		panel.reset_button.grab_focus();key(KEY_ENTER)
		need(requested(archive)==Preferences.defaults() and archive.graphics_preferences.requests()==THREE and FileAccess.get_file_as_bytes(NAME)==Preferences.encode(THREE),"Session reset overwrote remembered preferences.")
		key(KEY_ESCAPE)
		old.pressed.emit()
		await settle()
		need(FileAccess.get_file_as_bytes(NAME)==Preferences.encode(THREE) and not archive._remember_graphics_profile(),"Stale closed Remember overwrote preferences.")
		key(KEY_ESCAPE)
	elif "read" in args:
		need(archive.graphics_preferences.has_saved() and archive.graphics_preferences.requests()==THREE and requested(archive)==THREE,"Normal new process did not load exact remembered requests.")
		archive._visit("atrium");await settle()
		need(archive.atrium._surface_active and city._transit_high_materials.is_empty() and city._central_materials.is_empty() and city._curtain_plans.is_empty(),"Remembered Atrium not lazy or other maps loaded.")
		archive._visit("city");await settle()
		need(not city._central_active and city._central_materials.is_empty(),"Remembered Central override lost across process.")
		archive._visit_city_approach(city.TRANSIT_START);await settle()
		need(city._transit_high_active and not archive.atrium._surface_active and city._curtain_plans.is_empty(),"Remembered Transit not lazy.")
		archive._visit_city_approach(city.CURTAIN_START);await settle()
		need(city._curtain_high_active and not city._transit_high_active and FileAccess.get_file_as_bytes(NAME)==Preferences.encode(THREE),"Remembered Curtain failed lazy pin activation or startup wrote file.")
		await open_graphics(archive)
		panel.reset_button.grab_focus();key(KEY_ENTER)
		need(requested(archive)==Preferences.defaults() and no_maps(archive) and FileAccess.get_file_as_bytes(NAME)==Preferences.encode(THREE),"Session reset changed remembered data.")
		# Explicitly remember lightweight, but do not change independent
		# accent/Wall state. The wrapper uses a separate read-copy.
		panel.remember_button.grab_focus();key(KEY_ENTER)
		need(FileAccess.get_file_as_bytes(NAME)==Preferences.encode(Preferences.defaults()) and archive.graphics_preferences.has_saved(),"Explicit remembered lightweight not reversible.")
	elif "lightweight" in args:
		need(archive.graphics_preferences.has_saved() and archive.graphics_preferences.requests()==Preferences.defaults() and requested(archive)==Preferences.defaults() and no_maps(archive),"Explicit remembered lightweight not restored in new process.")
	elif "low" in args:
		need(archive.graphics_preferences.has_saved() and archive.graphics_preferences.requests()==THREE and requested(archive)==Preferences.defaults() and no_maps(archive),"Low-power startup applied remembered high.")
		await open_graphics(archive)
		need(panel.high_button.disabled and panel.remember_button.disabled and not archive._remember_graphics_profile() and panel.status.text.contains("Remembered high requests: 3 / 4") and panel.status.text.contains("Remember disabled") and FileAccess.get_file_as_bytes(NAME)==Preferences.encode(THREE),"Low-power Remember could overwrite saved choices.")
		OS.low_processor_usage_mode=false
		await settle()
		need(not panel.remember_button.disabled and requested(archive)==Preferences.defaults() and no_maps(archive),"Leaving low power silently restored high requests.")
		need(FileAccess.get_file_as_bytes(NAME)==Preferences.encode(THREE),"Low-power transition changed stored profile.")
	elif "invalid" in args:
		need(not archive.graphics_preferences.writable and no_maps(archive) and requested(archive)==Preferences.defaults(),"Malformed or nonregular stored preference did not fail closed.")
		await open_graphics(archive)
		need(panel.remember_button.disabled and panel.status.text.contains("invalid or unreadable"),"Invalid data not explained or Remember allowed.")
		panel.high_button.grab_focus();key(KEY_ENTER)
		need(requested(archive)==ALL and no_maps(archive) and not archive._remember_graphics_profile(),"Invalid stored preference blocked ephemeral use or allowed write.")
	elif "stale" in args or "stale-absent" in args or "stale-delete" in args:
		need(archive.graphics_preferences.writable,"Initial stale case fixture not readable.")
		# Deliberate synthetic external writer, only in marked profile.
		if "stale-delete" in args:
			need(DirAccess.remove_absolute(NAME)==OK,"Could not remove synthetic stale fixture.")
		else:
			var file:=FileAccess.open(NAME,FileAccess.WRITE)
			if file==null:
				need(false,"Could not write stale fixture.")
			else:
				file.store_buffer(Preferences.encode(OTHER));file.close()
		await open_graphics(archive)
		panel.high_button.grab_focus();key(KEY_ENTER)
		panel.remember_button.grab_focus();key(KEY_ENTER)
		need(not archive.graphics_preferences.writable and panel.remember_button.disabled and panel.status.text.contains("changed or became unavailable") and (not FileAccess.file_exists(NAME) if "stale-delete" in args else FileAccess.get_file_as_bytes(NAME)==Preferences.encode(OTHER)),"Byte-CAS did not preserve external change.")
	elif "conflict" in args or "conflict-existing" in args:
		await open_graphics(archive)
		panel.high_button.grab_focus();key(KEY_ENTER)
		panel.remember_button.grab_focus();key(KEY_ENTER)
		need((archive.graphics_preferences.has_saved() and FileAccess.get_file_as_bytes(NAME)==Preferences.encode(THREE) if "conflict-existing" in args else not archive.graphics_preferences.has_saved() and not FileAccess.file_exists(NAME)) and panel.status.text.contains("display-v1.json.tmp"),"Conflicting temp path did not refuse save or preserve existing preference.")
	elif "pin" in args:
		need(archive.graphics_preferences.has_saved() and archive.graphics_preferences.requests()==ALL,"Saved all-room pin fixture lost.")
		if "tamper" in args:
			# A separately marked disposable project copy is mandatory.
			if FileAccess.get_file_as_string("res://.graphics-remember-pin-copy")!="disposable graphics pin fixture":
				need(false,"Missing disposable project marker.")
			else:
				var path:="res://seating_assets/CURTAIN_BANQUETTE.glb.raw" if "seat" in args else "res://curtain_assets/CURTAIN_DRAPE.glb.raw"
				var file:=FileAccess.open(path,FileAccess.READ_WRITE)
				if file==null: need(false,"Could not alter disposable pin fixture.")
				else:
					file.seek(file.get_length()-1)
					var old:=file.get_8()
					file.seek(file.get_length()-1);file.store_8(old^1);file.close()
		archive._visit_city_approach(city.CURTAIN_START);await settle()
		need(not city._curtain_high_active and city._curtain_plans.is_empty() and not archive._curtain_surface_detail and archive.graphics_preferences.requests()==ALL and FileAccess.get_file_as_bytes(NAME)==Preferences.encode(ALL),"Remembered Curtain pin bypassed original revalidation or changed stored requests.")
	else:
		need(false,"Unknown test mode.")
	OS.low_processor_usage_mode=old_low
	for fail:String in failures: printerr(fail)
	if failures.is_empty(): print("GODOT_3D_GRAPHICS_PREFERENCES_OK")
	quit(0 if failures.is_empty() else 1)
