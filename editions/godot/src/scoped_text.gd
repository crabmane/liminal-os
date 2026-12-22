extends RefCounted

const Exact = preload("res://src/exact_text.gd")

# This function is only reached from an explicit file selection and an additional read confirmation.
# It never follows paths from note content or provider output, and never enumerates a workspace.
static func read_selected(path: String) -> Dictionary:
	return _read(path,["md","txt","json","csv"])

static func read_selected_source(path: String) -> Dictionary:
	return _read(path,["gd","js","ts","py","md","txt"])

static func _read(path: String, extensions: Array) -> Dictionary:
	if not path.is_absolute_path() or path.get_extension().to_lower() not in extensions or path.get_file().begins_with("."):
		return {"error":"Choose one non-hidden file with a supported text extension."}
	if Exact.is_link(path): return {"error":"This is a link to another file. Choose the file itself."}
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null: return {"error":"This file could not be opened."}
	if file.get_length() > 8192: return {"error":"This file is larger than the 8 KiB review limit."}
	var bytes := file.get_buffer(8193)
	if bytes.size() > 8192 or 0 in bytes: return {"error":"Choose a small UTF-8 text file."}
	var contents := bytes.get_string_from_utf8()
	if contents.to_utf8_buffer() != bytes or contents.strip_edges().is_empty():
		return {"error":"Choose a nonempty UTF-8 text file."}
	return {"name":path.get_file(),"text":contents,"sha256":contents.sha256_text()}
