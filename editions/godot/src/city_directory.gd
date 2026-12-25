extends RefCounted
## Fixed byte-pinned spatial reference only; no persistent or operational state.
const PATH := "res://data/city-layout.json"
const DIGEST := "aedfda16a36d83d641fb06d338392dd7d2733d7c95f526b89aaaa0d34d91a828"
const LIMIT := 8192

static func decode(bytes: PackedByteArray) -> Dictionary:
	if bytes.is_empty() or bytes.size() > LIMIT: return {}
	var hash := HashingContext.new()
	if hash.start(HashingContext.HASH_SHA256) != OK: return {}
	if hash.update(bytes) != OK or hash.finish().hex_encode() != DIGEST: return {}
	# The exact reviewed bytes are the only accepted schema, not a generic
	# JSON parser for paths, services, arbitrary coordinates or custom worlds.
	var data: Variant = JSON.parse_string(bytes.get_string_from_utf8())
	return data if data is Dictionary else {}

static func read_bundled() -> Dictionary:
	var file := FileAccess.open(PATH,FileAccess.READ)
	if file == null: return {}
	var length := file.get_length()
	if length < 1 or length > LIMIT:
		file.close()
		return {}
	var bytes := file.get_buffer(length)
	var unchanged := file.get_length() == length
	file.close()
	if bytes.size() != length or not unchanged: return {}
	return decode(bytes)
