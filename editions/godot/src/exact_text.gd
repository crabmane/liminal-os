extends RefCounted
## Text that is saved, sent or approved exactly as it is: written so that it can be read back, kept
## to the person who owns it, and shown with everything that cannot be seen.

## The pictures that come in two forms, so that a selector may stand behind them.
const PICTURES := "[\\p{So}\\x{203C}\\x{2049}\\x{2139}\\x{2194}\\x{25FB}-\\x{25FE}\\x{2934}\\x{2935}\\x{3030}]"
## The scripts that are written with joiners. A joiner may also stand before a Persian ending, whatever
## the word before it is written in, and between two pictures that make one.
const JOINS := "[\\p{Arabic}\\p{Syriac}\\p{Mongolian}\\p{Nko}\\p{Mandaic}\\p{Adlam}\\p{Devanagari}\\p{Bengali}\\p{Gurmukhi}\\p{Gujarati}\\p{Oriya}\\p{Tamil}\\p{Telugu}\\p{Kannada}\\p{Malayalam}\\p{Sinhala}\\p{Khmer}\\p{Myanmar}\\p{Tibetan}]"

## Characters a reader does not see. Left alone are: a line break of any system; the marks of a few
## scripts that are drawn although they count as format; the three flags that are spelled with tags; the
## selector that picks the form of a Han character; and what JOINS and PICTURES say.
static var _unseen := "|".join(PackedStringArray([
	"\\x{1F3F4}\\x{E0067}\\x{E0062}(?:\\x{E0065}\\x{E006E}\\x{E0067}|\\x{E0073}\\x{E0063}\\x{E0074}|\\x{E0077}\\x{E006C}\\x{E0073})\\x{E007F}(*SKIP)(*F)",
	"(?<=\\p{Han})[\\x{E0100}-\\x{E01EF}](*SKIP)(*F)",
	"(?![\\n\\t\\r\\x{200C}\\x{200D}\\x{0600}-\\x{0605}\\x{06DD}\\x{070F}\\x{0890}\\x{0891}\\x{08E2}\\x{110BD}\\x{110CD}])[\\p{Cc}\\p{Cf}]",
	"\\r(?!\\n)",
	"[\\p{Zl}\\p{Zp}\\x{034F}\\x{115F}\\x{1160}\\x{17B4}\\x{17B5}\\x{180B}-\\x{180F}\\x{2065}\\x{2800}\\x{3164}\\x{FE00}-\\x{FE0D}\\x{FFA0}\\x{FFF0}-\\x{FFFC}\\x{E0000}-\\x{E0FFF}]",
	"(?<!%s)(?![\\x{FE0E}\\x{FE0F}]\\x{20E3})[\\x{FE0E}\\x{FE0F}]" % PICTURES,
	"(?!(?<=%s)|(?<=[\\p{L}\\p{M}\\p{N}\\p{P}])\\x{200C}(?=\\p{Arabic})|(?<=[\\p{So}\\x{1F3FB}-\\x{1F3FF}\\x{FE0F}])\\x{200D}(?=[\\p{So}\\x{2194}]))[\\x{200C}\\x{200D}]" % JOINS]))

## JSON for a value, for any reader of it. The engine writes U+000B as \v, which is not JSON and which
## its own reader refuses, and leaves other control characters as they are, which JSON does not allow.
static func json(value: Variant, indent: String = "") -> String:
	var raw := repaired(JSON.stringify(value,indent))
	# Every one of these but the line break of an indented text is inside a text.
	for code: int in range(1,32):
		if code != 10: raw = raw.replace(char(code),"\\u%04x" % code)
	return raw

static func repaired(raw: String) -> String:
	if not raw.contains("\\v"): return raw
	return RegEx.create_from_string("(?<!\\\\)((?:\\\\\\\\)*)\\\\v").sub(raw,"$1\\u000b",true)

## True for a saved number with this value. Saved data can hold any type, and comparing a text with a
## number stops the function that asks, or the whole app in a release build.
static func is_number(value: Variant, wanted: int) -> bool:
	return (value is int or value is float) and value == wanted

## Writes a file beside its place, reads it back and then moves it there, so that no half of it is ever in its place.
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
	if FileAccess.get_file_as_bytes(pending) != contents.to_utf8_buffer(): return ERR_FILE_CORRUPT
	return DirAccess.rename_absolute(ProjectSettings.globalize_path(pending),ProjectSettings.globalize_path(target))

## Files that an earlier build left readable by everyone: the profile, and the copies, reports and
## exports beside it, each in a folder that this app named.
static func keep_private(profile: String) -> void:
	if OS.get_name() == "Windows": return
	var home := profile.get_base_dir()
	var found := [profile]
	for folder: String in DirAccess.get_directories_at(home):
		if not RegEx.create_from_string("\\A(?:recovery|electron-memory|[a-z-]+-report)-[0-9a-f]{24}\\z").search(folder): continue
		for name: String in DirAccess.get_files_at(home.path_join(folder)): found.append(home.path_join(folder).path_join(name))
	for path: String in found:
		if FileAccess.file_exists(path) and not is_link(path) and not is_link(path.get_base_dir()):
			FileAccess.set_unix_permissions(path,FileAccess.UNIX_READ_OWNER | FileAccess.UNIX_WRITE_OWNER)

## True when the name someone chose is a link, so that its name and place are not those of the file.
static func is_link(path: String) -> bool:
	var folder := DirAccess.open(path.get_base_dir())
	return folder != null and folder.is_link(path.get_file())

static func unseen(contents: String) -> int:
	return RegEx.create_from_string(_unseen).search_all(contents).size()

## The text with each character that cannot be seen written as its number, like [U+200B].
static func shown(contents: String) -> String:
	var pieces := PackedStringArray()
	var at := 0
	for found: RegExMatch in RegEx.create_from_string(_unseen).search_all(contents):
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
