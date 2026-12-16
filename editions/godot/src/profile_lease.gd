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
	if DirAccess.remove_absolute(path) == OK:
		DirAccess.remove_absolute(lease_path)
