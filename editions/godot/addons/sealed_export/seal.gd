@tool
extends EditorExportPlugin
## The app has no native extensions, so the engine writes no list of them into the package and then
## looks for one beside the launcher, where a planted list would load a library. An empty list in the
## package is found first.

const LIST := "res://.godot/extension_list.cfg"

func _get_name() -> String:
	return "SealedExport"

func _export_begin(_features: PackedStringArray, _is_debug: bool, _path: String, _flags: int) -> void:
	if not FileAccess.file_exists(LIST): add_file(LIST,"\n".to_utf8_buffer(),false)
