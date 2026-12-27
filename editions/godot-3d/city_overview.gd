extends Node3D
## Fixed orthographic view of the actual bounded Central plaza. It never moves
## the visitor, creates a collision, changes a saved layout or authorizes a tool.
## The host checks active() before walking/turning/F and closes this mode before
## opening a panel or travelling. There is no tween or automatic camera motion.
signal mode_changed(enabled: bool)

const MIN_X := -18.0
const MAX_X := 18.0
const MIN_Z := 47.0
const MAX_Z := 87.0
const CENTER := Vector3(0, 85, 67)
const MARGIN := 4.0

var _walker: CharacterBody3D
var _first_person: Camera3D
var _camera: Camera3D
var _enabled := false

func bind(visitor: CharacterBody3D, first_person: Camera3D) -> bool:
	if _camera != null or not is_instance_valid(visitor) or not is_instance_valid(first_person):
		return false
	if not visitor.is_inside_tree() or not first_person.is_inside_tree() or not visitor.is_ancestor_of(first_person):
		return false
	if not is_inside_tree() or visitor.get_viewport() != get_viewport():
		return false
	_walker = visitor
	_first_person = first_person
	_camera = Camera3D.new()
	_camera.name = "CentralOverviewCamera"
	_camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	_camera.keep_aspect = Camera3D.KEEP_HEIGHT
	_camera.near = 0.5
	_camera.far = 150.0
	add_child(_camera)
	_camera.global_position = CENTER
	_camera.global_rotation = Vector3(-PI / 2.0, 0, 0)
	_frame()
	return true

func available() -> bool:
	if not is_instance_valid(_walker) or not is_instance_valid(_first_person) or not is_instance_valid(_camera):
		return false
	var p := _walker.global_position
	return p.is_finite() and p.x > MIN_X and p.x < MAX_X and p.z > MIN_Z and p.z < MAX_Z and p.y >= 0.0 and p.y <= 3.0

func active() -> bool:
	return _enabled and available() and get_viewport().get_camera_3d() == _camera

func _frame() -> void:
	# KEEP_HEIGHT means size is the vertical span. Account for narrow windows
	# without stretching geometry or cropping the walkable Central plaza.
	var viewport_size := get_viewport().get_visible_rect().size
	var aspect := maxf(viewport_size.x, 1.0) / maxf(viewport_size.y, 1.0)
	_camera.size = maxf(MAX_Z - MIN_Z + 2.0 * MARGIN, (MAX_X - MIN_X + 2.0 * MARGIN) / aspect)

func set_overview(enabled: bool) -> bool:
	if not enabled:
		if _enabled:
			_enabled = false
			# Never override a third camera selected by the host.
			if is_instance_valid(_first_person) and get_viewport().get_camera_3d() == _camera:
				_first_person.make_current()
			mode_changed.emit(false)
		return true
	if not available():
		set_overview(false)
		return false
	if _enabled:
		return active()
	if get_viewport().get_camera_3d() != _first_person:
		return false
	_frame()
	_camera.make_current()
	_enabled = true
	mode_changed.emit(true)
	return true

func toggle() -> bool:
	return set_overview(not _enabled)

func _process(_delta: float) -> void:
	if not _enabled:
		return
	if not active():
		set_overview(false)
		return
	_frame()

func _exit_tree() -> void:
	set_overview(false)
