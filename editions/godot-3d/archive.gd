extends Node3D

const NOTE := "user://archive-preview-v1.txt"
const MAX_BYTES := 8192
const Traveler = preload("res://traveler.gd")
const Atrium = preload("res://atrium.gd")
const Quarters = preload("res://quarters.gd")
const City = preload("res://city.gd")
const CityMap = preload("res://city_map.gd")
const CitySearch = preload("res://city_destination_search.gd")
const CityOverview = preload("res://city_overview.gd")
const CityAtmosphere = preload("res://city_atmosphere.gd")
const RoomAmbience=preload("res://room_ambience.gd")
const GraphicsProfilePanel=preload("res://graphics_profile_panel.gd")
const GraphicsPreferences=preload("res://graphics_preferences.gd")
const Census = preload("res://civilization_report.gd")
const Snapshot = preload("res://core_snapshot.gd")
const DreamRadio = preload("res://dream_radio.gd")
const DreamRadioPanel = preload("res://dream_radio_panel.gd")
const DeviceResourcesPanel = preload("res://device_resources_panel.gd")
const LocalAIReviewPanel = preload("res://local_ai_review_panel.gd")
const LocalAIInventory = preload("res://local_ai_inventory.gd")
const LocalAICatalogPanel = preload("res://local_ai_catalog_panel.gd")
const CrewReport = preload("res://crew_report.gd")
const UpdateChecker = preload("res://update_checker.gd")
const TimeTrackerHistoryPanel = preload("res://time_tracker_history_panel.gd")
const CalculatorPanel = preload("res://calculator_panel.gd")
const ResearchPanel = preload("res://research_panel.gd")
const OperationsPanel = preload("res://operations_panel.gd")
const RetailPanel = preload("res://retail_panel.gd")
const Expedition = preload("res://retail_expedition.gd")
const CurtainPanel = preload("res://curtain_panel.gd")
const NotebookRecovery=preload("res://notebook_recovery.gd")
const Dream = preload("res://curtain_dream.gd")
const TransitPanel = preload("res://transit_panel.gd")
const BroadcastPanel = preload("res://broadcast_panel.gd")
const ARCHIVE_START := Vector3(0,0.9,3.2)
const MIN_FIRST_PERSON_FOV := 60.0
const MAX_FIRST_PERSON_FOV := 90.0
const FOV_STEP := 5.0
# Original keyboard turn rate remains the default; two slower comfort
# presets only. No acceleration, automatic movement, or saved preference.
const TURN_RATES := [1.8,0.9,0.45]
const TURN_LABELS := ["Normal","Slow","Precision"]
const Freight = preload("res://freight.gd")
var freight: Freight
var freight_entry: Button
var mall_hud: CanvasLayer
var walker: CharacterBody3D
var first_person_camera: Camera3D
var default_first_person_fov := 75.0
var fov_controls: HBoxContainer
var fov_label: Label
var fov_narrow: Button
var fov_widen: Button
var fov_reset: Button
var atrium_light_controls: HBoxContainer
var atrium_light_cycle: Button
var atrium_light_reset: Button
var _atrium_light_mode:=0
var atrium_surface_toggle: Button
var _atrium_surface_detail:=false
var central_surface_controls:HBoxContainer
var central_surface_toggle:Button
var _central_surface_detail:=false
var _curtain_surface_detail:=false
var _curtain_surface_refused:=false
var _surface_control_room:=""
var transit_detail_controls: HBoxContainer
var transit_detail_toggle: Button
var _transit_quality_mode:=0
# Existing wall-detail state is a derived compatibility view, not another
# saved setting or independent toggle.
var _transit_detail_enabled: bool:
	get: return _transit_quality_mode>0
const TRANSIT_QUALITY_LABELS := ["Station visuals: Original","Station visuals: Wall detail","Station visuals: High detail"]
const ATRIUM_LIGHT_LABELS := ["Original","Warm","Detail shadows"]
var quality_controls: HBoxContainer
var quality_label: Label
var quality_off: Button
var quality_2x: Button
var quality_4x: Button
var quality_reset: Button
var turn_cycle: Button
var turn_reset: Button
var _turn_mode := 0
var _quality_viewport: Viewport
var _quality_default: Viewport.MSAA
var _quality_restore: Viewport.MSAA
var _quality_last: Viewport.MSAA
var _quality_owned := false
var city_overview: Node3D
var overview_button: Button
var city_atmosphere: Node
var atmosphere_button: Button
var warm_palette_button: Button
var mist_button: Button
var room_ambience: Node
var ambience_controls: HBoxContainer
var ambience_toggle: Button
var ambience_volume: HSlider
var ambience_level: Label
var desk: Vector3 = Vector3(0, 0, -2.6)
var archive_button: Button
var location_label: Label
var directory_button: Button
var clock_label: Label
var clock_elapsed := 0.0
var directory_panel: VBoxContainer
var directory_room: Label
var active_room := "archive"
var quarters: Node3D
var city: Node3D
var atrium: Node3D
var city_panel: VBoxContainer
var city_seed: LineEdit
var city_decor: OptionButton
var city_decor_preview: Button
var city_status: Label
var city_entry: Button
var city_save: Button
var city_map_panel: VBoxContainer
var city_map_entry: Button
var city_map: Control
var city_map_text: Label
var city_map_buttons: Dictionary = {}
var city_map_return: Button
var city_map_scope: Button
var _city_map_base_text := ""
var city_search: Control
var city_search_entry: Button
var guide_controls: VBoxContainer
var guide_label: Label
var guide_clear: Button
var _guide_id := ""
var _guide_marker_wanted:=false
var _guide_marker_raised:=false
var _guide_marker: MeshInstance3D
var _guide_name := ""
var _guide_elapsed := 0.0
var _guide_live := false
var _guide_focus_successor: Control
var _guide_original_next: NodePath
var _guide_original_previous: NodePath
var main_hud: VBoxContainer
var time_tracker_history: Control
var time_tracker_entry: Button
var calculator_panel: Control
var calculator_entry: Button
var research_panel: Control
var research_entry: Button
var operations_panel: Control
var operations_entry: Button
var retail_panel: Control
var retail_entry: Button
var expedition: Node3D
var expedition_entry: Button
var expedition_pending := false
var expedition_epoch := 0
var expedition_last := -1
var story_controls: VBoxContainer
var story_toggle: Button
var story_calm: Button
var story_collect: Button
var story_use: Button
var story_status: Label
var curtain_panel: Control
var recovery_panel: Control
var notebook_recovery_button: Button
var dream: Node3D
var dream_pending := false
var dream_epoch := 0
var curtain_entry: Button
var transit_panel: Control
var transit_entry: Button
var lift_controls: HBoxContainer
var lift_button: Button
var lift_status: Label
var broadcast_panel: Control
var broadcast_entry: Button
var broadcast_visit_entry: Button
var graphics_preferences:GraphicsPreferences
var graphics_profile_panel:Control
var graphics_profile_entry:Button
var session_panel: Control
var session_return_entry: Button
var roster_panel: VBoxContainer
var roster_status: Label
var roster_list: ItemList
var roster_choose: Button
var roster_next: Button
var roster_clear: Button
var roster_index := 0
var roster_close: Button
var roster_actions: VBoxContainer
var roster_live: Button
var crew_live_panel: VBoxContainer
var crew_live_status: Label
var crew_live_port: LineEdit
var crew_live_token: LineEdit
var crew_live_read: Button
var crew_live_back: Button
var crew_live_request: HTTPRequest
var crew_live_id := ""
const CREW_OBSERVATION_MS := 60000
var crew_observation_until := 0
var roster_chooser: FileDialog
var census_panel: VBoxContainer
var census_entry: Button
var census_status: Label
var census_choose: Button
var census_read: Button
var census_back: Button
var census_path := ""
var census_chooser: FileDialog
var roster: Array = []
var snapshot_panel: VBoxContainer
var snapshot_status: Label
var snapshot_choose: Button
var snapshot_close: Button
var snapshot_device: Button
var dream_radio: AudioStreamPlayer
var radio_panel: Control
var radio_entry: Button
var device_resources_panel: Control
var local_ai_review_panel: Control
var local_ai_inventory: Node
var local_ai_catalog_panel: Control
var local_ai_entry: Button
var _device_return_core:=false
var observer_port: LineEdit
var observer_token: LineEdit
var observer_read: Button
var observer_request: HTTPRequest
var update_checker: Node
var update_panel: VBoxContainer
var update_entry: Button
var update_status: Label
var update_notes: Label
var update_scroll: ScrollContainer
var update_check: Button
var update_cancel: Button
var update_link: Button
var update_back: Button
var panel: VBoxContainer
var note: TextEdit
var status: Label
var saved_text := ""
var card_button: Button
var card_panel: VBoxContainer
var card_status: Label
var card_list: ItemList
var choose: Button
var sign_in: Button
var sign_out: Button
var card_close: Button
var visitor: Label3D
var signed_in := {}
var offered: Array = []
var archive_rehearsal := "--archive-rehearsal" in OS.get_cmdline_user_args()

func _ready() -> void:
	_quality_viewport = get_viewport()
	_quality_default = _quality_viewport.msaa_3d
	var env := WorldEnvironment.new()
	env.environment = Environment.new()
	env.environment.background_mode = Environment.BG_COLOR
	env.environment.background_color = Color("#171c26")
	env.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.environment.ambient_light_color = Color("#d0d6cc")
	env.environment.ambient_light_energy = 0.52
	add_child(env)
	_solid(Vector3(0,-0.15,0),Vector3(10,0.3,10),Color("#535751"))
	_solid(Vector3(0,1.5,-5),Vector3(10,3,0.3),Color("#667168"))
	# Keep the Archive and its front view intact. Open a real doorway behind the visitor.
	for side in [-1,1]:
		_solid(Vector3(side*3.2,1.5,5),Vector3(3.6,3,0.3),Color("#667168"))
	_solid(Vector3(0,2.85,5),Vector3(2.8,0.3,0.3),Color("#667168"))
	# Build the authoritative pinned registry once before constructing the
	# Atrium. A failed registry keeps the original retail shutter solid.
	city = City.new()
	add_child(city)
	expedition = Expedition.new()
	expedition.name = "RetailExpedition"
	add_child(expedition)
	dream = Dream.new()
	dream.name="CurtainDream"
	add_child(dream)
	atrium = Atrium.new()
	atrium.retail_open = city.kiosks.has(City.RETAIL_SERVICE)
	atrium.curtain_open = city.kiosks.has(City.CURTAIN_SERVICE)
	add_child(atrium)
	quarters = Quarters.new()
	add_child(quarters)
	for side in [-1, 1]:
		_solid(Vector3(side*5,1.5,0),Vector3(0.3,3,10),Color("#596561"))
		for i in range(3):
			_solid(Vector3(side*3.9,0.85,-3.3+i*2),Vector3(0.7,1.7,1.35),Color("#323c40"))
			for level in range(3):
				_solid(Vector3(side*3.51,0.3+level*0.55,-3.3+i*2),Vector3(0.10,0.08,1.35),Color("#77867e"))
	for i in range(4):
		_solid(Vector3(0,2.9,-3.3+i*2.2),Vector3(2.6,0.10,0.25),Color("#d9debf"),true)
	_solid(desk+Vector3(0,0.45,0),Vector3(2.2,0.9,0.65),Color("#556665"))
	var sign := Label3D.new()
	sign.text = "ARCHIVE • 01"
	sign.font_size = 64
	sign.pixel_size = 0.008
	sign.position = Vector3(0,2.15,-4.8)
	add_child(sign)
	visitor = Label3D.new()
	visitor.font_size = 48
	visitor.pixel_size = 0.006
	visitor.width = 900 # The longest name that can be kept wraps between the shelves.
	visitor.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	visitor.vertical_alignment = VERTICAL_ALIGNMENT_TOP
	visitor.position = Vector3(0,1.9,-4.8)
	add_child(visitor)
	walker = CharacterBody3D.new()
	walker.position = ARCHIVE_START
	var shape := CollisionShape3D.new()
	shape.shape = CapsuleShape3D.new()
	shape.shape.radius = 0.28
	shape.shape.height = 1.55
	walker.add_child(shape)
	var camera := Camera3D.new()
	first_person_camera = camera
	default_first_person_fov = camera.fov
	camera.position.y = 0.6
	camera.rotation_degrees.x = -8.0
	walker.add_child(camera)
	add_child(walker)
	city_overview = CityOverview.new()
	add_child(city_overview)
	city_overview.bind(walker, camera)
	city_atmosphere = CityAtmosphere.new()
	add_child(city_atmosphere)
	city_atmosphere.bind(walker,camera,city_overview.get_node("CentralOverviewCamera"),env.environment)
	room_ambience=RoomAmbience.new()
	room_ambience.name="RoomAmbience"
	add_child(room_ambience)
	graphics_preferences=GraphicsPreferences.new()
	_restore_remembered_graphics()
	_build_ui()
	signed_in = Traveler.kept()
	_show_visitor()
	# Test-only packaged startup proves the bundled registry and actual kiosk mesh routes loaded.
	_rehearsal_state("city_registry", city.registry.get("districts",[]).size() == 12, city.kiosks.size() == 13)

func _solid(at: Vector3, dimensions: Vector3, tint: Color, unlit: bool = false) -> void:
	var block := StaticBody3D.new()
	block.position = at
	var visual := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = dimensions
	visual.mesh = box
	var material := StandardMaterial3D.new()
	material.albedo_color = tint
	if unlit: material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	visual.material_override = material
	block.add_child(visual)
	var collision := CollisionShape3D.new()
	collision.shape = BoxShape3D.new()
	collision.shape.size = dimensions
	block.add_child(collision)
	add_child(block)

## The Roofline scene owns all input while mounted. A retained signal
## from a hidden/disabled mall control must not dispatch a stale action,
## including after landing while that old control remains hidden.
func _connect_mall_button(button: Button, action: Callable) -> void:
	button.pressed.connect(func() -> void:
		if freight != null or not button.is_visible_in_tree() or button.disabled: return
		action.call())

func _build_ui() -> void:
	var overlay := CanvasLayer.new()
	add_child(overlay)
	mall_hud = overlay
	var hud := VBoxContainer.new()
	main_hud = hud
	hud.position = Vector2(20,20)
	hud.size.x = 440
	overlay.add_child(hud)
	location_label = Label.new()
	var heading := location_label
	heading.text = "ARCHIVE 01  /  3D PREVIEW\nWASD move · Q/E turn · F at desk · Tab/Enter · Esc close"
	heading.text += "\nNotebook: %s+S to save locally" % ("Cmd" if OS.get_name() == "macOS" else "Ctrl")
	hud.add_child(heading)
	clock_label = Label.new()
	hud.add_child(clock_label)
	_update_clock()
	guide_controls=VBoxContainer.new()
	guide_controls.add_theme_constant_override("separation",1)
	hud.add_child(guide_controls)
	guide_label=Label.new()
	guide_label.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	guide_label.custom_minimum_size.x=400
	guide_controls.add_child(guide_label)
	guide_clear=Button.new()
	guide_clear.text="Clear destination guide"
	_connect_mall_button(guide_clear, _clear_city_guide)
	guide_controls.add_child(guide_clear)
	guide_controls.hide()
	archive_button = Button.new()
	archive_button.text = "Open Archive"
	_connect_mall_button(archive_button, _open)
	archive_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var row := HBoxContainer.new()
	hud.add_child(row)
	row.add_child(archive_button)
	card_button = Button.new()
	card_button.text = "Traveler card"
	_connect_mall_button(card_button, _open_card)
	row.add_child(card_button)
	directory_button = Button.new()
	directory_button.text = "Mall directory"
	_connect_mall_button(directory_button, _open_directory)
	row.add_child(directory_button)
	overview_button = Button.new()
	overview_button.text = "City overview"
	overview_button.tooltip_text = "Fixed overhead city view. Walking, turning and spatial F pause; Escape returns."
	_connect_mall_button(overview_button, _toggle_overview)
	overview_button.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	var outdoor_row := HBoxContainer.new()
	hud.add_child(outdoor_row)
	outdoor_row.add_child(overview_button)
	atmosphere_button = Button.new()
	atmosphere_button.text = "Local-time light: off"
	atmosphere_button.tooltip_text = "Opt-in local clock lighting outside only. No weather, location lookup or saved setting."
	_connect_mall_button(atmosphere_button, _toggle_city_atmosphere)
	atmosphere_button.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	outdoor_row.add_child(atmosphere_button)
	warm_palette_button = Button.new()
	warm_palette_button.text = "City palette: Classic"
	warm_palette_button.tooltip_text = "Optional Vintage Hotel ambient colors outdoors. Keeps clock energy, movement and controls unchanged; session only."
	_connect_mall_button(warm_palette_button, _toggle_city_palette)
	warm_palette_button.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	outdoor_row.add_child(warm_palette_button)
	mist_button=Button.new()
	mist_button.text="Mist: off"
	mist_button.accessibility_name="Outdoor cosmetic depth mist off"
	mist_button.tooltip_text="Optional static distant outdoor haze, no weather lookup. Near view stays clear."
	_connect_mall_button(mist_button,_toggle_city_mist)
	outdoor_row.add_child(mist_button)
	fov_controls = HBoxContainer.new()
	hud.add_child(fov_controls)
	fov_label = Label.new()
	fov_controls.add_child(fov_label)
	fov_narrow = Button.new()
	fov_narrow.text = "Narrow"
	fov_narrow.accessibility_name = "Narrow first-person field of view by five degrees"
	fov_narrow.tooltip_text = "Session-only first-person field of view, minimum 60 degrees."
	_connect_mall_button(fov_narrow, func() -> void: _set_first_person_fov(first_person_camera.fov - FOV_STEP))
	fov_controls.add_child(fov_narrow)
	fov_widen = Button.new()
	fov_widen.text = "Widen"
	fov_widen.accessibility_name = "Widen first-person field of view by five degrees"
	fov_widen.tooltip_text = "Session-only first-person field of view, maximum 90 degrees."
	_connect_mall_button(fov_widen, func() -> void: _set_first_person_fov(first_person_camera.fov + FOV_STEP))
	fov_controls.add_child(fov_widen)
	fov_reset = Button.new()
	fov_reset.text = "Reset FOV"
	fov_reset.accessibility_name = "Restore the original first-person field of view"
	_connect_mall_button(fov_reset, func() -> void: _set_first_person_fov(default_first_person_fov))
	fov_controls.add_child(fov_reset)
	fov_narrow.focus_next = fov_narrow.get_path_to(fov_widen)
	fov_widen.focus_previous = fov_widen.get_path_to(fov_narrow)
	fov_widen.focus_next = fov_widen.get_path_to(fov_reset)
	fov_reset.focus_previous = fov_reset.get_path_to(fov_widen)
	_update_fov_label()
	fov_controls.hide()
	quality_controls = HBoxContainer.new()
	hud.add_child(quality_controls)
	quality_label = Label.new()
	quality_controls.add_child(quality_label)
	quality_off = Button.new()
	quality_off.text = "Off"
	quality_off.accessibility_name = "Disable 3D multisample antialiasing"
	quality_off.tooltip_text = "Lowest sampling cost. Changes only this viewport for the session."
	_connect_mall_button(quality_off, func() -> void: _set_city_msaa(Viewport.MSAA_DISABLED))
	quality_controls.add_child(quality_off)
	quality_2x = Button.new()
	quality_2x.text = "2x"
	quality_2x.accessibility_name = "Select 2x 3D multisample antialiasing"
	quality_2x.tooltip_text = "Optional geometry edge smoothing. May cost rendering performance."
	_connect_mall_button(quality_2x, func() -> void: _set_city_msaa(Viewport.MSAA_2X))
	quality_controls.add_child(quality_2x)
	quality_4x = Button.new()
	quality_4x.text = "4x"
	quality_4x.accessibility_name = "Select 4x 3D multisample antialiasing"
	quality_4x.tooltip_text = "Optional higher edge sampling; use Off if rendering becomes slow."
	_connect_mall_button(quality_4x, func() -> void: _set_city_msaa(Viewport.MSAA_4X))
	quality_controls.add_child(quality_4x)
	quality_reset = Button.new()
	quality_reset.text = "Reset AA"
	quality_reset.accessibility_name = "Restore the initial viewport antialiasing setting"
	_connect_mall_button(quality_reset, _reset_city_msaa)
	quality_controls.add_child(quality_reset)
	turn_cycle=Button.new()
	turn_cycle.tooltip_text="Session-only Q/E turn speed: Normal, Slow or Precision. Does not change walk speed."
	_connect_mall_button(turn_cycle,func() -> void: _set_turn_mode((_turn_mode+1)%TURN_RATES.size()))
	quality_controls.add_child(turn_cycle)
	turn_reset=Button.new()
	turn_reset.text="Reset turn"
	turn_reset.accessibility_name="Restore original Q/E keyboard turning speed"
	turn_reset.tooltip_text="Restore 1.8 radians/second, the original keyboard turning speed."
	_connect_mall_button(turn_reset,func() -> void: _set_turn_mode(0))
	quality_controls.add_child(turn_reset)
	_update_turn_label()
	var quality_stops: Array[Control] = [fov_reset, quality_off, quality_2x, quality_4x, quality_reset,turn_cycle,turn_reset]
	for i in range(quality_stops.size() - 1):
		quality_stops[i].focus_next = quality_stops[i].get_path_to(quality_stops[i + 1])
		quality_stops[i + 1].focus_previous = quality_stops[i + 1].get_path_to(quality_stops[i])
	_update_quality_label()
	quality_controls.hide()
	central_surface_controls=HBoxContainer.new()
	hud.add_child(central_surface_controls)
	central_surface_toggle=Button.new()
	central_surface_toggle.tooltip_text="Optional original asphalt, concrete paving and building materials with two real shadow-casting street lights. Session only. Lightweight restores original visuals."
	_connect_mall_button(central_surface_toggle,_toggle_context_surfaces)
	central_surface_controls.add_child(central_surface_toggle)
	_update_central_surface_label()
	central_surface_controls.hide()
	atrium_light_controls=HBoxContainer.new()
	hud.add_child(atrium_light_controls)
	atrium_light_cycle=Button.new()
	atrium_light_cycle.tooltip_text="Optional warm downlights; Detail shadows enables real-time shadows on both lights. Original is the low-power default."
	_connect_mall_button(atrium_light_cycle,func() -> void: _set_atrium_light_mode((_atrium_light_mode+1)%ATRIUM_LIGHT_LABELS.size()))
	atrium_light_controls.add_child(atrium_light_cycle)
	atrium_light_reset=Button.new()
	atrium_light_reset.text="Reset lights"
	atrium_light_reset.accessibility_name="Restore original Atrium lighting and release optional lights"
	_connect_mall_button(atrium_light_reset,func() -> void: _set_atrium_light_mode(0))
	atrium_light_controls.add_child(atrium_light_reset)
	_update_atrium_light_label()
	atrium_surface_toggle=Button.new()
	atrium_surface_toggle.tooltip_text="Original meter-scale PBR materials and rounded pillar, trim, basin and bench edges. Optional high-detail desktop session. Detail shadows also available; Lightweight restores original visuals."
	_connect_mall_button(atrium_surface_toggle,func() -> void: _set_atrium_surface_detail(not _atrium_surface_detail))
	atrium_light_controls.add_child(atrium_surface_toggle)
	_update_atrium_surface_label()
	atrium_light_controls.hide()
	transit_detail_controls=HBoxContainer.new()
	hud.add_child(transit_detail_controls)
	transit_detail_toggle=Button.new()
	transit_detail_toggle.tooltip_text="Cycle Original, existing enamel and bronze Wall detail, and High detail mapped materials with rounded metal lower-hall light fixtures. No extra lights or collision. High detail unavailable in low-power mode."
	_connect_mall_button(transit_detail_toggle,_cycle_transit_quality)
	transit_detail_controls.add_child(transit_detail_toggle)
	_update_transit_detail_label()
	transit_detail_controls.hide()
	lift_controls = HBoxContainer.new()
	hud.add_child(lift_controls)
	lift_button = Button.new()
	lift_button.text = "Station lift: upper landing"
	lift_button.accessibility_name = "Station lift: upper landing, instant visitor transfer"
	lift_button.tooltip_text = "Explicit instantaneous visitor-only transfer to the other station level. Either landing must be clear."
	_connect_mall_button(lift_button, func() -> void:
		if lift_controls.is_visible_in_tree(): _use_station_lift())
	lift_controls.add_child(lift_button)
	lift_status = Label.new()
	lift_status.text = "Instant local lift"
	lift_controls.add_child(lift_status)
	lift_controls.hide()
	ambience_controls=HBoxContainer.new()
	hud.add_child(ambience_controls)
	ambience_toggle=Button.new()
	ambience_toggle.text="Room hum: off"
	ambience_toggle.accessibility_name="Optional non-musical room ambience on or off"
	ambience_toggle.tooltip_text="Original quiet HVAC and electrical room sound. Off by default; leaving or opening a tool stops it."
	_connect_mall_button(ambience_toggle, _toggle_ambience)
	ambience_controls.add_child(ambience_toggle)
	ambience_volume=HSlider.new()
	ambience_volume.min_value=0
	ambience_volume.max_value=100
	ambience_volume.step=5
	ambience_volume.value=25
	ambience_volume.custom_minimum_size.x=100
	ambience_volume.size_flags_horizontal=Control.SIZE_EXPAND_FILL
	ambience_volume.focus_mode=Control.FOCUS_ALL
	ambience_volume.accessibility_name="Room ambience volume, zero is mute"
	ambience_volume.value_changed.connect(_ambience_volume_changed)
	ambience_controls.add_child(ambience_volume)
	ambience_level=Label.new()
	ambience_level.text="25%"
	ambience_controls.add_child(ambience_level)
	ambience_controls.hide()
	atmosphere_button.hide()
	warm_palette_button.hide()
	mist_button.hide()
	overview_button.hide()
	story_controls=VBoxContainer.new()
	hud.add_child(story_controls)
	var story_row := HBoxContainer.new()
	story_controls.add_child(story_row)
	story_toggle=Button.new()
	story_toggle.text="Fictional supplies: off"
	story_toggle.tooltip_text="Optional local play only. Disable or press Escape to clear all fictional state. All tools and returns remain available."
	_connect_mall_button(story_toggle, _toggle_story)
	story_row.add_child(story_toggle)
	story_calm=Button.new()
	story_calm.text="Calm visuals: off"
	story_calm.tooltip_text="Use steady lighting and hide fictional mannequins. No flashing or animation."
	_connect_mall_button(story_calm, _calm_story)
	story_row.add_child(story_calm)
	var supply_row := HBoxContainer.new()
	story_controls.add_child(supply_row)
	story_collect=Button.new()
	story_collect.text="Collect nearby fictional supply"
	_connect_mall_button(story_collect, _collect_story)
	supply_row.add_child(story_collect)
	story_use=Button.new()
	story_use.text="Use fictional supply"
	_connect_mall_button(story_use, _use_story)
	supply_row.add_child(story_use)
	story_status=Label.new()
	story_status.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	story_status.custom_minimum_size.x=400
	story_controls.add_child(story_status)
	story_controls.hide()
	city_overview.mode_changed.connect(func(enabled: bool) -> void:
		overview_button.text = "First person (Esc)" if enabled else "City overview"
		city_atmosphere.refresh_local_time()
		if enabled:
			_hide_guide_marker()
			fov_controls.hide()
			quality_controls.hide()
			_suspend_central_surfaces()
			mist_button.hide()
			_clear_mist_focus()
			city_atmosphere.set_mist_context(false))
	var background := PanelContainer.new()
	hud.add_child(background)
	panel = VBoxContainer.new()
	background.add_child(panel)
	# This mint strip is the notebook's visible boundary, not a scene decoration.
	var notebook_border := ColorRect.new()
	notebook_border.color = Color("#31f5bd")
	notebook_border.custom_minimum_size.y = 4
	notebook_border.mouse_filter = Control.MOUSE_FILTER_IGNORE
	panel.add_child(notebook_border)
	status = Label.new()
	status.text = "Local notebook · isolated 3D profile"
	panel.add_child(status)
	note = TextEdit.new()
	note.tab_input_mode = false
	note.custom_minimum_size = Vector2(400,140)
	panel.add_child(note)
	note.text_changed.connect(_show_save_state)
	var save := Button.new()
	save.text = "Save note locally"
	save.tooltip_text = "Save note locally (%s+S)" % ("Cmd" if OS.get_name() == "macOS" else "Ctrl")
	_connect_mall_button(save, _save)
	panel.add_child(save)
	var close := Button.new()
	close.text = "Close notebook"
	_connect_mall_button(close, _close)
	panel.add_child(close)
	notebook_recovery_button=Button.new()
	notebook_recovery_button.text="Notebook recovery snapshot"
	_connect_mall_button(notebook_recovery_button, _recovery_from_notebook)
	panel.add_child(notebook_recovery_button)
	# Keep keyboard traversal in the notebook while it is open.
	note.focus_next = note.get_path_to(save)
	save.focus_previous = save.get_path_to(note)
	save.focus_next = save.get_path_to(close)
	close.focus_previous = close.get_path_to(save)
	close.focus_next = close.get_path_to(notebook_recovery_button)
	notebook_recovery_button.focus_previous=notebook_recovery_button.get_path_to(close)
	notebook_recovery_button.focus_next=notebook_recovery_button.get_path_to(note)
	note.focus_previous = note.get_path_to(notebook_recovery_button)
	panel.hide()
	background.hide()
	_build_card(hud)
	_build_directory(hud)
	_build_snapshot(hud)
	_build_roster(hud)
	_build_update(hud)
	_build_city_layout(hud)
	_build_city_map(hud)
	dream_radio=DreamRadio.new()
	add_child(dream_radio)
	_refresh_enterprise_radio_status()
	radio_panel=DreamRadioPanel.new()
	radio_panel.bind(dream_radio)
	overlay.add_child(radio_panel)
	radio_panel.close_requested.connect(func(): _close_session_review(radio_panel))
	graphics_profile_panel=GraphicsProfilePanel.new()
	graphics_profile_panel.bind(_graphics_profile_read,_set_graphics_profile,_remember_graphics_profile)
	overlay.add_child(graphics_profile_panel)
	graphics_profile_panel.close_requested.connect(func(): _close_session_review(graphics_profile_panel))
	device_resources_panel=DeviceResourcesPanel.new()
	overlay.add_child(device_resources_panel)
	device_resources_panel.close_requested.connect(_back_device_resources)
	local_ai_review_panel=LocalAIReviewPanel.new()
	overlay.add_child(local_ai_review_panel)
	local_ai_review_panel.close_requested.connect(func(): _close_session_review(local_ai_review_panel))
	local_ai_review_panel.inventory_requested.connect(_open_local_ai_catalog)
	local_ai_inventory=LocalAIInventory.new()
	add_child(local_ai_inventory)
	local_ai_catalog_panel=LocalAICatalogPanel.new()
	overlay.add_child(local_ai_catalog_panel)
	local_ai_catalog_panel.close_requested.connect(func(): _close_session_review(local_ai_catalog_panel))
	time_tracker_history = TimeTrackerHistoryPanel.new()
	overlay.add_child(time_tracker_history)
	time_tracker_history.close_requested.connect(func(): _close_session_review(time_tracker_history))
	calculator_panel = CalculatorPanel.new()
	overlay.add_child(calculator_panel)
	calculator_panel.close_requested.connect(func(): _close_session_review(calculator_panel))
	research_panel = ResearchPanel.new()
	research_panel.allow_claims = true
	research_panel.allow_screening = true
	overlay.add_child(research_panel)
	research_panel.close_requested.connect(_close_research)
	operations_panel = OperationsPanel.new()
	overlay.add_child(operations_panel)
	operations_panel.close_requested.connect(_close_operations)
	operations_panel.time_tracker_requested.connect(_history_from_operations)
	retail_panel = RetailPanel.new()
	retail_panel.bind(city,walker)
	overlay.add_child(retail_panel)
	retail_panel.close_requested.connect(_close_retail)
	retail_panel.expedition_requested.connect(_expedition_from_catalogue)
	retail_panel.recovery_requested.connect(_recovery_from_retail)
	recovery_panel=NotebookRecovery.new()
	recovery_panel.bind(func(): return not _has_draft(),_note_restored)
	overlay.add_child(recovery_panel)
	recovery_panel.close_requested.connect(func(): _close_session_review(recovery_panel))
	curtain_panel = CurtainPanel.new()
	overlay.add_child(curtain_panel)
	curtain_panel.close_requested.connect(_close_curtain)
	curtain_panel.dream_requested.connect(_dream_enter)
	curtain_panel.dream_return_requested.connect(_dream_exit)
	transit_panel = TransitPanel.new()
	transit_panel.bind(_transit_check,_transit_arrive)
	overlay.add_child(transit_panel)
	transit_panel.close_requested.connect(_close_transit)
	broadcast_panel = BroadcastPanel.new()
	overlay.add_child(broadcast_panel)
	broadcast_panel.close_requested.connect(_close_broadcast)
	archive_button.grab_focus()

func _build_card(hud: VBoxContainer) -> void:
	var background := PanelContainer.new()
	hud.add_child(background)
	card_panel = VBoxContainer.new()
	background.add_child(card_panel)
	card_status = Label.new()
	card_status.custom_minimum_size.x = 400
	card_status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	card_panel.add_child(card_status)
	card_list = ItemList.new()
	card_list.custom_minimum_size.y = 120
	card_list.item_selected.connect(_show_offer)
	card_panel.add_child(card_list)
	sign_in = _card_action("Sign in",_sign_in)
	choose = _card_action("Choose a crew file…",_choose_file)
	sign_out = _card_action("Sign out",_sign_out)
	card_close = _card_action("Close traveler card",_close_card)
	background.hide()
	card_panel.hide()

func _card_action(text: String, action: Callable) -> Button:
	var button := Button.new()
	button.text = text
	_connect_mall_button(button, action)
	card_panel.add_child(button)
	return button

func _open_card() -> void:
	if freight != null: return
	_suspend_city_overview()
	if city_map_panel.visible: _close_city_map(false)
	if city_panel.visible: _close_city_layout(false)
	if roster_panel.visible: _close_roster()
	if card_panel.visible: return
	if update_panel.visible: _close_update(false)
	if snapshot_panel.visible: _close_snapshot()
	if directory_panel.visible: _close_directory()
	if panel.visible: _close()
	card_panel.get_parent().show()
	card_panel.show()
	_show_card()
	(card_close if signed_in.has("error") else choose).grab_focus()

func _close_card() -> void:
	card_panel.hide()
	card_panel.get_parent().hide()
	card_button.grab_focus()

# Who is signed in, with nothing on offer. A card that cannot be read is left as it is, and
# signing in or out stays off, as saving does for a note that cannot be read.
func _show_card(said: String = "") -> void:
	offered = []
	card_list.clear()
	var unread := signed_in.has("error")
	if unread: said = "Cannot read the traveler card kept here. Signing in and out is off."
	elif signed_in.is_empty(): said += "Nobody is signed in. Choose a crew file written by the Electron or the 2D edition."
	else: said += "%s is signed in.\nID %s" % [signed_in.name,signed_in.id]
	card_status.text = said
	choose.visible = not unread
	sign_out.visible = not unread and not signed_in.is_empty()
	_offer(false)

func _choose_file() -> void:
	var chooser := FileDialog.new()
	chooser.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	chooser.access = FileDialog.ACCESS_FILESYSTEM
	chooser.filters = PackedStringArray(["*.json ; Crew file"])
	chooser.use_native_dialog = true
	add_child(chooser)
	chooser.file_selected.connect(func(path: String) -> void:
		chooser.queue_free()
		_read_file(path))
	chooser.canceled.connect(chooser.queue_free)
	chooser.popup_centered_ratio(.8)

func _read_file(path: String) -> void:
	if not card_panel.visible: return
	var card := Traveler.read_file(path)
	if card.has("error"):
		_show_card(card.error + "\n")
		choose.grab_focus()
		return
	offered = card.entries
	card_list.clear()
	for entry: Dictionary in offered:
		card_list.add_item(entry.name + ("" if entry.profession.is_empty() else " (%s)" % entry.profession))
	card_list.select(0)
	_show_offer(0)
	card_list.grab_focus()

# What signing in the chosen one would do. Nothing is saved until Sign in is pressed.
func _show_offer(index: int) -> void:
	var entry: Dictionary = offered[index]
	var held: bool = signed_in.get("id") == entry.id
	var said := "Sign in %s?" % entry.name
	if held and signed_in.name == entry.name: said = "%s is signed in already." % entry.name
	elif held: said = "Signed in here as %s. Signing in changes the name to %s." % [signed_in.name,entry.name]
	elif not signed_in.is_empty(): said += " This takes the place of %s." % signed_in.name
	card_status.text = "%s\nID %s" % [said,entry.id]
	_offer(true,held and signed_in.name == entry.name)

func _offer(shown: bool, already: bool = false) -> void:
	card_list.visible = shown
	sign_in.visible = shown and not already
	# Keep keyboard traversal in the card while it is open.
	var stops: Array[Control] = []
	for control: Control in [card_list,sign_in,choose,sign_out,card_close]:
		if control.visible: stops.append(control)
	for at in stops.size():
		var next := stops[(at + 1) % stops.size()]
		stops[at].focus_next = stops[at].get_path_to(next)
		next.focus_previous = next.get_path_to(stops[at])

func _sign_in() -> void:
	if freight != null: return
	var chosen := card_list.get_selected_items()
	if chosen.size() != 1: return
	var entry: Dictionary = offered[chosen[0]]
	if not Traveler.keep(entry.id,entry.name):
		card_status.text = "Could not save the traveler card. Nothing changed."
		return
	signed_in = {"id":entry.id,"name":entry.name}
	_show_visitor()
	_show_card("Saved: the ID and the name, nothing else.\n")
	card_close.grab_focus()

func _sign_out() -> void:
	if freight != null: return
	if not Traveler.forget():
		card_status.text = "Could not remove the traveler card. Nothing changed."
		return
	signed_in = {}
	_show_visitor()
	_show_card("Signed out. No other edition was changed.\n")
	choose.grab_focus()

func _show_visitor() -> void:
	visitor.text = "Visitor: " + signed_in.name if signed_in.has("name") else ""

func _open() -> void:
	if freight != null: return
	_suspend_city_overview()
	if city_map_panel.visible: _close_city_map(false)
	if city_panel.visible: _close_city_layout(false)
	if roster_panel.visible: _close_roster()
	if panel.visible: return
	if update_panel.visible: _close_update(false)
	if snapshot_panel.visible: _close_snapshot()
	if directory_panel.visible: _close_directory()
	if card_panel.visible: _close_card()
	if not _has_draft():
		_read_note()
	_show_save_state()
	panel.get_parent().show()
	panel.show()
	note.grab_focus()
	_rehearsal_state("open", panel.is_visible_in_tree(), note.has_focus())

func _read_note() -> void:
	note.editable = true
	saved_text = ""
	note.text = ""
	if FileAccess.file_exists(NOTE):
		var file := FileAccess.open(NOTE, FileAccess.READ)
		if file == null or file.get_length() > MAX_BYTES:
			note.editable = false
		else:
			saved_text = file.get_as_text()
			note.text = saved_text

func _has_draft() -> bool:
	return note.editable and note.text != saved_text

func _show_save_state() -> void:
	if not note.editable:
		status.text = "Cannot read the note. Saving disabled."
	elif _has_draft():
		status.text = "Unsaved draft. Kept until you quit."
	else:
		status.text = "No unsaved changes."

func _close() -> void:
	panel.hide()
	panel.get_parent().hide()
	archive_button.grab_focus()
	_rehearsal_state("closed", not panel.is_visible_in_tree(), archive_button.has_focus())

func _rehearsal_state(state: String, visibility_ok: bool, focus_ok: bool) -> void:
	if not archive_rehearsal: return
	var file := FileAccess.open("user://archive-rehearsal.state", FileAccess.WRITE)
	if file == null: return
	file.store_string("%s %s %s\n" % [state, visibility_ok, focus_ok])
	file.close()

func _save() -> void:
	if freight != null: return
	if not note.editable: return
	if note.text.to_utf8_buffer().size() > MAX_BYTES:
		status.text = "Note exceeds 8 KiB. Nothing saved."
		return
	var pending := NOTE + ".tmp"
	var file := FileAccess.open(pending, FileAccess.WRITE)
	if file == null:
		status.text = "Could not open local preview storage."
		return
	file.store_string(note.text)
	file.flush()
	var ok := file.get_error() == OK
	file.close()
	if ok:
		ok = DirAccess.rename_absolute(pending, NOTE) == OK
	if not ok:
		DirAccess.remove_absolute(pending)
	if ok:
		saved_text = note.text
	status.text = "Saved locally." if ok else "Save failed. Draft not saved."

func _process(delta: float) -> void:
	_refresh_enterprise_radio_status()
	_update_memory_shelves()
	_update_work_console()
	_update_technology_racks()
	_update_agent_cubicles()
	if freight != null:
		_update_city_guide(delta)
		return
	if _quality_owned and _quality_viewport.msaa_3d != _quality_last: _quality_owned = false
	_restore_guide_focus()
	_update_overview_button()
	_update_station_lift()
	_update_story()
	_update_ambience()
	_update_atrium_lighting()
	_update_transit_detail()
	_update_central_surfaces()
	_update_freight_entry()
	_update_city_guide(delta)
	_expire_crew_observation()
	clock_elapsed += delta
	if clock_elapsed >= 1.0:
		clock_elapsed = 0.0
		_update_clock()

func _update_clock() -> void:
	# Always read the OS wall clock; do not advance a fictional timer from frame count.
	clock_label.text = "Local time  " + Time.get_datetime_string_from_system(false, true)

func _physics_process(delta: float) -> void:
	if freight != null: return
	if city_overview.active() or _session_review_open(): return
	if panel.visible or card_panel.visible or directory_panel.visible or snapshot_panel.visible or roster_panel.visible or update_panel.visible or city_panel.visible or city_map_panel.visible: return
	var turn := float(Input.is_physical_key_pressed(KEY_Q)) - float(Input.is_physical_key_pressed(KEY_E))
	# Only the scene's first-person camera uses the selected rate. A
	# separate host camera cannot cause the hidden visitor to turn.
	if get_viewport().get_camera_3d()==first_person_camera:
		walker.rotate_y(turn*delta*TURN_RATES[_turn_mode])
	var axis := Vector3(float(Input.is_physical_key_pressed(KEY_D))-float(Input.is_physical_key_pressed(KEY_A)),0,float(Input.is_physical_key_pressed(KEY_S))-float(Input.is_physical_key_pressed(KEY_W)))
	_move(axis)

func _move(axis: Vector3) -> void:
	if freight != null: return
	if city_overview.active() or _session_review_open(): return
	walker.velocity = walker.basis * axis.normalized() * 3.0
	walker.move_and_slide()
	_update_room()

func _input(event: InputEvent) -> void:
	if freight != null: return
	if _session_review_open():
		if event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_ESCAPE:
			get_viewport().set_input_as_handled()
			if session_panel==retail_panel and retail_panel.share_is_open(): retail_panel.close_share()
			elif session_panel==retail_panel and retail_panel.document_is_open(): retail_panel.close_document()
			else: _close_session_review(session_panel)
		return
	if city_overview.active() and event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_ESCAPE:
		get_viewport().set_input_as_handled()
		city_overview.set_overview(false)
		overview_button.grab_focus()
		return
	if city_map_panel.visible and event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_ESCAPE:
		get_viewport().set_input_as_handled()
		if city_search.visible: _close_city_search()
		else: _close_city_map()
		return
	if city_panel.visible and event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_ESCAPE:
		get_viewport().set_input_as_handled()
		_close_city_layout()
		return
	if census_panel.visible and event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_ESCAPE and census_chooser == null:
		get_viewport().set_input_as_handled()
		_back_census()
		return
	if roster_panel.visible and event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_ESCAPE and roster_chooser == null:
		get_viewport().set_input_as_handled()
		_close_roster()
		return
	if update_panel != null and update_panel.visible and event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_ESCAPE:
		get_viewport().set_input_as_handled()
		_close_update()
		return
	if snapshot_panel.visible and event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_ESCAPE:
		get_viewport().set_input_as_handled()
		_close_snapshot()
		return
	if directory_panel.visible and event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_ESCAPE:
		get_viewport().set_input_as_handled()
		_close_directory()
		_update_story()
		return
	if card_panel.visible and event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_ESCAPE:
		get_viewport().set_input_as_handled()
		_close_card()
		return
	if dream.running and not panel.visible and event is InputEventKey and event.pressed and not event.echo and event.keycode==KEY_ESCAPE:
		get_viewport().set_input_as_handled()
		_dream_exit()
		return
	if expedition.running and expedition.story.enabled and not panel.visible and event is InputEventKey and event.pressed and not event.echo and event.keycode==KEY_ESCAPE:
		get_viewport().set_input_as_handled()
		expedition.story_disable()
		_update_story()
		story_toggle.grab_focus()
		return
	if not panel.visible or not event is InputEventKey or not event.pressed or event.echo:
		return
	if event.keycode == KEY_ESCAPE:
		get_viewport().set_input_as_handled()
		_close()
	elif note.editable and event.keycode == KEY_S and not event.shift_pressed and not event.alt_pressed:
		var mac := OS.get_name() == "macOS"
		if (mac and event.meta_pressed and not event.ctrl_pressed) or (not mac and event.ctrl_pressed and not event.meta_pressed):
			get_viewport().set_input_as_handled()
			_save()

func _unhandled_key_input(event: InputEvent) -> void:
	if freight != null: return
	if event is InputEventKey and event.pressed and not event.echo and event.physical_keycode == KEY_V:
		if not (event.alt_pressed or event.ctrl_pressed or event.meta_pressed or event.shift_pressed) and _physical_recovery_available():
			get_viewport().set_input_as_handled()
			_open_physical_recovery()
		return
	if event is InputEventKey and event.pressed and not event.echo and event.physical_keycode == KEY_H:
		if not (event.alt_pressed or event.ctrl_pressed or event.meta_pressed or event.shift_pressed) and _physical_history_available():
			get_viewport().set_input_as_handled()
			_open_physical_history()
		return
	if event is InputEventKey and event.pressed and not event.echo and event.physical_keycode == KEY_R:
		if not (event.alt_pressed or event.ctrl_pressed or event.meta_pressed or event.shift_pressed) and _physical_device_available():
			get_viewport().set_input_as_handled()
			_open_physical_device()
		return
	if event is InputEventKey and event.pressed and not event.echo and event.physical_keycode == KEY_C:
		if not (event.alt_pressed or event.ctrl_pressed or event.meta_pressed or event.shift_pressed) and _physical_calculator_available():
			get_viewport().set_input_as_handled()
			_open_session_review(calculator_panel,calculator_entry)
		return
	if event is InputEventKey and event.pressed and not event.echo and event.physical_keycode == KEY_F and not city_overview.active() and not _session_review_open() and not panel.visible and not card_panel.visible and not directory_panel.visible and not snapshot_panel.visible and not roster_panel.visible and not update_panel.visible and not city_panel.visible and not city_map_panel.visible:
		if dream.running:
			_open_directory()
			curtain_entry.grab_focus()
		elif expedition.running:
			_open_directory()
			expedition_entry.grab_focus()
		elif walker.position.distance_to(desk) < 2.0:
			_open()
		elif walker.position.distance_to(Atrium.DIRECTORY) < 2.1:
			_open_directory()
		elif walker.position.distance_to(Atrium.OBSERVATION) < 2.1:
			_open_snapshot()
		elif not (event.alt_pressed or event.ctrl_pressed or event.meta_pressed or event.shift_pressed) and _physical_radio_available():
			_open_physical_radio()
		elif walker.position.distance_to(Quarters.DESK) < 2.1:
			_open_roster()
		elif city.near_station_lift(walker.position):
			# Modified F belongs to keyboard shortcuts, not instant travel.
			if not (event.alt_pressed or event.ctrl_pressed or event.meta_pressed or event.shift_pressed): _use_station_lift()
		elif active_room in ["city","courtyard"] and city.near_transfer_stop(walker.position):
			_open_city_map()
		elif active_room in ["city","memory","technology","agent","research","enterprise","retail","curtain","transit","broadcast"]:
			match city.interact_at(walker.position):
				"archive", "notebook": _open()
				"core", "core-observer": _open_snapshot()
				"crew", "crew-workplace": _open_roster()
				"update": _open_update()
				"evidence-review": _open_research()
				"operations-report": _open_operations()
				"asset-catalogue": _open_retail()
				"reflection-journal": _open_curtain()
				"visitor-transfer": _open_transit()
				"broadcast-status": _open_broadcast()


## The physical doorway and accessible shortcuts use one visitor and one set of tools.
func _update_room() -> void:
	if dream.running and not dream.contains(walker.position): dream.clear()
	if expedition.running and not expedition.track(walker.position):
		expedition.clear()
		expedition_last=-1
	var next := "dream" if dream.running else ("expedition" if expedition.running else ("broadcast" if not city.registry.is_empty() and City.in_broadcast_annex(walker.position) else ("transit" if not city.registry.is_empty() and City.in_transit_annex(walker.position) else ("curtain" if not city.registry.is_empty() and City.in_curtain_annex(walker.position) else ("retail" if not city.registry.is_empty() and City.in_retail_annex(walker.position) else ("enterprise" if not city.registry.is_empty() and City.in_enterprise_annex(walker.position) else ("research" if not city.registry.is_empty() and City.in_research_annex(walker.position) else ("agent" if not city.registry.is_empty() and City.in_agent_annex(walker.position) else ("technology" if not city.registry.is_empty() and City.in_technology(walker.position) else ("memory" if not city.registry.is_empty() and City.in_memory(walker.position) else ("courtyard" if walker.position.z > City.COURTYARD_THRESHOLD else ("city" if walker.position.z > City.THRESHOLD else ("quarters" if walker.position.z > Quarters.THRESHOLD else ("atrium" if walker.position.z > Atrium.THRESHOLD else "archive"))))))))))))))
	if not dream.running and not expedition.running and city.kiosks.has(City.TRANSIT_SERVICE) and City.in_transit_landing(walker.position): next = "transit_upper"
	if next == active_room and (next != "expedition" or expedition.current == expedition_last): return
	active_room = next
	city.apply_memory_shelves(false)
	city.apply_work_console("")
	city.apply_technology_racks(false)
	city.apply_agent_cubicles(false)
	if next!="atrium": _suspend_atrium_lighting()
	if next!="transit": _suspend_transit_detail()
	_suspend_central_surfaces()
	_update_ambience()
	expedition_last = expedition.current if next=="expedition" else -1
	city_atmosphere.refresh_local_time()
	var first := _room_name().to_upper() + "  /  3D PREVIEW"
	location_label.text = first + "\nWASD move · Q/E turn · F interact · Tab/Enter · Esc close"
	location_label.text += "\nNotebook: %s+S to save locally" % ("Cmd" if OS.get_name() == "macOS" else "Ctrl")
	if next=="memory": location_label.text = first + "\nWASD · Q/E · F notebook · Tab/Enter · Esc close\nFace local recovery cabinet and press V"
	if next=="agent": location_label.text = first + "\nWASD · Q/E · F crew · Tab/Enter · Esc close\nFace Work History wall station and press H"
	if next=="technology": location_label.text = first + "\nWASD · Q/E · F CORE · Tab/Enter · Esc close\nFace local resource wall terminal and press R"
	if next=="dream": location_label.text = "CURTAIN · FICTIONAL DREAM CORRIDOR\nSeed %d · two bounded waiting rooms\nWASD · Q/E · F directory · Esc return" % dream.spec.seed
	if next=="expedition": location_label.text = "RETAIL · GENERATED AISLES / 3D PREVIEW\nAisle %02d/%02d · seed %d · %d resident\nWASD · Q/E · F directory / return" % [expedition.current+1,expedition.sector_count,expedition.seed,expedition.chunks.size()]

func _build_directory(hud: VBoxContainer) -> void:
	var background := PanelContainer.new()
	hud.add_child(background)
	directory_panel = VBoxContainer.new()
	directory_panel.add_theme_constant_override("separation",1)
	background.add_child(directory_panel)
	directory_room = Label.new()
	directory_panel.add_child(directory_room)
	var notice := Label.new()
	notice.text = "Walk or use shortcuts; CORE and crew are read-only."
	notice.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	notice.custom_minimum_size.x = 400
	directory_panel.add_child(notice)
	var stops: Array[Control] = []
	var city_route_row := HBoxContainer.new()
	var notebook_route_row := HBoxContainer.new()
	var annex_route_row := HBoxContainer.new()
	var research_route_row := HBoxContainer.new()
	var core_crew_row := HBoxContainer.new()
	var operations_route_row := HBoxContainer.new()
	var crew_update_row := HBoxContainer.new()
	var retail_route_row := HBoxContainer.new()
	var close_city_row := HBoxContainer.new()
	var curtain_route_row := HBoxContainer.new()
	var mall_route_row := HBoxContainer.new()
	var layout_station_row := HBoxContainer.new()
	for entry: Array in [
		["Visit Central Atrium", _visit.bind("atrium")],
		["Return to Archive 01", _visit.bind("archive")],
		["Open notebook here", _open],
		["Open traveler card here", _open_card],
		["Inspect CORE report", _open_snapshot],
		["Visit Crew Quarters", _visit.bind("quarters")],
		["Inspect Crew roster", _open_roster],
		["System Update Center", _open_update],

		["Close directory", _close_directory],
		["Visit City Central", _visit.bind("city")],
		["City district directory and layout", _open_city_layout],
		["City navigation map", _open_city_map],
		["Visit Memory notebook annex", _visit_memory],
		["Visit Technology CORE annex", _visit_technology],
		["Visit Agent crew annex", _visit_agent],
		["Visit Research annex", _visit_research],
		["Review pasted source here", _open_research],
		["Visit Enterprise annex", _visit_enterprise],
		["Review ops / workforce", _open_operations],
		["Visit retail sample aisle", _visit_retail],
		["Open bundled asset catalogue", _open_retail],
		["Visit Curtain Archive", _visit_curtain],
		["Open reflection journal", _open_curtain],
		["Visit Transit station", _visit_transit],
		["Transit desk here", _open_transit],
		["Visit Broadcast studio", _visit_broadcast],
		["Local OBS status here", _open_broadcast],
		["Explore retail aisles", _expedition_action],
		["Calculator here", _open_calculator],
		["Time Tracker history here", _open_time_tracker_history],
		["Dream Radio here", _open_radio],
		["Roofline Express · flight simulation", _launch_freight],
		["Local AI fit review", _open_local_ai_review],
		["Graphics", _open_graphics_profile],
	]:
		var action := Button.new()
		action.text = entry[0]
		_connect_mall_button(action, entry[1])
		if action.text in ["Visit Central Atrium","Return to Archive 01","Local OBS status here"]:
			if mall_route_row.get_parent() == null: directory_panel.add_child(mall_route_row)
			action.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			mall_route_row.add_child(action)
		elif action.text in ["Open notebook here","Open traveler card here","Explore retail aisles"]:
			if notebook_route_row.get_parent() == null: directory_panel.add_child(notebook_route_row)
			action.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			notebook_route_row.add_child(action)
		elif action.text in ["City navigation map","Visit Memory notebook annex","Dream Radio here"]:
			if city_route_row.get_parent() == null: directory_panel.add_child(city_route_row)
			action.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			city_route_row.add_child(action)
		elif action.text in ["Visit Technology CORE annex","Visit Agent crew annex","Local AI fit review"]:
			if annex_route_row.get_parent() == null: directory_panel.add_child(annex_route_row)
			action.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			annex_route_row.add_child(action)
		elif action.text in ["Visit Research annex","Review pasted source here"]:
			if research_route_row.get_parent() == null: directory_panel.add_child(research_route_row)
			action.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			research_route_row.add_child(action)
		elif action.text in ["Inspect CORE report","Visit Crew Quarters","Calculator here"]:
			if core_crew_row.get_parent() == null: directory_panel.add_child(core_crew_row)
			action.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			core_crew_row.add_child(action)
		elif action.text in ["Visit Enterprise annex","Review ops / workforce","Roofline Express · flight simulation"]:
			if operations_route_row.get_parent() == null: directory_panel.add_child(operations_route_row)
			action.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			operations_route_row.add_child(action)
		elif action.text in ["Inspect Crew roster","System Update Center","Time Tracker history here"]:
			if crew_update_row.get_parent() == null: directory_panel.add_child(crew_update_row)
			action.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			crew_update_row.add_child(action)
		elif action.text in ["Visit retail sample aisle","Open bundled asset catalogue"]:
			if retail_route_row.get_parent() == null: directory_panel.add_child(retail_route_row)
			action.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			retail_route_row.add_child(action)
		elif action.text in ["City district directory and layout","Visit Transit station","Graphics"]:
			if layout_station_row.get_parent() == null: directory_panel.add_child(layout_station_row)
			action.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			layout_station_row.add_child(action)
		elif action.text in ["Visit Curtain Archive","Open reflection journal","Transit desk here"]:
			if curtain_route_row.get_parent() == null: directory_panel.add_child(curtain_route_row)
			action.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			curtain_route_row.add_child(action)
		elif action.text in ["Close directory","Visit City Central","Visit Broadcast studio"]:
			if close_city_row.get_parent() == null: directory_panel.add_child(close_city_row)
			action.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			close_city_row.add_child(action)
		else:
			directory_panel.add_child(action)
		if action.text == "Dream Radio here":
			radio_entry = action
			action.accessibility_name = "Dream Radio, optional offline music"
			action.tooltip_text = "Open here or face the radio on the Atrium west bench and press F. Playback never starts from a visit."
		if action.text == "Time Tracker history here":
			time_tracker_entry = action
			action.accessibility_name = "Review historical Time Tracker counts here"
		if action.text == "Calculator here":
			calculator_entry = action
			action.accessibility_name = "Calculator · local arithmetic here"
			action.tooltip_text = "Open here or face the Atrium directory console and press C. F still opens the directory."
		if action.text=="Graphics":
			graphics_profile_entry=action
			action.accessibility_name="3D graphics session settings"
			action.tooltip_text="Request high-detail surfaces across existing supported rooms or clear high-detail requests."
		if action.text == "System Update Center": update_entry = action
		if action.text == "Local AI fit review":
			local_ai_entry=action
			action.accessibility_name="Local AI · hardware-fit review"
		if action.text == "Roofline Express · flight simulation":
			freight_entry = action
			action.accessibility_name = action.text
			action.tooltip_text = action.text
			action.text = "Roofline Express"
		if action.text == "City district directory and layout": city_entry = action
		if action.text == "City navigation map": city_map_entry = action
		if action.text == "Review pasted source here": research_entry = action
		if action.text == "Review ops / workforce":
			operations_entry = action
			action.accessibility_name = "Review operations or workforce counts here"
			action.tooltip_text = "Review pasted operations or workforce counts from Electron"
		if action.text == "Open bundled asset catalogue": retail_entry = action
		if action.text == "Open reflection journal": curtain_entry = action
		if action.text == "Transit desk here": transit_entry = action
		if action.text == "Local OBS status here": broadcast_entry = action
		if action.text == "Explore retail aisles": expedition_entry = action
		if action.text == "Visit Broadcast studio": broadcast_visit_entry = action
		if action.text in ["Visit Memory notebook annex","Visit Technology CORE annex","Visit Agent crew annex","Visit Research annex","Review pasted source here","Visit Enterprise annex","Review ops / workforce","Visit retail sample aisle","Open bundled asset catalogue","Visit Curtain Archive","Open reflection journal","Visit Transit station","Transit desk here","Visit Broadcast studio","Local OBS status here","Explore retail aisles"]: action.disabled = city.registry.is_empty()
		stops.append(action)
	for i in stops.size():
		var following := stops[(i+1)%stops.size()]
		stops[i].focus_next = stops[i].get_path_to(following)
		following.focus_previous = following.get_path_to(stops[i])
	background.hide()
	directory_panel.hide()

func _open_directory() -> void:
	if freight != null: return
	_suspend_city_overview()
	if city_map_panel.visible: _close_city_map(false)
	if city_panel.visible: _close_city_layout(false)
	if roster_panel.visible: _close_roster()
	if directory_panel.visible:
		_update_freight_entry()
		return
	if update_panel.visible: _close_update(false)
	if snapshot_panel.visible: _close_snapshot()
	if panel.visible: _close()
	if card_panel.visible: _close_card()
	directory_room.text = "You are in: " + _room_name()
	expedition_entry.text = "Return to Retail" if expedition.running else "Explore retail aisles"
	directory_panel.get_parent().show()
	directory_panel.show()
	_update_freight_entry()
	directory_panel.get_child(2).get_child(0).grab_focus()
	_rehearsal_state("directory", directory_panel.is_visible_in_tree(), directory_panel.get_child(2).get_child(0).has_focus())

func _close_directory() -> void:
	if expedition_pending:
		expedition_epoch+=1
		expedition_pending=false
		expedition.clear()
	directory_panel.hide()
	directory_panel.get_parent().hide()
	directory_button.grab_focus()
	_rehearsal_state("directory_closed", not directory_panel.is_visible_in_tree(), directory_button.has_focus())

func _visit(room: String) -> void:
	if freight != null: return
	if room not in ["atrium","archive","quarters","city"]: return
	city_overview.set_overview(false)
	var destination := City.START if room == "city" else (Quarters.START if room == "quarters" else (Atrium.START if room == "atrium" else ARCHIVE_START))
	if (expedition.running or dream.running) and not _city_approach_clear(destination):
		directory_room.text = "Return refused: chosen approach obstructed. Choose another route."
		return
	walker.position = destination
	walker.rotation = Vector3.ZERO
	walker.velocity = Vector3.ZERO
	_update_room()
	_close_directory()
	_rehearsal_state(active_room, not directory_panel.is_visible_in_tree(), directory_button.has_focus())


## A bounded, collision-checked directory shortcut to the same physical
## notebook desk used by the map. No note is read or opened automatically.
func _visit_memory() -> void:
	if not directory_panel.visible or not city.kiosks.has(City.MEMORY_SERVICE): return
	if not _city_approach_clear(City.MEMORY_START):
		directory_room.text = "Memory annex approach obstructed; walk or choose another route."
		return
	_visit_city_approach(City.MEMORY_START)
	_close_directory()

## No observer token or request is created by a move. The physical F opens
## the same existing explicit read-only CORE panel as the Central kiosk.
func _visit_technology() -> void:
	if not directory_panel.visible or not city.kiosks.has(City.TECHNOLOGY_SERVICE): return
	if not _city_approach_clear(City.TECHNOLOGY_START):
		directory_room.text = "Technology annex approach obstructed; walk or choose another route."
		return
	_visit_city_approach(City.TECHNOLOGY_START)
	_close_directory()

## Same collision and menu gate as all other physical annexes.
func _visit_agent() -> void:
	if not directory_panel.visible or not city.kiosks.has(City.AGENT_SERVICE): return
	if not _city_approach_clear(City.AGENT_START):
		directory_room.text = "Agent annex approach obstructed; walk or choose another route."
		return
	_visit_city_approach(City.AGENT_START)
	_close_directory()

func _visit_research() -> void:
	if not directory_panel.visible or not city.kiosks.has(City.RESEARCH_SERVICE): return
	if not _city_approach_clear(City.RESEARCH_START):
		directory_room.text = "Research annex approach obstructed; walk or choose another route."
		return
	_visit_city_approach(City.RESEARCH_START)
	_close_directory()

func _visit_enterprise() -> void:
	if not directory_panel.visible or not city.kiosks.has(City.ENTERPRISE_SERVICE): return
	if not _city_approach_clear(City.ENTERPRISE_START):
		directory_room.text = "Enterprise annex approach obstructed; walk or choose another route."
		return
	_visit_city_approach(City.ENTERPRISE_START)
	_close_directory()

func _expedition_from_catalogue(total: int=Expedition.COUNT) -> void:
	if session_panel != retail_panel or not retail_panel.is_open(): return
	_close_retail()
	if retail_panel.is_open(): return # failed furniture rollback remains visible
	if not directory_panel.visible: _open_directory()
	expedition_entry.grab_focus()
	_expedition_action(total)

func _expedition_action(total: int=Expedition.COUNT) -> void:
	if not directory_panel.visible or not city.kiosks.has(City.RETAIL_SERVICE) or expedition_pending: return
	if expedition.running:
		_visit_retail()
		return
	if not expedition.prepare(city.seed,total): return
	expedition_pending=true
	expedition_epoch+=1
	var ticket := expedition_epoch
	var origin := walker.position
	directory_room.text = "Preparing %d finite aisles (three resident)…"%total
	# Allow collision bodies to enter the real physics space before moving.
	await get_tree().physics_frame
	await get_tree().physics_frame
	if ticket != expedition_epoch or not expedition_pending: return
	expedition_pending=false
	if not directory_panel.visible or walker.position != origin or not city.kiosks.has(City.RETAIL_SERVICE) or not _city_approach_clear(Expedition.START) or not expedition.begin():
		expedition.clear()
		directory_room.text = "Expedition refused: approach unavailable or obstructed."
		return
	_visit_city_approach(Expedition.START)
	_close_directory()
	_update_story()

func _visit_retail() -> void:
	if not directory_panel.visible or not city.kiosks.has(City.RETAIL_SERVICE): return
	if not _city_approach_clear(City.RETAIL_START):
		directory_room.text = "Retail aisle approach obstructed; walk or choose another route."
		return
	_visit_city_approach(City.RETAIL_START)
	_close_directory()

func _visit_curtain() -> void:
	if not directory_panel.visible or not city.kiosks.has(City.CURTAIN_SERVICE): return
	if not _city_approach_clear(City.CURTAIN_START):
		directory_room.text = "Curtain Archive approach obstructed; walk or choose another route."
		return
	_visit_city_approach(City.CURTAIN_START)
	_close_directory()

func _visit_transit() -> void:
	if not directory_panel.visible or not city.kiosks.has(City.TRANSIT_SERVICE): return
	if not _city_approach_clear(City.TRANSIT_START):
		directory_room.text = "Transit station approach obstructed; walk or choose another route."
		return
	_visit_city_approach(City.TRANSIT_START)
	_close_directory()

## Session panels use one modal lifecycle and focus return.
## Evidence/operations/retail do not retrieve external data; reflection opens only its fixed local journal.
func _visit_broadcast() -> void:
	if not directory_panel.visible or not city.kiosks.has(City.BROADCAST_SERVICE): return
	if not _city_approach_clear(City.BROADCAST_START):
		directory_room.text = "Broadcast studio approach obstructed; walk or choose another route."
		return
	_visit_city_approach(City.BROADCAST_START)
	_close_directory()

func _session_review_open() -> bool:
	return session_panel != null and session_panel.is_open()

func _open_graphics_profile() -> void:
	if not directory_panel.is_visible_in_tree() or not graphics_profile_entry.is_visible_in_tree() or freight!=null or city_overview.active() or get_viewport().get_camera_3d()!=first_person_camera or dream_pending or expedition_pending: return
	_open_session_review(graphics_profile_panel,graphics_profile_entry)

func _graphics_profile_scope() -> bool:
	return session_panel==graphics_profile_panel and graphics_profile_panel!=null and graphics_profile_panel.is_open() and not main_hud.visible and not directory_panel.visible and freight==null and not city_overview.active() and not dream_pending and not expedition_pending and get_viewport().get_camera_3d()==first_person_camera and not (atrium._surface_active or city._transit_high_active or city._central_active or city._curtain_high_active)

# Read only already mounted fixed candidate counts, not filesystem,
# provider, GPU benchmark or a second preference store.
func _graphics_profile_candidates() -> Array[bool]:
	var routes:bool=not city.registry.is_empty()
	return [atrium._surface_targets.size()==64 and atrium._bevel_targets.size()==21,
		routes and city.kiosks.has(City.TRANSIT_SERVICE) and city._transit_high_targets.size()==10 and city._transit_fixture_sources.size()==3,
		routes and city._central_targets.size()==20 and city._central_fixtures.size()==2,
		routes and city.kiosks.has(City.CURTAIN_SERVICE) and city._curtain_models.size()==42 and city._curtain_lights.size()==3]

## Only remembered presentation requests are loaded, never active
## resources. Existing room ownership and pin checks still decide on visit.
func _restore_remembered_graphics() -> void:
	if graphics_preferences==null or not graphics_preferences.has_saved() or not City.TransitSurfaces.available(): return
	var saved:=graphics_preferences.requests()
	var candidates:=_graphics_profile_candidates()
	_atrium_surface_detail=saved.atrium and candidates[0]
	_transit_quality_mode=2 if saved.transit and candidates[1] else 0
	_central_surface_detail=saved.central and candidates[2]
	_curtain_surface_detail=saved.curtain and candidates[3]

func _remember_graphics_profile() -> bool:
	if not _graphics_profile_scope() or not City.TransitSurfaces.available() or graphics_preferences==null or not graphics_preferences.writable: return false
	return graphics_preferences.remember({"atrium":_atrium_surface_detail,"transit":_transit_quality_mode==2,"central":_central_surface_detail,"curtain":_curtain_surface_detail})

func _graphics_profile_read() -> Dictionary:
	if not _graphics_profile_scope(): return {"text":"Graphics owner or view changed. Back to directory."}
	var candidates:=_graphics_profile_candidates()
	var requested:Array[bool]=[_atrium_surface_detail,_transit_quality_mode==2,_central_surface_detail,_curtain_surface_detail]
	var active:Array[bool]=[atrium._surface_active,city._transit_high_active,city._central_active,city._curtain_high_active]
	var renderer:=RenderingServer.get_current_rendering_method()
	var driver:=RenderingServer.get_current_rendering_driver_name()
	if renderer not in ["gl_compatibility","forward_plus","mobile"]: renderer="unknown"
	if driver not in ["opengl3","opengl3_es","vulkan","d3d12","metal"]: driver="unknown"
	var rows:=PackedStringArray()
	rows.append("Engine reports: %s / %s"%[renderer,driver])
	rows.append("Headless: no rendered output or GPU validation." if DisplayServer.get_name()=="headless" else "Current renderer only; graphics performance not measured.")
	if OS.low_processor_usage_mode: rows.append("Low-power mode: high detail unavailable.")
	elif not City.TransitSurfaces.available(): rows.append("Current renderer does not support the high-detail requests.")
	rows.append("High requested: %d / 4 · active now: %d / 4"%[requested.count(true),active.count(true)])
	var names:=["Atrium","Transit","Central","Curtain"]
	for j:int in names.size():
		var state:="no high request"
		if not candidates[j]: state="unavailable (original geometry or route)"
		elif active[j]: state="high active"
		elif requested[j]: state="high requested; checked on visit"
		elif j==3 and _curtain_surface_refused: state="last high request refused; original retained"
		elif j==1 and _transit_quality_mode==1: state="Wall detail (separate inexpensive mode)"
		rows.append(names[j]+": "+state)
	rows.append("No high profile is rendered while this settings tool owns the view.")
	if graphics_preferences!=null:
		if graphics_preferences.has_saved(): rows.append("Remembered high requests: %d / 4 (next normal start)"%graphics_preferences.requests().values().count(true))
		rows.append(graphics_preferences.message)
		if not City.TransitSurfaces.available(): rows.append("Remember disabled: saved choices are not changed by current low-power/renderer mode.")
	return {"text":"\n".join(rows),"can_high":City.TransitSurfaces.available() and candidates.count(true)>0,"can_reset":true,
		"can_remember":graphics_preferences!=null and graphics_preferences.writable and City.TransitSurfaces.available()}

func _set_graphics_profile(enabled:Variant) -> bool:
	if not enabled is bool or not _graphics_profile_scope() or (enabled and not City.TransitSurfaces.available()): return false
	if enabled:
		var candidates:=_graphics_profile_candidates()
		if candidates.count(true)==0: return false
		# Only mounted candidates are requested. Original geometry/pins
		# are checked again when the existing room activation runs.
		_atrium_surface_detail=candidates[0]
		if candidates[1]: _transit_quality_mode=2
		elif _transit_quality_mode==2: _transit_quality_mode=1
		_central_surface_detail=candidates[2]
		_curtain_surface_detail=candidates[3] and city.curtain_high_pins_current()
		_curtain_surface_refused=candidates[3] and not _curtain_surface_detail
	else:
		_atrium_surface_detail=false
		# Original is the lightweight fallback for a high request;
		# a manually selected Wall detail remains independent.
		if _transit_quality_mode==2: _transit_quality_mode=0
		_central_surface_detail=false
		_curtain_surface_detail=false
		_curtain_surface_refused=false
	# Existing suspension paths do not instantiate detail resources.
	# For clear/reset they also release caches, not just hide visuals.
	_suspend_atrium_lighting()
	_suspend_transit_detail()
	_suspend_central_surfaces()
	_update_atrium_surface_label()
	_update_transit_detail_label()
	return true

func _physical_history_available() -> bool:
	return freight==null and active_room=="agent" and main_hud.is_visible_in_tree() and get_viewport().get_camera_3d()==first_person_camera and not (dream.running or expedition.running or dream_pending or expedition_pending or city_overview.active() or _session_review_open() or panel.visible or card_panel.visible or directory_panel.visible or snapshot_panel.visible or roster_panel.visible or update_panel.visible or city_panel.visible or city_map_panel.visible or census_panel.visible) and city.can_use_history_station(walker.global_position,-walker.global_transform.basis.z)

func _open_physical_history() -> void:
	if not _physical_history_available(): return
	_open_session_review(time_tracker_history,time_tracker_entry)
	if session_panel==time_tracker_history and time_tracker_history.is_open():
		time_tracker_history.close_button.text="Back to Agent annex"

func _open_time_tracker_history() -> void:
	if not directory_panel.visible or not time_tracker_entry.is_visible_in_tree(): return
	_open_session_review(time_tracker_history,time_tracker_entry)

func _history_from_operations() -> void:
	if session_panel != operations_panel or not operations_panel.is_open() or not operations_panel._history_entry.is_visible_in_tree(): return
	# Explicitly leave (and scrub) operations/URL review before switching to
	# an independent manual history panel. The physical visitor never moves.
	_close_session_review(operations_panel)
	if session_panel == null: _open_session_review(time_tracker_history,time_tracker_entry)

## Read only the one app-owned player. The display exists only when its
## passive Enterprise prop passed pin verification; no extra audio/player.
func _refresh_enterprise_radio_status() -> void:
	if is_instance_valid(city) and is_instance_valid(dream_radio) and is_instance_valid(city.enterprise_radio_status):
		city.set_enterprise_radio_status(dream_radio.state_label())

func _physical_radio_available() -> bool:
	if freight!=null or not main_hud.is_visible_in_tree() or get_viewport().get_camera_3d()!=first_person_camera or dream.running or expedition.running or city_overview.active() or _session_review_open() or panel.visible or card_panel.visible or directory_panel.visible or snapshot_panel.visible or roster_panel.visible or update_panel.visible or city_panel.visible or city_map_panel.visible: return false
	var heading: Vector3=-walker.global_transform.basis.z
	if active_room=="atrium": return atrium.can_use_radio(walker.global_position,heading)
	if active_room=="enterprise": return city.can_use_enterprise_radio(walker.global_position,heading)
	return false

func _open_physical_radio() -> void:
	if not _physical_radio_available(): return
	# Opening the shared panel never issues playback. Its existing explicit
	# controls operate the same authorized packaged local player.
	radio_panel.set_directory_origin(false,active_room)
	_open_session_review(radio_panel,radio_entry)

func _open_radio() -> void:
	if not directory_panel.visible or not radio_entry.is_visible_in_tree(): return
	radio_panel.set_directory_origin(true)
	_open_session_review(radio_panel,radio_entry)

## Only the current first-person visitor facing the signed Atrium console.
## Independent of optional art and of the pinned City registry.
func _physical_calculator_available() -> bool:
	return active_room == "atrium" and main_hud.is_visible_in_tree() and get_viewport().get_camera_3d() == first_person_camera and not (dream.running or expedition.running or city_overview.active() or _session_review_open() or panel.visible or card_panel.visible or directory_panel.visible or snapshot_panel.visible or roster_panel.visible or update_panel.visible or city_panel.visible or city_map_panel.visible or census_panel.visible) and atrium.can_use_calculator(walker.global_position,-walker.global_transform.basis.z)

func _open_local_ai_catalog() -> void:
	if session_panel!=local_ai_review_panel or not local_ai_review_panel.is_open(): return
	var room_at_open:=active_room
	var origin:=walker.global_transform
	var identity:=signed_in.duplicate(true)
	_close_session_review(local_ai_review_panel)
	if session_panel!=null or not directory_panel.visible: return
	local_ai_catalog_panel.bind(self,local_ai_inventory,func()->bool:
		return session_panel==local_ai_catalog_panel and not main_hud.visible and not directory_panel.visible and active_room==room_at_open and walker.global_transform==origin and signed_in==identity and freight==null and not dream.running and not expedition.running and not dream_pending and not expedition_pending and not city_overview.active() and get_viewport().get_camera_3d()==first_person_camera)
	_open_session_review(local_ai_catalog_panel,local_ai_entry)

func _open_local_ai_review() -> void:
	if not directory_panel.visible or not local_ai_entry.is_visible_in_tree(): return
	_open_session_review(local_ai_review_panel,local_ai_entry)

func _open_calculator() -> void:
	if not directory_panel.visible or not calculator_entry.is_visible_in_tree(): return
	_open_session_review(calculator_panel,calculator_entry)

func _open_research() -> void:
	if not city.kiosks.has(City.RESEARCH_SERVICE): return
	_open_session_review(research_panel,research_entry)

func _open_operations() -> void:
	if not city.kiosks.has(City.ENTERPRISE_SERVICE): return
	_open_session_review(operations_panel,operations_entry)

func _open_retail() -> void:
	if not city.kiosks.has(City.RETAIL_SERVICE): return
	retail_panel.configure_expedition(expedition.running,expedition.sector_count)
	_open_session_review(retail_panel,retail_entry)

func _open_curtain() -> void:
	if not city.kiosks.has(City.CURTAIN_SERVICE): return
	curtain_panel.configure_dream(dream.running)
	_open_session_review(curtain_panel,curtain_entry)

func _open_transit() -> void:
	if not city.kiosks.has(City.TRANSIT_SERVICE): return
	_open_session_review(transit_panel,transit_entry)

func _open_broadcast() -> void:
	if not city.kiosks.has(City.BROADCAST_SERVICE): return
	_open_session_review(broadcast_panel,broadcast_entry)

func _close_broadcast() -> void:
	_close_session_review(broadcast_panel)

## Same fixed visitor and collision probe as the existing local transit.
## Conventional HUD access is available inside the station hall and upper
## landing. The physical F action is limited to the signed dock approaches.
func _station_lift_available() -> bool:
	return city.kiosks.has(City.TRANSIT_SERVICE) and city.has_node("TransitAnnex/StationLiftLanding") and not dream.running and not expedition.running and main_hud.is_visible_in_tree() and (City.in_transit_lift_hall(walker.position) or City.in_transit_landing(walker.position)) and get_viewport().get_camera_3d() == first_person_camera and not (city_overview.active() or _session_review_open() or panel.visible or card_panel.visible or directory_panel.visible or snapshot_panel.visible or roster_panel.visible or update_panel.visible or city_panel.visible or city_map_panel.visible)

func _update_station_lift() -> void:
	lift_controls.visible = _station_lift_available()
	if not lift_controls.visible: return
	var above := City.in_transit_landing(walker.position)
	var caption := "Station lift: lower hall" if above else "Station lift: upper landing"
	if lift_button.text != caption:
		lift_button.text = caption
		lift_button.accessibility_name = caption + ", instant visitor transfer"
		lift_status.text = "Instant local lift"
	directory_button.focus_next = directory_button.get_path_to(lift_button)
	lift_button.focus_previous = lift_button.get_path_to(directory_button)

func _use_station_lift() -> bool:
	if not _station_lift_available(): return false
	var destination := City.LIFT_LOWER if City.in_transit_landing(walker.position) else City.LIFT_UPPER
	if not _city_approach_clear(destination):
		lift_status.text = "Landing blocked"
		return false
	# Only visitor position changes. Preserve facing; clear movement as for
	# existing travel. No pending ride, automatic boarding or profile write.
	walker.position = destination
	walker.velocity = Vector3.ZERO
	_update_room()
	_update_station_lift()
	lift_status.text = "Arrived"
	return true

func _transit_destination(id: String) -> Vector3:
	if not city.kiosks.has(City.TRANSIT_SERVICE) or not id in TransitPanel.ROUTES: return Vector3.INF
	if id == "arrival": return City.START
	if id == "courtyard": return City.COURTYARD_START
	for building in city.registry.get("buildings",[]):
		if building.id == id and city.kiosks.has(building.service):
			return city.kiosks[building.service]+Vector3(0,0.9,1)
	return Vector3.INF

func _transit_check(id: String) -> bool:
	var destination := _transit_destination(id)
	return session_panel == transit_panel and transit_panel.is_open() and destination.is_finite() and _city_approach_clear(destination)

func _transit_arrive(id: String) -> bool:
	if not _transit_check(id): return false
	_visit_city_approach(_transit_destination(id))
	session_return_entry = null
	_close_session_review(transit_panel)
	return true

func _open_session_review(tool: Control, entry: Button) -> void:
	if freight != null: return
	if session_panel != null: return
	_suspend_city_overview()
	session_return_entry = entry if directory_panel.visible else null
	if city_map_panel.visible: _close_city_map(false)
	if city_panel.visible: _close_city_layout(false)
	if roster_panel.visible: _close_roster()
	if update_panel.visible: _close_update(false)
	if snapshot_panel.visible: _close_snapshot()
	if panel.visible: _close()
	if card_panel.visible: _close_card()
	if directory_panel.visible: _close_directory()
	main_hud.hide()
	session_panel = tool
	tool.open()

func _close_research() -> void:
	_close_session_review(research_panel)

func _close_operations() -> void:
	_close_session_review(operations_panel)

func _close_retail() -> void:
	_close_session_review(retail_panel)

func _close_curtain() -> void:
	_cancel_dream_pending()
	_close_session_review(curtain_panel)

func _cancel_dream_pending() -> void:
	if dream_pending:
		dream_pending=false
		dream_epoch+=1
		dream.clear()

func _dream_enter(seed: int) -> void:
	if session_panel!=curtain_panel or not curtain_panel.is_open() or dream_pending or dream.running or not city.kiosks.has(City.CURTAIN_SERVICE): return
	if not dream.prepare(seed): return
	dream_pending=true
	dream_epoch+=1
	var ticket:=dream_epoch
	var origin:=walker.position
	curtain_panel.dream_status.text="Preparing bounded fictional rooms…"
	await get_tree().physics_frame
	await get_tree().physics_frame
	if not dream_pending or ticket!=dream_epoch: return
	dream_pending=false
	if session_panel!=curtain_panel or not curtain_panel.is_open() or walker.position!=origin or not _city_approach_clear(Dream.START) or not dream.begin():
		dream.clear()
		curtain_panel.dream_status.text="Entry refused: approach obstructed or session changed."
		return
	# Close without saving the journal. Unsaved draft stays in its existing control.
	session_return_entry=null
	_close_session_review(curtain_panel)
	_visit_city_approach(Dream.START)

func _dream_exit() -> void:
	if not dream.running: return
	for target in [City.CURTAIN_START,City.START,ARCHIVE_START]:
		if not _city_approach_clear(target): continue
		if session_panel==curtain_panel:
			session_return_entry=null
			_close_session_review(curtain_panel)
		_visit_city_approach(target)
		directory_button.grab_focus()
		return
	if session_panel==curtain_panel:
		curtain_panel.dream_status.text="Exit approaches obstructed. No teleport; use directory or retry."
	else:
		location_label.text="Dream return obstructed. Press F for directory or retry Esc."

func _close_transit() -> void:
	_close_session_review(transit_panel)

func _close_session_review(tool: Control) -> void:
	if tool == null or session_panel != tool: return
	if tool==curtain_panel: _cancel_dream_pending()
	if tool.is_open(): tool.close()
	# A panel with transactional preview must not disappear if rollback refused.
	if tool.is_open(): return
	if tool==device_resources_panel: _device_return_core=false
	session_panel = null
	main_hud.show()
	var entry := session_return_entry
	session_return_entry = null
	if entry != null:
		_open_directory()
		entry.grab_focus()
	else:
		directory_button.grab_focus()

## A local report is an observed historical snapshot, never a live task.
func _build_snapshot(hud: VBoxContainer) -> void:
	var background := PanelContainer.new()
	hud.add_child(background)
	snapshot_panel = VBoxContainer.new()
	background.add_child(snapshot_panel)
	snapshot_status = Label.new()
	snapshot_status.custom_minimum_size.x = 400
	snapshot_status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	snapshot_panel.add_child(snapshot_status)
	snapshot_choose = Button.new()
	snapshot_choose.text = "Choose CORE report…"
	_connect_mall_button(snapshot_choose, _choose_snapshot)
	snapshot_panel.add_child(snapshot_choose)
	var observer_notice := Label.new()
	observer_notice.text = "Optional Electron observer • localhost only"
	snapshot_panel.add_child(observer_notice)
	observer_port = LineEdit.new()
	observer_port.placeholder_text = "Observer port from serve command"
	observer_port.max_length = 5
	snapshot_panel.add_child(observer_port)
	observer_token = LineEdit.new()
	observer_token.placeholder_text = "Read-only observer token (never saved)"
	observer_token.secret = true
	observer_token.max_length = 64
	snapshot_panel.add_child(observer_token)
	observer_read = Button.new()
	observer_read.text = "Read current task counts"
	_connect_mall_button(observer_read, _read_observer)
	snapshot_panel.add_child(observer_read)
	snapshot_close = Button.new()
	snapshot_close.text = "Close CORE report"
	_connect_mall_button(snapshot_close, _close_snapshot)
	var close_row:=HBoxContainer.new()
	snapshot_panel.add_child(close_row)
	close_row.add_child(snapshot_close)
	snapshot_device=Button.new()
	snapshot_device.text="Local device resources"
	snapshot_device.tooltip_text="Open a separate explicit local CPU/memory snapshot. No Electron observer required."
	_connect_mall_button(snapshot_device, _open_device_resources)
	close_row.add_child(snapshot_device)
	var stops: Array[Control] = [snapshot_choose,observer_port,observer_token,observer_read,snapshot_close,snapshot_device]
	for i in stops.size():
		var following := stops[(i+1)%stops.size()]
		stops[i].focus_next = stops[i].get_path_to(following)
		following.focus_previous = following.get_path_to(stops[i])
	background.hide()
	snapshot_panel.hide()

func _physical_device_available() -> bool:
	return freight==null and active_room=="technology" and main_hud.is_visible_in_tree() and get_viewport().get_camera_3d()==first_person_camera and not (dream.running or expedition.running or dream_pending or expedition_pending or city_overview.active() or _session_review_open() or panel.visible or card_panel.visible or directory_panel.visible or snapshot_panel.visible or roster_panel.visible or update_panel.visible or city_panel.visible or city_map_panel.visible or census_panel.visible) and city.can_use_device_terminal(walker.global_position,-walker.global_transform.basis.z)

func _open_physical_device() -> void:
	if not _physical_device_available(): return
	_device_return_core=false
	_open_session_review(device_resources_panel,null)
	if session_panel==device_resources_panel and device_resources_panel.is_open():
		device_resources_panel.close_button.text="Back to Technology annex"

func _open_device_resources() -> void:
	if not snapshot_panel.is_visible_in_tree() or not snapshot_device.is_visible_in_tree() or session_panel!=null: return
	_device_return_core=true
	_open_session_review(device_resources_panel,snapshot_device)

func _back_device_resources() -> void:
	if session_panel!=device_resources_panel or not device_resources_panel.is_open(): return
	var return_core:=_device_return_core
	_close_session_review(device_resources_panel)
	if session_panel==null and return_core:
		_open_snapshot()
		snapshot_device.grab_focus()

func _open_snapshot() -> void:
	if freight != null: return
	_suspend_city_overview()
	if city_map_panel.visible: _close_city_map(false)
	if city_panel.visible: _close_city_layout(false)
	if roster_panel.visible: _close_roster()
	if snapshot_panel.visible: return
	if update_panel.visible: _close_update(false)
	if panel.visible: _close()
	if card_panel.visible: _close_card()
	if directory_panel.visible: _close_directory()
	snapshot_status.text = "Choose a CORE report file or explicitly read the local Electron observer. No automatic requests; reports are never saved."
	snapshot_panel.get_parent().show()
	snapshot_panel.show()
	snapshot_choose.grab_focus()

func _close_snapshot() -> void:
	_cancel_observer()
	observer_port.clear()
	observer_token.clear()
	snapshot_status.text = ""
	snapshot_panel.hide()
	snapshot_panel.get_parent().hide()
	directory_button.grab_focus()

func _choose_snapshot() -> void:
	_cancel_observer()
	observer_token.clear()
	var chooser := FileDialog.new()
	chooser.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	chooser.access = FileDialog.ACCESS_FILESYSTEM
	chooser.filters = PackedStringArray(["*.json ; CORE report"])
	chooser.use_native_dialog = true
	add_child(chooser)
	chooser.file_selected.connect(func(path: String) -> void:
		chooser.queue_free()
		_read_snapshot(path))
	chooser.canceled.connect(chooser.queue_free)
	chooser.popup_centered_ratio(.8)

func _read_snapshot(path: String) -> void:
	if not snapshot_panel.visible: return
	var report := Snapshot.read_file(path)
	snapshot_status.text = report.error if report.has("error") else Snapshot.describe(report)
	snapshot_choose.grab_focus()


## CORE and the separate crew observer use explicit, read-only loopback GETs.
## No redirects, model requests, account tokens or stored credentials.
func _read_observer() -> void:
	if not snapshot_panel.visible or observer_request != null: return
	var port_text := observer_port.text
	var token := observer_token.text
	observer_token.clear()
	var port := int(port_text)
	if str(port) != port_text or port < 1 or port > 65535 or RegEx.create_from_string("^[a-f0-9]{64}$").search(token) == null:
		snapshot_status.text = "Enter the local observer port and its 64-character read-only token."
		return
	var pending := HTTPRequest.new()
	pending.timeout = 5.0
	pending.body_size_limit = Snapshot.LIMIT
	pending.max_redirects = 0
	pending.accept_gzip = false
	add_child(pending)
	observer_request = pending
	observer_read.disabled = true
	snapshot_status.text = "Reading the local observer…"
	pending.request_completed.connect(func(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
		if observer_request != pending: return
		_cancel_observer()
		if not snapshot_panel.visible: return
		if result != HTTPRequest.RESULT_SUCCESS or code != 200:
			snapshot_status.text = "Local observer unavailable or refused the request. No counts inferred."
			return
		var report := Snapshot.from_bytes(body)
		if report.has("error") or report.edition != "electron" or report.operation != "core_summary":
			snapshot_status.text = "Local observer returned an unsupported report. No counts inferred."
			return
		snapshot_status.text = Snapshot.describe(report,Time.get_datetime_string_from_system(false,true)))
	var err := pending.request("http://127.0.0.1:%d/v1/core-summary" % port, PackedStringArray(["Authorization: Bearer " + token,"Accept: application/json"]),HTTPClient.METHOD_GET)
	if err != OK:
		_cancel_observer()
		snapshot_status.text = "Could not start local observer request. No counts inferred."

func _cancel_observer() -> void:
	if observer_request != null:
		var pending := observer_request
		observer_request = null
		pending.cancel_request()
		pending.queue_free()
	observer_read.disabled = false


func _room_name() -> String:
	return {"archive":"Archive 01","atrium":"Central Atrium","quarters":"Crew Quarters","city":"Infinite City · Central District","courtyard":"City courtyard · exploration only","memory":"Memory District · notebook annex","technology":"Technology District · CORE annex","agent":"Agent District · crew annex","research":"Research District · evidence annex","enterprise":"Enterprise District · operations annex","retail":"Retail · sample aisle","curtain":"Curtain Archive · reflection","transit":"ETERNAL TRANSIT · local station","transit_upper":"ETERNAL TRANSIT · upper observation landing","broadcast":"LATE NIGHT · Broadcast studio","expedition":"Retail · generated aisles","dream":"Curtain · finite dream corridor"}[active_room]

func _build_roster(hud: VBoxContainer) -> void:
	var background := PanelContainer.new()
	hud.add_child(background)
	roster_panel = VBoxContainer.new()
	roster_panel.add_theme_constant_override("separation",1)
	background.add_child(roster_panel)
	roster_status = Label.new()
	roster_status.custom_minimum_size.x = 400
	roster_status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	roster_panel.add_child(roster_status)
	roster_list = ItemList.new()
	roster_list.custom_minimum_size = Vector2(400,60)
	# The ItemList scrolls rather than enlarging the panel for long rosters.
	roster_list.focus_mode = Control.FOCUS_NONE
	roster_list.item_selected.connect(_inspect_roster)
	roster_panel.add_child(roster_list)
	roster_actions = VBoxContainer.new()
	roster_actions.add_theme_constant_override("separation",1)
	roster_panel.add_child(roster_actions)
	# Keep both primary identity actions on one row so the full wrapped
	# identity description, scrolling list and footer fit compact windows.
	# The existing explicit keyboard ring remains Choose, Next, Clear, etc.
	var identity_actions := HBoxContainer.new()
	roster_actions.add_child(identity_actions)
	roster_choose = Button.new()
	roster_choose.text = "Choose crew roster…"
	_connect_mall_button(roster_choose, _choose_roster)
	identity_actions.add_child(roster_choose)
	roster_choose.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	roster_next = Button.new()
	roster_next.text = "Next identity"
	_connect_mall_button(roster_next, func() -> void:
		if not roster.is_empty(): _inspect_roster((roster_index+1)%roster.size()))
	identity_actions.add_child(roster_next)
	roster_next.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	roster_clear = Button.new()
	roster_clear.text = "Clear imported portraits"
	_connect_mall_button(roster_clear, _clear_roster)
	roster_actions.add_child(roster_clear)
	roster_live = Button.new()
	roster_live.text = "Read selected agent task counts"
	_connect_mall_button(roster_live, _open_crew_live)
	roster_actions.add_child(roster_live)
	var footer := HBoxContainer.new()
	roster_actions.add_child(footer)
	roster_close = Button.new()
	roster_close.text = "Close crew roster"
	_connect_mall_button(roster_close, _close_roster)
	footer.add_child(roster_close)
	roster_close.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	census_entry = Button.new()
	census_entry.text = "Review civilization census"
	_connect_mall_button(census_entry, _open_census)
	footer.add_child(census_entry)
	census_entry.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_build_crew_live()
	_build_census()
	var stops: Array[Control] = [roster_choose,roster_next,roster_clear,roster_live,roster_close,census_entry]
	for i in stops.size():
		var next := stops[(i+1)%stops.size()]
		stops[i].focus_next = stops[i].get_path_to(next)
		next.focus_previous = next.get_path_to(stops[i])
	background.hide()
	roster_panel.hide()

func _open_roster() -> void:
	if freight != null: return
	_suspend_city_overview()
	if city_map_panel.visible: _close_city_map(false)
	if city_panel.visible: _close_city_layout(false)
	if roster_panel.visible: return
	if update_panel.visible: _close_update(false)
	if panel.visible: _close()
	if card_panel.visible: _close_card()
	if directory_panel.visible: _close_directory()
	if snapshot_panel.visible: _close_snapshot()
	roster_panel.get_parent().show()
	roster_panel.show()
	_show_roster()
	roster_choose.grab_focus()
	_rehearsal_state("roster_empty" if roster.is_empty() else "roster_open", roster_panel.is_visible_in_tree(), roster_choose.has_focus())

func _close_roster() -> void:
	_reset_census()
	_reset_crew_live()
	if roster_chooser != null:
		roster_chooser.queue_free()
		roster_chooser = null
	roster_status.text = ""
	roster_panel.hide()
	roster_panel.get_parent().hide()
	directory_button.grab_focus()
	_rehearsal_state("roster_closed", not roster_panel.is_visible_in_tree(), directory_button.has_focus())

func _show_roster(message: String = "") -> void:
	roster_list.clear()
	for entry: Dictionary in roster:
		roster_list.add_item(entry.name)
	roster_index = 0
	roster_live.disabled = roster.is_empty()
	roster_status.text = message + ("%d imported identity portrait(s). Not live presence or task activity. Kept only until quit." % roster.size() if not roster.is_empty() else "No imported portraits. Choose a crew identity file from Electron or Godot 2D.")
	if signed_in.has("name"):
		roster_status.text += "\nSigned-in traveler: " + signed_in.name
	if not roster.is_empty(): _inspect_roster(0)

func _choose_roster() -> void:
	if roster_chooser != null: return
	var chooser := FileDialog.new()
	roster_chooser = chooser
	chooser.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	chooser.access = FileDialog.ACCESS_FILESYSTEM
	chooser.filters = PackedStringArray(["*.json ; Crew identity file"])
	chooser.use_native_dialog = true
	add_child(chooser)
	chooser.file_selected.connect(func(path: String) -> void:
		if roster_chooser != chooser: return
		roster_chooser = null
		chooser.queue_free()
		_read_roster(path))
	chooser.canceled.connect(func() -> void:
		if roster_chooser != chooser: return
		roster_chooser = null
		chooser.queue_free()
		roster_choose.grab_focus())
	chooser.popup_centered_ratio(.8)

func _read_roster(path: String) -> void:
	if not roster_panel.visible: return
	var card := Traveler.read_file(path)
	if card.has("error"):
		roster_status.text = card.error + "\nExisting portraits were not changed."
	else:
		roster = card.entries
		quarters.show_roster(roster)
		_show_roster()
	roster_choose.grab_focus()

func _inspect_roster(index: int) -> void:
	if index < 0 or index >= roster.size(): return
	roster_index = index
	roster_list.select(index)
	roster_list.ensure_current_is_visible()
	var entry: Dictionary = roster[index]
	roster_status.text = "%d imported portrait(s). Not live presence or task activity. Kept only until quit.\n%s\nID %s\n%s\nImported identity only; actual task status unknown." % [roster.size(),entry.name,entry.id,entry.profession if not entry.profession.is_empty() else "Profession not supplied"]

func _clear_roster() -> void:
	roster = []
	quarters.show_roster(roster)
	_show_roster()
	roster_choose.grab_focus()


func _build_crew_live() -> void:
	crew_live_panel = VBoxContainer.new()
	roster_panel.add_child(crew_live_panel)
	crew_live_status = Label.new()
	crew_live_status.custom_minimum_size.x = 400
	crew_live_status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	crew_live_panel.add_child(crew_live_status)
	crew_live_port = LineEdit.new()
	crew_live_port.placeholder_text = "Identity observer port"
	crew_live_port.max_length = 5
	crew_live_panel.add_child(crew_live_port)
	crew_live_token = LineEdit.new()
	crew_live_token.placeholder_text = "Identity-specific read-only token"
	crew_live_token.secret = true
	crew_live_token.max_length = 64
	crew_live_panel.add_child(crew_live_token)
	crew_live_read = Button.new()
	crew_live_read.text = "Read counts (loopback only)"
	_connect_mall_button(crew_live_read, _read_crew_live)
	crew_live_panel.add_child(crew_live_read)
	crew_live_back = Button.new()
	crew_live_back.text = "Back to imported roster"
	_connect_mall_button(crew_live_back, _back_crew_live)
	crew_live_panel.add_child(crew_live_back)
	var stops: Array[Control] = [crew_live_port,crew_live_token,crew_live_read,crew_live_back]
	for i in stops.size():
		var next := stops[(i+1)%stops.size()]
		stops[i].focus_next = stops[i].get_path_to(next)
		next.focus_previous = next.get_path_to(stops[i])
	crew_live_panel.hide()

func _open_crew_live() -> void:
	if not roster_panel.visible or roster.is_empty() or crew_live_panel.visible or census_panel.visible: return
	crew_live_id = roster[roster_index].id
	# Keep the selected identity visible while reserving enough space for
	# the largest valid count report and its close/back control.
	# The display name can be 64 UTF-8 bytes (including wide glyphs).
	# Two nonwrapping lines preserve viewport fit; retain the complete
	# name and ID for assistive technology and pointer inspection.
	roster_status.autowrap_mode = TextServer.AUTOWRAP_OFF
	roster_status.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	roster_status.text = "Selected imported identity: %s\nID %s" % [roster[roster_index].name,crew_live_id]
	roster_status.tooltip_text = roster_status.text
	roster_status.accessibility_name = roster_status.text
	roster_list.hide()
	roster_actions.hide()
	crew_live_panel.show()
	crew_live_status.text = "Read-only task counts for this exact imported ID. Use only its distinct observer port and token. No writes or automatic requests."
	crew_live_port.grab_focus()

func _back_crew_live() -> void:
	_reset_crew_live()
	_inspect_roster(roster_index)
	roster_live.grab_focus()

func _reset_crew_live() -> void:
	_cancel_crew_live()
	_clear_crew_observation()
	crew_live_id = ""
	roster_status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	roster_status.text_overrun_behavior = TextServer.OVERRUN_NO_TRIMMING
	roster_status.tooltip_text = ""
	roster_status.accessibility_name = ""
	crew_live_status.text = ""
	crew_live_port.clear()
	crew_live_token.clear()
	crew_live_panel.hide()
	roster_list.show()
	roster_actions.show()

func _cancel_crew_live() -> void:
	if crew_live_request != null:
		var request := crew_live_request
		crew_live_request = null
		request.cancel_request()
		request.queue_free()
	crew_live_read.disabled = false

func _clear_crew_observation() -> void:
	crew_observation_until = 0
	city.clear_crew_observation()

func _expire_crew_observation() -> void:
	if crew_observation_until == 0: return
	if Time.get_ticks_msec() >= crew_observation_until:
		_clear_crew_observation()
		crew_live_status.text = "Manual observation expired. Read again to inspect counts; no current activity inferred."

func _read_crew_live() -> void:
	if not roster_panel.visible or not crew_live_panel.visible or crew_live_request != null: return
	_clear_crew_observation()
	var token := crew_live_token.text
	crew_live_token.clear()
	var port_text := crew_live_port.text
	var port := int(port_text)
	if str(port) != port_text or port < 1 or port > 65535 or RegEx.create_from_string("^[a-f0-9]{64}$").search(token) == null:
		crew_live_status.text = "Enter the identity's local observer port and its 64-character token."
		return
	var expected := crew_live_id
	var pending := HTTPRequest.new()
	pending.timeout = 5.0
	pending.body_size_limit = Snapshot.LIMIT
	pending.max_redirects = 0
	pending.accept_gzip = false
	add_child(pending)
	crew_live_request = pending
	crew_live_read.disabled = true
	crew_live_status.text = "Reading the selected identity…"
	pending.request_completed.connect(func(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
		if crew_live_request != pending: return
		_cancel_crew_live()
		if not roster_panel.visible or not crew_live_panel.visible or crew_live_id != expected: return
		if result != HTTPRequest.RESULT_SUCCESS or code != 200:
			crew_live_status.text = "Local crew observer unavailable or refused. No counts inferred."
			return
		var report := CrewReport.parse(body,expected)
		crew_live_status.text = report.error if report.has("error") else CrewReport.describe(report)
		if not report.has("error") and report.available:
			crew_observation_until = Time.get_ticks_msec() + CREW_OBSERVATION_MS
			crew_live_status.text += "\nManual snapshot, not live presence. Clears after 60 seconds or on close."
			if active_room in ["city","agent"]: city.show_crew_observation(report.tasks,active_room))
	var error := pending.request("http://127.0.0.1:%d/v1/crew-summary" % port,PackedStringArray(["Authorization: Bearer " + token,"Accept: application/json"]),HTTPClient.METHOD_GET)
	if error != OK:
		_cancel_crew_live()
		crew_live_status.text = "Could not start local observer request. No counts inferred."

## A conventional Mall Directory shortcut, not a new simulated world or installer.
func _build_update(hud: VBoxContainer) -> void:
	update_checker = UpdateChecker.new()
	update_checker.changed.connect(_update_changed)
	add_child(update_checker)
	var background := PanelContainer.new()
	hud.add_child(background)
	update_panel = VBoxContainer.new()
	background.add_child(update_panel)
	var heading := Label.new()
	heading.text = "System Update Center · 3D preview"
	update_panel.add_child(heading)
	update_scroll = ScrollContainer.new()
	update_scroll.custom_minimum_size = Vector2(400,210)
	update_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	update_scroll.focus_mode = Control.FOCUS_ALL
	update_scroll.accessibility_name = "Update information and publisher release notes"
	update_panel.add_child(update_scroll)
	var readout := VBoxContainer.new()
	readout.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	update_scroll.add_child(readout)
	update_status = Label.new()
	update_status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	readout.add_child(update_status)
	update_notes = Label.new()
	update_notes.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	var bar := StyleBoxFlat.new()
	bar.draw_center = false
	bar.border_color = Color("#b9a8e8")
	bar.border_width_left = 3
	bar.content_margin_left = 10
	update_notes.add_theme_stylebox_override("normal",bar)
	readout.add_child(update_notes)
	var actions := HBoxContainer.new()
	update_panel.add_child(actions)
	update_check = Button.new()
	update_check.text = "Check official release"
	_connect_mall_button(update_check, func() -> void:
		update_checker.check(str(ProjectSettings.get_setting("application/config/version","")),OS.get_name(),Engine.get_architecture_name(),UpdateChecker.EDITION_3D))
	actions.add_child(update_check)
	update_cancel = Button.new()
	update_cancel.text = "Cancel check"
	_connect_mall_button(update_cancel, func() -> void: update_checker.cancel())
	actions.add_child(update_cancel)
	update_link = Button.new()
	update_link.text = "Open official GitHub releases in browser"
	_connect_mall_button(update_link, func() -> void:
		var err := OS.shell_open(UpdateChecker.release_url(update_checker.outcome.get("tag")))
		if err != OK: update_status.text += "\nUnable to open the official release page.")
	update_panel.add_child(update_link)
	update_back = Button.new()
	update_back.text = "Back to mall directory"
	_connect_mall_button(update_back, _close_update)
	update_panel.add_child(update_back)
	background.hide()
	update_panel.hide()

func _open_update() -> void:
	if freight != null: return
	_suspend_city_overview()
	if city_map_panel.visible: _close_city_map(false)
	if city_panel.visible: _close_city_layout(false)
	if update_panel.visible: return
	if roster_panel.visible: _close_roster()
	if panel.visible: _close()
	if card_panel.visible: _close_card()
	if snapshot_panel.visible: _close_snapshot()
	if directory_panel.visible: _close_directory()
	update_panel.get_parent().show()
	update_panel.show()
	_update_changed()

func _close_update(to_directory: bool = true) -> void:
	update_panel.hide()
	update_panel.get_parent().hide()
	update_checker.cancel()
	if to_directory:
		_open_directory()
		update_entry.grab_focus()

func _update_changed() -> void:
	if update_panel == null or not update_panel.visible: return
	var result: Dictionary = update_checker.outcome
	update_status.text = "Build %s · %s · %s\n%s\n\n" % [
		ProjectSettings.get_setting("application/config/version",""),OS.get_name(),Engine.get_architecture_name(),result.message]
	if result.has("tag"):
		update_status.text += "Latest published stable tag: %s · %s\n\n" % [result.tag,result.published_at]
	update_status.text += "Metadata only. No compatible 3D release asset contract exists, so no update archive is offered. A check contacts only the official public GitHub endpoint without credentials or profile data. No files are downloaded, verified, installed, executed or restarted. Save desired notebook drafts and keep a private copy of your 3D user profile and old build before a future manual update; verify official packages and never bypass OS security."
	update_notes.visible = not str(result.get("notes","")).is_empty()
	update_notes.text = "Publisher's release notes (untrusted text):\n" + str(result.get("notes",""))
	update_check.disabled = update_checker.waiting
	update_cancel.disabled = not update_checker.waiting
	var stops: Array[Control] = [update_cancel if update_checker.waiting else update_check,update_scroll,update_link,update_back]
	for i: int in stops.size():
		var following := stops[(i+1)%stops.size()]
		stops[i].focus_next = stops[i].get_path_to(following)
		following.focus_previous = following.get_path_to(stops[i])
	update_scroll.scroll_vertical = 0
	stops[0].grab_focus()

## Spatial layout settings are deliberately separate from operational state.
func _build_city_layout(hud: VBoxContainer) -> void:
	var background := PanelContainer.new()
	hud.add_child(background)
	city_panel = VBoxContainer.new()
	city_panel.add_theme_constant_override("separation",1)
	background.add_child(city_panel)
	var heading := Label.new()
	heading.text = "INFINITE CITY · DISTRICT DIRECTORY"
	city_panel.add_child(heading)
	var listing := ItemList.new()
	listing.custom_minimum_size = Vector2(400,104)
	for district in city.registry.get("districts",[]):
		listing.add_item(district.name + (" · local notebook annex" if district.id == "memory" else (" · manual CORE annex" if district.id == "technology" else (" · read-only crew annex" if district.id == "agent" else (" · local evidence review" if district.id == "research" else (" · historical operations annex" if district.id == "enterprise" else (" · bundled catalogue annex" if district.id == "commercial" else (" · playable" if district.status == "playable-source" else " · planned; not built"))))))))
	if listing.item_count == 0: listing.add_item("City registry unavailable.")
	city_panel.add_child(listing)
	var guidance := Label.new()
	guidance.custom_minimum_size.x = 400
	guidance.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	guidance.text = "Registry unavailable; each annex closed. No kiosk routes." if city.registry.is_empty() else "Central and eight annexes built. No shared profiles, live presence or device telemetry."
	city_panel.add_child(guidance)
	city_seed = LineEdit.new()
	city_seed.keep_editing_on_text_submit = true
	# Five characters retain an invalid sentinel rather than truncating oversized input to a valid seed.
	city_seed.max_length = 5
	city_seed.placeholder_text = "Layout seed (0 to 9999)"
	city_seed.accessibility_name = "City cosmetic layout seed (0 to 9999)"
	city_seed.text_submitted.connect(func(_text: String) -> void: _preview_city_seed())
	city_panel.add_child(city_seed)
	var preview := Button.new()
	preview.text = "Preview layout seed"
	_connect_mall_button(preview, _preview_city_seed)
	city_panel.add_child(preview)
	var decor_row := HBoxContainer.new()
	city_panel.add_child(decor_row)
	city_decor = OptionButton.new()
	city_decor.accessibility_name = "City decorative layout choice"
	for description in City.DECOR_LABELS: city_decor.add_item(description)
	city_decor.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	decor_row.add_child(city_decor)
	city_decor_preview = Button.new()
	city_decor_preview.text = "Preview props"
	_connect_mall_button(city_decor_preview, func() -> void:
		if city.preview_decor(City.DECOR_OPTIONS[city_decor.selected]):
			city_status.text = "Preview: %s. Not saved." % City.DECOR_LABELS[city_decor.selected])
	decor_row.add_child(city_decor_preview)
	city_save = Button.new()
	city_save.text = "Save current preview locally"
	_connect_mall_button(city_save, func() -> void:
		if _typed_city_seed() != city.seed:
			city_status.text = "Save refused. Preview a valid entered seed first; existing layout unchanged."
			return
		if city.save_layout(): city_status.text = city.state_message
		else: city_status.text = "Save refused. Prior layout and project data left alone.")
	city_panel.add_child(city_save)
	city_status = Label.new()
	city_status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	city_panel.add_child(city_status)
	var close := Button.new()
	close.text = "Return to mall directory"
	_connect_mall_button(close, _close_city_layout)
	city_panel.add_child(close)
	var stops: Array[Control] = [listing,city_seed,preview,city_decor,city_decor_preview,city_save,close]
	for i in stops.size():
		var following := stops[(i+1)%stops.size()]
		stops[i].focus_next = stops[i].get_path_to(following)
		following.focus_previous = following.get_path_to(stops[i])
	background.hide()
	city_panel.hide()

func _typed_city_seed() -> int:
	var raw := city_seed.text
	if raw.is_empty() or raw.length() > 4: return -1
	for i in raw.length():
		if raw.unicode_at(i) < 48 or raw.unicode_at(i) > 57: return -1
	return raw.to_int()

func _preview_city_seed() -> void:
	if freight != null: return
	if not city_panel.visible: return
	var value := _typed_city_seed()
	if value < 0:
		city_status.text = "Invalid seed. Enter 0 to 9999 using digits only; previous preview unchanged."
		return
	if city.preview_layout(value):
		city_seed.text = str(city.seed)
		city_status.text = "Preview seed %d. Not saved." % city.seed

func _open_city_layout() -> void:
	if freight != null: return
	_suspend_city_overview()
	if city_map_panel.visible: _close_city_map(false)
	if city_panel.visible: return
	if roster_panel.visible: _close_roster()
	if update_panel.visible: _close_update(false)
	if snapshot_panel.visible: _close_snapshot()
	if panel.visible: _close()
	if card_panel.visible: _close_card()
	if directory_panel.visible: _close_directory()
	city_seed.text = str(city.seed)
	city_decor.select(City.DECOR_OPTIONS.find(city.decor))
	city_status.text = "%s Seed %d · %s." % [city.state_message,city.seed,City.DECOR_LABELS[city_decor.selected]]
	city_panel.get_parent().show()
	city_panel.show()
	city_seed.grab_focus()

func _close_city_layout(to_directory: bool = true) -> void:
	city_panel.hide()
	city_panel.get_parent().hide()
	if to_directory:
		_open_directory()
		city_entry.grab_focus()

## A single read-only view of the current character and registered kiosks.
func _build_city_map(hud: VBoxContainer) -> void:
	var background := PanelContainer.new()
	hud.add_child(background)
	city_map_panel = VBoxContainer.new()
	city_map_panel.add_theme_constant_override("separation",1)
	background.add_child(city_map_panel)
	var heading_row := HBoxContainer.new()
	city_map_panel.add_child(heading_row)
	var heading := Label.new()
	heading.text = "CITY · DESTINATIONS"
	heading.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	heading_row.add_child(heading)
	city_search_entry=Button.new()
	city_search_entry.text="Search destinations"
	city_search_entry.accessibility_name="Search built City destinations"
	city_search_entry.disabled=city.registry.is_empty()
	_connect_mall_button(city_search_entry, _open_city_search)
	heading_row.add_child(city_search_entry)
	city_map_scope=Button.new()
	city_map_scope.text="All sites"
	city_map_scope.accessibility_name="Show all built City destinations on map"
	city_map_scope.tooltip_text="Toggle Central schematic and all registered approaches. No walking route."
	city_map_scope.disabled=city.registry.is_empty()
	_connect_mall_button(city_map_scope,_toggle_city_map_scope)
	heading_row.add_child(city_map_scope)
	city_map = CityMap.new()
	city_map_panel.add_child(city_map)
	city_map_text = Label.new()
	city_map_text.custom_minimum_size.x = 400
	city_map_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	city_map_panel.add_child(city_map_text)
	var stops: Array[Control] = []
	var kiosk_row: HBoxContainer
	for building in city.registry.get("buildings",[]):
		if building.district != "central": continue
		var action := Button.new()
		action.text = "%s (%d, %d)" % [building.name, int(building.x),int(building.z)+1]
		action.accessibility_name = "Travel to " + action.text
		action.tooltip_text = "Arrive at the signed kiosk approach. Press F there to open the existing tool."
		_connect_mall_button(action, _travel_city_kiosk.bind(building.id))
		if stops.size()%2 == 0:
			kiosk_row = HBoxContainer.new()
			city_map_panel.add_child(kiosk_row)
		action.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		kiosk_row.add_child(action)
		city_map_buttons[building.id] = action
		stops.append(action)
	var arrival := Button.new()
	arrival.text = "Travel to City Central arrival"
	arrival.accessibility_name = "Travel to City Central arrival (0, 80)"
	_connect_mall_button(arrival, _travel_city_kiosk.bind("arrival"))
	var destinations := HBoxContainer.new()
	city_map_panel.add_child(destinations)
	destinations.add_child(arrival)
	stops.append(arrival)
	city_map_return = Button.new()
	city_map_return.text = "Return to mall directory"
	_connect_mall_button(city_map_return, _close_city_map)
	var return_row := HBoxContainer.new()
	city_map_panel.add_child(return_row)
	city_map_return.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return_row.add_child(city_map_return)
	stops.append(city_map_return)
	var courtyard := Button.new()
	courtyard.text = "Courtyard (exploration)"
	courtyard.accessibility_name = "Courtyard (exploration only)"
	_connect_mall_button(courtyard, _travel_city_kiosk.bind("courtyard"))
	destinations.add_child(courtyard)
	stops.append(courtyard)
	# Append the annex to the existing keyboard ring. Do not shift the four
	# Central kiosks, arrival, return or courtyard indices.
	if city.kiosks.has(City.MEMORY_SERVICE):
		var memory := Button.new()
		memory.text = "Memory (34,119)"
		memory.accessibility_name = "Travel to Memory annex notebook (34, 119)"
		memory.tooltip_text = "Visit the same local traveler notebook; no AI memory or data synchronization."
		_connect_mall_button(memory, _travel_city_kiosk.bind("memory.notebook"))
		memory.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		return_row.add_child(memory)
		city_map_buttons["memory.notebook"] = memory
		stops.append(memory)
	var annex_row := HBoxContainer.new()
	if city.kiosks.has(City.TECHNOLOGY_SERVICE):
		city_map_panel.add_child(annex_row)
		var technology := Button.new()
		technology.text = "Technology (-34,119)"
		technology.accessibility_name = "Travel to Technology CORE annex (-34, 119)"
		technology.tooltip_text = "Visit the manual CORE observer or explicit local resource snapshot. No automatic requests."
		_connect_mall_button(technology, _travel_city_kiosk.bind("technology.core"))
		technology.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		annex_row.add_child(technology)
		city_map_buttons["technology.core"] = technology
		stops.append(technology)
	if city.kiosks.has(City.AGENT_SERVICE):
		if annex_row.get_parent() == null: city_map_panel.add_child(annex_row)
		var agent := Button.new()
		agent.text = "Agent (-4,153)"
		agent.accessibility_name = "Travel to Agent crew annex (-4, 153)"
		agent.tooltip_text = "Visit existing read-only crew roster. No assigned occupants or automatic requests."
		_connect_mall_button(agent, _travel_city_kiosk.bind("agent.crew"))
		agent.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		annex_row.add_child(agent)
		city_map_buttons["agent.crew"] = agent
		stops.append(agent)
	if city.kiosks.has(City.RESEARCH_SERVICE):
		var research := Button.new()
		research.text = "Research (10,153)"
		research.accessibility_name = "Travel to Research evidence annex (10, 153)"
		research.tooltip_text = "Visit the session-only pasted source review desk. No source fetch or AI research."
		_connect_mall_button(research, _travel_city_kiosk.bind("research.evidence"))
		research.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		return_row.add_child(research)
		city_map_buttons["research.evidence"] = research
		stops.append(research)
	if city.kiosks.has(City.ENTERPRISE_SERVICE):
		if annex_row.get_parent() == null: city_map_panel.add_child(annex_row)
		var enterprise := Button.new()
		enterprise.text = "Enterprise (40,151)"
		enterprise.accessibility_name = "Travel to Enterprise operations annex (40, 151)"
		enterprise.tooltip_text = "Visit the historical pasted operations counts desk. No dispatch, approval, or network."
		_connect_mall_button(enterprise, _travel_city_kiosk.bind("enterprise.operations"))
		enterprise.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		annex_row.add_child(enterprise)
		city_map_buttons["enterprise.operations"] = enterprise
		stops.append(enterprise)
	if annex_row.get_parent() == null: annex_row.free()
	if city.kiosks.has(City.RETAIL_SERVICE):
		var retail := Button.new()
		retail.text = "Retail"
		retail.accessibility_name = "Travel to Retail sample aisle bundled asset catalogue (36, 23)"
		retail.tooltip_text = "Visit the Atrium-connected local bundled asset catalogue. No user filesystem."
		_connect_mall_button(retail, _travel_city_kiosk.bind("commercial.assets"))
		retail.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		destinations.add_child(retail)
		city_map_buttons["commercial.assets"] = retail
		stops.append(retail)
	var final_routes := HBoxContainer.new()
	if city.kiosks.has(City.CURTAIN_SERVICE):
		city_map_panel.add_child(final_routes)
		var curtain := Button.new()
		curtain.text = "Curtain Archive (-36,23)"
		curtain.accessibility_name = "Travel to Curtain Archive (-36,23)"
		curtain.tooltip_text = "Visit the local personal reflection journal. No agent memory or task evidence."
		_connect_mall_button(curtain, _travel_city_kiosk.bind("forgotten.reflection"))
		final_routes.add_child(curtain)
		city_map_buttons["forgotten.reflection"] = curtain
		stops.append(curtain)
	if city.kiosks.has(City.TRANSIT_SERVICE):
		if final_routes.get_parent() == null: city_map_panel.add_child(final_routes)
		var transit := Button.new()
		transit.text = "Transit station (24,98)"
		transit.accessibility_name = "Travel to Transit transfer station (24, 98)"
		_connect_mall_button(transit, _travel_city_kiosk.bind("transit.station"))
		transit.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		final_routes.add_child(transit)
		city_map_buttons["transit.station"] = transit
		stops.append(transit)
	if city.kiosks.has(City.BROADCAST_SERVICE):
		if final_routes.get_parent() == null: city_map_panel.add_child(final_routes)
		var broadcast := Button.new()
		broadcast.text = "Broadcast (28,71)"
		broadcast.accessibility_name = "Travel to Broadcast studio (28, 71)"
		broadcast.tooltip_text = "Visit the manual local OBS status reader. No stream metrics."
		_connect_mall_button(broadcast, _travel_city_kiosk.bind("entertainment.broadcast"))
		broadcast.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		final_routes.add_child(broadcast)
		city_map_buttons["entertainment.broadcast"] = broadcast
		stops.append(broadcast)
	if final_routes.get_parent() == null: final_routes.free()
	# Existing map stops retain every original forward focus index.
	if not city_search_entry.disabled:
		stops.append(city_search_entry)
		stops.append(city_map_scope)
	for id in city_map_buttons:
		_connect_map_highlight(city_map_buttons[id],id)
	_connect_map_highlight(arrival,"arrival")
	_connect_map_highlight(courtyard,"courtyard")
	city_search=CitySearch.new()
	city_map_panel.add_child(city_search)
	city_search.travel_requested.connect(_travel_city_search)
	city_search.guide_requested.connect(_guide_city_search)
	city_search.marker_guide_requested.connect(_guide_city_search.bind(true))
	city_search.raised_guide_requested.connect(_guide_city_search.bind(true,true))
	city_search.back_requested.connect(_close_city_search)
	for i in stops.size():
		var following := stops[(i+1)%stops.size()]
		stops[i].focus_next = stops[i].get_path_to(following)
		following.focus_previous = following.get_path_to(stops[i])
	background.hide()
	city_map_panel.hide()

## The expanded map is an optional session-local schematic of the same
## existing signed destinations. It does not add navigation authority.
func _connect_map_highlight(button: Button,id: String) -> void:
	button.focus_entered.connect(func() -> void:
		if button.has_focus(): _highlight_city_map_site(id))
	button.focus_exited.connect(func() -> void:
		if city_map.full_extent and city_map.highlighted==id: _highlight_city_map_site(""))

func _highlight_city_map_site(id: String) -> void:
	if not city_map.full_extent or freight != null or not city_map.is_visible_in_tree(): return
	city_map.highlight_site(id)
	city_map_text.text=_city_map_base_text
	for site: Dictionary in city_map.sites:
		if site.id==city_map.highlighted:
			var label: String=site.label.get_slice(" · ",1) if " · " in site.label else site.label
			city_map_text.text=_city_map_base_text.get_slice("\n",0)+"\n"+_city_map_base_text.get_slice("\n",1)+"\nfocused: "+label
			break

func _toggle_city_map_scope() -> void:
	if freight != null or not city_map.is_visible_in_tree() or not city_map_scope.is_visible_in_tree() or city_map_scope.disabled or city.registry.is_empty(): return
	_refresh_city_map(not city_map.full_extent)
	city_map_scope.grab_focus()

func _refresh_city_map(all_sites: bool) -> void:
	var forward := -walker.basis.z.normalized()
	var position := walker.position
	if all_sites and not city.registry.is_empty():
		var sites: Array[Dictionary]=[]
		for row in _city_search_rows():
			var at:=_city_destination(row.id)
			if at.is_finite(): sites.append({"id":row.id,"label":row.label,"at":at})
		var ordinary: bool = not dream.running and not expedition.running and freight==null and get_viewport().get_camera_3d()==first_person_camera and active_room in ["city","courtyard","memory","technology","agent","research","enterprise","retail","curtain","transit","transit_upper","broadcast"]
		city_map.observe_sites(sites,position,forward,ordinary)
		city_map_scope.text="Central"
		city_map_scope.accessibility_name="Return to Central City map"
		_city_map_base_text="X %.1f m · Z %.1f m · Y %.1f m\n%d sites · no route · %s\nFocus a travel button for ring; Z increases down."%[position.x,position.z,position.y,sites.size(),"facing X%+.1f/Z%+.1f"%[forward.x,forward.z] if city_map.visitor_in_city else "visitor off map"]
		if city.near_transfer_stop(position): _city_map_base_text=_city_map_base_text.replace("Focus a travel button for ring; Z increases down.","Fixed transfer: choose a destination (no train ride).")
	else:
		city_map.observe(city.registry,position,forward,active_room=="city")
		city_map_scope.text="All sites"
		city_map_scope.accessibility_name="Show all built City destinations on map"
		var district:="Central District" if active_room=="city" else "%s (outside city map)"%_room_name()
		_city_map_base_text="%s · X %.1f m · Z %.1f m\nFacing X %+.2f / Z %+.2f. Z increases downward.\nCentral map only; Retail and Curtain via Atrium."%[district,position.x,position.z,forward.x,forward.z]
		if city.near_transfer_stop(position):
			_city_map_base_text=_city_map_base_text.replace("Central map only; Retail and Curtain via Atrium.","Fixed transfer: choose a destination (no train ride).")
		if city.registry.is_empty():
			_city_map_base_text=_city_map_base_text.replace("Central map only; Retail and Curtain via Atrium.","Central map only; each annex closed.")
			_city_map_base_text+="\nRegistry unavailable; each annex closed; kiosk routing disabled."
	city_map_text.text=_city_map_base_text

## Search only actual pinned registry kiosks and existing fixed arrival points.
func _city_search_rows() -> Array[Dictionary]:
	var rows: Array[Dictionary]=[]
	if city.registry.is_empty(): return rows
	for building: Dictionary in city.registry.buildings:
		if not city.kiosks.has(building.service): continue
		var district_name:=str(building.district)
		for d: Dictionary in city.registry.districts:
			if d.id==building.district: district_name=d.name
		var approach: Vector3=city.kiosks[building.service]+Vector3(0,0.9,1)
		var label: String="%s · %s (%d, %d)"%[district_name,building.name,int(approach.x),int(approach.z)]
		rows.append({"id":building.id,"label":label,"keywords":(label+" "+building.id+" "+building.service).to_lower()})
	for item in [{"id":"arrival","name":"City Central arrival","at":City.START},{"id":"courtyard","name":"Courtyard exploration only","at":City.COURTYARD_START}]:
		var label: String="%s (%d, %d)"%[item.name,int(item.at.x),int(item.at.z)]
		rows.append({"id":item.id,"label":label,"keywords":(label+" "+item.id).to_lower()})
	return rows

func _open_city_search() -> void:
	if not city_map_panel.visible or city.registry.is_empty() or city_search.visible: return
	for child: Control in city_map_panel.get_children():
		if child!=city_search: child.hide()
	city_search.open(_city_search_rows())

func _close_city_search() -> void:
	city_search.close()
	for child: Control in city_map_panel.get_children():
		if child!=city_search: child.show()
	city_search_entry.grab_focus()

func _travel_city_search(id: String) -> void:
	if not city_map_panel.visible or not city_search.visible: return
	for row: Dictionary in _city_search_rows():
		if row.id==id:
			_travel_city_kiosk(id)
			return
	city_search.refuse("Travel refused: selected registered destination is unavailable.")

## Same registered fixed approach as conventional Travel; no new route or
## caller coordinates. No automatic movement and no persistent state.
func _guide_city_search(id: String,with_marker:=false,raised:=false) -> void:
	if not city_map_panel.is_visible_in_tree() or not city_search.is_visible_in_tree() or id!=city_search.selected_guide_id(): return
	if raised and (not with_marker or city_search.raised_guide.disabled): return
	for row: Dictionary in _city_search_rows():
		if row.id!=id: continue
		if not _city_destination(id).is_finite(): return
		_guide_id=id
		if not with_marker or raised!=_guide_marker_raised: _release_guide_marker()
		_guide_marker_wanted=with_marker
		_guide_marker_raised=raised
		_guide_name=row.label
		_guide_live=false
		_guide_elapsed=0.0
		_close_city_map(false)
		_update_city_guide(1.0)
		directory_button.grab_focus()
		return
	city_search.refuse("Guide refused: selected registered destination is unavailable.")

func _clear_city_guide() -> void:
	if not guide_controls.is_visible_in_tree() or not _guide_visible(): return
	_guide_id=""
	_guide_marker_wanted=false
	_guide_marker_raised=false
	_release_guide_marker()
	_guide_name=""
	_guide_live=false
	_guide_elapsed=0.0
	_restore_guide_focus()
	guide_label.text=""
	guide_controls.hide()
	directory_button.grab_focus()

func _guide_visible() -> bool:
	return not _guide_id.is_empty() and main_hud.is_visible_in_tree() and not (city_overview.active() or _session_review_open() or panel.visible or card_panel.visible or directory_panel.visible or snapshot_panel.visible or roster_panel.visible or update_panel.visible or city_panel.visible or city_map_panel.visible or census_panel.visible)

## Temporarily splice Clear immediately after Mall directory in whichever
## original HUD focus chain is currently active. Preserve its existing
## successor (or the normal Archive HUD control for implicit focus); undo
## only links still owned by this insertion before rebuilding the old ring.
func _restore_guide_focus() -> void:
	if not is_instance_valid(_guide_focus_successor): return
	if directory_button.focus_next==directory_button.get_path_to(guide_clear):
		directory_button.focus_next=_guide_original_next
	if _guide_focus_successor.focus_previous==_guide_focus_successor.get_path_to(guide_clear):
		_guide_focus_successor.focus_previous=_guide_original_previous
	guide_clear.focus_next=NodePath()
	guide_clear.focus_previous=NodePath()
	_guide_focus_successor=null

func _insert_guide_focus() -> void:
	var successor: Control
	if not directory_button.focus_next.is_empty(): successor=directory_button.get_node_or_null(directory_button.focus_next) as Control
	if not is_instance_valid(successor) or not successor.is_visible_in_tree() or successor==guide_clear or successor==directory_button:
		successor=archive_button
	if not successor.is_visible_in_tree(): return
	_guide_focus_successor=successor
	_guide_original_next=directory_button.focus_next
	_guide_original_previous=successor.focus_previous
	directory_button.focus_next=directory_button.get_path_to(guide_clear)
	guide_clear.focus_previous=guide_clear.get_path_to(directory_button)
	guide_clear.focus_next=guide_clear.get_path_to(successor)
	successor.focus_previous=successor.get_path_to(guide_clear)

## Original passive, two-tone target ring. The only input is an exact
## resolved existing approach; no navigation mesh, bodies, or collision.
## The standard opaque material retains the normal depth test (no x-ray).
func _make_guide_marker(raised:=false) -> MeshInstance3D:
	var surface:=SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	const RADII := [.40,.45,.57,.62]
	const TINTS := [Color("#263b38"),Color("#ffe0a1"),Color("#263b38")]
	for band in range(3):
		for part in range(24):
			var a:=TAU*part/24.0
			var b:=TAU*(part+1)/24.0
			var oa: Vector3=Vector3(cos(a),0,sin(a))*RADII[band+1]
			var ob: Vector3=Vector3(cos(b),0,sin(b))*RADII[band+1]
			var ia: Vector3=Vector3(cos(a),0,sin(a))*RADII[band]
			var ib: Vector3=Vector3(cos(b),0,sin(b))*RADII[band]
			for point in [oa,ia,ob,ob,ia,ib]:
				surface.set_color(TINTS[band])
				surface.set_normal(Vector3.UP)
				surface.add_vertex(point)
	if raised: _add_raised_guide_shape(surface)
	var material:=StandardMaterial3D.new()
	material.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
	material.vertex_color_use_as_albedo=true
	material.cull_mode=BaseMaterial3D.CULL_DISABLED
	var ring:=MeshInstance3D.new()
	ring.name="GuideTargetRing"
	ring.mesh=surface.commit()
	ring.material_override=material
	ring.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	ring.set_meta("decorative_only",true)
	ring.hide()
	add_child(ring)
	return ring

## Two crossed double-sided planes, 16 triangles each. A narrow amber
## diamond and stem with dark border remain inside the floor ring bounds.
## No overlapping coplanar fills, no additional nodes, no collision/light.
func _add_raised_guide_shape(surface: SurfaceTool) -> void:
	const DARK:=Color("#263b38")
	const AMBER:=Color("#ffe0a1")
	const STEM_BOUNDS:=[-.12,-.07,.07,.12]
	const OUTER:=[Vector2(0,1.2),Vector2(.18,1.0),Vector2(0,.8),Vector2(-.18,1.0)]
	const INNER:=[Vector2(0,1.12),Vector2(.10,1.0),Vector2(0,.88),Vector2(-.10,1.0)]
	for axis: Vector3 in [Vector3.RIGHT,Vector3.BACK]:
		var normal:=axis.cross(Vector3.UP)
		for band in range(3):
			var left: float=STEM_BOUNDS[band]
			var right: float=STEM_BOUNDS[band+1]
			var a:=Vector2(left,.04)
			var b:=Vector2(right,.04)
			var c:=Vector2(right,.8)
			var d:=Vector2(left,.8)
			_guide_plane_points(surface,[a,b,c,c,d,a],axis,normal,AMBER if band==1 else DARK)
		for part in range(4):
			var next: int=(part+1)%4
			_guide_plane_points(surface,[OUTER[part],OUTER[next],INNER[next],INNER[next],INNER[part],OUTER[part]],axis,normal,DARK)
		_guide_plane_points(surface,[INNER[0],INNER[1],INNER[2],INNER[2],INNER[3],INNER[0]],axis,normal,AMBER)

func _guide_plane_points(surface: SurfaceTool,points: Array,axis: Vector3,normal: Vector3,tint: Color) -> void:
	for point: Vector2 in points:
		surface.set_color(tint)
		surface.set_normal(normal)
		surface.add_vertex(axis*point.x+Vector3.UP*point.y)

func _hide_guide_marker() -> void:
	if is_instance_valid(_guide_marker): _guide_marker.hide()

func _release_guide_marker() -> void:
	if is_instance_valid(_guide_marker):
		_guide_marker.hide()
		remove_child(_guide_marker)
		_guide_marker.queue_free()
	_guide_marker=null

func _show_guide_marker(destination: Vector3) -> void:
	if not _guide_marker_wanted or not destination.is_finite() or not walker.global_position.is_finite() or not walker.global_transform.basis.z.is_finite():
		_hide_guide_marker()
		return
	if not is_instance_valid(_guide_marker): _guide_marker=_make_guide_marker(_guide_marker_raised)
	var floor_point:=destination-Vector3(0,.9-.024,0)
	if not _guide_marker.global_position.is_equal_approx(floor_point): _guide_marker.global_position=floor_point
	_guide_marker.show()

func _update_city_guide(delta: float) -> void:
	_restore_guide_focus()
	guide_controls.visible=_guide_visible()
	if not guide_controls.visible:
		_hide_guide_marker()
		_guide_elapsed=0.0
		_guide_live=false
		guide_label.text=""
		return
	_insert_guide_focus()
	# Context transitions must never leave old direction visible, even
	# inside the normal quarter-second arithmetic update interval.
	if dream.running or expedition.running or get_viewport().get_camera_3d()!=first_person_camera:
		_hide_guide_marker()
		_guide_elapsed=0.0
		_guide_live=false
		guide_label.text="Guide paused outside the ordinary first-person City scene."
		return
	var destination:=_city_destination(_guide_id) if not city.registry.is_empty() else Vector3.INF
	if not destination.is_finite():
		_hide_guide_marker()
		_guide_elapsed=0.0
		_guide_live=false
		guide_label.text="Destination unavailable. Clear the guide."
		return
	_show_guide_marker(destination)
	_guide_elapsed+=delta
	if _guide_live and _guide_elapsed<.25: return
	_guide_elapsed=0.0
	_guide_live=true
	var offset: Vector3=destination-walker.global_position
	var forward: Vector3=-walker.global_transform.basis.z
	var planar:=Vector2(offset.x,offset.z)
	var facing:=Vector2(forward.x,forward.z)
	if not offset.is_finite() or not facing.is_finite() or facing.length_squared()<.001:
		guide_label.text="Visitor direction unavailable."
		return
	var direction: String="same horizontal position" if planar.length()<.25 else ["ahead","ahead right","right","behind right","behind","behind left","left","ahead left"][posmod(roundi(rad_to_deg(facing.angle_to(planar))/45.0),8)]
	# In X/Z, forward -Z to +X is a positive angle (visitor right).
	guide_label.text="Guide: %s\n%.1f m horizontal · %s · %.1f m %s\n%s"%[_guide_name,planar.length(),direction,absf(offset.y),"above" if offset.y>.25 else ("below" if offset.y<-.25 else "vertical"),("Straight line only; raised marker, not a route." if _guide_marker_raised else "Straight line only; target ring, not a route.") if _guide_marker_wanted else "Straight line only; not a walking route."]

func _open_city_map() -> void:
	if freight != null: return
	_suspend_city_overview()
	if city_map_panel.visible: return
	if city_panel.visible: _close_city_layout(false)
	if roster_panel.visible: _close_roster()
	if update_panel.visible: _close_update(false)
	if snapshot_panel.visible: _close_snapshot()
	if panel.visible: _close()
	if card_panel.visible: _close_card()
	if directory_panel.visible: _close_directory()
	_refresh_city_map(false)
	city_map_panel.get_parent().show()
	city_map_panel.show()
	if city_map_buttons.has("central.archive"): city_map_buttons["central.archive"].grab_focus()
	else: city_map_return.grab_focus()

func _close_city_map(to_directory: bool = true) -> void:
	if city_search.visible: _close_city_search()
	city_map_panel.hide()
	city_map_panel.get_parent().hide()
	city_map.observe({},Vector3.ZERO,Vector3.FORWARD,false)
	_city_map_base_text=""
	if to_directory:
		_open_directory()
		city_map_entry.grab_focus()

func _city_destination(id: String) -> Vector3:
	var destination := City.START
	if id == "courtyard":
		destination = City.COURTYARD_START
	elif id != "arrival":
		var match_building: Dictionary = {}
		for building in city.registry.get("buildings",[]):
			if building.id == id: match_building = building
		if match_building.is_empty() or not city.kiosks.has(match_building.service): return Vector3.INF
		destination = city.kiosks[match_building.service]+Vector3(0,0.9,1.0)
	return destination

func _travel_city_kiosk(id: String) -> void:
	city_overview.set_overview(false)
	if not city_map_panel.visible: return
	var destination:=_city_destination(id)
	if not destination.is_finite(): return
	# The renderer accepts only exact fixed approaches. Check real physics
	# before moving; an obstructed approach never clips through geometry.
	if not _city_approach_clear(destination):
		city_map_text.text = "Travel refused: the selected approach is obstructed. Use the normal directory or walk."
		if city_search.visible: city_search.refuse(city_map_text.text)
		return
	_visit_city_approach(destination)
	_close_city_map(false)
	directory_button.grab_focus()

func _city_approach_clear(destination: Vector3) -> bool:
	return not walker.test_move(Transform3D(Basis.IDENTITY,destination),Vector3.ZERO,null,0.001,true)

func _visit_city_approach(destination: Vector3) -> void:
	if freight != null: return
	walker.position = destination
	walker.rotation = Vector3.ZERO
	walker.velocity = Vector3.ZERO
	_update_room()

## Counts-only owner-selected census at the existing physical Crew gallery.
func _build_census() -> void:
	census_panel = VBoxContainer.new()
	roster_panel.add_child(census_panel)
	census_status = Label.new()
	census_status.custom_minimum_size.x = 400
	census_status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	census_panel.add_child(census_status)
	census_choose = Button.new()
	census_choose.text = "Choose Electron civilization report…"
	_connect_mall_button(census_choose, _choose_census)
	census_panel.add_child(census_choose)
	census_read = Button.new()
	census_read.text = "Read selected report"
	_connect_mall_button(census_read, _read_census)
	census_read.disabled = true
	census_panel.add_child(census_read)
	census_back = Button.new()
	census_back.text = "Back to imported roster"
	_connect_mall_button(census_back, _back_census)
	census_panel.add_child(census_back)
	var stops: Array[Control] = [census_choose,census_read,census_back]
	for i in stops.size():
		var following := stops[(i+1)%stops.size()]
		stops[i].focus_next = stops[i].get_path_to(following)
		following.focus_previous = following.get_path_to(stops[i])
	census_panel.hide()

func _open_census() -> void:
	if freight != null: return
	if not roster_panel.visible or crew_live_panel.visible or census_panel.visible or roster_chooser != null: return
	roster_list.hide()
	roster_actions.hide()
	roster_status.hide()
	census_panel.show()
	census_status.text = "Civilization census · choose an explicitly exported Electron report. No data read until you confirm; no live access, identities or task activity."
	census_choose.grab_focus()

func _reset_census() -> void:
	if census_chooser != null:
		census_chooser.queue_free()
		census_chooser = null
	census_path = ""
	census_read.disabled = true
	census_status.text = ""
	census_panel.hide()
	roster_status.show()
	roster_list.show()
	roster_actions.show()

func _back_census() -> void:
	_reset_census()
	census_entry.grab_focus()

func _choose_census() -> void:
	if not census_panel.visible or census_chooser != null: return
	# Drop any old report before choosing a new file.
	census_path = ""
	census_read.disabled = true
	census_status.text = "Choose one local civilization JSON file. No report is being displayed."
	var chooser := FileDialog.new()
	census_chooser = chooser
	chooser.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	chooser.access = FileDialog.ACCESS_FILESYSTEM
	chooser.filters = PackedStringArray(["*.json ; Civilization report"])
	chooser.use_native_dialog = true
	add_child(chooser)
	chooser.file_selected.connect(func(path: String) -> void:
		if census_chooser != chooser: return
		census_chooser = null
		chooser.queue_free()
		if not census_panel.visible: return
		census_path = path
		census_status.text = "A report file is selected. Press Read selected report to inspect its aggregate counts."
		census_read.disabled = false
		census_read.grab_focus())
	chooser.canceled.connect(func() -> void:
		if census_chooser != chooser: return
		census_chooser = null
		chooser.queue_free()
		census_choose.grab_focus())
	chooser.popup_centered_ratio(.8)

func _read_census() -> void:
	if not census_panel.visible or census_path.is_empty() or census_read.disabled: return
	var path := census_path
	census_path = ""
	census_read.disabled = true
	var report := Census.read_selected(path)
	census_status.text = report.error if report.has("error") else Census.describe(report)
	census_choose.grab_focus()

## Independent accessible view control; never changes the visitor or grants
## kiosk interactions. Hide it in rooms and while another panel owns input.
func _overview_available() -> bool:
	return city_overview.available() and not (_session_review_open() or panel.visible or card_panel.visible or directory_panel.visible or snapshot_panel.visible or roster_panel.visible or update_panel.visible or city_panel.visible or city_map_panel.visible)

func _suspend_city_overview() -> void:
	city.apply_memory_shelves(false)
	city.apply_work_console("")
	city.apply_technology_racks(false)
	city.apply_agent_cubicles(false)
	_hide_guide_marker()
	_restore_guide_focus()
	_suspend_atrium_lighting()
	_suspend_transit_detail()
	_suspend_central_surfaces()
	room_ambience.disable()
	ambience_controls.hide()
	city_overview.set_overview(false)
	story_controls.hide()
	overview_button.hide()
	atmosphere_button.hide()
	warm_palette_button.hide()
	mist_button.hide()
	_clear_mist_focus()
	city_atmosphere.set_mist_context(false)
	fov_controls.hide()
	quality_controls.hide()
	lift_controls.hide()
	warm_palette_button.focus_next = NodePath()
	directory_button.focus_next = NodePath()

func _update_overview_button() -> void:
	var camera_available := _overview_available()
	var light_available: bool = city_atmosphere.outside() and not (_session_review_open() or panel.visible or card_panel.visible or directory_panel.visible or snapshot_panel.visible or roster_panel.visible or update_panel.visible or city_panel.visible or city_map_panel.visible)
	if not camera_available:
		city_overview.set_overview(false)
		overview_button.hide()
		directory_button.focus_next = NodePath()
	else:
		overview_button.show()
		directory_button.focus_next = directory_button.get_path_to(overview_button)
		overview_button.focus_previous = overview_button.get_path_to(directory_button)
	atmosphere_button.visible = light_available
	warm_palette_button.visible = light_available
	warm_palette_button.text = "City palette: Hotel" if city_atmosphere.warm() else "City palette: Classic"
	atmosphere_button.text = "Local-time light: on" if city_atmosphere.enabled() else "Local-time light: off"
	if light_available:
		var prior := overview_button if camera_available else directory_button
		prior.focus_next = prior.get_path_to(atmosphere_button)
		atmosphere_button.focus_previous = atmosphere_button.get_path_to(prior)
		atmosphere_button.focus_next = atmosphere_button.get_path_to(warm_palette_button)
		warm_palette_button.focus_previous = warm_palette_button.get_path_to(atmosphere_button)
	else:
		overview_button.focus_next = NodePath()
	# The conventional camera row is available only in Central's active
	# first-person view. No panel, overview or unrelated camera can change it.
	fov_controls.visible = camera_available and not city_overview.active() and get_viewport().get_camera_3d() == first_person_camera
	quality_controls.visible = fov_controls.visible
	if quality_controls.visible: _update_quality_label()
	if fov_controls.visible:
		warm_palette_button.focus_next = warm_palette_button.get_path_to(fov_narrow)
		fov_narrow.focus_previous = fov_narrow.get_path_to(warm_palette_button)
	else:
		warm_palette_button.focus_next = NodePath()
	mist_button.visible=_mist_available()
	city_atmosphere.set_mist_context(mist_button.visible)
	var caption := "Mist: soft" if city_atmosphere.mist() else "Mist: off"
	if mist_button.text!=caption:
		mist_button.text=caption
		mist_button.accessibility_name="Outdoor cosmetic depth mist "+("soft, on" if city_atmosphere.mist() else "off")
	_clear_mist_focus()
	if mist_button.visible:
		var previous: Control=turn_reset if fov_controls.visible else warm_palette_button
		previous.focus_next=previous.get_path_to(mist_button)
		mist_button.focus_previous=mist_button.get_path_to(previous)
		# The visual control sits in the outdoor row, but must not wrap
		# into the FOV/AA/turn chain again. Explicitly close the HUD ring.
		mist_button.focus_next=mist_button.get_path_to(archive_button)
		archive_button.focus_previous=archive_button.get_path_to(mist_button)

func _clear_mist_focus() -> void:
	if turn_reset.focus_next==turn_reset.get_path_to(mist_button): turn_reset.focus_next=NodePath()
	if warm_palette_button.focus_next==warm_palette_button.get_path_to(mist_button): warm_palette_button.focus_next=NodePath()
	if archive_button.focus_previous==archive_button.get_path_to(mist_button): archive_button.focus_previous=NodePath()
	mist_button.focus_previous=NodePath()
	mist_button.focus_next=NodePath()

func _update_fov_label() -> void:
	fov_label.text = "FOV %d°" % roundi(first_person_camera.fov)
	fov_label.accessibility_name = "First-person field of view %d degrees, session only" % roundi(first_person_camera.fov)

func _set_first_person_fov(value: Variant) -> bool:
	# Only this existing perspective camera is changed. Nothing is persisted.
	if not fov_controls.is_visible_in_tree() or not _overview_available() or city_overview.active() or get_viewport().get_camera_3d() != first_person_camera:
		return false
	if not (value is int or value is float): return false
	var angle := float(value)
	if not is_finite(angle) or angle < MIN_FIRST_PERSON_FOV or angle > MAX_FIRST_PERSON_FOV or fmod(angle - MIN_FIRST_PERSON_FOV, FOV_STEP) != 0.0:
		return false
	first_person_camera.fov = angle
	_update_fov_label()
	return true

## Session-only Q/E keyboard comfort. The control is adjustable at the
## existing Central first-person settings; its rate applies to the same
## visitor everywhere that first-person movement is already available.
func _turn_available() -> bool:
	return freight==null and turn_cycle.is_visible_in_tree() and _overview_available() and not city_overview.active() and not dream.running and not expedition.running and get_viewport().get_camera_3d()==first_person_camera

func _set_turn_mode(value: Variant) -> bool:
	if not _turn_available() or not value is int or value<0 or value>=TURN_RATES.size(): return false
	_turn_mode=value
	_update_turn_label()
	return true

func _update_turn_label() -> void:
	turn_cycle.text="Q/E: "+TURN_LABELS[_turn_mode]
	turn_cycle.accessibility_name="Q/E keyboard turning: %s, %d degrees per second, session only. Select to cycle."%[TURN_LABELS[_turn_mode],roundi(rad_to_deg(TURN_RATES[_turn_mode]))]

## Rendering preference applies only to the existing root 3D viewport.
## No renderer switch, hardware detection, autoscaling, or stored preference.
func _quality_available() -> bool:
	return is_instance_valid(_quality_viewport) and quality_controls.is_visible_in_tree() and _overview_available() and not city_overview.active() and get_viewport().get_camera_3d() == first_person_camera

func _set_city_msaa(value: Variant) -> bool:
	if not _quality_available() or not value is int: return false
	match value:
		Viewport.MSAA_DISABLED: return _apply_city_msaa(Viewport.MSAA_DISABLED)
		Viewport.MSAA_2X: return _apply_city_msaa(Viewport.MSAA_2X)
		Viewport.MSAA_4X: return _apply_city_msaa(Viewport.MSAA_4X)
	return false

func _reset_city_msaa() -> void:
	if _quality_available(): _apply_city_msaa(_quality_default)

func _apply_city_msaa(mode: Viewport.MSAA) -> bool:
	if _quality_viewport.msaa_3d != mode:
		# Another host can change viewport settings. Never restore over a newer
		# unrelated mode; remember the actual setting before claiming ownership.
		if not _quality_owned or _quality_viewport.msaa_3d != _quality_last:
			_quality_restore = _quality_viewport.msaa_3d
		_quality_viewport.msaa_3d = mode
		_quality_last = mode
		_quality_owned = _quality_viewport.msaa_3d == mode
	_update_quality_label()
	return _quality_viewport.msaa_3d == mode

func _update_quality_label() -> void:
	var mode := "Other"
	match _quality_viewport.msaa_3d:
		Viewport.MSAA_DISABLED: mode = "Off"
		Viewport.MSAA_2X: mode = "2x"
		Viewport.MSAA_4X: mode = "4x"
		Viewport.MSAA_8X: mode = "8x"
	var caption := "3D AA: " + mode
	if quality_label.text != caption:
		quality_label.text = caption
		quality_label.accessibility_name = "Current 3D antialiasing viewport setting: " + mode + ", session only"

func _exit_tree() -> void:
	if is_instance_valid(local_ai_inventory): local_ai_inventory.cancel_owner(self)
	if _quality_owned and is_instance_valid(_quality_viewport) and _quality_viewport.msaa_3d == _quality_last:
		_quality_viewport.msaa_3d = _quality_restore

func _mist_available() -> bool:
	return freight==null and main_hud.is_visible_in_tree() and city_atmosphere.outside() and not (dream.running or expedition.running or city_overview.active() or _session_review_open() or panel.visible or card_panel.visible or directory_panel.visible or snapshot_panel.visible or roster_panel.visible or update_panel.visible or city_panel.visible or city_map_panel.visible) and get_viewport().get_camera_3d()==first_person_camera

func _toggle_city_mist() -> void:
	if not mist_button.is_visible_in_tree() or not _mist_available(): return
	city_atmosphere.set_mist(not city_atmosphere.mist())
	_update_overview_button()

func _toggle_city_atmosphere() -> void:
	if not atmosphere_button.visible: return
	city_atmosphere.set_enabled(not city_atmosphere.enabled())
	_update_overview_button()

func _toggle_city_palette() -> void:
	if not warm_palette_button.visible: return
	city_atmosphere.set_warm(not city_atmosphere.warm())
	_update_overview_button()

func _toggle_overview() -> void:
	if not _overview_available(): return
	city_overview.toggle()


func _story_available() -> bool:
	return expedition.running and not (city_overview.active() or _session_review_open() or panel.visible or card_panel.visible or directory_panel.visible or snapshot_panel.visible or roster_panel.visible or update_panel.visible or city_panel.visible or city_map_panel.visible)

func _update_story() -> void:
	var available := _story_available()
	expedition.story_tick(Time.get_ticks_msec(),walker.position,not available)
	story_controls.visible=available
	if not available: return
	var active: bool=expedition.story.enabled
	story_toggle.text="Fictional supplies: on" if active else "Fictional supplies: off"
	story_calm.visible=active
	story_calm.text="Calm visuals: on" if expedition.story.calm else "Calm visuals: off"
	story_collect.visible=active
	story_use.visible=active
	var description: String=expedition.story.text()
	if story_status.text!=description: story_status.text=description
	var ring: Array[Control]=[directory_button,story_toggle]
	if active: ring.append_array([story_calm,story_collect,story_use])
	for i in ring.size():
		var next := ring[(i+1)%ring.size()]
		ring[i].focus_next=ring[i].get_path_to(next)
		if next!=directory_button: next.focus_previous=next.get_path_to(ring[i])

func _toggle_story() -> void:
	if not _story_available(): return
	if expedition.story.enabled: expedition.story_disable()
	else: expedition.story_enable(Time.get_ticks_msec())
	_update_story()

func _calm_story() -> void:
	if not _story_available(): return
	expedition.story_calm()
	_update_story()

func _collect_story() -> void:
	if not _story_available(): return
	expedition.story_collect(walker.position)
	_update_story()

func _use_story() -> void:
	if not _story_available(): return
	expedition.story.use_supply()
	_update_story()

## Two fixed light-only quality choices, exclusively for the ordinary
## Atrium visitor. Never affect the global world/camera environment.
func _atrium_lighting_available() -> bool:
	var at: Vector3=walker.position
	return freight==null and active_room=="atrium" and at.is_finite() and absf(at.x)<9.0 and at.z>=5.0 and at.z<=27.0 and at.y>=.55 and at.y<=1.25 and main_hud.is_visible_in_tree() and get_viewport().get_camera_3d()==first_person_camera and not (dream.running or expedition.running or city_overview.active() or _session_review_open() or panel.visible or card_panel.visible or directory_panel.visible or snapshot_panel.visible or roster_panel.visible or update_panel.visible or city_panel.visible or city_map_panel.visible or census_panel.visible)

func _update_atrium_light_label() -> void:
	atrium_light_cycle.text="Atrium light: "+ATRIUM_LIGHT_LABELS[_atrium_light_mode]
	atrium_light_cycle.accessibility_name="Atrium lighting: "+["Original, no added lights","Warm, two downlights without shadows","Detail shadows, two downlights with real-time shadows"][_atrium_light_mode]+". Session only. Select to cycle."

func _set_atrium_light_mode(value: Variant) -> bool:
	if not atrium_light_controls.is_visible_in_tree() or not _atrium_lighting_available() or not value is int or value<0 or value>=ATRIUM_LIGHT_LABELS.size(): return false
	if not atrium.apply_accent_lighting(value,true): return false
	_atrium_light_mode=value
	_update_atrium_light_label()
	return true

## Surface detail is intentionally explicit until a real desktop GPU has
## been visually profiled; do not infer performance from renderer selection.
func _update_atrium_surface_label() -> void:
	var blocked:=not Atrium.Surfaces.available()
	var caption:="Surfaces: Lightweight"
	if _atrium_surface_detail:
		caption="Surfaces: High requested" if atrium._terrazzo_texels==0 else ("Surfaces: High detail · 512" if atrium._terrazzo_texels==512 else "Surfaces: High · 256 fallback")
	var spoken:="Atrium surfaces: "+("high detail mapped materials and rounded architectural edges" if _atrium_surface_detail else "lightweight original materials and geometry")+". "+("Unavailable in low-power mode or renderer." if blocked else "Session only. Select to toggle.")
	if _atrium_surface_detail and atrium._terrazzo_texels!=0:
		spoken+=" Terrazzo maps: 512-square original baked textures." if atrium._terrazzo_texels==512 else " Terrazzo maps: original 256-square fallback; baked family unavailable."
	var tooltip:="Original meter-scale PBR materials and rounded architectural edges. Lightweight restores original visuals."
	if _atrium_surface_detail and atrium._terrazzo_texels!=0:
		tooltip+=" Terrazzo: verified 512-square baked maps." if atrium._terrazzo_texels==512 else " Terrazzo: original 256-square maps; verified baked family unavailable."
	if atrium_surface_toggle.tooltip_text!=tooltip: atrium_surface_toggle.tooltip_text=tooltip
	if atrium_surface_toggle.disabled!=blocked: atrium_surface_toggle.disabled=blocked
	if atrium_surface_toggle.text!=caption: atrium_surface_toggle.text=caption
	if atrium_surface_toggle.accessibility_name!=spoken: atrium_surface_toggle.accessibility_name=spoken

func _set_atrium_surface_detail(value: Variant) -> bool:
	if not value is bool or not atrium_light_controls.is_visible_in_tree() or not _atrium_lighting_available() or dream_pending or expedition_pending or (value and not Atrium.Surfaces.available()): return false
	if not atrium.apply_surface_detail(value,true): return false
	_atrium_surface_detail=value
	_update_atrium_surface_label()
	return true

func _clear_atrium_light_focus() -> void:
	if directory_button.focus_next==directory_button.get_path_to(atrium_light_cycle): directory_button.focus_next=NodePath()
	if archive_button.focus_previous in [archive_button.get_path_to(atrium_surface_toggle),archive_button.get_path_to(atrium_light_reset)]: archive_button.focus_previous=NodePath()
	atrium_light_cycle.focus_previous=NodePath()
	atrium_light_cycle.focus_next=NodePath()
	atrium_light_reset.focus_previous=NodePath()
	atrium_light_reset.focus_next=NodePath()
	atrium_surface_toggle.focus_previous=NodePath()
	atrium_surface_toggle.focus_next=NodePath()

func _suspend_atrium_lighting() -> void:
	if not is_instance_valid(atrium_light_controls): return
	if atrium_light_controls.visible:
		atrium_light_controls.hide()
		_clear_atrium_light_focus()
	atrium.apply_accent_lighting(_atrium_light_mode,false)
	if not atrium.apply_surface_detail(_atrium_surface_detail,false):
		_atrium_surface_detail=false
		_update_atrium_surface_label()

func _update_atrium_lighting() -> void:
	if not is_instance_valid(atrium_light_controls): return
	if not _atrium_lighting_available():
		_suspend_atrium_lighting()
		return
	atrium_light_controls.show()
	atrium.apply_accent_lighting(_atrium_light_mode,true)
	if not atrium.apply_surface_detail(_atrium_surface_detail,true):
		_atrium_surface_detail=false
		atrium.apply_surface_detail(false,true)
	_update_atrium_surface_label()
	directory_button.focus_next=directory_button.get_path_to(atrium_light_cycle)
	atrium_light_cycle.focus_previous=atrium_light_cycle.get_path_to(directory_button)
	atrium_light_cycle.focus_next=atrium_light_cycle.get_path_to(atrium_light_reset)
	atrium_light_reset.focus_previous=atrium_light_reset.get_path_to(atrium_light_cycle)
	atrium_light_reset.focus_next=atrium_light_reset.get_path_to(atrium_surface_toggle if not atrium_surface_toggle.disabled else archive_button)
	atrium_surface_toggle.focus_previous=atrium_surface_toggle.get_path_to(atrium_light_reset) if not atrium_surface_toggle.disabled else NodePath()
	atrium_surface_toggle.focus_next=atrium_surface_toggle.get_path_to(archive_button) if not atrium_surface_toggle.disabled else NodePath()
	archive_button.focus_previous=archive_button.get_path_to(atrium_surface_toggle if not atrium_surface_toggle.disabled else atrium_light_reset)

## Explicit until native GPU quality has been measured. Own only the
## exact material/light resources, not the visitor or environment.
func _central_surfaces_available() -> bool:
	var at:Vector3=walker.position
	return freight==null and active_room=="city" and at.is_finite() and absf(at.x)<17.8 and at.z>City.THRESHOLD and at.z<City.COURTYARD_THRESHOLD and at.y>=.55 and at.y<=1.25 and not city.registry.is_empty() and main_hud.is_visible_in_tree() and get_viewport().get_camera_3d()==first_person_camera and not (dream.running or expedition.running or dream_pending or expedition_pending or city_overview.active() or _session_review_open() or panel.visible or card_panel.visible or directory_panel.visible or snapshot_panel.visible or roster_panel.visible or update_panel.visible or city_panel.visible or city_map_panel.visible or census_panel.visible)

func _curtain_surfaces_available() -> bool:
	var at:Vector3=walker.position
	return freight==null and active_room=="curtain" and City.in_curtain_annex(at) and at.y>=.55 and at.y<=1.25 and not city.registry.is_empty() and city.kiosks.has(City.CURTAIN_SERVICE) and main_hud.is_visible_in_tree() and get_viewport().get_camera_3d()==first_person_camera and not (dream.running or expedition.running or dream_pending or expedition_pending or city_overview.active() or _session_review_open() or panel.visible or card_panel.visible or directory_panel.visible or snapshot_panel.visible or roster_panel.visible or update_panel.visible or city_panel.visible or city_map_panel.visible or census_panel.visible)

func _update_central_surface_label() -> void:
	var curtain:=_surface_control_room=="curtain"
	var blocked:bool=not City.TransitSurfaces.available() or (curtain and city._curtain_models.size()!=42)
	var selected:=_curtain_surface_detail if curtain else _central_surface_detail
	var prefix:="Curtain surfaces: " if curtain else "City surfaces: "
	var caption:=prefix+("High detail" if selected else ("Lightweight (retry high)" if curtain and _curtain_surface_refused and not blocked else "Lightweight"))
	var details:="original mapped fabric and brass with existing hall shadows" if curtain else "high detail materials and two shadow-casting street lights"
	var spoken:=prefix+(details if selected else "lightweight original materials and lighting")+". "+("Unavailable: low-power mode, renderer or original assets." if blocked else "Session only. Select to toggle.")
	if curtain and _curtain_surface_refused and not blocked: spoken+=" High detail refused; original visuals retained. Retry only after restoring the original assets or ownership."
	if central_surface_toggle.disabled!=blocked: central_surface_toggle.disabled=blocked
	if central_surface_toggle.text!=caption: central_surface_toggle.text=caption
	if central_surface_toggle.accessibility_name!=spoken: central_surface_toggle.accessibility_name=spoken
	var tooltip:="Optional "+details+". Session only. Lightweight restores original visuals."
	if curtain and _curtain_surface_refused: tooltip+=" High detail refused; original assets or ownership did not match."
	if central_surface_toggle.tooltip_text!=tooltip: central_surface_toggle.tooltip_text=tooltip

func _toggle_context_surfaces() -> void:
	if _surface_control_room=="city": _set_central_surface_detail(not _central_surface_detail)
	elif _surface_control_room=="curtain": _set_curtain_surface_detail(not _curtain_surface_detail)

func _set_central_surface_detail(value:Variant) -> bool:
	if not value is bool or _surface_control_room!="city" or not central_surface_controls.is_visible_in_tree() or not _central_surfaces_available() or (value and not City.TransitSurfaces.available()): return false
	if not city.apply_central_high(value,true): return false
	_central_surface_detail=value
	_update_central_surface_label()
	return true

func _set_curtain_surface_detail(value:Variant) -> bool:
	if not value is bool or _surface_control_room!="curtain" or not central_surface_controls.is_visible_in_tree() or not _curtain_surfaces_available() or (value and not City.TransitSurfaces.available()): return false
	if not city.apply_curtain_high(value,true):
		_curtain_surface_refused=true
		_curtain_surface_detail=false
		_update_central_surface_label()
		return false
	_curtain_surface_refused=false
	_curtain_surface_detail=value
	_update_central_surface_label()
	return true

func _clear_central_surface_focus() -> void:
	if archive_button.focus_next==archive_button.get_path_to(central_surface_toggle): archive_button.focus_next=NodePath()
	if card_button.focus_previous==card_button.get_path_to(central_surface_toggle): card_button.focus_previous=NodePath()
	central_surface_toggle.focus_previous=NodePath()
	central_surface_toggle.focus_next=NodePath()

func _suspend_central_surfaces() -> void:
	if not is_instance_valid(central_surface_controls): return
	central_surface_controls.hide()
	_surface_control_room=""
	_clear_central_surface_focus()
	if not city.apply_central_high(_central_surface_detail,false): _central_surface_detail=false
	if not city.apply_curtain_high(_curtain_surface_detail,false): _curtain_surface_detail=false
	_update_central_surface_label()

## Simple base asset refinement inside the real Memory reading annex.
## The four high-detail choices, functional routes and profile stay intact.
func _ordinary_annex_view() -> bool:
	return freight==null and main_hud.is_visible_in_tree() and get_viewport().get_camera_3d()==first_person_camera and not (dream.running or expedition.running or dream_pending or expedition_pending or city_overview.active() or _session_review_open() or panel.visible or card_panel.visible or directory_panel.visible or snapshot_panel.visible or roster_panel.visible or update_panel.visible or city_panel.visible or city_map_panel.visible or census_panel.visible)

func _update_memory_shelves() -> void:
	if not is_instance_valid(city): return
	var eligible:bool=active_room=="memory" and City.in_memory(walker.global_position) and _ordinary_annex_view()
	city.apply_memory_shelves(eligible)

func _update_work_console() -> void:
	if not is_instance_valid(city): return
	var service:=""
	if active_room=="research" and City.in_research_annex(walker.global_position) and _ordinary_annex_view(): service=City.RESEARCH_SERVICE
	elif active_room=="enterprise" and City.in_enterprise_annex(walker.global_position) and _ordinary_annex_view(): service=City.ENTERPRISE_SERVICE
	city.apply_work_console(service)

func _update_technology_racks() -> void:
	if not is_instance_valid(city):return
	var eligible:bool=active_room=="technology" and City.in_technology(walker.global_position) and _ordinary_annex_view()
	city.apply_technology_racks(eligible)

func _update_agent_cubicles() -> void:
	if not is_instance_valid(city):return
	var eligible:bool=active_room=="agent" and City.in_agent_annex(walker.global_position) and _ordinary_annex_view()
	city.apply_agent_cubicles(eligible)

func _update_central_surfaces() -> void:
	if not is_instance_valid(central_surface_controls): return
	var central:=_central_surfaces_available()
	var curtain:=_curtain_surfaces_available()
	if not central and not curtain:
		_suspend_central_surfaces()
		return
	_surface_control_room="city" if central else "curtain"
	if not city.apply_central_high(_central_surface_detail,central):
		_central_surface_detail=false
		city.apply_central_high(false,central)
	if not city.apply_curtain_high(_curtain_surface_detail,curtain):
		_curtain_surface_refused=curtain and City.TransitSurfaces.available()
		_curtain_surface_detail=false
		city.apply_curtain_high(false,curtain)
	_update_central_surface_label()
	central_surface_controls.show()
	if central_surface_toggle.disabled:
		_clear_central_surface_focus()
		return
	# Preserve the existing FOV/AA/turn/mist chain.
	archive_button.focus_next=archive_button.get_path_to(central_surface_toggle)
	central_surface_toggle.focus_previous=central_surface_toggle.get_path_to(archive_button)
	central_surface_toggle.focus_next=central_surface_toggle.get_path_to(card_button)
	card_button.focus_previous=card_button.get_path_to(central_surface_toggle)

## Session-only original station wall detail, independent of AA and
## other world settings. Never displace the existing lift control.
func _transit_detail_available() -> bool:
	var at:Vector3=walker.position
	return freight==null and active_room=="transit" and City.in_transit_lift_hall(at) and at.y>=.55 and at.y<=1.25 and not city.registry.is_empty() and city.kiosks.has(City.TRANSIT_SERVICE) and main_hud.is_visible_in_tree() and get_viewport().get_camera_3d()==first_person_camera and not (dream.running or expedition.running or dream_pending or expedition_pending or city_overview.active() or _session_review_open() or panel.visible or card_panel.visible or directory_panel.visible or snapshot_panel.visible or roster_panel.visible or update_panel.visible or city_panel.visible or city_map_panel.visible or census_panel.visible)

func _update_transit_detail_label() -> void:
	var caption:String=TRANSIT_QUALITY_LABELS[_transit_quality_mode]
	var spoken:String="Station visuals: "+["original lightweight","original enamel and bronze Wall detail","High detail mapped materials and rounded fixture frames"][_transit_quality_mode]+". Session only. "+("Select to cycle Original, Wall detail, High detail." if City.TransitSurfaces.available() else "High detail unavailable in low-power mode or renderer. Select to cycle Original and Wall detail.")
	if transit_detail_toggle.text!=caption: transit_detail_toggle.text=caption
	if transit_detail_toggle.accessibility_name!=spoken: transit_detail_toggle.accessibility_name=spoken

func _cycle_transit_quality() -> void:
	var next:=(_transit_quality_mode+1)%TRANSIT_QUALITY_LABELS.size()
	if next==2 and not City.TransitSurfaces.available(): next=0
	_set_transit_quality(next)

## The original boolean wall-detail operation remains available to old
## callers, with no change to its low-resource behavior.
func _set_transit_detail(value: Variant) -> bool:
	return value is bool and _set_transit_quality(1 if value else 0)

func _set_transit_quality(value: Variant) -> bool:
	if not value is int or value<0 or value>=TRANSIT_QUALITY_LABELS.size() or not transit_detail_controls.is_visible_in_tree() or not _transit_detail_available(): return false
	if value==2:
		if not City.TransitSurfaces.available(): return false
		if not city.apply_transit_detail(true,true) or not city.apply_transit_high(true,true):
			city.apply_transit_high(false,true)
			if _transit_quality_mode==2: _transit_quality_mode=1
			if not city.apply_transit_detail(_transit_detail_enabled,true):
				_transit_quality_mode=0
				city.apply_transit_detail(false,true)
			_update_transit_detail_label()
			return false
	else:
		city.apply_transit_high(false,true)
		if not city.apply_transit_detail(value==1,true):
			_transit_quality_mode=0
			city.apply_transit_detail(false,true)
			_update_transit_detail_label()
			return false
	_transit_quality_mode=value
	_update_transit_detail_label()
	return true

func _suspend_transit_detail() -> void:
	if not is_instance_valid(transit_detail_controls): return
	transit_detail_controls.hide()
	if directory_button.focus_next==directory_button.get_path_to(transit_detail_toggle): directory_button.focus_next=NodePath()
	if archive_button.focus_previous==archive_button.get_path_to(transit_detail_toggle): archive_button.focus_previous=NodePath()
	if lift_button.focus_next==lift_button.get_path_to(transit_detail_toggle): lift_button.focus_next=NodePath()
	transit_detail_toggle.focus_previous=NodePath()
	transit_detail_toggle.focus_next=NodePath()
	city.apply_transit_detail(_transit_detail_enabled,false)
	if not city.apply_transit_high(_transit_quality_mode==2,false):
		_transit_quality_mode=1
		_update_transit_detail_label()

func _update_transit_detail() -> void:
	if not is_instance_valid(transit_detail_controls): return
	if not _transit_detail_available():
		_suspend_transit_detail()
		return
	if not city.apply_transit_detail(_transit_detail_enabled,true):
		city.apply_transit_high(false,true)
		city.apply_transit_detail(false,true)
		_transit_quality_mode=0
	elif _transit_quality_mode==2 and not city.apply_transit_high(true,true):
		_transit_quality_mode=1
	_update_transit_detail_label()
	# Preserve Directory -> Lift as the first station control. The
	# independent quality toggle follows it without replacing the route.
	transit_detail_controls.show()
	var previous:Control=lift_button if lift_controls.is_visible_in_tree() else directory_button
	previous.focus_next=previous.get_path_to(transit_detail_toggle)
	transit_detail_toggle.focus_previous=transit_detail_toggle.get_path_to(previous)
	transit_detail_toggle.focus_next=transit_detail_toggle.get_path_to(archive_button)
	archive_button.focus_previous=archive_button.get_path_to(transit_detail_toggle)

## Quiet original non-musical environmental sound, explicitly opt-in.
func _ambience_available() -> bool:
	return active_room in ["curtain","retail"] and main_hud.is_visible_in_tree() and get_window().visible and (DisplayServer.get_name()=="headless" or get_window().mode != Window.MODE_MINIMIZED) and not (city_overview.active() or _session_review_open() or panel.visible or card_panel.visible or directory_panel.visible or snapshot_panel.visible or roster_panel.visible or update_panel.visible or city_panel.visible or city_map_panel.visible)

func _update_ambience() -> void:
	if not is_instance_valid(ambience_controls): return
	var available:=_ambience_available()
	room_ambience.update_context(active_room,available)
	ambience_controls.visible=available
	if not available: return
	ambience_toggle.text="Room hum: on" if room_ambience.enabled else "Room hum: off"
	ambience_level.text="%d%% (mute)"%room_ambience.volume_percent if room_ambience.volume_percent==0 else "%d%%"%room_ambience.volume_percent
	directory_button.focus_next=directory_button.get_path_to(ambience_toggle)
	ambience_toggle.focus_previous=ambience_toggle.get_path_to(directory_button)
	ambience_toggle.focus_next=ambience_toggle.get_path_to(ambience_volume)
	ambience_volume.focus_previous=ambience_volume.get_path_to(ambience_toggle)
	ambience_volume.focus_next=ambience_volume.get_path_to(directory_button)

func _toggle_ambience() -> void:
	if not _ambience_available(): return
	room_ambience.update_context(active_room,true)
	room_ambience.set_enabled(not room_ambience.enabled)
	_update_ambience()

func _ambience_volume_changed(value: float) -> void:
	if not _ambience_available(): return
	room_ambience.set_volume(int(value))
	_update_ambience()

func _physical_recovery_available() -> bool:
	return freight==null and active_room=="memory" and main_hud.is_visible_in_tree() and get_viewport().get_camera_3d()==first_person_camera and not (dream.running or expedition.running or dream_pending or expedition_pending or city_overview.active() or _session_review_open() or panel.visible or card_panel.visible or directory_panel.visible or snapshot_panel.visible or roster_panel.visible or update_panel.visible or city_panel.visible or city_map_panel.visible or census_panel.visible) and city.can_use_recovery_cabinet(walker.global_position,-walker.global_transform.basis.z)

func _open_physical_recovery() -> void:
	if not _physical_recovery_available(): return
	# The existing panel opens empty. Snapshot read, preview and guarded
	# fixed-file restore remain separate explicit owner actions.
	_open_session_review(recovery_panel,null)

func _recovery_from_notebook() -> void:
	if not panel.visible: return
	_close()
	_open_session_review(recovery_panel,null)

func _recovery_from_retail() -> void:
	if session_panel!=retail_panel or not retail_panel.is_open(): return
	_close_retail()
	if retail_panel.is_open(): return
	_open_session_review(recovery_panel,retail_entry)

func _note_restored(text: String) -> void:
	# The recovery modal checks that no unsaved notebook draft exists.
	# Keep the existing local notebook editor synchronized after readback.
	saved_text=text
	note.editable=true
	note.text=text
	note.clear_undo_history()
	_show_save_state()
## The only valid source is the visible local directory in the ordinary
## first-person Archive/Atrium, with no foreign camera or other modal.
func _freight_available() -> bool:
	return freight == null and directory_panel.is_visible_in_tree() and get_viewport().get_camera_3d() == first_person_camera and active_room in ["archive","atrium"] and not (dream.running or expedition.running or dream_pending or expedition_pending or city_overview.active() or _session_review_open() or panel.visible or card_panel.visible or snapshot_panel.visible or roster_panel.visible or update_panel.visible or city_panel.visible or city_map_panel.visible or census_panel.visible)

func _update_freight_entry() -> void:
	if is_instance_valid(freight_entry): freight_entry.disabled = not _freight_available()

func _launch_freight() -> void:
	if not _freight_available():
		_update_freight_entry()
		return
	_close_directory()
	room_ambience.disable()
	_restore_guide_focus()
	mall_hud.hide()
	freight = Freight.new()
	freight.position = Vector3(0,200,0)
	freight.leave.connect(_land_freight.bind(freight))
	add_child(freight)
	_update_city_guide(0.0)

func _land_freight(expected: Freight) -> void:
	# A late old-flight leave must not close a newer flight. If a host
	# selected a foreign camera after launch, do not override it on exit.
	if not is_instance_valid(expected) or freight != expected: return
	expected.set_process_input(false)
	expected.set_physics_process(false)
	if get_viewport().get_camera_3d() == expected.chase:
		first_person_camera.make_current()
	expected.queue_free()
	freight = null
	mall_hud.show()
	_process(0.0)
	directory_button.grab_focus()
