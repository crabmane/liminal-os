extends RefCounted
## The Server Room of the generated wings: numbers measured when it is opened, after the Electron
## edition's page of that name. Nothing is estimated or simulated, and nothing here is saved.

const HEADING := "Server Room · measured on this device, not a simulation"
const AGAIN := "Measure again"
const BACK := "Back to the wing"
const MIB := 1048576.0

## Shared host-only snapshot for explicit device reviews. No identities or application records.
static func host_memory() -> Dictionary:
	var memory := OS.get_memory_info()
	return {"threads":OS.get_processor_count(), "total":int(memory.get("physical",-1)), "free":int(memory.get("free",-1))}

## What the engine reports now. A number the system does not give is -1.
static func measure(workbench: RefCounted, usage: RefCounted) -> Dictionary:
	var host := host_memory()
	var day := Time.get_date_string_from_system(true)
	var input := 0
	var output := 0
	var untold := 0
	var counts: Dictionary = usage.snapshot(day).providers
	for provider: String in counts:
		input += int(counts[provider].input)
		output += int(counts[provider].output)
		untold += int(counts[provider].attempts) - int(counts[provider].reported)
	return {"clock":Time.get_time_string_from_system(), "system":OS.get_name(), "machine":Engine.get_architecture_name(),
		"threads":host.threads, "total":host.total, "free":host.free,
		"open":int(Time.get_ticks_msec() / 1000.0), "static":int(Performance.get_monitor(Performance.MEMORY_STATIC)),
		"video":int(Performance.get_monitor(Performance.RENDER_VIDEO_MEM_USED)), "nodes":int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT)),
		"tasks":-1 if workbench.unreadable else workbench.tasks().size(), "tokens":not usage.unreadable(), "day":day, "input":input, "output":output, "untold":untold}

## The page's words for those numbers. A number that was not given is told as such, never as a zero.
static func lines(v: Dictionary) -> PackedStringArray:
	var told := PackedStringArray(["Measured %s on this device." % v.clock])
	told.append("This machine · %s · %s · %d processor threads" % [v.system,v.machine,v.threads])
	if v.total > 0 and v.free >= 0 and v.free <= v.total:
		var used: int = v.total - v.free
		told.append("Memory in use: %d of %d MB (%d%%)" % [roundi(used / MIB),roundi(v.total / MIB),roundi(100.0 * used / v.total)])
	else: told.append("Memory in use: not reported by this system.")
	told.append("Load average: not measured in this edition.")
	told.append("This app · open for %d min %d s · %d parts on screen or waiting" % [v.open / 60,v.open % 60,v.nodes])
	told.append("Memory the engine holds: " + ("%d MB" % roundi(v.static / MIB) if v.static > 0 else "not reported by this build."))
	told.append("Memory for pictures: " + ("%d MB" % roundi(v.video / MIB) if v.video > 0 else "not reported here."))
	told.append("Crew tasks recorded: " + ("%d" % v.tasks if v.tasks >= 0 else "the saved task board cannot be read by this build."))
	if not v.tokens: told.append("Tokens: the saved usage record cannot be read by this build.")
	else: told.append("Tokens on %s (UTC): %d in · %d out%s" % [v.day,v.input,v.output," · %d requests without token data" % v.untold if v.untold > 0 else ""])
	return told

func open(ui: Control, back: Callable) -> void:
	ui._clear_details()
	ui.features.add_child(ui._label(HEADING,18))
	for line: String in lines(measure(ui.workbench,ui.core.usage)): ui.features.add_child(ui._label(line))
	var again: Button = ui._btn(AGAIN,func() -> void:
		open(ui,back)
		ui.status.text = "Measured again.")
	ui._btn(BACK,back)
	again.grab_focus()
