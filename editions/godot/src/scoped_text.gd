extends RefCounted

# This function is only reached from an explicit file selection and an additional read confirmation.
# It never follows paths from note content or provider output, and never enumerates a workspace.
static func read_selected(path: String) -> Dictionary:
	return _read(path,["md","txt","json","csv"])

static func read_selected_source(path: String) -> Dictionary:
	return _read(path,["gd","js","ts","py","md","txt"])

# One chosen document for the ABYSSAL Archive: as large as an Archive note may be, and no larger.
static func read_selected_document(path: String) -> Dictionary:
	return _read(path,["md","txt","json","csv"],32768,"This file is larger than the 32 KiB Archive limit.")

# One chosen community bundle: a .json file no larger than a pasted bundle may be.
static func read_selected_bundle(path: String) -> Dictionary:
	return _read(path,["json"],6144,"This file is larger than the 6 KiB bundle limit.")

static func _read(path: String, extensions: Array, limit := 8192, too_large := "This file is larger than the 8 KiB review limit.") -> Dictionary:
	if not path.is_absolute_path() or path.get_extension().to_lower() not in extensions or path.get_file().begins_with("."):
		return {"error":"Choose one non-hidden file with a supported text extension."}
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null: return {"error":"This file could not be opened."}
	if file.get_length() > limit: return {"error":too_large}
	var bytes := file.get_buffer(limit + 1)
	if bytes.size() > limit or 0 in bytes: return {"error":"Choose a small UTF-8 text file."}
	var contents := bytes.get_string_from_utf8()
	if contents.to_utf8_buffer() != bytes or contents.strip_edges().is_empty():
		return {"error":"Choose a nonempty UTF-8 text file."}
	return {"name":path.get_file(),"text":contents,"sha256":contents.sha256_text()}
