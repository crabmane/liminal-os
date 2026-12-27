extends SceneTree
## Non-shipping, isolated editor experiment. The Python parent verifies the
## exact reviewed member manifest before generating this fixed temporary input.
const COUNT := 109
const MAX_INPUT := 4 * 1024 * 1024
const MAX_MEMBER := 1024 * 1024
func _initialize() -> void:
	_run.call_deferred()

func fail() -> void:
	printerr("Official packer refused the isolated manifest.")
	quit(1)

func _run() -> void:
	var input := FileAccess.open("res://validated_payloads.json", FileAccess.READ)
	if input == null or input.get_length() > MAX_INPUT or FileAccess.file_exists("res://canonical.pck"):
		fail()
		return
	var parsed: Variant = JSON.parse_string(input.get_as_text())
	input.close()
	if not parsed is Array or parsed.size() != COUNT:
		fail()
		return
	var payloads: Array[Dictionary] = []
	var previous := ""
	var rule := RegEx.new()
	if rule.compile("^[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*$") != OK:
		fail()
		return
	for row: Variant in parsed:
		if not row is Dictionary or row.size()!=4 or not (row.get("path") is String and row.get("sha256") is String and row.get("base64") is String and row.get("bytes") is float):
			fail()
			return
		var path: String = row.path
		if path.length() > 200 or path <= previous or rule.search(path) == null:
			fail()
			return
		for segment: String in path.split("/"):
			if segment in [".", ".."] or segment.ends_with("."):
				fail()
				return
		previous = path
		var data := Marshalls.base64_to_raw(row.base64)
		if data.is_empty() or data.size()>MAX_MEMBER or float(data.size())!=row.bytes or Marshalls.raw_to_base64(data)!=row.base64:
			fail()
			return
		var hash := HashingContext.new()
		if hash.start(HashingContext.HASH_SHA256)!=OK or hash.update(data)!=OK or hash.finish().hex_encode()!=row.sha256:
			fail()
			return
		payloads.append({"path":path, "bytes":data})
	var packer := PCKPacker.new()
	if packer.pck_start(ProjectSettings.globalize_path("res://canonical.pck"), 16) != OK:
		fail()
		return
	for row: Dictionary in payloads:
		if packer.add_file_from_buffer(row.path,row.bytes,false)!=OK:
			fail()
			return
	if packer.flush()!=OK:
		fail()
		return
	print("OFFICIAL_PCKPACKER_OK:",COUNT)
	quit(0)
