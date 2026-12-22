extends RefCounted

const SOURCE := ["gd","js","ts","py","md","txt"]
const FOLDER_SCAN_LIMIT := 2000
const FOLDER_LIST_LIMIT := 64

# This function is only reached from an explicit file selection and an additional read confirmation.
# It never follows paths from note content or provider output, and never walks a workspace: the one
# listing here, list_selected_folder, is names only, one folder deep, and has its own confirmation.
static func read_selected(path: String) -> Dictionary:
	return _read(path,["md","txt","json","csv"])

static func read_selected_source(path: String) -> Dictionary:
	return _read(path,SOURCE)

# One folder, after its own explicit selection and a separate confirmation: the names of the source
# files directly inside it, and nothing else. No file is opened, no subfolder is entered, no link is
# followed and hidden names are not looked at. A name on the list is read only by read_listed_source.
static func list_selected_folder(path: String) -> Dictionary:
	if not path.is_absolute_path() or path.contains("://") or path.get_file().begins_with("."):
		return {"error":"Choose one non-hidden folder."}
	var dir := DirAccess.open(path)
	if dir == null: return {"error":"This folder could not be opened."}
	var names := PackedStringArray()
	var left_out := {"folders":0,"links":0,"other":0}
	var seen := 0
	dir.list_dir_begin()
	var name := dir.get_next()
	while not name.is_empty():
		seen += 1
		if seen > FOLDER_SCAN_LIMIT:
			dir.list_dir_end()
			return {"error":"This folder holds more than 2,000 names. Choose a smaller folder."}
		var full := path.path_join(name)
		if dir.is_link(full): left_out.links += 1
		elif dir.current_is_dir(): left_out.folders += 1
		elif name.get_extension().to_lower() not in SOURCE or not FileAccess.file_exists(full): left_out.other += 1
		else: names.append(name)
		name = dir.get_next()
	dir.list_dir_end()
	names.sort()
	return {"files":names.slice(0,FOLDER_LIST_LIMIT),"more":maxi(0,names.size() - FOLDER_LIST_LIMIT),"left_out":left_out}

# A name taken from that list is read only while it is still a file of its own, not a link.
static func read_listed_source(path: String) -> Dictionary:
	var dir := DirAccess.open(path.get_base_dir())
	if dir == null or dir.is_link(path) or not FileAccess.file_exists(path): return {"error":"This file could not be opened."}
	return _read(path,SOURCE)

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
