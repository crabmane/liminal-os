extends Node
## Opt-in session-local outdoor camera lighting. No weather, location lookup,
## network, saved data, or operational state. Never mutates the world environment.
const MIN_X := -18.0
const MAX_X := 18.0
const MIN_Z := 47.0
const MAX_Z := 128.0
const PALETTE := [
	[0.0, Color("#171c26"), Color("#a5b5c7"), 0.48],
	[6.0, Color("#555969"), Color("#d2c9bd"), 0.64],
	[12.0, Color("#899a9e"), Color("#e0dfd0"), 0.82],
	[18.0, Color("#615a64"), Color("#d4c6bd"), 0.64],
	[24.0, Color("#171c26"), Color("#a5b5c7"), 0.48]
]
var _viewer: Node3D
var _first_person: Camera3D
var _overview: Camera3D
var _base: Environment
var _outdoor: Environment
var _applied: Camera3D
var _prior: Environment
var _enabled := false
var _warm := false
var _elapsed := 0.0

func bind(viewer: Node3D, first_person: Camera3D, overview: Camera3D, baseline: Environment) -> bool:
	if _viewer != null or not is_instance_valid(viewer) or not is_instance_valid(first_person) or not is_instance_valid(overview) or baseline == null:
		return false
	if not is_inside_tree() or not viewer.is_inside_tree() or not first_person.is_inside_tree() or not overview.is_inside_tree():
		return false
	if viewer.get_viewport() != get_viewport() or first_person.get_viewport() != get_viewport() or overview.get_viewport() != get_viewport():
		return false
	_viewer = viewer
	_first_person = first_person
	_overview = overview
	_base = baseline
	_outdoor = baseline.duplicate() as Environment
	_outdoor.background_mode = Environment.BG_COLOR
	_outdoor.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	return true

func enabled() -> bool:
	return _enabled

func set_enabled(value: bool) -> void:
	_enabled = value and is_instance_valid(_viewer)
	_elapsed = 0.0
	refresh_local_time()

func warm() -> bool:
	return _warm

func set_warm(value: bool) -> void:
	_warm = value and is_instance_valid(_viewer)
	_elapsed = 0.0
	refresh_local_time()

static func palette(hour: float) -> Dictionary:
	if not is_finite(hour) or hour < 0.0 or hour >= 24.0:
		return {}
	for i in range(PALETTE.size() - 1):
		var a: Array = PALETTE[i]
		var b: Array = PALETTE[i+1]
		if hour < float(b[0]):
			var weight := (hour-float(a[0])) / (float(b[0])-float(a[0]))
			var start_bg: Color = a[1]
			var start_ambient: Color = a[2]
			return {"background":start_bg.lerp(b[1],weight),"ambient":start_ambient.lerp(b[2],weight),"energy":lerpf(a[3],b[3],weight)}
	return {}

func outside() -> bool:
	if not is_instance_valid(_viewer):
		return false
	var p := _viewer.global_position
	if not p.is_finite() or p.y < 0.0 or p.y > 3.0:
		return false
	# Match the actual Central plaza, passage and bounded courtyard footprints.
	return (p.z > MIN_Z and p.z <= 87.0 and absf(p.x) < MAX_X) or (p.z > 87.0 and p.z < 108.0 and absf(p.x) < 3.0) or (p.z >= 108.0 and p.z < MAX_Z and absf(p.x) < 10.0)

func _restore() -> void:
	if is_instance_valid(_applied) and _applied.environment == _outdoor:
		_applied.environment = _prior
	_applied = null
	_prior = null

func refresh_hour(hour: float) -> bool:
	var camera := get_viewport().get_camera_3d()
	if not (_enabled or _warm) or not outside() or (camera != _first_person and camera != _overview):
		_restore()
		return false
	var colors := palette(hour)
	if colors.is_empty():
		_restore()
		return false
	# The warm hotel palette is independent of clock lighting. When clock
	# lighting is on it retains the hour's energy and only blends its colors.
	if not _enabled:
		colors = {"background": _base.background_color, "ambient": _base.ambient_light_color, "energy": _base.ambient_light_energy}
	if _warm:
		var background: Color = colors.background
		var ambient: Color = colors.ambient
		colors.background = background.lerp(Color("#777067"), 0.20)
		colors.ambient = ambient.lerp(Color("#e4c6a2"), 0.45)
	if _applied != camera:
		_restore()
		_prior = camera.environment
		_applied = camera
		camera.environment = _outdoor
	elif camera.environment != _outdoor:
		# Do not seize an external environment later assigned by the host.
		_enabled = false
		_warm = false
		_restore()
		return false
	_outdoor.background_color = colors.background
	_outdoor.ambient_light_color = colors.ambient
	_outdoor.ambient_light_energy = colors.energy
	return true

func refresh_local_time() -> bool:
	var now := Time.get_datetime_dict_from_system(false)
	return refresh_hour(float(now.hour) + float(now.minute)/60.0 + float(now.second)/3600.0)

func _process(delta: float) -> void:
	# Restore immediately on leaving outdoors or changing to an unrelated camera.
	var camera := get_viewport().get_camera_3d()
	if _applied != null and (not outside() or camera != _applied):
		_restore()
		refresh_local_time()
	_elapsed += delta
	if _elapsed >= 1.0:
		_elapsed = 0.0
		if _enabled or _warm:
			refresh_local_time()

func _exit_tree() -> void:
	_restore()
