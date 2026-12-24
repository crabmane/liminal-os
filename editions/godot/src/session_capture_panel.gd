extends RefCounted
## The page that counts one exported session file. It is reached from Usage and request limits, and saves nothing.

const Capture = preload("res://src/session_capture.gd")
const HEADING := "Count an exported session file"
const NOTE := "Choose a file that Claude Code or Codex wrote out as JSON lines. You see how many records of each kind it holds, how many ended well, and the first and last time. No prompt, answer, name, path or id from the file is shown or kept, and neither program is started."
const LIMITS := "A file may hold up to 1 MiB and 5,000 lines."
const PICK := "Choose a session file…"
const READ := "Read and count this file"
const BACK := "Back to usage and limits"
var tool := "claude"

func open(ui: Control) -> void:
	ui._clear_details()
	ui.features.add_child(ui._label(HEADING,18))
	ui.features.add_child(ui._label(NOTE))
	ui.features.add_child(ui._label(LIMITS))
	var choices := OptionButton.new()
	choices.accessibility_name = "Written by"
	choices.tooltip_text = "Written by"
	var tools: Array = Capture.FORMATS.keys()
	for id: String in tools:
		choices.add_item("Written by " + str(Capture.FORMATS[id].label))
		if id == tool: choices.select(choices.item_count - 1)
	choices.item_selected.connect(func(index: int) -> void: tool = tools[index])
	ui.features.add_child(choices)
	ui._btn(PICK,_pick.bind(ui))
	ui._btn(BACK,ui._usage_panel)

func _pick(ui: Control) -> void:
	var chooser := FileDialog.new()
	chooser.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	chooser.access = FileDialog.ACCESS_FILESYSTEM
	chooser.filters = PackedStringArray(["*.jsonl ; Session capture, one JSON record a line"])
	chooser.use_native_dialog = true
	ui.add_child(chooser)
	chooser.file_selected.connect(func(path: String) -> void:
		chooser.queue_free()
		review(ui,path))
	chooser.canceled.connect(chooser.queue_free)
	chooser.popup_centered_ratio(.68)

func review(ui: Control, path: String) -> void:
	ui._clear_details()
	ui.features.add_child(ui._label(HEADING,18))
	ui.features.add_child(ui._label("Read only this file, once, as a %s capture?" % Capture.FORMATS[tool].label))
	ui.features.add_child(ui._label(path))
	ui._btn(READ,_counted.bind(ui,path)).grab_focus()
	ui._btn("Back without reading",open.bind(ui))

func _counted(ui: Control, path: String) -> void:
	var found: Dictionary = Capture.read(path,tool)
	ui._clear_details()
	ui.features.add_child(ui._label(HEADING,18))
	for line: String in told(found): ui.features.add_child(ui._label(line))
	ui.status.text = str(found.get("error","Counted. Nothing from the file was kept."))
	ui._btn("Count another file",open.bind(ui)).grab_focus()
	ui._btn(BACK,ui._usage_panel)

## The counts as lines of plain text.
static func told(found: Dictionary) -> PackedStringArray:
	if found.has("error"): return PackedStringArray([found.error])
	var kinds := PackedStringArray()
	for kind: String in found.events: kinds.append("%s: %d" % [kind,found.events[kind]])
	var lines := PackedStringArray(["%s · %d records · %d unrecognized" % ["Claude Code" if found.has("errorResults") else "Codex",found.totalEvents,found.unknownEvents]," · ".join(kinds)])
	lines.append("No supported UTC timestamps in this capture." if found.timestampCount == 0 else "%s to %s (%d timestamped records)" % [found.firstTimestamp,found.lastTimestamp,found.timestampCount])
	if found.has("errorResults"): lines.append("%d successful result records · %d error result records" % [found.successfulResults,found.errorResults])
	return lines
