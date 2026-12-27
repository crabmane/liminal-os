extends RefCounted
## Same civilization/1 contract as the 2D reviewer. Only an explicitly
## selected local data-only file is read; no database/network or credentials.
const Contract = preload("res://civilization_contract.gd")
const MAX_BYTES := 8192

static func read_selected(path: String) -> Dictionary:
	var normalized := path.replace("\\","/")
	if normalized.begins_with("//") or normalized.substr(2).contains(":") or not path.is_absolute_path() or path.contains("://") or path.get_file().begins_with(".") or path.get_extension().to_lower() != "json":
		return {"error":"Choose a non-hidden local JSON civilization report."}
	var parent := DirAccess.open(path.get_base_dir())
	if parent == null or parent.is_link(path.get_file()) or not parent.file_exists(path.get_file()):
		return {"error":"Choose the report itself, not a link or folder."}
	var file := FileAccess.open(path,FileAccess.READ)
	if file == null: return {"error":"Could not open report."}
	var length := file.get_length()
	if length < 1 or length > MAX_BYTES:
		file.close()
		return {"error":"Report empty or exceeds 8 KiB."}
	var bytes := file.get_buffer(MAX_BYTES+1)
	file.close()
	if bytes.size() != length or bytes.size() > MAX_BYTES:
		return {"error":"Report changed or exceeds 8 KiB."}
	var content := bytes.get_string_from_utf8()
	if content.to_utf8_buffer() != bytes: return {"error":"Invalid civilization report encoding."}
	return Contract.decode(content)

static func describe(report: Dictionary) -> String:
	return "Electron civilization snapshot · unsigned, not live\nActive employees: %d · Former: %d\nDepartments: %d\nAssigned active: %d · Unassigned active: %d\nEmployee office: %s\nImported aggregate only; not proof of working agents or current task state." % [report.active,report.former,report.departments,report.assigned,report.unassigned,report.office]
