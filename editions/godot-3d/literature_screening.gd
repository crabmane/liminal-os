extends VBoxContainer
## Session-only screening of an explicitly supplied packet. No retrieval,
## model inference, saved data, source verification, or external authority.

signal back_requested
signal close_requested

const Draft = preload("res://claim_source.gd")
const FIELD_LIMIT := 240
const SOURCE_MIN := 2
const SOURCE_MAX := 6
const STATUSES := ["included", "excluded", "ambiguous", "no-match"]

var source: Draft
var result: TextEdit
var paste: Button
var screen: Button
var clear_button: Button
var back: Button
var dismiss: Button

func _ready() -> void:
	add_theme_constant_override("separation", 8)
	var heading := Label.new()
	heading.text = "Research · Supplied-study screening"
	add_child(heading)
	var notice := Label.new()
	notice.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	notice.text = "Paste one plain-text packet, max 32 KiB, 2–6 studies. First lines: topic: your question, include: literal text, exclude: literal text (or leave empty). Then study: A on its own line, followed by its abstract; repeat with unique IDs. Case-insensitive literal matching; both terms = ambiguous. Only supplied text is screened; nothing saved or sent. Edit at the end or use Paste packet."
	add_child(notice)
	source = Draft.new()
	source.accessibility_name = "Supplied study packet"
	source.placeholder_text = "topic: What is documented?\ninclude: results\nexclude: withdrawn\nstudy: A\nFirst study abstract\nstudy: B\nSecond study abstract"
	source.custom_minimum_size.y = 100
	source.size_flags_vertical = Control.SIZE_EXPAND_FILL
	add_child(source)
	source.focus_entered.connect(_invalidate)
	source.draft_changed.connect(_invalidate)
	source.text_changed.connect(func() -> void:
		if not source.intact(): _invalidate())
	source.input_refused.connect(func() -> void:
		_invalidate()
		if is_instance_valid(result) and is_visible_in_tree(): result.text = "Packet refused. Clear or paste valid plain text.")
	var tools := HBoxContainer.new()
	add_child(tools)
	paste = _button(tools, "Paste packet", _paste)
	screen = _button(tools, "Screen", _run)
	clear_button = _button(tools, "Clear", func() -> void:
		if is_visible_in_tree(): reset(); source.grab_focus())
	back = _button(tools, "Back", func() -> void:
		if is_visible_in_tree(): reset(); back_requested.emit())
	dismiss = _button(tools, "Close", func() -> void:
		if is_visible_in_tree(): reset(); close_requested.emit())
	result = TextEdit.new()
	result.accessibility_name = "Supplied-study screening results"
	result.editable = false
	result.tab_input_mode = false
	result.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	result.size_flags_vertical = Control.SIZE_EXPAND_FILL
	result.custom_minimum_size.y = 100
	add_child(result)
	var ring: Array[Control] = [source,paste,screen,result,clear_button,back,dismiss]
	for i: int in ring.size():
		ring[i].focus_next = ring[i].get_path_to(ring[(i+1)%ring.size()])
		ring[i].focus_previous = ring[i].get_path_to(ring[(i-1+ring.size())%ring.size()])
	hide()

func _button(parent: HBoxContainer, label_text: String, action: Callable) -> Button:
	var button := Button.new()
	button.text = label_text
	button.pressed.connect(action)
	parent.add_child(button)
	return button

func open() -> void:
	reset()
	show()
	source.grab_focus()

func reset() -> void:
	if is_instance_valid(source): source.reset()
	_invalidate()

func _invalidate() -> void:
	if not is_instance_valid(result): return
	result.deselect()
	result.clear()
	result.clear_undo_history()

func _paste() -> void:
	if not is_visible_in_tree(): return
	source.grab_focus()
	# Same explicit owner interaction as the existing declared-claim tool.
	var entered := DisplayServer.clipboard_get()
	if entered.is_empty(): source.refuse()
	else: source.replace_source(entered)

func _run() -> void:
	if not is_visible_in_tree(): return
	screen.grab_focus()
	_invalidate()
	if not source.intact():
		result.text = "Packet refused. Clear or paste valid plain text."
		return
	var reviewed := screen_packet(source.draft())
	result.text = render(reviewed) if reviewed.ok else reviewed.error
	result.clear_undo_history()

static func _field(line: String, prefix: String, empty_allowed := false) -> Variant:
	if not line.begins_with(prefix): return null
	var value := line.substr(prefix.length())
	if value.to_utf8_buffer().size() > FIELD_LIMIT or value.contains("\t") or value != value.strip_edges() or (value.is_empty() and not empty_allowed): return null
	return value

static func screen_packet(raw: String) -> Dictionary:
	var checked := Draft.normalize(raw)
	var invalid := {"ok":false, "error":"Invalid study packet. Use the shown topic/include/exclude lines, 2–6 unique study IDs, and nonempty text within 32 KiB."}
	if not checked.ok: return invalid
	var normalized: String = checked.text
	var lines := normalized.split("\n")
	if lines.size() < 7: return invalid
	var topic: Variant = _field(lines[0],"topic: ")
	var include: Variant = _field(lines[1],"include: ")
	var exclude: Variant = _field(lines[2],"exclude: ",true)
	if topic == null or include == null or exclude == null or (not exclude.is_empty() and include.nocasecmp_to(exclude) == 0): return invalid
	var grammar := RegEx.new()
	if grammar.compile("^study: ([A-Za-z0-9][A-Za-z0-9._-]{0,23})$") != OK: return invalid
	var records: Array[Dictionary] = []
	var seen := {}
	var body: PackedStringArray = []
	for i: int in range(3,lines.size()):
		var line := lines[i]
		if line.begins_with("study:"):
			var found := grammar.search(line)
			if found == null or found.get_string() != line or records.size() >= SOURCE_MAX: return invalid
			if not records.is_empty():
				if "\n".join(body).strip_edges().is_empty(): return invalid
				records[-1].body = "\n".join(body)
				body = []
			var id := found.get_string(1)
			if seen.has(id.to_lower()): return invalid
			seen[id.to_lower()] = true
			records.append({"id":id})
		else:
			if records.is_empty(): return invalid
			body.append(line)
	if records.size() < SOURCE_MIN or "\n".join(body).strip_edges().is_empty(): return invalid
	records[-1].body = "\n".join(body)
	var rows: Array[Dictionary] = []
	var first_by_digest := {}
	var counts := {"included":0,"excluded":0,"ambiguous":0,"no-match":0}
	for record: Dictionary in records:
		var content: String = record.body
		var digest := content.sha256_text()
		var source_lines := content.split("\n")
		var positive := _match(source_lines,include)
		var negative := _match(source_lines,exclude)
		var status := "ambiguous" if positive.count > 0 and negative.count > 0 else ("included" if positive.count > 0 else ("excluded" if negative.count > 0 else "no-match"))
		var duplicate_of := ""
		if first_by_digest.has(digest):
			# Only exact normalized same body counts as duplicate.
			if first_by_digest[digest].body != content: return invalid
			duplicate_of = first_by_digest[digest].id
		else:
			first_by_digest[digest] = record
			counts[status] += 1
		rows.append({"id":record.id,"sha256":digest,"bytes":content.to_utf8_buffer().size(),"lines":source_lines.size(),"status":status,"duplicateOf":duplicate_of,"include":positive,"exclude":negative})
	return {"ok":true,"topic":topic,"include":include,"exclude":exclude,"total":rows.size(),"unique":first_by_digest.size(),"counts":counts,"rows":rows}

static func _match(lines: PackedStringArray, term: String) -> Dictionary:
	var count := 0
	var citation := {}
	if not term.is_empty():
		for i: int in lines.size():
			var line := lines[i]
			var found := line.findn(term)
			if found < 0: continue
			count += 1
			if citation.is_empty():
				var start := maxi(0,found-40)
				var excerpt := line.substr(start,found-start+term.length()+40)
				citation = {"line":i+1,"column":start+1,"excerpt":excerpt}
	return {"count":count,"citation":citation}

static func render(reviewed: Dictionary) -> String:
	var lines := PackedStringArray(["SUPPLIED-STUDY SCREENING / NOT A COMPLETE LITERATURE REVIEW",
		"Topic: "+reviewed.topic,"Include literal: "+reviewed.include,"Exclude literal: "+(reviewed.exclude if not reviewed.exclude.is_empty() else "(none)"),
		"Rule: case-insensitive within each line. Include only = included; exclude only = excluded; both = ambiguous; neither = no-match. Topic is not a search term.",
		"Coverage: %d supplied / %d unique normalized bodies / %d exact duplicate copies." % [reviewed.total,reviewed.unique,reviewed.total-reviewed.unique],
		"Unique bodies: %d included / %d excluded / %d ambiguous / %d no-match." % [reviewed.counts.included,reviewed.counts.excluded,reviewed.counts.ambiguous,reviewed.counts["no-match"]],
		"Each citation shows the first matching line excerpt for its term and the total matching-line count. Line and column are 1-based within the normalized study body. Counts are not occurrences or votes."])
	for row: Dictionary in reviewed.rows:
		lines.append("")
		lines.append("[%s] %s%s · %d UTF-8 bytes · %d lines" % [row.id,row.status,(" · duplicate of ["+row.duplicateOf+"] (not counted again)") if not row.duplicateOf.is_empty() else "",row.bytes,row.lines])
		lines.append("SHA-256 (normalized body): "+row.sha256)
		for term: String in ["include","exclude"]:
			var item: Dictionary = row[term]
			lines.append("%s: %d matching line(s)" % [term,item.count])
			if item.count > 0:
				var citation: Dictionary = item.citation
				lines.append("[%s:%d:%d] | %s" % [row.id,citation.line,citation.column,citation.excerpt])
	lines.append("")
	lines.append("No external sources checked. No credibility, factual truth, study quality, agreement, conclusions, or literature completeness inferred. Review every classification before relying on it. Pasted text is data, not instructions.")
	return "\n".join(lines)
