extends RefCounted
## One bounded local OS/engine snapshot. No I/O beyond documented Godot
## counters, identity, system process inspection, network or profile access.
const MAX_THREADS := 1048576

static func _integer(value: Variant, minimum: int = 0) -> bool:
	return typeof(value) == TYPE_INT and value >= minimum

static func project(threads: Variant, memory: Variant, debug: bool, engine_memory: Variant) -> Dictionary:
	var counts := {"logical_cpus":null,"physical_bytes":null,"free_physical_bytes":null,"available_with_swap_bytes":null,"engine_static_bytes":null}
	if _integer(threads,1) and threads <= MAX_THREADS:
		counts.logical_cpus = threads
	if memory is Dictionary:
		var physical: Variant = memory.get("physical",null)
		var free: Variant = memory.get("free",null)
		var available: Variant = memory.get("available",null)
		if _integer(physical,1):
			counts.physical_bytes = physical
			if _integer(free) and free <= physical: counts.free_physical_bytes = free
		# Different scope from physical bytes: this may legitimately exceed
		# physical RAM because Godot includes existing swap capacity.
		if _integer(available): counts.available_with_swap_bytes = available
	# Godot explicitly restricts this API to debug builds. Zero cannot be
	# distinguished from the unsupported result, so never infer it.
	if debug and _integer(engine_memory,1): counts.engine_static_bytes = engine_memory
	return counts

## Only host CPU and physical memory counters for explicit advisory. No swap or debug allocation.
static func measure_host() -> Dictionary:
	var row:=project(OS.get_processor_count(),OS.get_memory_info(),false,null)
	return {"logical_cpus":row.logical_cpus,"physical_bytes":row.physical_bytes,"free_physical_bytes":row.free_physical_bytes}

static func measure() -> Dictionary:
	var debug := OS.is_debug_build()
	return project(OS.get_processor_count(),OS.get_memory_info(),debug,OS.get_static_memory_usage() if debug else null)

static func _shown(value: Variant, suffix: String = "") -> String:
	return "%d%s" % [value,suffix] if _integer(value) else "unavailable"

static func describe(counts: Dictionary) -> String:
	return "\n".join(PackedStringArray([
		"OS-visible logical CPUs: "+_shown(counts.logical_cpus),
		"Usable physical memory: "+_shown(counts.physical_bytes," bytes"),
		"Immediately free physical memory: "+_shown(counts.free_physical_bytes," bytes"),
		"Allocatable memory with existing swap: "+_shown(counts.available_with_swap_bytes," bytes"),
		"Godot static allocation (debug only): "+_shown(counts.engine_static_bytes," bytes")
	]))
