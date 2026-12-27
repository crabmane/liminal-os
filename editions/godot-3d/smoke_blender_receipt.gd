extends SceneTree
## Actual mounted original City Kit Receipt comparison. Only test code reads
## the disposable fixture path; production exclusively uses explicit paste.
const Receipt=preload("res://blender_receipt.gd")
const Assets=preload("res://city_assets.gd")
var errors:=PackedStringArray()

func _initialize() -> void:
	call_deferred("_test")

func need(ok: bool, message: String) -> void:
	if not ok: errors.append(message)

func key(code: Key) -> void:
	for pressed in [true,false]:
		var e:=InputEventKey.new()
		e.keycode=code
		e.physical_keycode=code
		e.pressed=pressed
		root.push_input(e,true)

func _test() -> void:
	root.size=Vector2i(960,600)
	var args:=OS.get_cmdline_user_args()
	var raw:=FileAccess.get_file_as_string(args[0])
	var data:=Receipt.parse_receipt(raw)
	need(not data.is_empty(),"Actual canonical Blender receipt failed strict parse.")
	if data.is_empty():
		_finish()
		return
	var scene=load("res://archive.tscn").instantiate()
	root.add_child(scene)
	await physics_frame
	var city=scene.city
	var catalogue=scene.retail_panel
	var cache: Dictionary=Assets.scenes.duplicate()
	scene._open_directory()
	scene._visit_retail()
	key(KEY_F)
	need(catalogue.is_open() and catalogue._choice.has_focus() and catalogue._report.text.is_empty(),"Physical catalogue unavailable or automatic review.")
	var pos: Vector3=scene.walker.position
	var saved: Array=[city.seed,city.decor,city.retail_layout]
	var count_before:=get_node_count()
	var unavailable: bool=args.has("unavailable") or args.has("cache-tamper")
	if args.has("cache-tamper"):
		# Only an explicitly marked disposable test project may be modified.
		if not FileAccess.file_exists("res://.blender-receipt-test-copy") or not cache.has("CITY_OfficeTower"):
			need(false,"Cache tamper fixture did not start with an exact reviewed cached asset.")
			_finish()
			return
		var path: String="res://city_assets/CITY_OfficeTower.glb.raw"
		var bytes:=FileAccess.get_file_as_bytes(path)
		need(bytes.size()==Assets.ASSETS.CITY_OfficeTower.bytes,"Disposable exact asset missing.")
		bytes[-1]=bytes[-1]^1
		var writable:=FileAccess.open(path,FileAccess.WRITE)
		writable.store_buffer(bytes)
		writable.close()
	# Native clipboard is unavailable in some headlessDisplayServer builds.
	# Exercise the real Paste button; inject only the actual exact fixture
	# at the same private mounted review boundary when headless cannot
	# supply clipboard contents. No production read seam is overridden.
	var clipboard_available:=DisplayServer.has_feature(DisplayServer.FEATURE_CLIPBOARD)
	if clipboard_available: DisplayServer.clipboard_set(raw)
	catalogue._recovery_button.grab_focus()
	key(KEY_TAB)
	need(catalogue._blender_receipt_button.has_focus(),"New explicit keyboard action unreachable.")
	key(KEY_ENTER)
	if not clipboard_available or DisplayServer.clipboard_get()!=raw:
		need(catalogue._report.text.contains("refused"),"Empty headless Paste did not fail closed.")
		catalogue._review_blender_receipt(raw)
		print("BLENDER_RECEIPT_HEADLESS_CLIPBOARD_UNAVAILABLE")
	var expected:=3 if unavailable else 4
	need(catalogue._report.text.contains("%d/4 match"%expected),"Actual comparison count wrong: "+catalogue._report.text)
	for id: String in Assets.ASSETS:
		var wanted: String="Unavailable" if unavailable and id=="CITY_OfficeTower" else "Match"
		need(catalogue._report.text.contains(id+": "+wanted),"Actual fresh geometry/receipt mismatch for "+id)
	need(catalogue._report.text.contains("Unsigned supplied") and catalogue._report.text.contains("Does not authenticate") and not catalogue._report.text.contains(data.assets[0].sha256) and not catalogue._report.text.contains(Receipt.FORMAT),"Raw receipt or false attestation exposed.")
	need(Assets.scenes==cache and get_node_count()==count_before and scene.walker.position==pos,"Receipt comparison created scene/cache or moved visitor.")
	if not unavailable:
		# Canonical distinct supplied values give one categorical mismatch,
		# not a parse error or an inferred confirmation.
		for field: String in ["sha","bytes","triangles","materials","bounds","editable"]:
			var bad: Dictionary=data.duplicate(true)
			match field:
				"sha": bad.assets[0].sha256="0".repeat(64)
				"bytes": bad.assets[0].bytes="197685"
				"triangles": bad.assets[0].imported.triangles="3553"
				"materials": bad.assets[0].imported.materials[0]="CITY_Alternative"
				"bounds": bad.assets[0].imported.minUm[0]="-6000101"
				"editable": bad.assets[0].editable.maxUm[0]="6000101"
			catalogue._review_blender_receipt(JSON.stringify(bad,"",true))
			need(catalogue._report.text.contains("CITY_OfficeTower: Mismatch") and catalogue._report.text.contains("3/4 match") and not catalogue._report.text.contains("CITY_Alternative"),"Changed "+field+" not isolated/refused.")
		var wrong_version: Dictionary=data.duplicate(true)
		wrong_version.blenderVersion="4.9.9"
		var extra: Dictionary=data.duplicate(true)
		extra["extra"]="PRIVATE_RECEIPT_SENTINEL"
		var wrong_id: Dictionary=data.duplicate(true)
		wrong_id.assets[0].id="../PRIVATE_RECEIPT_SENTINEL"
		var duplicate: Dictionary=data.duplicate(true)
		duplicate.assets[1]=duplicate.assets[0]
		var bad_number: Dictionary=data.duplicate(true)
		bad_number.assets[0].bytes=197684
		var bad_materials: Dictionary=data.duplicate(true)
		bad_materials.assets[0].editable.materials[1]=bad_materials.assets[0].editable.materials[0]
		var canonical:=JSON.stringify(data,"",true)
		for input: String in ["","PRIVATE_RECEIPT_SENTINEL"," ".repeat(8193),canonical+"\n\n",canonical+" ",canonical.replace('"bytes":"197684"','"bytes":"197684","bytes":"197684"'),
			canonical.replace('"bytes":"197684"','"bytes":"0197684"'),canonical.replace('"triangles":"3552"','"triangles":"1e3"'),canonical.replace('"bytes":"197684"','"bytes":"197684\\u0000"'),
			"[".repeat(80)+"]".repeat(80),'["'+"]".repeat(80)+'",'+ "[".repeat(80)+"]".repeat(80)+"]",JSON.stringify(wrong_version,"",true),JSON.stringify(extra,"",true),JSON.stringify(wrong_id,"",true),JSON.stringify(duplicate,"",true),JSON.stringify(bad_number,"",true),JSON.stringify(bad_materials,"",true)]:
			catalogue._review_blender_receipt(input)
			need(catalogue._report.text.contains("refused") and not catalogue._report.text.contains("CITY_OfficeTower") and not catalogue._report.text.contains("PRIVATE_RECEIPT_SENTINEL"),"Malformed receipt retained old report or leaked supplied data.")
		# Successful report then existing adjacent subviews must revoke it.
		catalogue._review_blender_receipt(raw)
		catalogue._document_button.grab_focus();key(KEY_ENTER)
		need(catalogue.document_is_open() and catalogue._report.text.is_empty(),"Document subview retained receipt.")
		catalogue._blender_receipt_button.pressed.emit()
		catalogue._review_blender_receipt(raw)
		need(catalogue._report.text.is_empty(),"Hidden document decoded stale review.")
		key(KEY_ESCAPE)
		catalogue._share_button.grab_focus();key(KEY_ENTER)
		need(catalogue.share_is_open() and catalogue._report.text.is_empty(),"Share subview retained receipt.")
		catalogue._review_blender_receipt(raw)
		need(catalogue._report.text.is_empty(),"Hidden share decoded stale review.")
		key(KEY_ESCAPE)
		catalogue._review_blender_receipt(raw)
		need(catalogue._report.text.contains("4/4 match"),"Fresh receipt after adjacent subviews failed.")
		for size: Vector2i in [Vector2i(960,600),Vector2i(600,960)]:
			root.size=size
			await process_frame
			await process_frame
			need(root.get_visible_rect().encloses(catalogue._blender_receipt_button.get_global_rect()),"Receipt Paste clipped at "+str(size))
			need(root.get_visible_rect().encloses(catalogue._report.get_global_rect()),"Receipt result clipped at "+str(size))
		root.size=Vector2i(960,600)
		key(KEY_ESCAPE)
		need(not catalogue.is_open() and catalogue._report.text.is_empty(),"Close did not erase receipt.")
		catalogue._review_blender_receipt(raw)
		need(catalogue._report.text.is_empty(),"Closed receipt action decoded/repainted.")
		scene._open_directory()
		scene.retail_entry.grab_focus();key(KEY_ENTER)
		need(catalogue.is_open() and catalogue._report.text.is_empty() and scene.walker.position==pos,"Conventional catalogue route retained prior report or moved visitor.")
		catalogue._review_blender_receipt(raw)
		need(catalogue._report.text.contains("4/4 match"),"Fresh conventional receipt failed.")
	need(Assets.scenes==cache and [city.seed,city.decor,city.retail_layout]==saved and not FileAccess.file_exists("user://"+city.SAVE),"Receipt changed layout/profile/cache.")
	key(KEY_ESCAPE)
	need(catalogue._report.text.is_empty(),"Exit retained receipt.")
	scene.queue_free()
	await process_frame
	_finish()

func _finish() -> void:
	if errors.is_empty(): print("GODOT_3D_BLENDER_RECEIPT_OK")
	else: for error: String in errors: printerr(error)
	quit(0 if errors.is_empty() else 1)
