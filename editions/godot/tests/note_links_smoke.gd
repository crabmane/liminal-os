extends SceneTree
const Graph = preload("res://src/note_links.gd")
const Station = preload("res://Main.tscn")

func _initialize() -> void:
	_run.call_deferred()

func _button(station: Node, caption: String) -> Button:
	for child: Node in station.features.get_children():
		if child is Button and child.text == caption: return child
	return null

func _press(station: Node, caption: String) -> bool:
	var button := _button(station,caption)
	if button == null: return false
	button.grab_focus()
	for down: bool in [true,false]:
		var e := InputEventKey.new()
		e.keycode = KEY_ENTER
		e.pressed = down
		station.get_viewport().push_input(e)
	return true

func _has(station: Node, caption: String) -> bool:
	for child: Node in station.features.get_children():
		if child is Label and child.text == caption: return true
	return false

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() != 1 or args[0] not in ["save","reopen"]:
		quit(2)
		return
	var notes := {"Alpha":"[[Beta]] [[Beta]] [[Missing]] [[Missing]] [[Alpha]] [[beta]] [[[Unrelated]]] [[ Bad ]] [[bad\nref]] [[Zeta]]","Beta":"[[Alpha]]","Zeta":"ordinary text","Unrelated":"[[Beta]]","Café":"[[Alpha]]"}
	var actual := Graph.read(notes,"Alpha")
	var ok: bool = actual.get("ok",false) and actual.outgoing == PackedStringArray(["Beta","Zeta"]) and actual.incoming == PackedStringArray(["Beta","Café"]) and actual.unresolved == 2 and actual.self_link
	ok = ok and Graph.read(notes,"Zeta").outgoing.is_empty() and Graph.read(notes,"Zeta").incoming == PackedStringArray(["Alpha"])
	ok = ok and Graph.read(notes,"unknown").has("error")
	for invalid: Variant in [null,[],{"Alpha":4},{"Alpha":"text","bad\u202etitle":"other"},{"Alpha":"text","Unrelated":"bad\u0001body"},{"Alpha":"text","[title]":"else"},{"Alpha":"x".repeat(20001)}]:
		ok = ok and Graph.read(invalid,"Alpha").has("error")
	var many := {"Alpha":""}
	for i: int in 63: many["Note "+str(i)] = ""
	ok = ok and Graph.read(many,"Alpha").get("ok",false)
	many["Over"]=""
	ok = ok and Graph.read(many,"Alpha").has("error")
	var bytes := {"Alpha":"x".repeat(20000)}
	for i: int in 12: bytes["Note "+str(i)] = "x".repeat(20000)
	ok = ok and Graph.read(bytes,"Alpha").get("ok",false)
	bytes["Over"]="x".repeat(20000)
	ok = ok and Graph.read(bytes,"Alpha").has("error")
	var edges := {"Alpha":""}
	for i: int in 128: edges.Alpha += "[[N%d]]" % i
	ok = ok and Graph.read(edges,"Alpha").unresolved == 128
	edges.Alpha += "[[Extra]]"
	ok = ok and Graph.read(edges,"Alpha").has("error")
	ok = ok and Graph.read({"Alpha":"[[a]]".repeat(4000),"a":"[[b]]".repeat(96)},"Alpha").get("ok",false)
	ok = ok and Graph.read({"Alpha":"[[a]]".repeat(4000),"a":"[[b]]".repeat(97)},"Alpha").has("error")
	if not ok:
		printerr("Note links graph oracle failed")
		quit(1)
		return
	var station := Station.instantiate()
	root.add_child(station)
	await process_frame
	if args[0]=="save":
		ok = station.profile.state.notes.is_empty()
		station._select("archive")
		ok = ok and _press(station,"Open local Archive")
		for title: String in notes:
			var name: LineEdit
			var body: TextEdit
			for child: Node in station.features.get_children():
				if child is LineEdit: name=child
				if child is TextEdit: body=child
			if name==null or body==null:
				ok=false
				break
			name.text=title
			body.text=notes[title]
			ok=ok and _press(station,"Save note")
			await process_frame
		ok=ok and station.profile.state.notes==notes
	else:
		ok = station.profile.state.notes == notes
		station._select("archive")
		ok=ok and _press(station,"Open local Archive")
	var before: PackedByteArray = FileAccess.get_file_as_bytes(station.profile.path)
	var stale := _button(station,"Read selected saved note links")
	ok=ok and not before.is_empty() and stale != null
	ok=ok and _press(station,"Read selected saved note links") and station.status.text.contains("without unsaved edits")
	ok=ok and _press(station,"Alpha")
	var editor: TextEdit
	for child: Node in station.features.get_children():
		if child is TextEdit: editor=child
	editor.text += " draft"
	ok=ok and _press(station,"Read selected saved note links") and station.status.text.contains("without unsaved edits")
	ok=ok and _press(station,"Alpha") and _press(station,"Read selected saved note links")
	ok=ok and _has(station,"Selected note: Alpha") and _has(station,"Outgoing saved note links: 2") and _has(station,"→ Beta") and _has(station,"→ Zeta") and _has(station,"Incoming saved note backlinks: 2") and _has(station,"← Beta") and _has(station,"← Café") and _has(station,"Unresolved distinct references: 2 · Self-link: yes")
	ok=ok and not _has(station,"→ Unrelated") and not _has(station,"→ Missing")
	var old_back := _button(station,"Back to Archive")
	ok=ok and _press(station,"Back to Archive")
	if is_instance_valid(old_back): old_back.pressed.emit()
	# Prior retained callback cannot read or navigate from this fresh view.
	if is_instance_valid(stale): stale.pressed.emit()
	ok=ok and _button(station,"Read selected saved note links")!=null
	ok=ok and station.profile.state.notes==notes and FileAccess.get_file_as_bytes(station.profile.path)==before
	if ok: print("NOTE_LINKS_OK:" + args[0])
	else: printerr("Note links mounted Archive rehearsal failed: ",station.status.text)
	quit(0 if ok else 1)
