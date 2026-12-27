extends RefCounted
## Bounded device-local presentation preferences, not a colony/world or
## shared identity store. No importer, user-selected path or background save.
## Godot path checks and byte-CAS are not a same-user race/hardlink sandbox.
const NAME:="display-v1.json"
const PENDING:=NAME+".tmp"
const PAYLOAD:="value"
const FORMAT:="liminal-3d-display/1"
const LIMIT:=128
const ROOMS:=["atrium","transit","central","curtain"]
var _saved:Dictionary={}
var _present:=false
var _observed:=PackedByteArray()
var writable:=false
var message:=""

static func _keys(value:Variant,fields:Array) -> bool:
	return value is Dictionary and value.size()==fields.size() and value.has_all(fields)

static func defaults() -> Dictionary:
	return {"atrium":false,"transit":false,"central":false,"curtain":false}

static func encode(requests:Variant) -> PackedByteArray:
	if not _keys(requests,ROOMS): return PackedByteArray()
	var copy:Dictionary={}
	for key:String in ROOMS:
		if not requests[key] is bool: return PackedByteArray()
		copy[key]=requests[key]
	return JSON.stringify({"format":FORMAT,"requests":copy}).to_utf8_buffer()

static func decode(bytes:PackedByteArray) -> Dictionary:
	if bytes.is_empty() or bytes.size()>LIMIT: return {}
	# Four booleans have exactly sixteen canonical records. Compare only
	# those exact byte strings; no arbitrary JSON/UTF-8 parser or raw
	# input diagnostics, duplicate keys, coercion or alternate spellings.
	for mask:int in 16:
		var candidate:=defaults()
		for i:int in ROOMS.size(): candidate[ROOMS[i]]=(mask & (1<<i))!=0
		if encode(candidate)==bytes: return candidate
	return {}

func _init() -> void:
	_saved=defaults()
	var found:=_inspect(DirAccess.open("user://"),NAME,"user://"+NAME)
	if found.is_empty():
		message="Remembered graphics unavailable: existing file is invalid or unreadable. Kept unchanged."
		return
	_present=found.present
	_observed=found.bytes
	_saved=found.requests
	writable=true
	message="Remembered graphics loaded." if _present else "No remembered graphics; original startup default."

func requests() -> Dictionary:
	return _saved.duplicate()

func has_saved() -> bool:
	return _present

func _inspect(dir:DirAccess,name:String,path:String) -> Dictionary:
	if dir==null or not ((name==NAME and path=="user://"+NAME) or (name==PAYLOAD and path=="user://"+PENDING+"/"+PAYLOAD)): return {}
	if dir.is_link(name) or dir.dir_exists(name): return {}
	var exists:=dir.file_exists(name)
	# On Unix DirAccess may see a FIFO or device; FileAccess.file_exists
	# rejects nonregular entries. Never open an unverified special path.
	if not exists and not FileAccess.file_exists(path):
		return {"present":false,"bytes":PackedByteArray(),"requests":defaults()}
	if not exists or not FileAccess.file_exists(path): return {}
	var length:=FileAccess.get_size(path)
	if length<1 or length>LIMIT: return {}
	var file:=FileAccess.open(path,FileAccess.READ)
	if file==null: return {}
	if file.get_length()!=length:
		file.close()
		return {}
	var bytes:=file.get_buffer(length)
	var same:=file.get_length()==length
	file.close()
	if not same or bytes.size()!=length or dir.is_link(name) or dir.dir_exists(name) or not dir.file_exists(name) or not FileAccess.file_exists(path) or FileAccess.get_size(path)!=length: return {}
	var parsed:=decode(bytes)
	if parsed.is_empty(): return {}
	return {"present":true,"bytes":bytes,"requests":parsed}

func _unchanged(dir:DirAccess) -> bool:
	var now:=_inspect(dir,NAME,"user://"+NAME)
	return not now.is_empty() and now.present==_present and now.bytes==_observed

func _occupied(dir:DirAccess,name:String) -> bool:
	return dir==null or dir.is_link(name) or dir.dir_exists(name) or dir.file_exists(name)

func _cleanup_owned_temp(dir:DirAccess,expected:PackedByteArray) -> void:
	# Nonrecursive. Retain ambiguous/partial/foreign content instead of
	# deleting anything whose exact ownership cannot be established.
	if dir==null or not dir.dir_exists(PENDING) or dir.is_link(PENDING): return
	var temp:=DirAccess.open("user://"+PENDING)
	var found:=_inspect(temp,PAYLOAD,"user://"+PENDING+"/"+PAYLOAD)
	if not found.is_empty() and found.present and found.bytes==expected:
		temp.remove(PAYLOAD)
	# Only an empty directory can be removed by this operation.
	dir.remove(PENDING)

func remember(requested:Variant) -> bool:
	var bytes:=encode(requested)
	if not writable or bytes.is_empty() or bytes.size()>LIMIT: return false
	var dir:=DirAccess.open("user://")
	if not _unchanged(dir):
		writable=false
		message="Remember refused: the saved graphics file changed or became unavailable. Restart to review; no overwrite."
		return false
	# Atomic creation of a fixed private-profile temp directory avoids
	# truncating a preexisting temp file. Rename only the canonical payload.
	if _occupied(dir,PENDING) or dir.make_dir(PENDING)!=OK:
		message="Remember refused: display-v1.json.tmp already exists or cannot be created. Existing files retained."
		return false
	if dir.is_link(PENDING) or not dir.dir_exists(PENDING):
		message="Remember refused: temporary directory changed."
		return false
	var temp:=DirAccess.open("user://"+PENDING)
	if _occupied(temp,PAYLOAD):
		message="Remember refused: temporary payload already exists or is unavailable."
		return false
	var file:=FileAccess.open("user://"+PENDING+"/"+PAYLOAD,FileAccess.WRITE)
	if file==null:
		_cleanup_owned_temp(dir,bytes)
		message="Remember failed: temporary write unavailable. Original retained."
		return false
	file.store_buffer(bytes)
	file.flush()
	var ok:=file.get_error()==OK
	file.close()
	var observed:=_inspect(temp,PAYLOAD,"user://"+PENDING+"/"+PAYLOAD)
	if not ok or observed.is_empty() or not observed.present or observed.bytes!=bytes or dir.is_link(PENDING) or not _unchanged(dir):
		_cleanup_owned_temp(dir,bytes)
		writable=_unchanged(dir)
		message="Remember refused: temporary or saved graphics bytes changed. Original retained; ambiguous temporary data kept."
		return false
	if dir.rename(PENDING+"/"+PAYLOAD,NAME)!=OK:
		_cleanup_owned_temp(dir,bytes)
		message="Remember failed: atomic replacement refused. Original retained."
		return false
	# Read back the exact canonical committed bytes before reporting success.
	var saved:=_inspect(dir,NAME,"user://"+NAME)
	_cleanup_owned_temp(dir,bytes)
	if saved.is_empty() or not saved.present or saved.bytes!=bytes:
		writable=false
		message="Remember replacement could not be verified. Restart to review; no further write."
		return false
	_saved=saved.requests
	_observed=saved.bytes
	_present=true
	message="Remembered current high-detail requests for next normal start."
	return true
