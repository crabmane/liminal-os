extends RefCounted
## An exclusive directory creation elects a single profile writer.
## Never automatically remove another writer's lease, including after a crash.

var lease_path: String
var owned := false
var _token := ""

func _init(profile_path: String) -> void:
	lease_path = ProjectSettings.globalize_path(profile_path + ".writer")

func acquire() -> Error:
	if owned: return OK
	var result := DirAccess.make_dir_absolute(lease_path)
	if result != OK: return result
	var owner := FileAccess.open(lease_path.path_join("owner"),FileAccess.WRITE)
	if owner == null:
		DirAccess.remove_absolute(lease_path)
		return ERR_CANT_CREATE
	_token = Crypto.new().generate_random_bytes(24).hex_encode()
	if _token.length() != 48:
		owner.close()
		DirAccess.remove_absolute(lease_path.path_join("owner"))
		DirAccess.remove_absolute(lease_path)
		return ERR_CANT_CREATE
	owner.store_string(_token)
	owner.flush()
	result = owner.get_error()
	owner.close()
	if result != OK:
		DirAccess.remove_absolute(lease_path.path_join("owner"))
		DirAccess.remove_absolute(lease_path)
		return result
	owned = true
	return OK

func occupied() -> bool:
	return DirAccess.dir_exists_absolute(lease_path) or FileAccess.file_exists(lease_path)

func release() -> void:
	if not owned: return
	owned = false
	var path := lease_path.path_join("owner")
	var file := FileAccess.open(path,FileAccess.READ)
	if file == null: return
	var current := file.get_buffer(49).get_string_from_utf8()
	file.close()
	if current != _token: return
	var marker := lease_path.path_join("worker." + _token)
	if DirAccess.dir_exists_absolute(marker):
		# Withdraw the marker atomically before cleanup to avoid racing a stop request.
		var closing := lease_path.path_join("closing." + _token)
		if DirAccess.rename_absolute(marker, closing) != OK: return
		if DirAccess.dir_exists_absolute(closing.path_join("stop")):
			DirAccess.remove_absolute(closing.path_join("stop"))
		if DirAccess.remove_absolute(closing) != OK: return
	if DirAccess.remove_absolute(path) == OK:
		DirAccess.remove_absolute(lease_path)

func expose_worker_stop() -> Error:
	if not owned or _token.is_empty(): return ERR_UNAUTHORIZED
	return DirAccess.make_dir_absolute(lease_path.path_join("worker." + _token))

func worker_stop_requested() -> bool:
	return owned and DirAccess.dir_exists_absolute(lease_path.path_join("worker." + _token).path_join("stop"))

func request_worker_stop() -> Error:
	# Only a running worker publishes a marker. Never target the desktop or a later lease.
	var owner := FileAccess.open(lease_path.path_join("owner"),FileAccess.READ)
	if owner == null: return ERR_DOES_NOT_EXIST
	var observed := owner.get_buffer(49).get_string_from_utf8()
	owner.close()
	var hex := RegEx.new()
	hex.compile("^[a-f0-9]{48}$")
	if hex.search(observed) == null: return ERR_INVALID_DATA
	var marker := lease_path.path_join("worker." + observed)
	if not DirAccess.dir_exists_absolute(marker): return ERR_DOES_NOT_EXIST
	var error := DirAccess.make_dir_absolute(marker.path_join("stop"))
	return OK if error == ERR_ALREADY_EXISTS else error
