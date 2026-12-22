extends RefCounted
## Text that is saved, sent or approved exactly as it is: written so that it can be read back, kept
## to the person who owns it, and shown with everything that cannot be seen.

## Characters a reader does not see. A joiner is let through where a script or a picture needs it, and
## the selector that colours a picture right behind the picture; a line break of any system is a break.
const UNSEEN := "(?![\\n\\t\\r\\x{200C}\\x{200D}])[\\p{Cc}\\p{Cf}]|\\r(?!\\n)|[\\p{Zl}\\p{Zp}\\x{034F}\\x{115F}\\x{1160}\\x{17B4}\\x{17B5}\\x{180B}-\\x{180F}\\x{2065}\\x{2800}\\x{3164}\\x{FE00}-\\x{FE0E}\\x{FFA0}\\x{FFF0}-\\x{FFFC}\\x{E0000}-\\x{E0FFF}]|(?<![\\p{So}\\p{Sm}\\p{Po}\\p{Nd}])\\x{FE0F}|(?<![\\p{L}\\p{M}\\p{So}\\p{Sk}\\x{FE0F}])[\\x{200C}\\x{200D}]|(?<=\\p{Latin})[\\x{200C}\\x{200D}]|[\\x{200C}\\x{200D}](?![\\p{L}\\p{M}\\p{So}])"

## JSON for a value. The engine writes U+000B as \v, which is not JSON and which its own reader refuses.
static func json(value: Variant, indent: String = "") -> String:
	return repaired(JSON.stringify(value,indent))

static func repaired(raw: String) -> String:
	if not raw.contains("\\v"): return raw
	return RegEx.create_from_string("(?<!\\\\)((?:\\\\\\\\)*)\\\\v").sub(raw,"$1\\u000b",true)

## True for a saved number with this value. Saved data can hold any type, and comparing a text with a
## number stops the function that asks, or the whole app in a release build.
static func is_number(value: Variant, wanted: int) -> bool:
	return (value is int or value is float) and value == wanted

## Writes a file beside its place and then moves it there, so that no half of it is ever in its place.
static func save(pending: String, target: String, contents: String) -> Error:
	var file := FileAccess.open(pending,FileAccess.WRITE)
	if file == null: return FileAccess.get_open_error()
	# Private to its owner on a shared computer, before anything is in it. Windows keeps a user's files
	# apart by the folder they are in.
	if OS.get_name() != "Windows":
		FileAccess.set_unix_permissions(pending,FileAccess.UNIX_READ_OWNER | FileAccess.UNIX_WRITE_OWNER)
	file.store_string(contents)
	file.flush()
	var result := file.get_error()
	file.close()
	if result != OK: return result
	return DirAccess.rename_absolute(ProjectSettings.globalize_path(pending),ProjectSettings.globalize_path(target))

## True when the name someone chose is a link, so that its name and place are not those of the file.
static func is_link(path: String) -> bool:
	var folder := DirAccess.open(path.get_base_dir())
	return folder != null and folder.is_link(path.get_file())

static func unseen(contents: String) -> int:
	return RegEx.create_from_string(UNSEEN).search_all(contents).size()

## The text with each character that cannot be seen written as its number, like [U+200B].
static func shown(contents: String) -> String:
	var pieces := PackedStringArray()
	var at := 0
	for found: RegExMatch in RegEx.create_from_string(UNSEEN).search_all(contents):
		pieces.append(contents.substr(at,found.get_start() - at))
		pieces.append("[U+%04X]" % contents.unicode_at(found.get_start()))
		at = found.get_end()
	pieces.append(contents.substr(at))
	return "".join(pieces)

## What to say beside a text shown this way, or nothing.
static func warning(contents: String) -> String:
	var count := unseen(contents)
	if count == 0: return ""
	return "This text has %s that cannot be seen. Here %s written as a number, like [U+200B]. The text itself keeps them." % [
		"1 character" if count == 1 else "%d characters" % count,"it is" if count == 1 else "each is"]
