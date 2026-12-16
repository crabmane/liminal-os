extends RefCounted

# This function is only reached from an explicit file selection and an additional read confirmation.
# It never follows paths from note content or provider output, and never enumerates a workspace.
static func read_selected(path: String) -> Dictionary:
	if not path.is_absolute_path() or path.get_extension().to_lower() not in ["md","txt","json","csv"]:
		return {"error":"Choose one .md, .txt, .json, or .csv file."}
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null: return {"error":"This file could not be opened."}
	if file.get_length() > 8192: return {"error":"This file is larger than the 8 KiB review limit."}
	var bytes := file.get_buffer(8193)
	if bytes.size() > 8192 or 0 in bytes: return {"error":"Choose a small UTF-8 text file."}
	var contents := bytes.get_string_from_utf8()
	if contents.to_utf8_buffer() != bytes or contents.strip_edges().is_empty():
		return {"error":"Choose a nonempty UTF-8 text file."}
	return {"name":path.get_file(),"text":contents,"sha256":contents.sha256_text()}
