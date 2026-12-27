extends RefCounted
## Explicit offline advisory only. No provider requests, permission or profile changes.
const Estimator = preload("res://src/local_ai_estimator.gd")
const ServerRoom = preload("res://src/server_room.gd")
const EMPTY := "No device measurement yet. Press Review this device."
const EDITED := "Inputs changed; press Review this device again."

static func _mib(bytes: Variant, minimum: int) -> Variant:
	if not bytes is int or bytes < 0: return null
	@warning_ignore("integer_division")
	var amount: int = bytes / Estimator.MIB
	return amount if amount >= minimum and amount <= Estimator.MAX_SAFE else null

static func project_hardware(host: Dictionary) -> Dictionary:
	var total: Variant = host.get("total")
	var free: Variant = host.get("free")
	var free_mib: Variant = null
	if total is int and total > 0 and free is int and free >= 0 and free <= total: free_mib = _mib(free,0)
	return {"totalMB":_mib(total,1),"freeMB":free_mib}

## Manual byte counts are exact ASCII decimal digits, not paths, commands or daemon proof.
static func review(host: Dictionary, tag: String, byte_text: String, gaming: bool) -> Dictionary:
	var machine := project_hardware(host)
	var models := []
	if not tag.is_empty() or not byte_text.is_empty():
		var bytes: Variant = null
		if not byte_text.is_empty():
			if byte_text.length() > 16 or RegEx.create_from_string("\\A[1-9][0-9]*\\z").search(byte_text) == null:
				return {"error":"Enter a positive whole model size in bytes, or leave it blank."}
			bytes = int(byte_text)
			if bytes > Estimator.MAX_SAFE: return {"error":"Model size exceeds the supported exact range."}
		models.append({"name":tag,"sizeBytes":bytes})
	var estimate := Estimator.evaluate({"format":Estimator.FORMAT,"machine":machine,"models":models,
		"settings":{"task":"conversation","preference":"balanced","gaming":gaming}})
	if estimate.has("error"): return {"error":"Enter one exact local model tag (name:version), or leave both fields blank."}
	return {"machine":machine,"estimate":estimate}

static func _amount(value: Variant) -> String:
	return "unknown" if value == null else "%d MiB" % value

static func report(host: Dictionary, result: Dictionary) -> String:
	if result.has("error"): return result.error
	var machine: Dictionary = result.machine
	var estimate: Dictionary = result.estimate
	var threads: Variant = host.get("threads")
	var lines := PackedStringArray([
		"Host snapshot · %s processor threads" % (str(threads) if threads is int and threads > 0 else "unknown"),
		"Total RAM: %s · Free RAM: %s" % [_amount(machine.totalMB),_amount(machine.freeMB)],
		"GPU, VRAM and acceleration: unknown; not measured.",
		"Estimated reserve: %s · Estimated CPU/host RAM budget: %s" % [_amount(estimate.budget.reserveMB if estimate.budget != null else null),_amount(estimate.budget.budgetMB if estimate.budget != null else null)]])
	if estimate.candidates.is_empty():
		lines.append("No model supplied. No model fit can be assessed.")
	else:
		var row: Dictionary = estimate.candidates[0]
		lines.append("Manual model metadata (not verified): " + row.name)
		lines.append("Estimated footprint: %s – %s" % [_amount(row.memory.lowerMB if row.memory != null else null),_amount(row.memory.upperMB if row.memory != null else null)])
		lines.append("Estimated fit in this snapshot: " + {"estimated-fit":"within estimated budget","over-budget":"over estimated budget","unknown":"unknown"}[row.fit])
	lines.append("Advisory for one short request (2048 context, concurrency 1). Existing Crew Chat options are unchanged. Not a recommendation to run, installation check, benchmark, resource reservation or grant.")
	return "\n".join(lines)

static func open(ui: Control, back: Callable) -> void:
	ui._clear_details(false,true)
	ui.features.add_child(ui._label("Local AI · hardware-fit review",19))
	ui.features.add_child(ui._label("Offline, manual advisory. Review reads host RAM and processor threads only when you press the button. No daemon is contacted. Optional model name and byte size must come from your own trusted local inventory; neither is verified, saved or sent."))
	var tag := LineEdit.new()
	tag.accessibility_name = "Optional exact local model tag"
	tag.placeholder_text = "Optional model tag (name:version)"
	tag.max_length = 124
	ui.features.add_child(tag)
	var bytes := LineEdit.new()
	bytes.accessibility_name = "Optional reported model size in bytes"
	bytes.placeholder_text = "Optional exact size in bytes"
	bytes.max_length = 17
	ui.features.add_child(bytes)
	var gaming := CheckBox.new()
	gaming.text = "Reserve more RAM for games"
	ui.features.add_child(gaming)
	var output: Label = ui._label(EMPTY)
	output.accessibility_name = "Local AI advisory results"
	var run: Button = ui._btn("Review this device",func() -> void:
		if not output.is_inside_tree(): return
		var host := ServerRoom.host_memory()
		output.text = report(host,review(host,tag.text,bytes.text,gaming.button_pressed)))
	ui.features.add_child(output)
	var invalidate := func(_value: Variant) -> void:
		if output.is_inside_tree(): output.text = EDITED
	tag.text_changed.connect(invalidate)
	bytes.text_changed.connect(invalidate)
	gaming.toggled.connect(invalidate)
	ui._btn("Back to comfort settings",back)
	run.grab_focus()
