extends RefCounted

const Exact = preload("res://src/exact_text.gd")
const SOURCE := ["gd","js","ts","py","md","txt"]
const FOLDER_SCAN_LIMIT := 2000
const FOLDER_LIST_LIMIT := 64
const SUBFOLDER_LIST_LIMIT := 24
const FOLDER_DEPTH_LIMIT := 8
const TREE_FOLDER_LIMIT := 64
const TREE_FILE_LIMIT := 256
const REVIEW_LIMIT := 8192
const REVIEW_TOO_LARGE := "This file is larger than the 8 KiB review limit."
const SEARCH_FILE_LIMIT := 65536
const SEARCH_TOTAL_LIMIT := 4194304
const SEARCH_FOLDER_LIMIT := 512
const SEARCH_NAME_LIMIT := 2048
const SEARCH_WORD_MIN := 2
const SEARCH_WORD_MAX := 40
const SEARCH_LINES_KEPT := 8
const SEARCH_PLACES := ["","start","end"]
const SEARCH_LINES_SHOWN := 64
const SEARCH_LINE_SHOWN := 120
const SEARCH_LINE_LEAD := 30
const DOCUMENT_PART_LIMIT := 32768
const DOCUMENT_PARTS_LIMIT := 64
const LINE_END := 0x0A
const SPACE := 0x20

# This function is only reached from an explicit file selection and an additional read confirmation.
# It never follows paths from note content or provider output, and never walks a workspace by itself.
# The two listings here are names only: list_selected_folder is one folder at a time, each asked
# for, and list_selected_tree is one chosen folder with the folders below it, asked for on a
# screen of its own and held to fixed limits. search_selected_tree walks the same way with wider
# limits of its own, opens the files it finds, for one typed word asked for on a screen of its own,
# and gives back names, counts and line numbers only.
static func read_selected(path: String) -> Dictionary:
	return _read(path,["md","txt","json","csv"])

static func read_selected_source(path: String) -> Dictionary:
	return _read(path,SOURCE)

# One folder, after its own explicit selection and a separate confirmation: the names of the source
# files and of the subfolders directly inside it, and nothing else. No file is opened, no subfolder
# is entered, no link is followed and hidden names are not looked at. `inside` names a folder below
# the chosen one, one name a step: it is listed the same way, and only when it is asked for by name.
# A name that holds a backslash is never offered: the engine would read it as a path, and it could
# then point outside the chosen folder. A name on the list is read only by read_listed_source.
# With wide, which only a search asks for, every name that may be looked at is given back, where a
# listing for the screen gives the first FOLDER_LIST_LIMIT files and SUBFOLDER_LIST_LIMIT folders.
static func list_selected_folder(path: String, inside: String = "", wide: bool = false) -> Dictionary:
	if not path.is_absolute_path() or path.contains("://") or path.get_file().begins_with("."):
		return {"error":"Choose one non-hidden folder."}
	var folder := _below(path,inside)
	var dir := DirAccess.open(folder) if not folder.is_empty() else null
	if dir == null: return {"error":"This folder could not be opened."}
	var deepest := not inside.is_empty() and inside.split("/").size() >= FOLDER_DEPTH_LIMIT
	var names := PackedStringArray()
	var folders := PackedStringArray()
	var left_out := {"links":0,"other":0}
	var seen := 0
	dir.list_dir_begin()
	var name := dir.get_next()
	while not name.is_empty():
		seen += 1
		if seen > FOLDER_SCAN_LIMIT:
			dir.list_dir_end()
			return {"error":"This folder holds more than 2,000 names. Choose a smaller folder."}
		var full := folder.path_join(name)
		if name.contains("\\"): left_out.other += 1
		elif dir.is_link(full): left_out.links += 1
		elif dir.current_is_dir(): folders.append(name)
		elif name.get_extension().to_lower() not in SOURCE or not FileAccess.file_exists(full): left_out.other += 1
		else: names.append(name)
		name = dir.get_next()
	dir.list_dir_end()
	names.sort()
	folders.sort()
	var given := FOLDER_SCAN_LIMIT if wide else FOLDER_LIST_LIMIT
	var offered := 0 if deepest else FOLDER_SCAN_LIMIT if wide else SUBFOLDER_LIST_LIMIT
	return {"files":names.slice(0,given),"more":maxi(0,names.size() - given),
		"folders":folders.slice(0,offered),"more_folders":0 if deepest else maxi(0,folders.size() - offered),
		"too_deep":folders.size() if deepest else 0,"left_out":left_out}

# A chosen folder and the folders below it, in one step, after a confirmation of its own that says
# how far it goes. It is list_selected_folder asked once for each folder, nearest first, so every
# rule there holds here: names only, no file opened, no link followed, hidden names not looked at,
# a name with a backslash never entered. It stops at 64 folders or 256 file names, enters only the
# 24 subfolders a listing would offer, and goes 8 folders down and no further. Whatever it did not
# enter or name is counted, so the result says where it is not whole.
# With wide, which only a search asks for, it stops at SEARCH_FOLDER_LIMIT folders or
# SEARCH_NAME_LIMIT file names instead and takes every subfolder and every file name of a folder.
static func list_selected_tree(path: String, wide: bool = false) -> Dictionary:
	var folder_limit := SEARCH_FOLDER_LIMIT if wide else TREE_FOLDER_LIMIT
	var file_limit := SEARCH_NAME_LIMIT if wide else TREE_FILE_LIMIT
	var top := list_selected_folder(path,"",wide)
	if top.has("error"): return top
	var rows: Array[Dictionary] = []
	var waiting := PackedStringArray([""])
	var left_out := {"links":0,"other":0}
	var named := 0
	var more := 0
	var past_offer := 0
	var too_deep := 0
	var stopped := ""
	var at := 0
	while at < waiting.size():
		if rows.size() >= folder_limit: stopped = "folders"
		elif named >= file_limit: stopped = "files"
		if not stopped.is_empty(): break
		var inside := waiting[at]
		at += 1
		var listed: Dictionary = top if inside.is_empty() else list_selected_folder(path,inside,wide)
		if listed.has("error"):
			rows.append({"inside":inside,"error":listed.error})
			continue
		var files: PackedStringArray = listed.files
		var cut := maxi(0,files.size() - (file_limit - named))
		if cut > 0: files = files.slice(0,file_limit - named)
		named += files.size()
		more += listed.more + cut
		past_offer += listed.more_folders
		too_deep += listed.too_deep
		left_out.links += listed.left_out.links
		left_out.other += listed.left_out.other
		rows.append({"inside":inside,"files":files})
		for name: String in listed.folders: waiting.append(name if inside.is_empty() else "%s/%s" % [inside,name])
	return {"rows":rows,"files":named,"more":more,"left_out":left_out,"past_offer":past_offer,"too_deep":too_deep,
		"stopped":stopped,"not_entered":waiting.size() - at}

# One typed word, looked for in every source file of a chosen folder and the folders below it, after
# a confirmation of its own that says what one press opens. The files are found by list_selected_tree
# with the wider limits of a search: every file and subfolder of a folder is taken, nearest first,
# and it stops at SEARCH_FOLDER_LIMIT folders or SEARCH_NAME_LIMIT file names. Each named file is opened through
# read_listed_source, so every rule of a single read holds: no link at any step, no hidden name, no
# name with a backslash, UTF-8 text only. A search only counts and points, so it takes a longer file
# than a review does: at most SEARCH_FILE_LIMIT bytes of one file, and at most SEARCH_TOTAL_LIMIT of
# all of them, in the order of the listing. A file that does not fit in what is left of that is not
# read and says so, and a later one that fits still is. A match is the typed characters anywhere in
# a line, with upper and lower case taken as the same, or, when as_word is asked for, only where
# whole_word_at finds them: not part of a longer word. With as_pattern the typed characters are a
# pattern instead, and a line counts where pattern_at finds it in the line without the spaces and
# control characters at its ends: a ? is exactly one character and a * any run of them, and a
# backslash just before a ?, a * or a backslash makes that character stand for itself. A word or a
# pattern that may not be used opens nothing.
# With other, a second thing typed beside the first, a line counts when it holds either of the two,
# each looked for the same way, and once when it holds both. other_fault says when a second thing
# may not be used, and then nothing is opened either. An empty one is no second thing at all, and
# a second thing typed with no first is looked for as the only one.
# With place, one of SEARCH_PLACES, a line counts only when what is looked for is at its start or at
# its end, taken without the spaces and control characters there.
# What comes back is names, counts and line numbers, and a line of a file only when show is asked
# for: then the first found lines of each file come back too, each through found_line, at most
# SEARCH_LINES_KEPT from one file and SEARCH_LINES_SHOWN in all. A file longer than REVIEW_LIMIT is
# marked as large, because a review would not open it, and one that its folder's own listing would
# not name, past the first FOLDER_LIST_LIMIT, as unlisted. Nothing is kept.
static func search_selected_tree(path: String, word: String, show: bool = false, as_word: bool = false, as_pattern: bool = false, other: String = "", place: String = "") -> Dictionary:
	var typed := typed_words(word,other,as_pattern)
	if typed.has("error"): return typed
	var sought: String = typed.word
	var second: String = typed.other
	var walked := list_selected_tree(path,true)
	if walked.has("error"): return walked
	var needle := sought.to_lower()
	var also := second.to_lower()
	var rows: Array[Dictionary] = []
	var read := 0
	var matched := 0
	var lines := 0
	var unread := 0
	var shown := 0
	var spent := {"bytes":0}
	for row: Dictionary in walked.rows:
		if row.has("error"):
			rows.append(row)
			continue
		var hits: Array[Dictionary] = []
		var skipped: Array[Dictionary] = []
		var order := 0
		for name: String in row.files:
			order += 1
			var before: int = spent.bytes
			var room := SEARCH_TOTAL_LIMIT - before
			var file := read_listed_source(path,str(row.inside),name,mini(room,SEARCH_FILE_LIMIT),"This file is larger than the 64 KiB search limit." if room >= SEARCH_FILE_LIMIT else "This file is larger than what is left of the 4 MiB one search reads.",spent)
			if file.has("error"):
				skipped.append({"name":name,"error":file.error})
				unread += 1
				continue
			read += 1
			var at := PackedInt32Array()
			var texts: Array[Dictionary] = []
			var count := 0
			var number := 0
			for line: String in str(file.text).split("\n"):
				number += 1
				if not line_holds(line,needle,also,as_word,as_pattern,place): continue
				count += 1
				if at.size() >= SEARCH_LINES_KEPT: continue
				at.append(number)
				if not show or shown >= SEARCH_LINES_SHOWN: continue
				var piece := found_line(line,needle,as_word,as_pattern,also,place)
				piece.number = number
				texts.append(piece)
				shown += 1
			if count == 0: continue
			matched += 1
			lines += count
			var hit := {"name":name,"lines":count,"at":at,"large":spent.bytes - before > REVIEW_LIMIT,"unlisted":order > FOLDER_LIST_LIMIT}
			if show: hit.shown = texts
			hits.append(hit)
		rows.append({"inside":row.inside,"hits":hits,"unread":skipped})
	walked.rows = rows
	walked.word = sought
	walked.other = second
	walked.as_word = as_word and not as_pattern
	walked.as_pattern = as_pattern
	walked.place = place
	walked.read = read
	walked.matched = matched
	walked.lines = lines
	walked.unread = unread
	if show: walked.shown = shown
	return walked

# The two typed things as a search looks for them, without the spaces and control characters at
# their ends, or why they may not be looked for. A second one typed with no first is the only one.
static func typed_words(word: String, other: String, as_pattern: bool) -> Dictionary:
	var sought := word.strip_edges()
	var second := other.strip_edges()
	if sought.is_empty():
		sought = second
		second = ""
	if sought.contains("\n") or sought.contains("\r"): return {"error":"Type the word on one line. Nothing was opened."}
	if sought.length() < SEARCH_WORD_MIN or sought.length() > SEARCH_WORD_MAX:
		return {"error":"Type %d to %d characters to look for. Nothing was opened." % [SEARCH_WORD_MIN,SEARCH_WORD_MAX]}
	if as_pattern and not pattern_fault(sought).is_empty(): return {"error":pattern_fault(sought)}
	if not other_fault(sought,second,as_pattern).is_empty(): return {"error":other_fault(sought,second,as_pattern)}
	return {"word":sought,"other":second}

# Whether one line of a file counts, with needle and also in lower case, as every search counts it.
static func line_holds(line: String, needle: String, also: String, as_word: bool, as_pattern: bool, place: String) -> bool:
	var lowered := (line.strip_edges() if as_pattern or not place.is_empty() else line).to_lower()
	return either_at(lowered,needle,also,as_word,as_pattern,place) >= 0

# One file that a search found a line in, opened again on its own: every line of it that counts, the
# way the same search counts them, each whole through found_line. The file is one more read as a
# search reads it, no longer than SEARCH_FILE_LIMIT, so that is also the most text that comes back.
# Nothing is kept.
static func search_listed_file(path: String, inside: String, name: String, word: String, as_word: bool = false, as_pattern: bool = false, other: String = "", place: String = "") -> Dictionary:
	var typed := typed_words(word,other,as_pattern)
	if typed.has("error"): return typed
	var file := read_listed_source(path,inside,name,SEARCH_FILE_LIMIT,"This file is larger than the 64 KiB search limit.")
	if file.has("error"): return file
	var needle := str(typed.word).to_lower()
	var also := str(typed.other).to_lower()
	var shown: Array[Dictionary] = []
	var number := 0
	for line: String in str(file.text).split("\n"):
		number += 1
		if not line_holds(line,needle,also,as_word,as_pattern,place): continue
		var piece := found_line(line,needle,as_word,as_pattern,also,place,true)
		piece.number = number
		shown.append(piece)
	return {"name":file.name,"word":typed.word,"other":typed.other,"shown":shown,"of":number,"large":str(file.text).to_utf8_buffer().size() > REVIEW_LIMIT}

# One found line as one row of a screen: without the spaces and control characters at its ends (all
# that strip_edges takes), a tab as one space, and each character that could start a new row or
# reorder one (a control character, a line or paragraph separator, a direction mark) as a middle
# dot, so that no line of a file can pass for a row of the screen's own. A line longer than
# SEARCH_LINE_SHOWN characters is cut to that many around the first place it holds the word, which
# is always whole inside the cut. needle is the word in lower case, as the search holds it. With
# as_word that place is the first where the word is not part of a longer one. With also, a second
# thing looked for, in lower case too, it is the earlier of the first places of the two. With entire
# nothing is cut, however long the line is.
static func found_line(line: String, needle: String, as_word: bool = false, as_pattern: bool = false, also: String = "", place: String = "", entire: bool = false) -> Dictionary:
	var whole := line.strip_edges()
	if entire: return _plain(whole,0,whole.length())
	var lowered := whole.to_lower()
	var at := maxi(either_at(lowered,needle,also,as_word,as_pattern,place),0)
	var first := clampi(at - SEARCH_LINE_LEAD,0,maxi(whole.length() - SEARCH_LINE_SHOWN,0))
	return _plain(whole,first,mini(SEARCH_LINE_SHOWN,whole.length() - first))

# The characters of a line from first on, length of them, with the ones that may not stand on a
# screen as themselves changed. Made a stretch at a time, because a line can be a whole file long
# and adding one character to a text costs as much as the text is long.
static func _plain(whole: String, first: int, length: int) -> Dictionary:
	var parts := PackedStringArray()
	var swapped := 0
	for from in range(first,first + length,SEARCH_LINE_SHOWN):
		var cut := whole.substr(from,mini(SEARCH_LINE_SHOWN,first + length - from))
		var text := ""
		for index in cut.length():
			var code := cut.unicode_at(index)
			if code == 9: text += " "
			elif code < 32 or (code >= 127 and code <= 159) or code == 0x61C or code == 0x200E or code == 0x200F or (code >= 0x2028 and code <= 0x202E) or (code >= 0x2066 and code <= 0x2069):
				text += "·"
				swapped += 1
			else: text += cut[index]
		parts.append(text)
	return {"text":"".join(parts),"first":first + 1,"last":first + length,"of":whole.length(),"swapped":swapped}

# The first place a line, already in lower case, holds needle the way a search looks for it, or -1:
# as a pattern, or as a whole word, or anywhere in the line. With place, only the one at the line's
# start or the one at its end counts.
static func sought_at(lowered: String, needle: String, as_word: bool, as_pattern: bool, place: String = "") -> int:
	if as_pattern: return pattern_at(lowered,needle,place)
	var from := maxi(lowered.length() - needle.length(),0) if place == "end" else 0
	var at := whole_word_at(lowered,needle,from) if as_word else lowered.find(needle,from)
	return -1 if at > 0 and place == "start" else at

# The same for either of two things looked for: the earlier of their first places, or -1 when the
# line holds neither. An empty second thing is not looked for.
static func either_at(lowered: String, needle: String, also: String, as_word: bool, as_pattern: bool, place: String = "") -> int:
	var at := sought_at(lowered,needle,as_word,as_pattern,place)
	if also.is_empty(): return at
	var second := sought_at(lowered,also,as_word,as_pattern,place)
	return second if at < 0 or (second >= 0 and second < at) else at

# Why a second thing may not be looked for beside the first, or nothing when it may. An empty one
# is no second thing and is never at fault. Any other has to be what the first has to be: on one
# line, SEARCH_WORD_MIN to SEARCH_WORD_MAX characters, and a pattern where the first is one. The
# same characters as the first, with upper and lower case taken as the same, are not a second thing.
static func other_fault(sought: String, second: String, as_pattern: bool) -> String:
	if second.is_empty(): return ""
	if second.contains("\n") or second.contains("\r"): return "Type the second word on one line, or leave its box empty. Nothing was opened."
	if second.length() < SEARCH_WORD_MIN or second.length() > SEARCH_WORD_MAX:
		return "Type %d to %d characters in the second box, or leave it empty. Nothing was opened." % [SEARCH_WORD_MIN,SEARCH_WORD_MAX]
	if as_pattern and not pattern_fault(second).is_empty():
		if second.contains(PATTERN_AS_TYPED): return "The second box has to hold a pattern too, or nothing. " + pattern_fault(second)
		return "The second box has to hold a pattern too, with a ? or a * and at least %d other characters, or nothing. Nothing was opened." % SEARCH_WORD_MIN
	if second.to_lower() == sought.to_lower(): return "The second box holds the same as the first. Type something else in it, or leave it empty. Nothing was opened."
	return ""

# The first place in a line, already in lower case, where needle is not part of a longer word, or
# -1. A place counts when no word character touches a word character at either end of it: where
# the needle starts with one, none comes just before the place, and where it ends with one, none
# comes just after. So "art" is found in "the art." and "art-house" and not in "start", "arts" or
# "art_2", and "f(" is found in "f(x)" and not in "of(x)". Later places in the same line are tried.
static func whole_word_at(lowered: String, needle: String, from: int = 0) -> int:
	if needle.is_empty(): return -1
	var opens := word_character(needle.unicode_at(0))
	var closes := word_character(needle.unicode_at(needle.length() - 1))
	var at := lowered.find(needle,from)
	while at >= 0:
		var end := at + needle.length()
		if not (opens and at > 0 and word_character(lowered.unicode_at(at - 1))) and not (closes and end < lowered.length() and word_character(lowered.unicode_at(end))): return at
		at = lowered.find(needle,at + 1)
	return -1

# A character a word can hold: a letter or a digit of any script, the underscore, or a mark that
# joins to one. It is the engine's own test for a character inside a Unicode identifier.
static func word_character(code: int) -> bool:
	return ("_" + String.chr(code)).is_valid_unicode_identifier()

# What stands for something else in a pattern: a question mark for exactly one character, a star for
# any run of characters or none. A backslash typed just before a question mark, a star or another
# backslash makes that one character stand for itself, so a line that holds a ? or a * can be looked
# for by pattern as well. A backslash anywhere else is refused, and nothing is guessed. Nothing else
# in a pattern is special, and the plain search looks for all three as typed.
const PATTERN_ONE := "?"
const PATTERN_RUN := "*"
const PATTERN_AS_TYPED := "\\"
# A pattern is typed on one line, so while one is read a line break can mark the three pairs that
# stand for a character as typed: each mark here, with the character it stands for. The backslash
# pair comes first, so that the second backslash of a pair never begins another pair. A marked
# pattern is never shown and never kept.
const PATTERN_KEPT := {"\n0":"\\","\n1":"?","\n2":"*"}
# What holds the place of a character as typed where only the shape of a piece is wanted.
const PATTERN_PLACE := "="

# A pattern with each of its three pairs replaced by that pair's mark. A backslash still in it is one
# that was not typed just before a ?, a * or a backslash.
static func pattern_marked(pattern: String) -> String:
	var marked := pattern
	for mark: String in PATTERN_KEPT: marked = marked.replace(PATTERN_AS_TYPED + PATTERN_KEPT[mark],mark)
	return marked

# One marked piece as the characters a line has to hold.
static func piece_text(piece: String) -> String:
	var text := piece
	for mark: String in PATTERN_KEPT: text = text.replace(mark,PATTERN_KEPT[mark])
	return text

# The same piece, as long as its text, with a ? only where any one character will do.
static func piece_shape(piece: String) -> String:
	var shape := piece
	for mark: String in PATTERN_KEPT: shape = shape.replace(mark,PATTERN_PLACE)
	return shape

# Why typed characters may not be used as a pattern, or nothing when they may. A pattern holds a ?
# or a * that stands for other characters, or it is only a word, and at least SEARCH_WORD_MIN
# characters besides those, or nearly every line would match it. A ?, a * or a backslash with a
# backslash before it is one such character. A backslash anywhere else is a fault of its own, and
# what is said about backslashes is said only to somebody who typed one.
static func pattern_fault(sought: String) -> String:
	var marked := pattern_marked(sought)
	if marked.contains(PATTERN_AS_TYPED): return "In a pattern a \\ goes just before a ?, a * or another \\, to look for that character itself. Nothing was opened."
	var kept := sought.contains(PATTERN_AS_TYPED)
	var stands := marked.count(PATTERN_ONE) + marked.count(PATTERN_RUN)
	if stands == 0:
		if kept: return "No ? or * in this pattern stands for other characters. Type one with no \\ before it, or look for the characters as they are with one of the other buttons, where a \\ is only itself. Nothing was opened."
		return "Type a ? or a * in a pattern, or look for the word with one of the other buttons. Nothing was opened."
	if piece_shape(marked).length() - stands < SEARCH_WORD_MIN:
		if kept: return "Type at least %d characters besides the ? and * that stand for other characters. A ?, a * or a \\ with a \\ before it counts as one. Nothing was opened." % SEARCH_WORD_MIN
		return "Type at least %d characters besides ? and * in a pattern. Nothing was opened." % SEARCH_WORD_MIN
	return ""

# Where a pattern that pattern_fault passes first starts in a line, or -1. The pattern is cut at the
# stars that stand for a run into pieces, and each piece is looked for from the end of the one before
# it, at the first place it fits. The first place the first piece fits is where the pattern starts.
# No piece is ever tried again further back, so the work is at most the line's length times the
# pattern's, whatever is typed. A star at either end stands for nothing, and so do two together. A
# pattern without a backslash is its own marked form, and each of its pieces its own text and shape.
# Held to a line's start, the first piece has to fit there, and held to its end, the last piece has
# to end there, so it is tried at that one place. A star that stands for a run at that end of the
# pattern takes whatever the line has there, so then nothing is held.
static func pattern_at(lowered: String, pattern: String, place: String = "") -> int:
	var kept := pattern.contains(PATTERN_AS_TYPED)
	var marked := pattern_marked(pattern) if kept else pattern
	var from_start := place == "start" and not marked.begins_with(PATTERN_RUN)
	var to_end := place == "end" and not marked.ends_with(PATTERN_RUN)
	var start := -1
	var from := 0
	var pieces := marked.split(PATTERN_RUN,false)
	for index in pieces.size():
		var piece := pieces[index]
		var text := piece_text(piece) if kept else piece
		if to_end and index == pieces.size() - 1: from = maxi(from,lowered.length() - text.length())
		var at := piece_at(lowered,text,piece_shape(piece) if kept else piece,from)
		if at < 0 or (from_start and index == 0 and at > 0): return -1
		if start < 0: start = at
		from = at + text.length()
	return start

# The first place at or after from where one piece of a pattern fits: each character of its text is
# the line's character there, or its shape has a ? there. A piece with no such ? in it is found the
# way a plain word is.
static func piece_at(lowered: String, text: String, shape: String, from: int) -> int:
	if not shape.contains(PATTERN_ONE): return lowered.find(text,from)
	var one := PATTERN_ONE.unicode_at(0)
	for at in range(from,lowered.length() - text.length() + 1):
		var fits := true
		for step in text.length():
			if shape.unicode_at(step) != one and text.unicode_at(step) != lowered.unicode_at(at + step):
				fits = false
				break
		if fits: return at
	return -1

# A file taken from such a list is read only while every folder on the way to it is still a folder
# of its own, and the file is still a file of its own: not a link, at any step. A hidden name was
# never on a list, so it is not read. Its name comes back as its path below the chosen folder,
# which is the label a review would give it. The limit is a review's own unless a search gives its own,
# and a search also has every byte that was read counted, of a file that was then refused too.
static func read_listed_source(path: String, inside: String, name: String, limit := REVIEW_LIMIT, too_large := REVIEW_TOO_LARGE, spent: Dictionary = {}) -> Dictionary:
	var folder := _below(path,inside)
	if folder.is_empty() or name.is_empty() or name.begins_with(".") or name.contains("/") or name.contains("\\"): return {"error":"This file could not be opened."}
	var full := folder.path_join(name)
	var dir := DirAccess.open(folder)
	if dir == null or dir.is_link(full) or not FileAccess.file_exists(full): return {"error":"This file could not be opened."}
	var read := _read(full,SOURCE,limit,too_large,spent)
	if not read.has("error") and not inside.is_empty(): read.name = "%s/%s" % [inside,name]
	return read

# The folder that `inside` names below a chosen folder, or "" when any step of the way may not be
# taken. A step is one plain name: not empty, not hidden (which rules out "." and ".."), with no
# backslash, and at this moment not a link. The check is made again on every listing and every
# read, so a folder swapped for a link afterwards is not followed. A step that is no folder at all
# is found out by the caller, which cannot open it.
static func _below(path: String, inside: String) -> String:
	if not path.is_absolute_path() or path.contains("://"): return ""
	if inside.is_empty(): return path
	var steps := inside.split("/")
	var dir := DirAccess.open(path)
	if dir == null or steps.size() > FOLDER_DEPTH_LIMIT: return ""
	var at := path
	for step: String in steps:
		if step.is_empty() or step.begins_with(".") or step.contains("\\"): return ""
		at = at.path_join(step)
		if dir.is_link(at): return ""
	return at

# One chosen document for the ABYSSAL Archive: as large as an Archive note may be, and no larger.
static func read_selected_document(path: String) -> Dictionary:
	return _read(path,["md","txt","json","csv"],32768,"This file is larger than the 32 KiB Archive limit.")

# One chosen document longer than one Archive note may be, after its own explicit selection and a
# separate confirmation. The file is read once, whole, up to sixty-four notes' worth, and cut into
# parts of at most 32 KiB each, in the file's own order. A part ends at the last line end that fits.
# Only a line too long for one part is cut inside. The parts put back together are the text that was
# read. `inside` says that a part starts in the middle of the line `first_line`, and `cuts` counts them.
static func read_selected_document_parts(path: String) -> Dictionary:
	var whole := _read(path,["md","txt","json","csv"],DOCUMENT_PART_LIMIT * DOCUMENT_PARTS_LIMIT,"This file is larger than the 2 MiB limit for a file read in parts.")
	if whole.has("error"): return whole
	var bytes: PackedByteArray = whole.text.to_utf8_buffer()
	var parts: Array[Dictionary] = []
	var at := 0
	var line := 1
	var inside := false
	var cuts := 0
	while at < bytes.size():
		var piece := bytes.slice(at,at + DOCUMENT_PART_LIMIT)
		if at + piece.size() < bytes.size():
			var end := piece.rfind(LINE_END) + 1
			piece = piece.slice(0,end if end > 0 else _cut_inside(piece,bytes[at + piece.size()]))
		var ended := piece[-1] == LINE_END
		var ends := piece.count(LINE_END)
		parts.append({"text":piece.get_string_from_utf8(),"first_line":line,"last_line":line + ends - (1 if ended else 0),"bytes":piece.size(),"inside":inside})
		if inside: cuts += 1
		line += ends
		inside = not ended
		at += piece.size()
	return {"name":whole.name,"sha256":whole.sha256,"bytes":bytes.size(),"lines":parts[-1].last_line,"parts":parts,"cuts":cuts}

# Where a part that holds no line end stops: after its last space, when that leaves the part at least
# half full, and otherwise as late as it can without splitting a letter. `next` is the byte after it.
static func _cut_inside(piece: PackedByteArray, next: int) -> int:
	var space := piece.rfind(SPACE) + 1
	if space * 2 >= piece.size(): return space
	var end := piece.size()
	while next & 0xC0 == 0x80:
		end -= 1
		next = piece[end]
	return end

# One chosen community bundle: a .json file no larger than a pasted bundle may be.
static func read_selected_bundle(path: String) -> Dictionary:
	return _read(path,["json"],6144,"This file is larger than the 6 KiB bundle limit.")

static func _read(path: String, extensions: Array, limit := REVIEW_LIMIT, too_large := REVIEW_TOO_LARGE, spent: Dictionary = {}) -> Dictionary:
	if not path.is_absolute_path() or path.get_extension().to_lower() not in extensions or path.get_file().begins_with("."):
		return {"error":"Choose one non-hidden file with a supported text extension."}
	if Exact.is_link(path): return {"error":"This is a link to another file. Choose the file itself."}
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null: return {"error":"This file could not be opened."}
	if file.get_length() > limit: return {"error":too_large}
	var bytes := file.get_buffer(limit + 1)
	spent.bytes = int(spent.get("bytes",0)) + bytes.size()
	if bytes.size() > limit or 0 in bytes: return {"error":"Choose a small UTF-8 text file."}
	var contents := bytes.get_string_from_utf8()
	if contents.to_utf8_buffer() != bytes or contents.strip_edges().is_empty():
		return {"error":"Choose a nonempty UTF-8 text file."}
	return {"name":path.get_file(),"text":contents,"sha256":contents.sha256_text()}
