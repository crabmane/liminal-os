extends Control

const Exact = preload("res://src/exact_text.gd")
const Calculator = preload("res://src/calculator.gd")
const DecimalSumPanel = preload("res://src/decimal_sum_panel.gd")
const Atlas = preload("res://src/atlas.gd")
const Map = preload("res://src/map.gd")
const Floor = preload("res://src/floor.gd")
const Concourse = preload("res://src/concourse.gd")
const RailDesk = preload("res://src/rail_desk.gd")
const Profile = preload("res://src/profile.gd")
const Demo = preload("res://src/demo_check.gd")
const Workbench = preload("res://src/workbench.gd")
const WorkerRun = preload("res://src/worker_run.gd")
const CrewChat = preload("res://src/crew_chat.gd")
const ReplyWait = preload("res://src/reply_wait.gd")
const Portraits = preload("res://src/portraits.gd")
const Providers = preload("res://src/providers.gd")
const LocalAIReview = preload("res://src/local_ai_review.gd")
const LocalAICatalogFit = preload("res://src/local_ai_catalog_fit.gd")
const LocalAIHost = preload("res://src/server_room.gd")
const RecoveryCheck = preload("res://src/recovery_check.gd")
const ElectronMemory = preload("res://src/electron_memory.gd")
const NoteLinks = preload("res://src/note_links.gd")
const CivilizationReport = preload("res://src/civilization_report.gd")
const CityDirectory = preload("res://src/city_directory.gd")
const RetailLayoutReview = preload("res://src/retail_layout_review.gd")
const TimeTrackerReview = preload("res://src/time_tracker_review.gd")
const TimeHistoryLink = preload("res://src/time_history_link.gd")
const PortableCounts = preload("res://src/portable_counts_review.gd")
const PortableCountsLink = preload("res://src/portable_counts_link.gd")
const CrewCard = preload("res://src/crew_card.gd")
const ScopedText = preload("res://src/scoped_text.gd")
const Usage = preload("res://src/usage_ledger.gd")
const CrewMemory = preload("res://src/crew_memory.gd")
const Afterhours = preload("res://src/afterhours.gd")
const DeadSignal = preload("res://src/dead_signal.gd")
const DeadSignalPanel = preload("res://src/dead_signal_panel.gd")
const CrossroadsPanel = preload("res://src/crossroads_panel.gd")
const AbyssalPanel = preload("res://src/abyssal_panel.gd")
const HandDown = preload("res://src/hand_down.gd")
const TeamReport = preload("res://src/team_report.gd")
const BoardClearing = preload("res://src/board_clearing.gd")
const PoolnetPanel = preload("res://src/poolnet_panel.gd")
const WorldPackagesPanel = preload("res://src/world_packages_panel.gd")
const SomniaPanel = preload("res://src/somnia_panel.gd")
const GuideCheckPanel = preload("res://src/guide_check_panel.gd")
const ColonyPanel = preload("res://src/colony_panel.gd")
const CapturePanel = preload("res://src/session_capture_panel.gd")
const WingsPanel = preload("res://src/wings_panel.gd")
const WorldRegistry = preload("res://src/world_registry.gd")
const Multiverse = preload("res://src/multiverse.gd")
const WorldWindow = preload("res://src/world_window.gd")
const CommunityRoom = preload("res://src/community_room.gd")
const DiscordStatus = preload("res://src/discord_status.gd")
const ToldScroll = preload("res://src/told_scroll.gd")
const UpdateChecker = preload("res://src/update_checker.gd")

var atlas := Atlas.new()
var world_registry := WorldRegistry.new()
var multiverse: RefCounted
var afterhours: RefCounted
var hand_down: RefCounted
var team_report: RefCounted
var board_clearing: RefCounted
var dead_signal: RefCounted
var dead_signal_panel: RefCounted
var crossroads_panel: RefCounted
var abyssal_panel: RefCounted
var poolnet_panel: RefCounted
var world_packages_panel: RefCounted
var somnia_panel: RefCounted
var colony_panel: RefCounted
var capture_panel := CapturePanel.new()
var guide_check_panel: RefCounted
var wings_panel: RefCounted
var world_window: Control
var world_button: Button
var floor_button: Button
var world_clock: Label
var keyboard_hint: Label
var showing_world := false
var traveler := "you"
var last_world_second := -1
var rail_desk: RefCounted
var profile: RefCounted
var workbench: RefCounted
var crew_chat: Node
var core: Node
var local_ai_scope: Callable
var local_ai_revoke: Callable
var open_chat := ""
var pending_model := ""
var pending_provider := "ollama"
var viewed_task := 0
## The crew member whose chat is under way, so that the status line can say how it ended.
var chatting := ""
## The model page of a queued task, drawn while another request ran: what draws it again once that ends.
var waiting_page := []
var portraits := {}
var map: Control
var floor_view: Control
var concourse_view: Control
var room_view: Control
var motion_button: Button
## Whether the computer itself is set to reduce motion. Godot knows on Windows and macOS; elsewhere it answers no.
var system_still := func() -> bool: return DisplayServer.accessibility_should_reduce_animation() == 1
## What the community room stands in front of.
var behind_room: Control
var time_label: Label
var title: Label
var info: Label
var status: Label
var features: VBoxContainer
var time_history_link: Control
var time_tracker_source: TextEdit
var time_tracker_result: Label
var time_tracker_reviewed := ""
var time_tracker_rejected := false
var portable_counts_link: Control
var portable_counts_source: TextEdit
var portable_counts_result: TextEdit
var portable_counts_review_button: Button
var portable_counts_rejected := false
var decimal_sum_panel: Control
var calculator_source: LineEdit
var calculator_result: Label
var calculator_last_evaluated := ""
var retail_layout_source: TextEdit
var retail_layout_summary: Label
var retail_layout_diagram: Control
var directory: OptionButton
var selected := "nexus"
var ride_epoch := 0
## Who arrived at a world and has not been reported yet.
var arrivals := PackedStringArray()
var wing := {}
var block := 0
var smoke: bool
var discord: Node
var discord_note: Label
var update_checker: Node
var update_open := false
var update_return_city := false
var update_return_title := ""
var update_return_info := ""

## Explicit process-local lightweight launch. No stored preferences are changed.
var pi_lightweight := false
var dream_radio := preload("res://src/dream_radio.gd").new()

func _ready() -> void:
	add_child(dream_radio)
	smoke = "--smoke" in OS.get_cmdline_user_args()
	core = get_node("/root/LiminalCore")
	if core.worker:
		queue_free()
		return
	pi_lightweight = "--pi-lightweight" in OS.get_cmdline_user_args()
	if pi_lightweight:
		Engine.max_fps = mini(Engine.max_fps, 30) if Engine.max_fps > 0 else 30
	profile = core.profile
	multiverse = Multiverse.new(profile,world_registry)
	rail_desk = RailDesk.new(profile,multiverse,core.workbench)
	workbench = core.workbench
	afterhours = Afterhours.new(profile,workbench)
	hand_down = HandDown.new(workbench,afterhours)
	team_report = TeamReport.new(profile,workbench,afterhours)
	board_clearing = BoardClearing.new(profile,workbench,afterhours)
	dead_signal = DeadSignal.new(profile)
	dead_signal_panel = DeadSignalPanel.new(profile,dead_signal)
	crossroads_panel = CrossroadsPanel.new(profile)
	abyssal_panel = AbyssalPanel.new(profile)
	poolnet_panel = PoolnetPanel.new(profile)
	world_packages_panel = WorldPackagesPanel.new(profile)
	somnia_panel = SomniaPanel.new(profile)
	colony_panel = ColonyPanel.new(profile,workbench)
	guide_check_panel = GuideCheckPanel.new(profile,workbench)
	wings_panel = WingsPanel.new(profile)
	discord = DiscordStatus.new(profile)
	discord.changed.connect(_discord_changed)
	add_child(discord)
	update_checker = UpdateChecker.new()
	update_checker.changed.connect(_update_changed)
	add_child(update_checker)
	crew_chat = core.crew_chat
	crew_chat.changed.connect(_chat_changed)
	# A desktop can be opened on a core that already has a chat under way.
	chatting = "" if crew_chat.on_task() else crew_chat.running
	core.job_settled.connect(_model_done)
	for name: String in CrewChat.ROLES: portraits[name] = Portraits.draw(name)
	# Tab and Shift+Tab leave a text box, as they leave every other control. Left alone, the engine
	# types a tab into the box, or does nothing in a read-only one, and the keyboard cannot reach
	# what comes after it. A box that keeps typed tabs says so and gives its own way out.
	get_tree().node_added.connect(_free_tab_key)
	_layout()
	_select("nexus")
	_set_time()
	_tick_world()
	var timer := Timer.new()
	timer.wait_time = 1
	timer.timeout.connect(_set_time)
	timer.timeout.connect(_tick_world)
	timer.timeout.connect(func() -> void: guide_check_panel.night.tick(self))
	timer.autostart = true
	add_child(timer)
	if smoke:
		_smoke.call_deferred()
	elif "--crew-http-smoke" in OS.get_cmdline_user_args():
		_crew_http_smoke.call_deferred()

func _free_tab_key(node: Node) -> void:
	if node is TextEdit and not node.has_meta("types_tabs"): node.tab_input_mode = false

func _notification(what: int) -> void:
	if poolnet_panel != null and what in [NOTIFICATION_APPLICATION_FOCUS_OUT, NOTIFICATION_APPLICATION_FOCUS_IN]:
		poolnet_panel.focus_changed(what == NOTIFICATION_APPLICATION_FOCUS_IN)
	if what == NOTIFICATION_APPLICATION_FOCUS_IN and is_instance_valid(time_label):
		_set_time()
		# The computer's own setting can have changed while another app was in front.
		_apply_motion()

func _layout() -> void:
	_apply_keyboard_focus()
	var frame := MarginContainer.new()
	add_child(frame)
	frame.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	for side: String in ["left", "right", "top", "bottom"]:
		frame.add_theme_constant_override("margin_" + side, 17)
	var base := VBoxContainer.new()
	frame.add_child(base)
	base.add_theme_constant_override("separation", 10)
	var bar := HBoxContainer.new()
	base.add_child(bar)
	var logo := _label("◈  LIMINAL OS  /  THE DREAM COLONY", 24, false)
	logo.modulate = Color("#eac7ff")
	logo.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bar.add_child(logo)
	time_label = _label("--:--:--", 18, false)
	# The clock stays on one line. A wrapping label in a row is given no width, so it wrapped
	# after every character and made the top bar taller than half the window.
	time_label.autowrap_mode = TextServer.AUTOWRAP_OFF
	bar.add_child(time_label)
	world_button = Button.new()
	world_button.text = "World Directory"
	var directory_key := InputEventKey.new()
	directory_key.keycode = KEY_F6
	var shortcut := Shortcut.new()
	shortcut.events = [directory_key]
	world_button.shortcut = shortcut
	world_button.pressed.connect(_world_panel)
	bar.add_child(world_button)
	var local := Button.new()
	floor_button = local
	local.text = "Local floor"
	bar.add_child(local)
	local.pressed.connect(func() -> void:
		if room_view.visible:
			_room_left()
			return
		if world_window.visible: return
		if concourse_view.visible:
			_select("hypernet")
			return
		floor_view.visible = not floor_view.visible
		map.visible = not floor_view.visible
		local.text = "Colony map" if floor_view.visible else "Local floor"
		if floor_view.visible: floor_view.grab_focus())
	var layout := HBoxContainer.new()
	layout.add_theme_constant_override("separation", 14)
	layout.size_flags_vertical = Control.SIZE_EXPAND_FILL
	base.add_child(layout)
	var left := VBoxContainer.new()
	left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	layout.add_child(left)
	map = Map.new()
	map.atlas = atlas
	map.size_flags_vertical = Control.SIZE_EXPAND_FILL
	map.district_selected.connect(_select)
	left.add_child(map)
	floor_view = Floor.new()
	floor_view.atlas = atlas
	floor_view.reduce_motion = still()
	floor_view.size_flags_vertical = Control.SIZE_EXPAND_FILL
	floor_view.room_opened.connect(_open_room)
	floor_view.hide()
	left.add_child(floor_view)
	concourse_view = Concourse.new()
	concourse_view.reduce_motion = still()
	concourse_view.size_flags_vertical = Control.SIZE_EXPAND_FILL
	concourse_view.used.connect(_concourse_used)
	concourse_view.hide()
	left.add_child(concourse_view)
	room_view = CommunityRoom.new()
	room_view.reduce_motion = still()
	room_view.low_effects = _effective_low_effects()
	room_view.size_flags_vertical = Control.SIZE_EXPAND_FILL
	room_view.left.connect(_room_left)
	room_view.walked.connect(func() -> void: world_packages_panel.walked(self))
	room_view.through.connect(func(id: String) -> void: world_packages_panel.through(self,id))
	room_view.hide()
	left.add_child(room_view)
	world_window = WorldWindow.new()
	_apply_effects()
	world_window.size_flags_vertical = Control.SIZE_EXPAND_FILL
	world_window.hide()
	left.add_child(world_window)
	var layers := HBoxContainer.new()
	left.add_child(layers)
	for name: String in map.layers.keys():
		var toggle := CheckButton.new()
		toggle.text = name
		toggle.button_pressed = map.layers[name]
		toggle.toggled.connect(func(active: bool) -> void: map.layers[name] = active; map.queue_redraw())
		layers.add_child(toggle)
	var side := VBoxContainer.new()
	side.custom_minimum_size.x = 360
	var card := PanelContainer.new()
	card.add_child(side)
	layout.add_child(card)
	directory = OptionButton.new()
	directory.accessibility_name = "District"
	directory.get_popup().accessibility_name = "Districts"
	side.add_child(directory)
	for d: Dictionary in atlas.data.districts:
		directory.add_item(d.n + "  " + d.name)
	directory.item_selected.connect(func(i: int) -> void: _select(atlas.data.districts[i].id))
	title = _label("", 22)
	# The heading names the panel that was just opened.
	title.accessibility_live = AccessibilityServer.LIVE_POLITE
	title.self_modulate = Color("#eac7ff")
	side.add_child(title)
	info = _label("", 15)
	info.self_modulate = Color("#c3c8e6")
	side.add_child(info)
	# A visible, non-interactive caption for key navigation in the world
	# directory, staff tools and the shared task board/form. Fixed controls only, never
	# draft titles, agent names or saved records.
	keyboard_hint = _label("Keyboard focus: Other control",15)
	keyboard_hint.focus_mode = Control.FOCUS_NONE
	keyboard_hint.hide()
	side.add_child(keyboard_hint)
	var scroll := ToldScroll.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	scroll.follow_focus = true
	side.add_child(scroll)
	features = VBoxContainer.new()
	features.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(features)
	var profile_label := "Read-only: another instance owns this profile or a writer lock remains." if profile.read_only else "Godot preview · Own local profile"
	if not profile.load_error.is_empty(): profile_label = profile.load_error
	status = _label(profile_label,14)
	features.child_entered_tree.connect(_say_input)
	# What an action led to is written here, so a screen reader says it when it changes.
	status.accessibility_live = AccessibilityServer.LIVE_POLITE
	base.add_child(status)

## What the engine leaves unsaid about an input. The list of a picker is a menu of its own and gets
## the picker's name. The engine gives a screen reader the rows of a wrapped text in the wrong order,
## so where one is running a text runs on to the side.
func _say_input(node: Node) -> void:
	if node is OptionButton: node.get_popup().accessibility_name = node.accessibility_name
	if node is TextEdit and AccessibilityServer.is_supported() and DisplayServer.accessibility_screen_reader_active() == 1: node.wrap_mode = TextEdit.LINE_WRAPPING_NONE

func _tick_world() -> void:
	if multiverse == null or world_window == null: return
	var now := Time.get_unix_time_from_system()
	var update: Dictionary = multiverse.reconcile(now,Time.get_ticks_msec()) if world_registry.valid else {"arrived":[]}
	var you: Dictionary = multiverse.visitor("you")
	var riding: bool = not you.ride.is_empty()
	var outside: bool = you.world != "mall" or riding
	# A community room stays up until it is left, whatever train comes in meanwhile.
	if outside != world_window.visible and not room_view.visible:
		world_window.visible = outside
		map.visible = not outside
		floor_view.hide()
		concourse_view.hide()
		floor_button.disabled = outside
		floor_button.text = "Local floor"
	if outside:
		var view: String = "eternal-transit" if riding else you.world
		var second := 0 if still() else floori(float(Time.get_ticks_msec()) / 1000.0)
		if view != world_window.view or riding != world_window.moving or (riding and second != last_world_second):
			world_window.view = view
			if view == "somnia": world_window.outpost = somnia_panel.store.layout()
			world_window.moving = riding
			world_window.second = second
			world_window.queue_redraw()
		last_world_second = second
	discord.enter("" if room_view.visible else ("eternal-transit" if riding else str(you.world)))
	for id: String in update.get("arrived",[]):
		arrivals.append("%s arrived at %s." % [multiverse.rider_label(id),world_registry.world(multiverse.visitor(id).world).get("name",multiverse.visitor(id).world)])
	# The stops of a ride across the colony pass over the line; news waits until it is over.
	if not arrivals.is_empty() and status.accessibility_live != AccessibilityServer.LIVE_OFF:
		status.text = " ".join(arrivals)
		arrivals.clear()
	if showing_world and not update.get("arrived",[]).is_empty():
		_world_panel()
	if showing_world and is_instance_valid(world_clock):
		world_clock.text = _ticket_line(traveler,now)
	world_button.tooltip_text = "F6 · World Directory\n" + _ticket_line("you",now)

func _ticket_line(id: String, now: float) -> String:
	if not world_registry.valid: return "World directory unavailable."
	var actor: Dictionary = multiverse.visitor(id)
	if actor.is_empty(): return ""
	var place: String = world_registry.world(actor.world).name
	if actor.ride.is_empty(): return "At " + place
	var stop: String = world_registry.world(actor.ride.to).name
	var seconds := ceili(multiverse.remaining(id,now,Time.get_ticks_msec()))
	return "On train from " + place + " to " + stop + " · %ds" % seconds

func _world_panel() -> void:
	_clear_details()
	showing_world = true
	title.text = "Multiverse World Directory"
	info.text = "Travel and journals are local. Train travel never starts, stops, or resets real work."
	if not world_registry.valid:
		features.add_child(_label("World registry unavailable. Use the original district directory."))
		_radio_entries()
		return
	var names := OptionButton.new()
	names.accessibility_name = "Traveler"
	features.add_child(names)
	_show_keyboard_hint()
	_name_keyboard_focus(names,"Traveler")
	var riders: Array = multiverse.rider_ids()
	if traveler not in riders: traveler = "you"
	var rider_name := func(id: String) -> String: return multiverse.rider_label(id) + ("" if multiverse.may_board(id) else " · off staff")
	for id: String in riders: names.add_item(rider_name.call(id))
	names.select(riders.find(traveler))
	names.item_selected.connect(func(i: int) -> void:
		traveler = riders[i]
		_world_panel())
	world_clock = _label(_ticket_line(traveler,Time.get_unix_time_from_system()),17)
	features.add_child(world_clock)
	if multiverse.unreadable:
		features.add_child(_label("The saved travel record uses a format this build cannot read. Travelers are shown at the mall and nothing will be saved over that record."))
	var actor: Dictionary = multiverse.visitor(traveler)
	if actor.ride.is_empty() and not multiverse.may_board(traveler): features.add_child(_label(multiverse.OFF_STAFF))
	elif actor.ride.is_empty():
		for stop: String in world_registry.connections(actor.world):
			var name: String = world_registry.world(stop).name
			_btn("Board to " + name, func() -> void:
				var result: Dictionary = multiverse.board(traveler,stop,Time.get_unix_time_from_system(),Time.get_ticks_msec())
				status.text = result.get("error","Journey saved.")
				_tick_world()
				_world_panel())
	else:
		var rider_id := traveler
		var started := float(actor.ride.started)
		_btn("Review cancellation",_confirm_travel_cancel.bind(rider_id,started))
	var goal: String = rail_desk.destination(traveler)
	if not goal.is_empty():
		var plan: Dictionary = rail_desk.preview_plan(traveler,goal)
		if plan.get("ok",false): features.add_child(_label(_journey_plan_text(plan)))
	_btn("Plan a destination",_journey_plan.bind(traveler))
	# The traveler's desk opens from here wherever they are. Riding the train is optional.
	_btn("Open ETERNAL TRANSIT carriage desk",_rail_workspace.bind(traveler))
	for id: String in riders:
		if id != "you": features.add_child(_label(rider_name.call(id) + " · " + _ticket_line(id,Time.get_unix_time_from_system())))
	# Each world's own room opens from here wherever the traveler is. Riding there is optional.
	_btn("SOMNIA field journal", _somnia)
	_btn("AFTERHOURS operations floor", _afterhours_floor)
	_btn("DEAD SIGNAL local review terminal", _dead_signal_terminal)
	_btn("CROSSROADS story depot", crossroads_panel.open.bind(self))
	_btn("ABYSSAL evidence archive", abyssal_panel.open.bind(self))
	_btn("POOLNET focus sanctuary", poolnet_panel.open.bind(self))
	_name_keyboard_focus(_btn("Shared Command Mode", _open_shared_tool.bind(_task_board)),"Shared Command Mode")
	_name_keyboard_focus(_btn("Shared Crew Quarters", _open_shared_tool.bind(_crew_roster)),"Shared Crew Quarters")
	_btn("Manage local crew identities", _custom_crew_panel)
	_btn("Community world manifests", world_packages_panel.open.bind(self))
	_btn("Shared Archive", _open_shared_tool.bind(_archive))
	_calculator_entry(true)
	_time_tracker_entry(true)
	if not multiverse.ledger.log.is_empty(): _btn("Journey log", _journey_log)
	_btn("Return to district tools", _select.bind(selected))
	_btn("Review Electron civilization report", _pick_civilization_report)
	_btn("Infinite City · cross-edition directory", _city_directory)
	_radio_entries()
	names.grab_focus()

## Read-only canonical city schematic. No 3D travel, position, identity
## import, shared profile, live observer or automatic tool action.
func _city_directory() -> void:
	_clear_details()
	title.text = "Infinite City · directory"
	info.text = "Godot 2D · fixed spatial reference only"
	var city := CityDirectory.read_bundled()
	if city.is_empty():
		features.add_child(_label("City registry unavailable or changed. No city shortcuts offered."))
		_btn("Back to World Directory",_world_panel).grab_focus()
		return
	features.add_child(_label("Central District, Memory notebook, Technology CORE, Agent crew, Research evidence, Enterprise operations, Retail catalogue, Curtain reflection, Transit station and Broadcast studio annexes · 3D source spaces; coordinates are 3D meters, not your 2D position. Courtyard, physical transfer stops, overhead camera and decoration saves are 3D only."))
	for building: Dictionary in city.buildings:
		features.add_child(_label("%s · X %d / Z %d" % [building.name,int(building.x),int(building.z)],18))
		match building.service:
			"archive": _btn("Open 2D local Archive",_open_shared_tool.bind(_archive))
			"core": features.add_child(_label("3D-only CORE observer; no live counts shown here."))
			"crew": _btn("Open 2D Crew Quarters",_open_shared_tool.bind(_crew_roster))
			"update": _btn("Open 2D System Update Center",_open_update_center.bind(true))
			"asset-catalogue":
				features.add_child(_label("3D-only Retail annex: verify reviewed bundled city assets and preview/save shared cosmetic seed. Not user filesystem or actual inventory. Generated aisle expedition is 3D-only."))
				_btn("Review pasted 3D Retail layout",_retail_layout_review)
			"reflection-journal": features.add_child(_label("Forgotten District · 3D-only Curtain Archive: personal local reflection journal. No shared AI memory or task evidence."))
			"broadcast-status": features.add_child(_label("3D-only Broadcast studio: explicit local connection snapshot, not stream metrics, no 2D reader."))
			"visitor-transfer": features.add_child(_label("Transit District · 3D-only visitor transfer station: fictional local ride, not the 2D train journeys or shared agent travel."))
			"operations-report":
				features.add_child(_label("3D-only Enterprise annex space; historical operations and workforce counts can also be reviewed in 2D. Not live or verified. No shared profile, approvals, dispatch or network."))
				_btn("Review portable operations / workforce",_portable_counts_panel.bind("city"))
			"evidence-review": features.add_child(_label("3D-only Research annex: session-only pasted source literal search and hash. No source fetch, AI, fact verification, or data sharing."))
			"crew-workplace": features.add_child(_label("3D-only Agent annex: existing read-only imported crew roster; no office assignment, employment controls or live presence. The 2D Crew Quarters above has its own profile."))
			"core-observer": features.add_child(_label("3D-only Technology annex: existing manual read-only CORE report. No device inventory or telemetry."))
			"notebook": features.add_child(_label("3D-only Memory annex: same local traveler notebook, no shared AI memory. The 2D Archive above has its own profile."))
	var planned := PackedStringArray()
	for district: Dictionary in city.districts:
		if district.status == "planned": planned.append(district.name)
	features.add_child(_label("Planned, not offered as destinations: " + ", ".join(planned)))
	features.add_child(_label("These are the existing 2D local tools; they neither travel nor synchronize profiles. F6 returns to World Directory."))
	_btn("Back to World Directory",_world_panel)
	for child: Node in features.get_children():
		if child is Button:
			child.grab_focus()
			break

## This is an explicitly pasted, unsigned layout snapshot, never the live 3D profile.
func _retail_layout_review() -> void:
	_clear_details()
	title.text = "Retail · portable layout review"
	info.text = "Godot 2D · read-only snapshot, not live or saved"
	if CityDirectory.read_bundled().is_empty():
		features.add_child(_label("City registry unavailable. No layout preview offered."))
		_btn("Back to City directory",_city_directory).grab_focus()
		return
	features.add_child(_label("Paste exact compact 3D layout JSON (v1, v2 or v3, 128 UTF-8 bytes max). No file access, save, travel or shared live state."))
	var named_retail_layout_source := TextEdit.new()
	named_retail_layout_source.accessibility_name = "Pasted portable 3D layout JSON"
	retail_layout_source = named_retail_layout_source
	retail_layout_source.tab_input_mode=false
	retail_layout_source.wrap_mode=TextEdit.LINE_WRAPPING_BOUNDARY
	retail_layout_source.custom_minimum_size.y=84
	var current_source := retail_layout_source
	retail_layout_source.text_changed.connect(func():
		if retail_layout_source == current_source: _retail_layout_changed())
	retail_layout_source.focus_entered.connect(func():
		if retail_layout_source == current_source: _retail_layout_invalidate())
	features.add_child(retail_layout_source)
	_btn("Review layout (read-only)",_retail_layout_show)
	retail_layout_diagram=RetailLayoutReview.new()
	retail_layout_diagram.accessibility_name="Top-down Retail schematic; exact coordinates and colors in following text"
	retail_layout_diagram.hide()
	features.add_child(retail_layout_diagram)
	retail_layout_summary=_label("")
	retail_layout_summary.accessibility_live=AccessibilityServer.LIVE_POLITE
	features.add_child(retail_layout_summary)
	_btn("Clear pasted layout",func():
		retail_layout_source.clear()
		retail_layout_source.clear_undo_history()
		_retail_layout_invalidate()
		retail_layout_source.grab_focus())
	_btn("Back to City directory",_city_directory)
	retail_layout_source.grab_focus()

func _retail_layout_invalidate() -> void:
	if not is_instance_valid(retail_layout_summary): return
	retail_layout_summary.text=""
	retail_layout_diagram.review({})
	retail_layout_diagram.hide()

func _retail_layout_changed() -> void:
	if not is_instance_valid(retail_layout_source): return
	_retail_layout_invalidate()
	var text:=retail_layout_source.text
	if text.length()>RetailLayoutReview.LIMIT or text.to_utf8_buffer().size()>RetailLayoutReview.LIMIT:
		retail_layout_source.text="!"
		retail_layout_source.clear_undo_history()
		retail_layout_summary.text="Input exceeds 128 UTF-8 bytes; paste the full bounded record again."

func _retail_layout_show() -> void:
	_retail_layout_invalidate()
	if CityDirectory.read_bundled().is_empty():
		retail_layout_summary.text="City registry unavailable. No layout preview offered."
		return
	var record:=RetailLayoutReview.decode(retail_layout_source.text)
	if record.is_empty():
		retail_layout_summary.text="Invalid or noncanonical pasted layout. No preview or save."
		return
	var lines:=PackedStringArray(["Unsigned pasted snapshot v%d · Seed %d · Decor %s · Furniture %s." % [record.version,record.seed,record.decor,record.retail],"Top-down Retail v1 room diagram only. Gold dot = fixed catalogue reference. Courtyard decoration is reported, not rendered. No collision or live position."])
	for row in RetailLayoutReview.bays(record.seed):
		lines.append("Bay %d · X %.1f / Z %.1f · %s" % [lines.size()-2,row.x,row.z,row.color])
	for row in RetailLayoutReview.furniture(record.retail):
		lines.append("Furniture · X %.1f / Z %.1f · %.1f × %.1f m" % [row.x,row.z,row.width,row.depth])
	retail_layout_summary.text="\n".join(lines)
	retail_layout_diagram.review(record)
	retail_layout_diagram.show()

# Read-only display of an explicitly selected, unsigned counts-only report.
func _pick_civilization_report() -> void:
	var chooser := FileDialog.new()
	chooser.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	chooser.access = FileDialog.ACCESS_FILESYSTEM
	chooser.filters = PackedStringArray(["*.json ; Civilization report"])
	chooser.use_native_dialog = true
	add_child(chooser)
	chooser.file_selected.connect(func(path: String) -> void:
		chooser.queue_free()
		_confirm_civilization_report(path))
	chooser.canceled.connect(chooser.queue_free)
	chooser.popup_centered_ratio(.68)

func _confirm_civilization_report(path: String) -> void:
	_clear_details()
	title.text = "Living Hypernet · Civilization Report"
	info.text = "Read one chosen report. This does not change your local crew, office, tasks or permissions."
	features.add_child(_label("Read this selected file?\n" + path))
	_btn("Read civilization report",func() -> void:
		var report := CivilizationReport.read_selected(path)
		if report.has("error"):
			status.text = report.error
			return
		_clear_details()
		features.add_child(_label("Electron snapshot (unsigned, not live)",18))
		features.add_child(_label("Active: %d · Former: %d\nDepartments: %d\nActive with department: %d · Without: %d" % [report.active,report.former,report.departments,report.assigned,report.unassigned]))
		features.add_child(_label("Employee office: " + str(report.office)))
		_btn("Back to World Directory", _world_panel))
	_btn("Back without reading", _world_panel)

func _open_shared_tool(open_panel: Callable) -> void:
	open_panel.call()
	# Land on the first operable control in the chosen shared panel. This
	# does not activate the control or change a task or travel record.
	for control: Control in features.get_children():
		if control.visible and control.focus_mode == Control.FOCUS_ALL and (not control is BaseButton or not control.disabled):
			control.grab_focus()
			return

func _journey_plan_text(plan: Dictionary) -> String:
	if str(plan.destination).is_empty(): return "Remove the saved destination. This does not cancel any train."
	var stops := PackedStringArray()
	for id: String in plan.route:
		stops.append(str(world_registry.world(id).name))
	if stops.size() == 1: return ("Your current train goes to " if plan.riding else "Already at ") + stops[0] + "."
	var heading := "After the current train: " if plan.riding else "Planned route: "
	return heading + " → ".join(stops) + "\nNext boarding is manual."

func _journey_plan(rider: String) -> void:
	_clear_details()
	title.text = "ETERNAL TRANSIT · Plan a destination"
	info.text = "Save an itinerary for " + multiverse.rider_label(rider) + ". This never books or cancels a train."
	var pick := OptionButton.new()
	pick.accessibility_name = "Saved destination"
	var ids := [""]
	pick.add_item("No saved destination")
	for world: Dictionary in world_registry.worlds():
		ids.append(world.id)
		pick.add_item(str(world.name))
	pick.select(maxi(0,ids.find(rail_desk.destination(rider))))
	features.add_child(pick)
	pick.grab_focus()
	_btn("Preview route",func() -> void:
		var plan: Dictionary = rail_desk.preview_plan(rider,ids[pick.selected])
		if plan.has("error"): status.text = plan.error
		else: _review_journey_plan(rider,plan))
	_btn("Back to World Directory",_world_panel)

func _review_journey_plan(rider: String, plan: Dictionary) -> void:
	_clear_details()
	title.text = "ETERNAL TRANSIT · Review destination"
	info.text = multiverse.rider_label(rider) + " · " + _journey_plan_text(plan)
	_btn("Save this destination",func() -> void:
		var result: Dictionary = rail_desk.save_plan(rider,plan.destination,plan.proof)
		status.text = result.get("error","Destination saved; no train boarded.")
		if result.get("ok",false): _world_panel())
	_btn("Back without saving",_journey_plan.bind(rider))

func _rail_workspace(rider: String) -> void:
	_clear_details()
	var current: Dictionary = rail_desk.desk(rider)
	if current.is_empty():
		_world_panel()
		return
	title.text = "ETERNAL TRANSIT · " + _memory_name(rider) if multiverse.roster.has(rider) else (
		"ETERNAL TRANSIT · " + multiverse.rider_label(rider))
	info.text = "A private notebook and a link to current work. You can finish saving after the train arrives. This desk never starts or moves a task."
	var choice := OptionButton.new()
	choice.accessibility_name = "Carriage desk"
	for mode: String in RailDesk.MODES: choice.add_item(mode)
	choice.select(RailDesk.MODES.find(current.mode))
	features.add_child(choice)
	var notebook := TextEdit.new()
	notebook.custom_minimum_size.y = 132
	notebook.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	notebook.placeholder_text = "Local notebook (up to 1,200 bytes)"
	notebook.text = current.notes
	features.add_child(notebook)
	var tasks := OptionButton.new()
	tasks.accessibility_name = "Pinned Workbench task"
	var ids: Array[int] = [0]
	tasks.add_item("No pinned Workbench task")
	for job: Dictionary in workbench.tasks():
		var row: Dictionary = rail_desk.task_for(rider,int(job.id))
		if row.is_empty(): continue
		tasks.add_item("#%d · %s · %s" % [int(row.id),row.title,row.state])
		ids.append(int(row.id))
	tasks.select(maxi(0,ids.find(current.task)))
	features.add_child(tasks)
	var pinned_button: Button
	if current.task > 0 and ids.has(current.task):
		pinned_button = _btn("Open pinned task status",_task_details.bind(current.task))
	var arrange := func(index: int) -> void:
		tasks.visible = index != 2
		if pinned_button != null: pinned_button.visible = index != 2
		if index == 1:
			features.move_child(tasks,1)
			if pinned_button != null: features.move_child(pinned_button,2)
		else:
			features.move_child(notebook,1)
	choice.item_selected.connect(arrange)
	arrange.call(choice.selected)
	if rail_desk.unreadable(rider):
		features.add_child(_label("This saved carriage desk uses a format this build cannot read. What could be read is shown and nothing will be saved over it."))
	_btn("Save carriage desk",func() -> void:
		var result: Dictionary = rail_desk.save(rider,RailDesk.MODES[choice.selected],notebook.text,ids[tasks.selected],current.revision)
		status.text = result.get("error","Carriage desk saved locally.")
		if result.get("ok",false): _rail_workspace(rider))
	_btn("Back to World Directory",_world_panel)

func _custom_crew_panel() -> void:
	_clear_details()
	title.text = "Crew Quarters · Local Identities"
	info.text = "Create or rename a local traveler. A new identity has no model access. Optional chat and the bundled offline Arcade sample can be enabled separately in Crew Permissions."
	for row: Dictionary in multiverse.roster.members():
		var crew_id := str(row.id)
		var field := LineEdit.new()
		field.accessibility_name = "Name of " + str(row.name)
		field.text = str(row.name)
		field.max_length = 64
		features.add_child(field)
		_btn("Rename " + str(row.name),func() -> void:
			var result: Dictionary = multiverse.roster.rename(crew_id,field.text)
			status.text = result.get("error","Name updated. The identity and journeys are unchanged.")
			if result.get("ok",false): _custom_crew_panel())
		if multiverse.roster.on_staff(crew_id):
			_btn("Export " + str(row.name) + " for the Electron edition",func() -> void: _export_crew_card(crew_id))
	var name_field := LineEdit.new()
	name_field.placeholder_text = "New crew display name"
	name_field.max_length = 64
	features.add_child(name_field)
	_btn("Create local traveler",func() -> void:
		var result: Dictionary = multiverse.roster.create(name_field.text)
		status.text = result.get("error","Local traveler created at the mall. No permissions granted.")
		if result.get("ok",false): _custom_crew_panel())
	_btn("Read an Electron crew file",_pick_crew_card)
	_btn("Back to World Directory",_world_panel)

# A traveler on this roster goes to the Electron edition by hand: the exact text is shown first,
# and only the press below writes it, to a new folder beside the profile. The ID and the name
# leave; nothing here changes.
func _export_crew_card(crew_id: String) -> void:
	var review := CrewCard.preview_export(multiverse.roster,crew_id)
	if review.has("error"):
		status.text = review.error
		return
	_clear_details()
	title.text = "Crew Quarters · Export One Identity"
	features.add_child(_label("Review one crew file for the Electron edition",18))
	features.add_child(_label("This file carries the ID and the name of %s and nothing else: no permissions, memories, journeys or history. The Electron edition takes it in with agent import, where a profession and a provider are chosen. The two copies are not linked afterwards, and the file is not signed." % review.name))
	features.add_child(_label(review.json))
	_btn("Save crew file for " + str(review.name),func() -> void:
		var result := CrewCard.save_export(profile,multiverse.roster,crew_id,review.json)
		if result.has("error"):
			status.text = result.error
			return
		_clear_details()
		features.add_child(_label("Crew file saved locally. It names one traveler and grants nothing."))
		features.add_child(_label(result.path))
		_btn("Copy file path",func() -> void: DisplayServer.clipboard_set(result.path))
		_btn("Back to Local Identities",_custom_crew_panel))
	_btn("Back without saving",_custom_crew_panel)

# A traveler from the Electron edition comes in by hand: one chosen file, read once at the
# press below, one identity reviewed, one approval. Only the ID and the name are saved.
func _pick_crew_card() -> void:
	var chooser := FileDialog.new()
	chooser.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	chooser.access = FileDialog.ACCESS_FILESYSTEM
	chooser.filters = PackedStringArray(["*.json ; Electron crew file"])
	chooser.use_native_dialog = true
	add_child(chooser)
	chooser.file_selected.connect(func(path: String) -> void:
		chooser.queue_free()
		_confirm_read_crew_card(path))
	chooser.canceled.connect(chooser.queue_free)
	chooser.popup_centered_ratio(.68)

func _confirm_read_crew_card(path: String) -> void:
	_clear_details()
	title.text = "Crew Quarters · Electron Crew File"
	info.text = "A crew file from the Electron edition names who is on staff there. Reading it saves nothing."
	features.add_child(_label("Read this selected file?\n" + path))
	_btn("Read this crew file",func() -> void:
		var card := CrewCard.read_selected(path)
		if card.has("error"):
			status.text = card.error
		else:
			_crew_card_list(card.entries))
	_btn("Back without reading",_custom_crew_panel)

func _crew_card_list(entries: Array) -> void:
	_clear_details()
	title.text = "Crew Quarters · Electron Crew File"
	info.text = "Choose one identity to review. Nothing is added until you approve it on the next screen."
	for entry: Dictionary in entries:
		if multiverse.roster.has(entry.id):
			features.add_child(_label("%s (%s) is already on this roster as %s." % [entry.name,entry.profession,multiverse.rider_label(entry.id)]))
		else:
			_btn("Review %s (%s)" % [entry.name,entry.profession],_review_crew_card.bind(entry,entries))
	_btn("Back without adding",_custom_crew_panel)

func _review_crew_card(entry: Dictionary, entries: Array) -> void:
	_clear_details()
	title.text = "Crew Quarters · Review Identity"
	info.text = "Approving adds one local traveler at the mall under the ID this identity has in Electron. It carries no model access, permissions, memory or task history, and nothing is sent to Electron."
	features.add_child(_label("Name: %s\nProfession in Electron: %s (shown here, not saved)\nElectron ID: %s\nID in this edition: %s" % [entry.name,entry.profession,entry.electron_id,entry.id]))
	_btn("Add %s as a local traveler" % entry.name,func() -> void:
		var result: Dictionary = multiverse.roster.adopt(entry.id,entry.name)
		status.text = result.get("error","Traveler added under its Electron ID. No permissions granted.")
		if result.get("ok",false): _custom_crew_panel())
	_btn("Back to the crew file",_crew_card_list.bind(entries))

func _confirm_travel_cancel(rider_id: String, started: float) -> void:
	_clear_details()
	title.text = "ETERNAL TRANSIT · Cancel journey"
	info.text = "The traveler stays at the departure stop. Existing tasks and permissions are unchanged."
	var confirm := _btn("Confirm journey cancellation",func() -> void:
		var result: Dictionary = multiverse.cancel(rider_id,started,Time.get_unix_time_from_system(),Time.get_ticks_msec())
		status.text = result.get("error","Journey cancelled; departure stop retained.")
		_tick_world()
		_world_panel())
	_btn("Keep journey",_world_panel)
	# The ticket button that opened this screen is gone, so the keyboard would rest on nothing
	# and Tab would start again from the top bar, eight presses from here, while the train
	# runs. Rest it on this screen's first button, as the shared panels do. That presses nothing.
	confirm.grab_focus()

func _dead_signal_terminal() -> void:
	_clear_details()
	title.text = "DEAD SIGNAL · Local Review"
	info.text = "Review one Archive note, pasted snapshot, or explicitly selected local source file. Nothing is edited or sent."
	var latest: Dictionary = dead_signal.latest()
	if not latest.is_empty():
		features.add_child(_label("Last report · " + str(latest.get("utc","")) + " UTC",18))
		features.add_child(_label("Lines: %d · headings: %d · long lines: %d
TODO: %d · FIXME: %d · assignment-like lines: %d" %
			[latest.get("line_count",0),latest.get("headings",0),latest.get("long_lines",0),
			latest.get("todos",0),latest.get("fixmes",0),latest.get("assignment_lines",0)]))
		features.add_child(_label("These are local text counts, not vulnerabilities or verified secrets. The report stores no source text."))
		if latest.has("files"): dead_signal_panel.files(self,latest)
		else: dead_signal_panel.places(self,latest)
		if latest.has("source_label"):
			features.add_child(_label("Source label: %s\nSnapshot SHA-256: %s" % [latest.source_label, latest.source_sha256]))
			if latest.has("checks"):
				var rows := PackedStringArray(["Four fixed text patterns, checked one line at a time. A line number is a place for a person to read, not a confirmed problem, and no match is not proof that the source is safe."])
				for id: String in DeadSignal.CHECKS:
					rows.append("%s: %s" % [DeadSignal.CHECK_NAMES[id],_dead_signal_lines(latest.checks[id])])
				features.add_child(_label("\n".join(rows)))
		if not dead_signal.covered(latest).is_empty():
			_btn("Preview report for copying",_dead_signal_export.bind(latest))
			_btn("Check a file against this report",_dead_signal_pick_source.bind(true))
	elif dead_signal.unreadable():
		features.add_child(_label("This build cannot read the last report, so it is not shown. The next review replaces it."))
	var titles: Array = profile.state.notes.keys()
	titles.sort()
	if not titles.is_empty():
		var select := OptionButton.new()
		select.accessibility_name = "Archive note"
		for note: String in titles: select.add_item(note)
		features.add_child(select)
		_btn("Preview one-note review",func() -> void:
			var chosen: String = titles[select.selected]
			var candidate: Dictionary = dead_signal.preview(chosen)
			if candidate.get("ok",false): _review_dead_signal(chosen,candidate)
			else: status.text = candidate.get("error","Could not preview the note."))
	_btn("Review pasted source snapshot",_dead_signal_source)
	_btn("Choose one local source file",_dead_signal_pick_source)
	dead_signal_panel.folder_buttons(self,"Choose one folder of source files")
	if not dead_signal_panel.gathered.is_empty():
		_btn("Continue the review set (%d gathered)" % dead_signal_panel.gathered.size(),dead_signal_panel.open_set.bind(self))
	_btn("Open shared Archive",_archive)
	_btn("Back to World Directory",_world_panel)

func _dead_signal_lines(entry: Dictionary) -> String:
	var count: int = entry.count
	if count == 0: return "none"
	var shown := PackedStringArray()
	for number: int in entry.lines.slice(0,12): shown.append(str(number))
	var text := ("line " if count == 1 else "lines ") + ", ".join(shown)
	if count > shown.size(): text += " and %d more" % (count - shown.size())
	if count > entry.lines.size(): text += " (the report lists the first %d)" % entry.lines.size()
	return text

func _dead_signal_pick_source(check: bool = false) -> void:
	var chooser := FileDialog.new()
	chooser.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	chooser.access = FileDialog.ACCESS_FILESYSTEM
	chooser.filters = PackedStringArray(["*.gd, *.js, *.ts, *.py, *.md, *.txt ; Small UTF-8 source files"])
	chooser.use_native_dialog = true
	add_child(chooser)
	chooser.file_selected.connect(func(path: String) -> void:
		chooser.queue_free()
		if check: dead_signal_panel.check_file(self,path,dead_signal.latest())
		else: _dead_signal_review_file(path))
	chooser.canceled.connect(chooser.queue_free)
	chooser.popup_centered_ratio(.68)

## listed: how to read a file that was opened from a folder listing. That reader checks again that
## the file, and every folder on the way to it from the selected one, is not a link.
func _dead_signal_review_file(path: String, listed: Callable = Callable()) -> void:
	_clear_details()
	title.text = "DEAD SIGNAL · Review selected source file"
	info.text = "No file has been read. Read only the selected file (up to 8 KiB) into this local preview. Use a pasted, sanitized snapshot instead if it contains sensitive text."
	features.add_child(_label(path))
	_btn("Read selected file for local review",func() -> void:
		var result: Dictionary = listed.call() if listed.is_valid() else ScopedText.read_selected_source(path)
		if result.has("error"): status.text = result.error
		else: _dead_signal_source(result.name,result.text,true))
	if listed.is_valid(): _btn("Back to the folder listing",dead_signal_panel.listing.bind(self))
	else: _btn("Back without reading",_dead_signal_terminal)

func _dead_signal_source(label: String = "", body: String = "", captured: bool = false) -> void:
	_clear_details()
	title.text = "DEAD SIGNAL · Source Snapshot"
	info.text = "Review the captured snapshot and confirm a relative report label. The selected path and body will not be saved." if captured else "Paste only code you have permission to review. Remove credentials first. The source is not saved."
	var source_label := LineEdit.new()
	source_label.max_length = 160
	source_label.placeholder_text = "e.g. src/app.gd"
	source_label.accessibility_name = "Repository-relative source label"
	source_label.text = label
	features.add_child(source_label)
	var source := TextEdit.new()
	source.custom_minimum_size = Vector2(0,180)
	source.accessibility_name = "Captured source snapshot" if captured else "Pasted source snapshot"
	source.editable = not captured
	source.text = body
	features.add_child(source)
	_btn("Preview source review",func() -> void:
		var exact_text := body if captured else source.text
		var preview: Dictionary = dead_signal.preview_source(source_label.text,exact_text)
		if not preview.get("ok",false):
			status.text = preview.error
			return
		_dead_signal_confirm(source_label.text,exact_text,preview,captured))
	_btn("Cancel and discard paste",_dead_signal_terminal)
	source_label.grab_focus()

func _dead_signal_confirm(label: String, body: String, preview: Dictionary, captured: bool) -> void:
	_clear_details()
	title.text = "DEAD SIGNAL · Approve Snapshot"
	info.text = "Review exactly this text. Approving saves only the source label, snapshot hash, UTC time, counts and their line numbers, and the line numbers that four fixed text patterns match. No source text is saved."
	features.add_child(_label("Source label: %s\nSnapshot SHA-256: %s" % [label,preview.sha256]))
	var shown := TextEdit.new()
	shown.custom_minimum_size = Vector2(0,180)
	shown.editable = false
	shown.accessibility_name = "Exact source snapshot to review"
	shown.text = Exact.shown(body)
	_warn(body)
	features.add_child(shown)
	_btn("Approve exact source and count",func() -> void:
		var result: Dictionary = dead_signal.run_source(label,body,preview.fingerprint)
		status.text = result.get("error","Saved a redacted local source report.")
		if result.get("ok",false): _dead_signal_terminal())
	_btn("Add to a review of several files",dead_signal_panel.gather.bind(self,label,body))
	_btn("Return to draft",_dead_signal_source.bind(label,body,captured))
	_btn("Cancel and discard paste",_dead_signal_terminal)

func _dead_signal_export(report: Dictionary) -> void:
	_clear_details()
	title.text = "DEAD SIGNAL · Report Preview"
	info.text = "Copying or saving gives exactly the displayed report. Nothing is uploaded."
	var payload := Exact.json(report,"  ")
	var shown := TextEdit.new()
	shown.custom_minimum_size = Vector2(0,200)
	shown.editable = false
	shown.accessibility_name = "Exact redacted report JSON"
	shown.text = payload
	features.add_child(shown)
	_btn("Copy exact report",func() -> void:
		DisplayServer.clipboard_set(payload)
		status.text = "Copied the redacted report to the local clipboard.")
	_btn("Save this report locally as JSON",dead_signal_panel.save_report.bind(self,report,payload))
	_btn("Back to Local Review",_dead_signal_terminal)

func _review_dead_signal(note: String, candidate: Dictionary) -> void:
	_clear_details()
	features.add_child(_label("Approve an offline text count",18))
	features.add_child(_label(str(candidate.get("scope","One local note only.")) + "
Selected note: " + note + "
No text or credentials are copied into the report."))
	_btn("Approve exact revision and count",func() -> void:
		var result: Dictionary = dead_signal.run(note,candidate.get("fingerprint",""))
		status.text = result.get("error","Saved a redacted local report.")
		if result.get("ok",false): _dead_signal_terminal())
	_btn("Back without reviewing",_dead_signal_terminal)

func _afterhours_floor() -> void:
	_clear_details()
	title.text = "AFTERHOURS · Operations Floor"
	info.text = "Organize the same crew and workbench into departments. Assignments and task links do not start jobs or change permissions."
	features.add_child(_label("Departments",18))
	_ledger_notice()
	var departments: Dictionary = afterhours.departments()
	for id: String in departments:
		var linked: Array = afterhours.tasks(id)
		var members := PackedStringArray()
		for agent: String in afterhours.crew_ids():
			if afterhours.assignment(agent) == id:
				members.append(_memory_name(agent))
		var labels := " · " + ", ".join(members) if not members.is_empty() else " · vacant"
		var button := _btn("%s · %d tracked%s" % [departments[id],linked.size(),labels],_department.bind(id))
		button.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		button.tooltip_text = button.text
	_btn("View recorded provider usage", _afterhours_usage)
	_btn("Measured operations report", _afterhours_report)
	_btn("Review portable operations / workforce",_portable_counts_panel.bind("operations"))
	if not afterhours.review_clearing().get("handoffs",[]).is_empty(): _btn("Clear acknowledged handoffs", _clear_handoffs)
	_btn("HR Department", _hr_department)
	_btn("Typed expenses", _typed_expenses)
	_btn("Assign crew to departments",_assign_departments)
	_btn("Back to World Directory",_world_panel)

## Same closed historical format used in 3D; no local profile or CORE access.
## Separate historical review and fixed Time History link. Workforce unchanged.
func _time_tracker_entry(from_directory: bool) -> void:
	var entry := Button.new()
	entry.text = "Review Time Tracker history"
	entry.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	entry.pressed.connect(func():
		if is_instance_valid(entry) and entry.get_parent() == features: _time_tracker_panel(from_directory))
	features.add_child(entry)

func _time_tracker_panel(from_directory: bool) -> void:
	_clear_details()
	title.text = "Time Tracker · historical counts"
	info.text = "Unverified historical counts as supplied; no running timer, network, or save."
	features.add_child(_label("Manually paste the canonical Electron owner preview (256 UTF-8 bytes max). Counts can disclose activity. Nothing is saved or sent."))
	var source := TextEdit.new()
	time_tracker_source = source
	source.accessibility_name = "Pasted Time Tracker history JSON"
	source.tab_input_mode = false
	source.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	source.custom_minimum_size.y = 90
	features.add_child(source)
	var output := _label("No historical counts reviewed.")
	time_tracker_result = output
	output.accessibility_live = AccessibilityServer.LIVE_POLITE
	var current := func() -> bool: return is_instance_valid(source) and is_instance_valid(output) and time_tracker_source == source and time_tracker_result == output and source.get_parent() == features
	source.focus_entered.connect(func():
		if current.call():
			time_tracker_reviewed = ""
			output.text = "No historical counts reviewed.")
	source.text_changed.connect(func():
		if not current.call(): return
		if source.text.length() > TimeTrackerReview.BYTE_LIMIT or source.text.to_utf8_buffer().size() > TimeTrackerReview.BYTE_LIMIT:
			source.clear()
			source.clear_undo_history()
			time_tracker_rejected = true
			time_tracker_reviewed = ""
			output.text = "Report exceeds 256 bytes. Enter a smaller report."
		elif not source.text.is_empty():
			time_tracker_rejected = false
			if source.text.sha256_text() != time_tracker_reviewed:
				time_tracker_reviewed = ""
				output.text = "No historical counts reviewed."
		elif not time_tracker_rejected:
			time_tracker_reviewed = ""
			output.text = "No historical counts reviewed.")
	var review_button := _btn("Review historical counts",func():
		if not current.call(): return
		if source.text.length() > TimeTrackerReview.BYTE_LIMIT or source.text.to_utf8_buffer().size() > TimeTrackerReview.BYTE_LIMIT:
			source.clear()
			source.clear_undo_history()
			time_tracker_rejected = true
			time_tracker_reviewed = ""
			output.text = "Not reviewed: malformed, inconsistent or oversized canonical Time Tracker counts."
			return
		var report := TimeTrackerReview.review(source.text)
		time_tracker_reviewed = source.text.sha256_text()
		output.text = TimeTrackerReview.format_review(report) if report.ok and not time_tracker_rejected else "Not reviewed: malformed, inconsistent or oversized canonical Time Tracker counts.")
	features.add_child(output)
	var clear := _btn("Clear pasted history",func():
		if not current.call(): return
		source.clear()
		source.clear_undo_history()
		time_tracker_rejected = false
		time_tracker_reviewed = ""
		output.text = "No historical counts reviewed."
		source.grab_focus())
	var back := _btn("Back to World Directory" if from_directory else "Back to district",func():
		if not current.call(): return
		if from_directory: _world_panel()
		else: _select(selected))
	var local := _btn("Read approved local Time Tracker URL",func():
		if current.call(): _time_tracker_local(from_directory))
	var ring: Array[Control] = [source,review_button,clear,back,local]
	for i: int in ring.size():
		ring[i].focus_next=ring[i].get_path_to(ring[(i+1)%ring.size()])
		ring[i].focus_previous=ring[i].get_path_to(ring[(i+ring.size()-1)%ring.size()])
	source.grab_focus()

func _time_tracker_local(from_directory: bool) -> void:
	_clear_details()
	title.text = "Time Tracker · one-time local receive"
	info.text = "Owner-transferred historical counts, not live or authenticated."
	time_history_link=TimeHistoryLink.new()
	var link:=time_history_link
	features.add_child(link)
	link.close_requested.connect(func():
		if time_history_link==link: _time_tracker_panel(from_directory))
	link.open()

func _portable_counts_panel(origin: String) -> void:
	_clear_details()
	title.text = "Portable operations / workforce"
	info.text = "Unverified historical counts, not live or authenticated."
	if origin == "city" and CityDirectory.read_bundled().is_empty():
		features.add_child(_label("City registry unavailable. No City shortcut offered."))
		_btn("Back to City directory",_city_directory).grab_focus()
		return
	features.add_child(_label("Paste Electron operation counts (8 KiB) or workforce counts (1 KiB). Counts can disclose activity. No save, network or shared state."))
	var named_portable_counts_source := TextEdit.new()
	named_portable_counts_source.accessibility_name = "Pasted operations or workforce JSON"
	portable_counts_source = named_portable_counts_source
	portable_counts_source.tab_input_mode=false
	portable_counts_source.wrap_mode=TextEdit.LINE_WRAPPING_BOUNDARY
	portable_counts_source.custom_minimum_size.y=90
	var source := portable_counts_source
	source.focus_entered.connect(func():
		if portable_counts_source == source: _portable_counts_invalidate())
	source.text_changed.connect(func():
		if portable_counts_source != source: return
		_portable_counts_invalidate()
		if source.text.to_utf8_buffer().size() > PortableCounts.BYTE_LIMIT:
			source.clear()
			source.clear_undo_history()
			portable_counts_rejected=true
			portable_counts_result.text="Report exceeds 8 KiB. Enter a smaller report."
		elif not source.text.is_empty(): portable_counts_rejected=false)
	features.add_child(source)
	portable_counts_review_button=_btn("Review snapshot",func():
		if portable_counts_source != source: return
		portable_counts_review_button.grab_focus()
		_portable_counts_invalidate()
		var result := PortableCounts.review(source.text)
		portable_counts_result.text=PortableCounts.format_review(result) if result.ok and not portable_counts_rejected else "Not reviewed: malformed, incompatible, inconsistent or oversized counts-only report."
		portable_counts_result.clear_undo_history())
	var named_portable_counts_result := TextEdit.new()
	named_portable_counts_result.accessibility_name = "Historical operations or workforce report"
	portable_counts_result = named_portable_counts_result
	portable_counts_result.editable=false
	portable_counts_result.tab_input_mode=false
	portable_counts_result.wrap_mode=TextEdit.LINE_WRAPPING_BOUNDARY
	portable_counts_result.custom_minimum_size.y=120
	features.add_child(portable_counts_result)
	var clear := _btn("Clear pasted counts",func():
		if portable_counts_source != source: return
		source.clear()
		source.clear_undo_history()
		portable_counts_rejected=false
		_portable_counts_invalidate()
		source.grab_focus())
	var back := _btn("Back to City directory" if origin == "city" else ("Back to Crew Quarters" if origin == "crew" else "Back to Operations Floor"),func():
		if portable_counts_source != source: return
		if origin == "city": _city_directory()
		elif origin == "crew": _crew_roster()
		else: _afterhours_floor())
	var local := _btn("Read approved local workforce URL",func():
		if portable_counts_source==source: _portable_counts_local(origin))
	var ring: Array[Control]=[source,portable_counts_review_button,portable_counts_result,clear,back,local]
	for i in ring.size():
		ring[i].focus_next=ring[i].get_path_to(ring[(i+1)%ring.size()])
		ring[i].focus_previous=ring[i].get_path_to(ring[(i+ring.size()-1)%ring.size()])
	source.grab_focus()

func _portable_counts_local(origin: String) -> void:
	_clear_details()
	title.text="Portable workforce · one-time local read"
	info.text="Owner-transferred historical counts, not live or authenticated."
	if origin=="city" and CityDirectory.read_bundled().is_empty():
		_btn("Back to City directory",_city_directory).grab_focus()
		return
	portable_counts_link=PortableCountsLink.new()
	var link:=portable_counts_link
	features.add_child(link)
	link.close_requested.connect(func():
		if portable_counts_link==link: _portable_counts_panel(origin))
	link.open()

func _portable_counts_invalidate() -> void:
	if not is_instance_valid(portable_counts_result): return
	portable_counts_result.deselect()
	portable_counts_result.clear()
	portable_counts_result.clear_undo_history()

func _afterhours_usage() -> void:
	_clear_details()
	title.text = "AFTERHOURS · Recorded Provider Usage"
	info.text = "These are request attempts and tokens reported by providers for this whole local profile. The ledger cannot assign usage to a department or determine actual charges."
	var report: Dictionary = core.usage.retained_report()
	if core.usage.unreadable():
		features.add_child(_label("The saved usage record uses a format this build cannot read, so recorded usage cannot be shown here."))
	elif report.days.is_empty():
		features.add_child(_label("No recorded provider usage. Cost is unavailable, not zero."))
	else:
		features.add_child(_label("Totals across %d retained UTC dates · %s to %s" % [
			report.days.size(), report.days[0].utc_day, report.days.back().utc_day],18))
		for provider: String in Providers.INFO:
			features.add_child(_label(_provider_usage_text(provider,report.providers[provider])))
		for day: Dictionary in report.days:
			features.add_child(_label(day.utc_day + " UTC",18))
			for provider: String in Providers.INFO:
				if day.providers[provider].attempts > 0:
					features.add_child(_label(_provider_usage_text(provider,day.providers[provider])))
		features.add_child(_label("Actual expenses: unavailable. Check provider billing separately."))
	_btn("Back to Operations Floor", _afterhours_floor)

func _afterhours_report() -> void:
	_clear_details()
	title.text = "AFTERHOURS · Measured Operations Report"
	info.text = "Counts from this local profile, as %s. No task title, name, prompt or answer is included. Nothing is sent anywhere." % (
		"this window read it when it started; another window may have changed it since" if profile.read_only else "saved now")
	var report: Dictionary = afterhours.operations_report(core.usage)
	if report.has("error"):
		features.add_child(_label(report.error))
		_btn("Back to Operations Floor", _afterhours_floor)
		return
	if report.has("typed_expenses"): info.text += " The costs under Typed expenses were typed in, not measured."
	for id: String in report.departments:
		var row: Dictionary = report.departments[id]
		var work: Dictionary = row.linked_work
		features.add_child(_label(str(afterhours.departments()[id]),18))
		features.add_child(_label("Linked work: %d done · %d queued · %d running · %d failed · %d cancelled" % [
			work.done,work.queued,work.running,work.failed,work.cancelled]))
		var changed := "" if row.handoffs.waiting_source_changed == 0 else " (%d of them: source changed or unlinked)" % row.handoffs.waiting_source_changed
		features.add_child(_label("Handoffs: %d sent · %d received · %d waiting for receipt%s" % [
			row.handoffs.sent,row.handoffs.received,row.handoffs.waiting_for_receipt,changed]))
		_measured_labels(row.completed_model_tasks)
	features.add_child(_label("Not linked to a department",18))
	_measured_labels(report.completed_model_tasks_not_linked)
	features.add_child(_label("All provider requests, chats included",18))
	var requests: Dictionary = report.provider_requests
	if requests.providers.is_empty(): features.add_child(_label("None recorded."))
	else: features.add_child(_label("%d UTC dates kept · %s to %s" % [requests.utc_dates.size(),requests.utc_dates[0],requests.utc_dates.back()]))
	for provider: String in requests.providers:
		var row: Dictionary = requests.providers[provider]
		features.add_child(_label("%s: %d attempts · %d input / %d output tokens reported · %d without a token report" % [
			Providers.INFO[provider].label,row.attempts,row.input,row.output,row.without_token_report]))
	features.add_child(_label(requests.coverage))
	if report.has("typed_expenses"): _typed_labels(report.typed_expenses)
	features.add_child(_label("Actual expenses: unavailable. Check provider billing separately."))
	var payload := Exact.json(report,"  ")
	features.add_child(_label("Exactly what a saved file holds",18))
	var preview := TextEdit.new()
	preview.editable = false
	preview.custom_minimum_size.y = 192
	preview.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	preview.accessibility_name = "Report as it would be saved"
	preview.text = payload
	features.add_child(preview)
	var save := _btn("Save this report locally as JSON",func() -> void:
		var result: Dictionary = afterhours.save_report(payload,core.usage)
		status.text = result.get("error","Operations report saved locally.")
		if result.ok: info.text = "Saved to: " + str(result.path))
	save.disabled = profile.read_only or not profile.load_error.is_empty()
	_btn("Back to Operations Floor", _afterhours_floor)

func _typed_labels(typed: Dictionary) -> void:
	features.add_child(_label("Typed expenses",18))
	features.add_child(_label(typed.coverage))
	features.add_child(_label("%s, %s" % [_expense_count(typed.entries),
		typed.first_date if typed.first_date == typed.last_date else "%s to %s" % [typed.first_date,typed.last_date]]))
	features.add_child(_label("In all: " + _money(typed.totals)))
	for month: String in typed.by_month: features.add_child(_label("%s: %s" % [month,_money(typed.by_month[month])]))
	for source: String in typed.by_source: features.add_child(_label("For %s: %s" % [_expense_source(source),_money(typed.by_source[source])]))
	for id: String in typed.by_department: features.add_child(_label("%s: %s" % [_expense_department(id),_money(typed.by_department[id])]))

func _expense_count(entries: int) -> String:
	return "1 expense" if entries == 1 else "%d expenses" % entries

func _money(sums: Dictionary) -> String:
	return " · ".join(PackedStringArray(sums.keys().map(func(currency: String) -> String: return "%s %s" % [sums[currency],currency])))

func _expense_source(source: String) -> String:
	return Providers.INFO[source].label if Providers.INFO.has(source) else "something else"

func _expense_department(id: String) -> String:
	return Afterhours.DEPARTMENTS.get(id,"No department")

func _expense_text(row: Dictionary) -> String:
	return "%s · %s %s · %s · %s%s" % [row.date,row.amount,row.currency,_expense_source(row.source),_expense_department(row.department),
		"" if row.note.is_empty() else " · " + row.note]

## Costs the person types in. The newest are listed; older ones are a press away.
func _typed_expenses(listed: int = 20) -> void:
	_clear_details()
	title.text = "AFTERHOURS · Typed Expenses"
	info.text = "Costs you type in yourself, from a bill or a receipt. The app cannot see prices or bills, so it checks none of this. Nothing is paid and nothing is sent anywhere."
	var expenses: RefCounted = afterhours.expenses
	if not profile.load_error.is_empty() or expenses.unreadable():
		features.add_child(_label(expenses.UNREADABLE if profile.load_error.is_empty() else profile.load_error))
		_btn("Back to Operations Floor",_afterhours_floor)
		return
	var rows: Array[Dictionary] = expenses.rows()
	features.add_child(_label("Type an expense",18))
	var fields := {}
	for field: Array in [["date","Date, as year-month-day",Time.get_date_string_from_system()],["amount","Amount, such as 12.50",""],
			["currency","Currency, three letters","USD" if rows.is_empty() else rows.reduce(func(a: Dictionary, b: Dictionary) -> Dictionary: return a if a.id > b.id else b).currency]]:
		fields[field[0]] = _expense_field(field[1],field[2])
	# None is chosen beforehand, so that no cost ends up under a provider by oversight.
	# Preserve the established purpose order, including the non-provider choice.
	# Append new providers rather than changing the keyboard selection of an existing purpose.
	var sources: Array = ["","ollama","claude","openai","lmstudio","other"]
	for provider: String in Providers.INFO:
		if provider not in sources: sources.append(provider)
	var source := _expense_list("What it was for",sources.map(func(key: String) -> String: return "Choose one" if key.is_empty() else _expense_source(key)))
	var departments: Array = [""] + Afterhours.DEPARTMENTS.keys()
	var department := _expense_list("Department",departments.map(func(key: String) -> String: return _expense_department(key)))
	var note := _expense_field("Note, if you want one","")
	var add := _btn("Add this expense",func() -> void:
		var result: Dictionary = expenses.add(fields.date.text,fields.amount.text,fields.currency.text,sources[source.selected],departments[department.selected],note.text)
		if result.ok: _typed_expenses()
		status.text = result.get("error","Expense saved locally."))
	add.disabled = profile.read_only
	features.add_child(_label("What you typed",18))
	if rows.is_empty(): features.add_child(_label("Nothing yet."))
	else:
		features.add_child(_label("%s of at most %d. In all: %s" % [_expense_count(rows.size()),expenses.LIMIT,_money(expenses.totals().totals)]))
		for row: Dictionary in rows.slice(0,listed):
			features.add_child(_label(_expense_text(row)))
			var remove := _btn("Remove…",_remove_expense.bind(row,listed))
			remove.accessibility_name = "Remove " + _expense_text(row)
			remove.disabled = profile.read_only
	if rows.size() > listed: _btn("Show older ones (%d more)" % (rows.size() - listed),_typed_expenses.bind(listed + 60))
	_btn("Measured operations report",_afterhours_report)
	_btn("Back to Operations Floor",_afterhours_floor)

## Without a longest text: the field would cut what is over it and the rest would be saved as another
## amount. What stands in it is chosen when it gets the keyboard, so that typing takes its place.
func _expense_field(caption: String, words: String) -> LineEdit:
	features.add_child(_label(caption))
	var field := LineEdit.new()
	field.accessibility_name = caption
	field.select_all_on_focus = true
	field.text = words
	features.add_child(field)
	return field

func _expense_list(caption: String, names: Array) -> OptionButton:
	features.add_child(_label(caption))
	var list := OptionButton.new()
	list.accessibility_name = caption
	for name: String in names: list.add_item(name)
	features.add_child(list)
	return list

func _remove_expense(row: Dictionary, listed: int) -> void:
	_clear_details()
	features.add_child(_label("Remove this expense?",18))
	features.add_child(_label(_expense_text(row)))
	features.add_child(_label("It leaves the list and every later report. Reports already saved keep it only in their sums, without its day or note. This app cannot put it back."))
	_btn("Remove it",func() -> void:
		var result: Dictionary = afterhours.expenses.remove(row)
		_typed_expenses(listed)
		status.text = result.get("error","Expense removed."))
	_btn("Keep it",_typed_expenses.bind(listed))

func _measured_labels(row: Dictionary) -> void:
	features.add_child(_label("Completed model tasks: %d · %d with token counts · %d without" % [row.completed,row.with_usage,row.without_usage]))
	for provider: String in row.providers:
		var part: Dictionary = row.providers[provider]
		features.add_child(_label("%s: %d tasks · %d input / %d output tokens reported" % [
			Providers.INFO[provider].label,part.tasks,part.input,part.output]))

func _provider_usage_text(provider: String, row: Dictionary) -> String:
	return "%s: %d attempts · %d input / %d output tokens reported · %d missing token reports" % [
		Providers.INFO[provider].label, row.attempts, row.input, row.output, row.attempts-row.reported]

func _ledger_notice() -> void:
	if afterhours.unreadable():
		features.add_child(_label("The saved department ledger uses a format this build cannot read. What could be read is shown and nothing will be saved over it."))

func _assign_departments() -> void:
	_clear_details()
	features.add_child(_label("Assign crew · AFTERHOURS",18))
	_ledger_notice()
	var departments: Dictionary = afterhours.departments()
	var ids: Array = departments.keys()
	for agent: String in afterhours.crew_ids():
		var label_options := OptionButton.new()
		for id: String in ids:
			label_options.add_item(str(departments[id]))
		var index: int = ids.find(afterhours.assignment(agent))
		label_options.select(index)
		label_options.accessibility_name = "Department for " + _memory_name(agent)
		features.add_child(_label(_memory_name(agent)))
		features.add_child(label_options)
		var save_assignment := _btn("Save " + _memory_name(agent) + "’s department",func() -> void:
			if label_options.selected < 0:
				status.text = "Choose a listed department."
				return
			var result: Dictionary = afterhours.assign(agent,ids[label_options.selected])
			status.text = result.get("error","Crew assignment saved. Existing permissions are unchanged.")
			if result.get("ok",false): _assign_departments())
		save_assignment.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		save_assignment.tooltip_text = save_assignment.text
	_btn("Back to departments",_afterhours_floor)

func _clear_handoffs() -> void:
	var review: Dictionary = afterhours.review_clearing()
	if review.has("error"):
		status.text = review.error
		return
	_clear_details()
	info.text = "Acknowledged handoffs stay on the department ledger until you take them off."
	features.add_child(_label("Clear acknowledged handoffs",18))
	features.add_child(_label("The ledger holds %d handoffs and has %d. The ones you choose are first saved to a file beside this profile, with their task titles, and then taken off the ledger. This app cannot put them back. Nothing is sent anywhere." % [Afterhours.HANDOFF_LIMIT,review.held]))
	features.add_child(_label("The operations report counts handoffs only while they are on the ledger, so these leave its counts. Tasks, department links and follow-ups already queued stay as they are."))
	var rows: Array = review.handoffs.map(func(row: Dictionary) -> Dictionary: return {"id":row.id,"notes":row.notes,
		"text":"#%d · %s · %s → %s · received %s UTC" % [row.id,row.title,Afterhours.DEPARTMENTS[row.source],Afterhours.DEPARTMENTS[row.destination],row.received_utc]})
	var ticks := _tick_rows(rows)
	if review.held > rows.size(): features.add_child(_label("Waiting for a receipt, so staying: %d" % (review.held - rows.size())))
	_tick_action(ticks,"Save a copy and clear the chosen handoffs",func(ids: Array) -> void:
		var result: Dictionary = afterhours.clear_handoffs(ids,review.proof)
		if result.has("error"):
			status.text = result.error
			return
		_afterhours_floor()
		status.text = "1 handoff was cleared off the ledger." if ids.size() == 1 else "%d handoffs were cleared off the ledger." % ids.size()
		info.text = "Copy saved to: " + str(result.path))
	_btn("Back to Operations Floor",_afterhours_floor)

## A box for each row, none ticked, with its notes below it. Returns the boxes by the row's number.
func _tick_rows(rows: Array) -> Dictionary:
	var ticks := {}
	var set_all := func(on: bool) -> void:
		for tick: CheckBox in ticks.values(): tick.button_pressed = on
	if not rows.is_empty():
		_btn("Choose all",set_all.bind(true))
		_btn("Choose none",set_all.bind(false))
	for row: Dictionary in rows:
		var tick := CheckBox.new()
		tick.text = Exact.shown(row.text)
		tick.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		features.add_child(tick)
		ticks[row.id] = tick
		for note: String in row.notes: features.add_child(_label(note))
	return ticks

## How many boxes are ticked, and the button that hands their numbers on. It needs at least one.
func _tick_action(ticks: Dictionary, caption: String, act: Callable) -> void:
	var picked := func() -> Array: return ticks.keys().filter(func(id: int) -> bool: return ticks[id].button_pressed)
	var chosen := _label("")
	features.add_child(chosen)
	var button := _btn(caption,func() -> void: act.call(picked.call()))
	var count := func(_on: bool) -> void:
		chosen.text = "Chosen: %d of %d" % [picked.call().size(),ticks.size()]
		button.disabled = profile.read_only or picked.call().is_empty()
	for tick: CheckBox in ticks.values(): tick.toggled.connect(count)
	count.call(false)

func _department_usage(id: String) -> void:
	_clear_details()
	title.text = "AFTERHOURS · Linked task usage"
	info.text = "These are tokens reported on completed model tasks currently linked to this department. Changing a crew assignment moves its links. This is not historical attribution, total request attempts, or a bill."
	var report: Dictionary = afterhours.linked_usage(id)
	features.add_child(_label(str(afterhours.departments().get(id,"Department"))))
	features.add_child(_label("%d completed model tasks · %d with token counts · %d without counts" % [
		report.completed,report.with_usage,report.without_usage]))
	for provider: String in report.providers:
		var row: Dictionary = report.providers[provider]
		features.add_child(_label("%s: %d tasks · %d input / %d output tokens reported" % [
			Providers.INFO[provider].label,row.tasks,row.input,row.output]))
	_btn("Copy linked usage totals",func() -> void:
		DisplayServer.clipboard_set(Exact.json(report,"  "))
		status.text = "Copied token totals only. Actual charges are unavailable.")
	_btn("Back to department",_department.bind(id))

func _department(id: String) -> void:
	_clear_details()
	title.text = "AFTERHOURS · " + str(afterhours.departments().get(id,"Department"))
	info.text = "A local brief, links to real Workbench records, and handoffs you explicitly send or receive."
	var counts: Dictionary = afterhours.metrics(id)
	features.add_child(_label("Linked work: %d queued · %d running · %d done · %d failed · %d cancelled\nPending incoming handoffs: %d" % [
		counts.queued,counts.running,counts.done,counts.failed,counts.cancelled,counts.inbox]))
	_ledger_notice()
	_btn("View linked model task usage",_department_usage.bind(id))
	var brief := TextEdit.new()
	brief.custom_minimum_size.y = 132
	brief.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	brief.placeholder_text = "Write a local department brief"
	brief.text = afterhours.brief(id)
	features.add_child(brief)
	_btn("Save department brief",func() -> void:
		var result: Dictionary = afterhours.save_brief(id,brief.text)
		status.text = result.get("error","Department brief saved locally."))
	var linked: Array = afterhours.tasks(id)
	var already := []
	for row: Dictionary in linked:
		var task_id := int(row.id)
		already.append(task_id)
		_btn("#%d %s · %s" % [task_id,row.title,row.state],_task_details.bind(task_id))
		if row.state == "done":
			_btn("Prepare handoff for #%d…" % task_id,_prepare_handoff.bind(id,task_id))
		_btn("Unlink #%d from department" % task_id,func() -> void:
			var result: Dictionary = afterhours.unlink_task(id,task_id)
			status.text = result.get("error","Link removed. Original task unchanged.")
			if result.get("ok",false): _department(id))
	var candidates: Array[int] = []
	var labels: Array[String] = []
	for row: Dictionary in workbench.tasks():
		if afterhours.assignment(row.crew) == id and int(row.id) not in already:
			labels.append("#%d %s" % [int(row.id),row.title])
			candidates.append(int(row.id))
	if not candidates.is_empty():
		var choices := OptionButton.new()
		choices.accessibility_name = "Workbench task to link"
		for label: String in labels: choices.add_item(label)
		features.add_child(choices)
		_btn("Link existing task",func() -> void:
			var result: Dictionary = afterhours.link_task(id,candidates[choices.selected])
			status.text = result.get("error","Existing task linked. Nothing ran.")
			if result.get("ok",false): _department(id))
	var handoffs: Array = afterhours.handoffs(id)
	if not handoffs.is_empty(): features.add_child(_label("Local handoffs",18))
	for row: Dictionary in handoffs:
		var task_id := int(row.id)
		var route := "%s → %s" % [Afterhours.DEPARTMENTS[row.source],Afterhours.DEPARTMENTS[row.destination]]
		var label := "#%d %s · %s · %s" % [task_id,row.title,route,row.state]
		if workbench.task(task_id).is_empty(): label += " · source cleared off the board"
		elif not row.current: label += " · source changed or unlinked"
		if row.state == "received": label += " · " + str(row.received_utc) + " UTC"
		features.add_child(_label(label))
		if row.current:
			_btn("Review linked result #%d" % task_id,_task_details.bind(task_id))
		if row.destination == id and row.state == "received":
			var followup := int(row.get("followup",0))
			if followup > 0 and not workbench.task(followup).is_empty():
				_btn("Open follow-up #%d" % followup,_task_details.bind(followup))
			elif not row.has("followup") and row.current:
				_btn("Prepare Arcade follow-up for #%d…" % task_id,_choose_handoff_followup.bind(id,task_id))
		if row.state == "pending" and row.destination == id and row.current:
			_btn("Acknowledge receipt #%d" % task_id,func() -> void:
				var result: Dictionary = afterhours.receive_handoff(id,task_id,row.revision)
				status.text = result.get("error","Receipt saved locally. No task was started or reassigned.")
				if result.get("ok",false): _department(id))
		elif row.state == "pending" and row.source == id:
			_btn("Withdraw pending handoff #%d" % task_id,func() -> void:
				var result: Dictionary = afterhours.withdraw_handoff(id,task_id)
				status.text = result.get("error","Pending handoff withdrawn.")
				if result.get("ok",false): _department(id))
	_btn("Back to departments",_afterhours_floor)

func _choose_handoff_followup(department: String, task_id: int) -> void:
	_clear_details()
	features.add_child(_label("Choose a crew member for the offline follow-up",18))
	for crew: String in afterhours.crew_ids():
		if afterhours.assignment(crew) == department and workbench.eligible(crew,"fixture"):
			var choice := _btn(_memory_name(crew),_review_handoff_followup.bind(department,task_id,crew))
			choice.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
			choice.tooltip_text = choice.text
	_btn("Back to department",_department.bind(department))

func _review_handoff_followup(department: String, task_id: int, crew: String) -> void:
	var preview: Dictionary = afterhours.preview_followup(department,task_id,crew)
	if preview.has("error"):
		status.text = preview.error
		return
	_clear_details()
	features.add_child(_label("Review offline follow-up",18))
	features.add_child(_label("%s · %s
Uses the bundled Arcade sample. Adds a queued task after #%d; does not run it, attach source text, or use a model." % [preview.title,_memory_name(crew),task_id]))
	_btn("Confirm and queue offline follow-up",func() -> void:
		var result: Dictionary = afterhours.queue_followup(department,task_id,crew,preview.proof)
		status.text = result.get("error","Follow-up queued. Nothing ran.")
		if result.get("ok",false): _department(department))
	_btn("Back without queuing",_department.bind(department))

func _prepare_handoff(source: String, task_id: int) -> void:
	_clear_details()
	features.add_child(_label("Choose a receiving department for #%d" % task_id,18))
	var departments: Dictionary = afterhours.departments()
	for id: String in departments:
		if id != source: _btn(departments[id],_review_handoff.bind(source,id,task_id))
	_btn("Back without sending",_department.bind(source))

func _review_handoff(source: String, destination: String, task_id: int) -> void:
	var preview: Dictionary = afterhours.preview_handoff(source,destination,task_id)
	if preview.has("error"):
		status.text = preview.error
		return
	_clear_details()
	features.add_child(_label("Review this handoff",18))
	features.add_child(_label("#%d %s\n%s → %s\nOnly a local reference is shared. No task will start, change owner, or send anything outside this profile." % [
		task_id,preview.title,Afterhours.DEPARTMENTS[source],Afterhours.DEPARTMENTS[destination]]))
	_btn("Confirm local handoff",func() -> void:
		var result: Dictionary = afterhours.create_handoff(source,destination,task_id,preview.proof)
		status.text = result.get("error","Local handoff added to the receiving department.")
		if result.get("ok",false): _department(source))
	_btn("Back without sending",_department.bind(source))

func _somnia() -> void:
	_clear_details()
	title.text = "SOMNIA · Field Station"
	info.text = "Keep expedition observations in this local world. Shared project tools still use one crew and task board."
	var sites := {"east-garden":"East Gardens","quiet-stack":"Quiet Stacks","observatory":"Skylight Lookout"}
	for id: String in sites:
		_btn(sites[id], _site_entry.bind(id,sites[id]))
	_btn("Open outpost planner", somnia_panel.open.bind(self))
	_btn("Review crew collaboration", somnia_panel.collaboration.bind(self))
	_btn("Made-up outpost life", somnia_panel.daily_life.bind(self))
	_btn("Back to World Directory", _world_panel)

func _site_entry(id: String, display_name: String) -> void:
	_clear_details()
	features.add_child(_label(display_name,18))
	var notes := TextEdit.new()
	notes.placeholder_text = "Record a local observation (2,000 characters max)"
	notes.text = multiverse.ledger.sites.get(id,"")
	notes.custom_minimum_size.y = 150
	notes.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	features.add_child(notes)
	_btn("Save SOMNIA observation", func() -> void:
		status.text = multiverse.record_site(id,notes.text).get("error","Observation saved in SOMNIA."))
	_btn("Back to Field Station", _somnia)

func _journey_log() -> void:
	_clear_details()
	features.add_child(_label("Journey log · UTC",18))
	var log: Array = multiverse.ledger.log.duplicate()
	log.reverse()
	for item: Dictionary in log:
		var who: String = multiverse.rider_label(item.rider)
		var clock := Time.get_datetime_string_from_unix_time(int(item.at),true)
		features.add_child(_label("%s · %s %s · %s" % [clock,who,item.name,world_registry.world(item.world).name]))
	_btn("Back to World Directory", _world_panel)

func _open_room(id: String) -> void:
	var room: Dictionary = atlas.data.rooms[id]
	var at: Array = room.at
	var goal := Vector2i(int(at[0]), int(at[1]))
	floor_view.focus = goal
	floor_view.move(goal)
	title.text = str(room.label)
	info.text = "Local floor · Room " + str(room.code)
	match id:
		"archive": _archive()
		"arcade", "shop": _sample()
		"outbox": _receipt()
		"atrium": _settings()
		"transit": _world_panel()
		# Residences is where the crew live, so it opens the crew roster the directory opens.
		"residence": _crew_roster()
		# The owner chose on 21 December 2026 that these two rooms open tools this edition
		# already had. The colony simulation and the generated wings stay on their district
		# buttons, in the Botanical District and the Backrooms Sandbox.
		"garden": somnia_panel.open(self)
		"passage": world_packages_panel.open(self)
		_:
			_clear_details()
			features.add_child(_label("This room is accessible on the native floor. Its full tool is still in the Electron edition."))
			_btn("Back to district", _select.bind(selected))

func _set_time() -> void:
	var clock := Time.get_time_dict_from_system()
	var mode: String = profile.state.lighting
	var light: String = Atlas.phase(clock.hour) if mode == "Local" else mode
	time_label.text = "%02d:%02d:%02d  ·  %s" % [clock.hour, clock.minute, clock.second, light.to_upper()]
	if light != map.phase:
		map.phase = light
		map.queue_redraw()

## Platform 13 · Service Concourse: a proposed, optional place to walk, reached from 12 Hypernet.
## It writes nothing to the profile and starts no case; `reading` is the sign whose text to show.
func _concourse(reading: String = "") -> void:
	if world_window.visible: return
	if selected != "hypernet": _select("hypernet")
	if not concourse_view.visible:
		concourse_view.reset()
		concourse_view.show()
		map.hide()
		floor_view.hide()
		floor_button.text = "Colony map"
	title.text = str(concourse_view.data.name)
	info.text = Concourse.NOTE
	_clear_details()
	var lines: PackedStringArray = concourse_view.read(reading, atlas)
	for i: int in lines.size():
		features.add_child(_label(lines[i], 19 if i == 0 else 15))
	_btn("Read the directory", _concourse_used.bind("directory"))
	_btn("Read the maintenance sign", _concourse_used.bind("sign"))
	_btn("Back to Hypernet Hub", _concourse_used.bind("return"))
	features.add_child(_label(Concourse.HELP, 13))
	concourse_view.grab_focus()

func _concourse_used(id: String) -> void:
	if id == "return":
		_select("hypernet")
		for control: Node in features.get_children():
			if control is Button and control.text == Concourse.ENTRY: control.grab_focus()
		return
	var before: String = concourse_view.heard
	var words: String = ". ".join(concourse_view.read(id,atlas)).replace("\n",", ")
	concourse_view.go(id)
	# Words that do not change are not spoken, and a sign may be read twice.
	concourse_view.heard = "Again: " + words if before == words else words
	_concourse(id)

## Put an approved community room in front of whatever is shown. Its panel is on the right; when
## that is replaced by any other panel the room is gone too.
func enter_room(room: Dictionary, at := Vector2i(-1,-1), titles := {}) -> void:
	for view: Control in [map,floor_view,concourse_view,world_window]:
		if view.visible: behind_room = view
		view.hide()
	floor_button.disabled = false
	floor_button.text = "Leave room"
	room_view.enter(room,at,titles)
	room_view.show()
	room_view.grab_focus()

func _hide_room() -> void:
	if room_view == null or not room_view.visible: return
	room_view.hide()
	var you: Dictionary = multiverse.visitor("you")
	var outside: bool = you.world != "mall" or not you.ride.is_empty()
	var view: Control = world_window if outside else (map if behind_room == world_window else behind_room)
	view.show()
	floor_button.disabled = outside
	floor_button.text = "Local floor" if view in [map,world_window] else "Colony map"

func _room_left() -> void:
	var id := str(room_view.room.manifest.id)
	world_packages_panel.open(self)
	for control: Node in features.get_children():
		if control.get_meta("enters","") == id: control.grab_focus()

func _leave_concourse() -> void:
	# A room opened from the concourse gives back the map: its place is taken by a district.
	if behind_room == concourse_view: behind_room = map
	if not concourse_view.visible: return
	concourse_view.hide()
	map.visible = not world_window.visible
	floor_button.text = "Local floor"

func _select(id: String) -> void:
	_leave_concourse()
	ride_epoch += 1
	selected = id
	wing = {}
	map.selected = id
	map.train = ""
	map.queue_redraw()
	var d: Dictionary = atlas.districts[id]
	directory.select(int(d.n) - 1)
	title.text = "Nexus station" if id == "nexus" else d.n + "  " + d.name
	info.text = d.landmark + "\n" + d.role
	_clear_details()
	match id:
		"nexus":
			_btn("Command Mode · task board", _task_board)
			_btn("Comfort and display", _settings)
			var sample_button := _btn("Offline scripted sample check", _open_shared_tool.bind(_sample))
			sample_button.tooltip_text = "Uses scripted samples, not AI."
			sample_button.accessibility_description = "Uses scripted samples, not AI."
			features.add_child(_label("Uses scripted samples, not AI."))
		"archive": _btn("Open local Archive", _archive)
		"hypernet":
			_btn("World Directory · Eternal Transit", _world_panel)
			_btn(Concourse.ENTRY, _concourse)
		"residential":
			_btn("HR Department", _hr_department)
			_btn("Crew chat · June, Kit, and Moss", _crew_roster)
		"industrial": _btn("Workflows · task dependencies", _task_board)
		"engineering": _btn("Open Arcade QA fixture", _open_shared_tool.bind(_sample))
		"mall": _btn("Open latest receipt", _receipt)
		"botanical": _btn("Colony simulation", colony_panel.open.bind(self,true))
		"backrooms": _btn("Generated wings", wings_panel.open.bind(self,true))
	var beyond: String = colony_panel.research.store.shortcut(id)
	if not beyond.is_empty(): _btn("Take the garden shortcut to " + str(atlas.districts[beyond].name),_select.bind(beyond))
	for gate: Dictionary in atlas.data.gates:
		if gate.from == id:
			_btn("Enter " + str(gate.name), _enter_wing.bind(gate))
	features.add_child(_label("Transit · choose a destination", 18))
	var stops := OptionButton.new()
	stops.accessibility_name = "Destination"
	features.add_child(stops)
	var destinations: Array[String] = []
	for other: Dictionary in atlas.data.districts:
		if other.id != id:
			destinations.append(other.id)
			stops.add_item(other.n + " " + other.name)
	var itinerary := _label("")
	features.add_child(itinerary)
	var preview := func(index: int) -> void:
		var path := atlas.ride(id, destinations[index])
		var names := PackedStringArray()
		for step: String in path:
			names.append(atlas.districts[step].n)
		itinerary.text = "Route: " + " → ".join(names)
	stops.item_selected.connect(preview)
	preview.call(0)
	_btn("Board train or lift", func() -> void: _ride(destinations[stops.selected]))
	# Append new tools after the established Nexus navigation controls.
	if id == "nexus":
		_calculator_entry(false)
		_time_tracker_entry(false)

func _ride(to: String) -> void:
	var path := atlas.ride(selected, to)
	if path.is_empty():
		return
	ride_epoch += 1
	var ticket := ride_epoch
	for stop: String in path:
		if ticket != ride_epoch: break
		map.train = stop
		map.queue_redraw()
		# The stops pass faster than they can be said. Only the arrival is spoken.
		status.accessibility_live = AccessibilityServer.LIVE_OFF
		status.text = "Transit · " + str(atlas.districts[stop].name)
		await get_tree().create_timer(0.26).timeout
	status.accessibility_live = AccessibilityServer.LIVE_POLITE
	if ticket == ride_epoch:
		_select(to)
		status.text = ". ".join(PackedStringArray(["Arrived at " + str(atlas.districts[to].name)]) + arrivals)
		arrivals.clear()

func _settings(return_to_update_center: bool = false) -> void:
	_clear_details(false, true)
	features.add_child(_label("Lighting", 19))
	for mode: String in ["Local", "Dawn", "Day", "Dusk", "Night"]:
		_btn("Follow local time" if mode == "Local" else mode, func() -> void:
			_write("lighting", "", mode, "Lighting: " + mode)
			_set_time())
	features.add_child(_label("Motion",19))
	features.add_child(_label("Reduce motion skips the mall walking animation and keeps the ETERNAL TRANSIT scenery still. Journey times and arrivals are unchanged. Where Windows or macOS is set to reduce motion, it starts on here too, and you can turn it off."))
	motion_button = Button.new()
	motion_button.text = _motion_caption()
	features.add_child(motion_button)
	motion_button.disabled = profile.read_only or not profile.load_error.is_empty()
	motion_button.pressed.connect(_switch_motion)
	features.add_child(_label("Effects",19))
	var effects := Button.new()
	effects.text = _effects_caption()
	effects.tooltip_text = "Low hides the map's stars, glows and floor tiles, the mall's pools of light and SOMNIA cloud bands. Navigation and motion settings are unchanged."
	features.add_child(effects)
	if pi_lightweight: features.add_child(_label("Lightweight launch: frame cap %d FPS (not measured frame rate), Low effects until restart. Saved settings are unchanged." % Engine.max_fps))
	effects.disabled = pi_lightweight or profile.read_only or not profile.load_error.is_empty()
	effects.pressed.connect(func() -> void:
		if pi_lightweight: return
		_write("low_effects","",not profile.state.low_effects,"Effects preference saved.")
		_apply_effects()
		effects.text = _effects_caption())
	var focus_preset := Button.new()
	focus_preset.text = _keyboard_focus_caption()
	focus_preset.tooltip_text = "Add a bold outline to focused buttons, menus and text fields."
	features.add_child(focus_preset)
	focus_preset.disabled = profile.read_only or not profile.load_error.is_empty()
	focus_preset.pressed.connect(func() -> void:
		_write("strong_focus","",not profile.state.strong_focus,"Keyboard focus preference saved.")
		_apply_keyboard_focus()
		focus_preset.text = _keyboard_focus_caption())
	features.add_child(_label("Reading size",19))
	var current_size := _label(_reading_size_caption())
	features.add_child(current_size)
	features.add_child(_label("Enlarge headings and read-only text in the tool panel without zooming the map. Buttons and editable fields keep their standard text size."))
	for percent: int in Profile.READING_SIZES:
		_btn("Set reading size to %d%%" % percent, func() -> void:
			if int(profile.state.reading_size) == percent: return
			_write("reading_size","",percent,"Reading size saved.")
			current_size.text = _reading_size_caption()
			for label: Label in [title,info,status]: _resize_label(label)
			_resize_panel_text(features)).disabled = profile.read_only or not profile.load_error.is_empty()
	_btn("Local AI · hardware-fit review", _local_ai_review)
	_btn("Discord status…", _discord_page)
	var updates := _btn("System Update Center", _open_update_center)
	if return_to_update_center: updates.grab_focus()
	_btn("Make a local recovery copy…", _profile_recovery).disabled = profile.read_only
	_btn("Check a recovery copy…", _pick_recovery_copy)
	_btn("Back to district", _select.bind(selected))

func _local_ai_review() -> void:
	LocalAIReview.open(self,_settings)
	_btn("Review installed local model metadata…",_local_ai_catalog)

func _process(_elapsed:float)->void:
	# Only mounted catalog view state is checked; no background inventory
	# request or hardware readings. An observed scope break is permanent.
	if local_ai_scope.is_valid() and not local_ai_scope.call() and local_ai_revoke.is_valid():
		local_ai_revoke.call()

func _local_ai_catalog() -> void:
	_clear_details(false,true)
	features.add_child(_label("Local AI · installed model metadata",19))
	features.add_child(_label("An optional, separately approved fixed local GET lists model metadata. No model runs or gets installed; the daemon can be absent or report inaccurate information. No credentials, prompts or profile content are sent. No automatic or cloud fallback."))
	var output:=_label("Not checked. Choose review to open one native approval.")
	output.accessibility_name="Local AI catalog results"
	output.accessibility_live=AccessibilityServer.LIVE_POLITE
	var world:Dictionary=multiverse.visitor("you").duplicate(true)
	var profile_at_open:RefCounted=profile
	var bound:Dictionary={"valid":true}
	var scope:=func()->bool:
		return bound.valid and get_tree().current_scene==self and is_instance_valid(output) and output.is_inside_tree() and output.get_parent()==features and output.is_visible_in_tree() and profile==profile_at_open and core.profile==profile_at_open and not profile.read_only and profile.load_error.is_empty() and not workbench.unreadable and not workbench.board.paused and crew_chat.running.is_empty() and world==multiverse.visitor("you") and world.get("ride",{}).is_empty()
	var fit:=LocalAICatalogFit.new()
	fit.name="LocalAICatalogFit"
	fit.bind(scope,LocalAIHost.host_memory)
	var present:=func(outcome:Dictionary):
		if not scope.call(): return
		fit.clear()
		if outcome.has("error"):
			output.text=outcome.error
			return
		if not fit.replace(outcome.get("models")):
			output.text="Invalid local catalog metadata."
			return
		var lines:=PackedStringArray(["Daemon-reported local GGUF metadata (not proof of installation, capability or permission)."])
		for row:Dictionary in outcome.models:
			lines.append("%s · %s" % [row.name,"unknown disk bytes" if row.sizeBytes==null else "%d disk bytes" % row.sizeBytes])
		if outcome.models.is_empty(): lines.append("No eligible local GGUF metadata was reported.")
		output.text="\n".join(lines)
	var scan:=_btn("Review one local inventory read",func():
		if not scope.call():
			if output.is_inside_tree(): output.text="Inventory unavailable in this scope or while dispatch is paused."
			return
		fit.clear()
		output.text="Awaiting explicit native approval…"
		if not core.local_ai_inventory.begin(self,scope,present) and core.local_ai_inventory.active():
			output.text="Another inventory review is pending. Cancel or finish it first.")
	features.add_child(output)
	features.add_child(fit)
	var inventory:Node=core.local_ai_inventory
	var invalidate:=func():
		if not bound.valid: return
		bound.valid=false
		set_process(false)
		fit.clear()
		if is_instance_valid(output) and output.is_inside_tree():
			output.text="Inventory scope changed. Reopen the review before checking again."
			scan.disabled=true
		inventory.cancel_owner(self)
	local_ai_scope=scope
	local_ai_revoke=invalidate
	inventory.revoked.connect(invalidate)
	set_process(true)
	var on_change:=func():
		if not output.is_inside_tree(): return
		if inventory.owned_by(self) and inventory.reading(): output.text="Reading approved local inventory once…"
		elif not inventory.active() and output.text in ["Awaiting explicit native approval…","Reading approved local inventory once…"]:
			output.text="Inventory review ended or was cancelled."
	inventory.changed.connect(on_change)
	output.tree_exiting.connect(func():
		if is_instance_valid(inventory):
			if inventory.changed.is_connected(on_change): inventory.changed.disconnect(on_change)
			if inventory.revoked.is_connected(invalidate): inventory.revoked.disconnect(invalidate),CONNECT_ONE_SHOT)
	_btn("Cancel inventory review",func():
		if output.is_inside_tree():
			fit.clear()
			core.local_ai_inventory.cancel_owner(self)
			output.text="Inventory review cancelled. Already transmitted requests cannot be recalled.")
	_btn("Back to local hardware review",_local_ai_review)
	scan.grab_focus()

func _exit_tree() -> void:
	if is_instance_valid(core) and is_instance_valid(core.local_ai_inventory): core.local_ai_inventory.cancel_owner(self)

## Opening the page never contacts the network. A single explicit Check press
## starts the one bounded metadata request, and leaving the page cancels it.
func _open_update_center(return_to_city: bool = false) -> void:
	update_return_city = return_to_city
	update_return_title = title.text
	update_return_info = info.text
	_update_page()

func _update_changed() -> void:
	if update_open: _update_page()

func _update_page() -> void:
	_clear_details(true, true)
	update_open = true
	title.text = "System Update Center"
	info.text = "Godot 2D preview · Manual release check only"
	var version := str(ProjectSettings.get_setting("application/config/version",""))
	var platform := OS.get_name()
	var arch := Engine.get_architecture_name()
	features.add_child(_label("Build: %s · %s · %s" % [version,platform,arch]))
	features.add_child(_label("Check contacts only api.github.com for the official crabmane/liminal-os public latest release. GitHub receives the usual network metadata and app user-agent, never your profile, notes, tasks, files or credentials. Off until you click."))
	var check := _btn("Check official release",func() -> void:
		update_checker.check(version,platform,arch))
	check.disabled = update_checker.waiting
	var cancel_check := _btn("Cancel check",update_checker.cancel)
	cancel_check.disabled = not update_checker.waiting
	var result: Dictionary = update_checker.outcome
	status.text = str(result.message)
	features.add_child(_label(str(result.message)))
	if result.has("tag"):
		features.add_child(_label("Latest published stable tag: " + str(result.tag) + " · " + str(result.published_at)))
	if result.state == "available":
		features.add_child(_label("Matching archive: %s · %d bytes" % [result.asset,result.bytes]))
		features.add_child(_label("Release-reported digest (not verified): " + (str(result.digest) if not str(result.digest).is_empty() else "Not supplied")))
	if not str(result.get("notes","")).is_empty():
		features.add_child(_label("Publisher's release notes (untrusted text):"))
		features.add_child(_quote(str(result.notes)))
	# The link is always constructed by the checker from its fixed repository and
	# strict tag. The response's download URL and note links are never opened.
	_btn("Open official GitHub releases in browser",func() -> void:
		var err := OS.shell_open(UpdateChecker.release_url(result.get("tag")))
		if err != OK: status.text = "Could not open the official releases page.")
	features.add_child(_label("Nothing is downloaded, installed, verified, executed or restarted by this tool. Short-lived Actions preview artifacts are not release assets. Before any manual update, make a private local recovery copy; keep the old app and backup, verify the official archive's checksum and source, and install in a new empty folder. Do not bypass OS signing or security protections."))
	if update_return_city:
		_btn("Back to City directory",_city_directory)
	else:
		_btn("Back to comfort settings",func() -> void:
			title.text = update_return_title
			info.text = update_return_info
			_settings(true))
	# A refresh replaces the old controls; put keyboard focus on a usable action.
	if update_checker.waiting: cancel_check.grab_focus()
	else: check.grab_focus()

## What Discord would be told stands above the switches, word for word, from the file that sends it.
func _discord_page() -> void:
	_clear_details()
	features.add_child(_label("Discord status",19))
	features.add_child(_label("Off unless you turn it on. When it is on, the Discord app on this computer shows this on your profile while LIMINAL OS is open:"))
	features.add_child(_label("First switch:\nPlaying %s\n%s" % [DiscordStatus.APPLICATION_NAME,DiscordStatus.OPEN]))
	features.add_child(_label("Both switches, in a built-in world:\nPlaying %s\n%s\n%s\nor the name of the one you are in: %s. A community room is never named." % [DiscordStatus.APPLICATION_NAME,DiscordStatus.OPEN,
		DiscordStatus.activity("somnia").state,", ".join(PackedStringArray(DiscordStatus.WORLDS.values()))]))
	features.add_child(_label("Who can see it is up to Discord: your friends and people in servers you share, as set in Discord under User Settings, Activity Sharing. Discord also gets this app’s ID and process number, and may keep a recent activity."))
	features.add_child(_label("Never sent: a note, a task, a crew member, a project, a file, a model or anything typed."))
	discord_note = _label("")
	features.add_child(discord_note)
	var app := _btn("",func() -> void: _discord_choose(not discord.on,discord.with_world))
	var world := _btn("",func() -> void: _discord_choose(discord.on,not discord.with_world))
	app.set_meta("discord","app")
	world.set_meta("discord","world")
	_btn("Back to comfort settings",_settings)
	_discord_changed()

func _discord_choose(app: bool, world: bool) -> void:
	var result: Dictionary = discord.choose(app,world)
	status.text = result.get("error","Discord status is on." if app else "Discord status is off.")

func _discord_changed() -> void:
	if not is_instance_valid(discord_note): return
	discord_note.text = _discord_text()
	for item: Node in features.get_children():
		if not item is Button or not item.has_meta("discord"): continue
		var first: bool = item.get_meta("discord") == "app"
		item.text = "Show in Discord that this app is open: %s" % _on_off(discord.on) if first else "Also name the built-in world: %s" % _on_off(discord.with_world)
		item.disabled = not discord.available() or (not first and not discord.on)

func _on_off(value: bool) -> String:
	return "On" if value else "Off"

func _discord_text() -> String:
	if DiscordStatus.application_id().is_empty(): return "This build has no Discord application ID yet, so nothing can be shown and the switches cannot be used."
	if not discord.available(): return "Another LIMINAL OS window is open, or this profile cannot be read, so nothing can be shown from here."
	match discord.state:
		"connecting": return "Asking Discord…"
		"shown": return "Discord took the status and can show it now."
		"waiting": return "Discord was not found or did not answer. The app looks again every half minute."
		"refused": return "Discord did not take the status%s. Turn the first switch off and on to try again." % (" (code %d)" % discord.code if discord.code != 0 else "")
	return "Off. Nothing is sent to Discord."

func _keyboard_focus_caption() -> String:
	return "Keyboard focus: Strong" if profile.state.strong_focus else "Keyboard focus: Standard"

func _apply_keyboard_focus() -> void:
	if not profile.state.strong_focus:
		theme = null
		return
	var outline := StyleBoxFlat.new()
	outline.draw_center = false
	outline.border_color = Color.WHITE
	outline.set_border_width_all(3)
	outline.shadow_color = Color.BLACK
	outline.shadow_size = 2
	var focus_theme := Theme.new()
	for kind: String in ["Button", "OptionButton", "CheckButton", "CheckBox", "LineEdit", "TextEdit"]:
		focus_theme.set_stylebox("focus", kind, outline)
	theme = focus_theme

func _effective_low_effects() -> bool:
	return pi_lightweight or profile.state.low_effects

func _effects_caption() -> String:
	if pi_lightweight: return "Effects: Low (lightweight launch)"
	return "Effects: Low" if _effective_low_effects() else "Effects: Full"

func _apply_effects() -> void:
	map.low_effects = _effective_low_effects()
	world_window.low_effects = _effective_low_effects()
	room_view.low_effects = _effective_low_effects()
	floor_view.low_effects = _effective_low_effects()
	floor_view.queue_redraw()
	room_view.queue_redraw()
	map.queue_redraw()
	world_window.queue_redraw()

func _reading_size_caption() -> String:
	return "Current reading size: %d%%" % int(profile.state.reading_size)

func _motion_caption() -> String:
	if not still(): return "Reduce motion: Off"
	return "Reduce motion: On" if profile.state.reduce_motion else "Reduce motion: On, from this computer"

## Whether scenery and walks keep still: the person's own choice, else what the computer is set to.
func still() -> bool:
	if profile.state.get("full_motion",false): return false
	return profile.state.reduce_motion or system_still.call()

## `full_motion` is saved only by a person who wants motion on a computer set to reduce it.
func _switch_motion() -> void:
	var said := "Motion preference saved."
	if still():
		if profile.state.reduce_motion: _write("reduce_motion","",false,said)
		if still(): _write("full_motion","",true,said)
	else:
		if profile.state.get("full_motion",false): _write("full_motion","",false,said)
		if not still(): _write("reduce_motion","",true,said)
	_apply_motion()
	_tick_world()

func _apply_motion() -> void:
	for view: Control in [floor_view,concourse_view,room_view]: view.reduce_motion = still()
	if is_instance_valid(motion_button): motion_button.text = _motion_caption()

func _pick_recovery_copy() -> void:
	var chooser := FileDialog.new()
	chooser.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	chooser.access = FileDialog.ACCESS_FILESYSTEM
	chooser.filters = PackedStringArray(["*.json ; Local profile recovery copy"])
	chooser.use_native_dialog = true
	add_child(chooser)
	chooser.file_selected.connect(func(path: String) -> void:
		chooser.queue_free()
		_review_recovery_copy(path))
	chooser.canceled.connect(chooser.queue_free)
	chooser.popup_centered_ratio(.68)

func _review_recovery_copy(path: String) -> void:
	_clear_details()
	features.add_child(_label("Check a local recovery copy",18))
	features.add_child(_label("Read only this selected file? This checks the saved profile format and paused Workbench. It never replaces your current profile."))
	features.add_child(_label(path))
	_btn("Read and check this copy",func() -> void:
		var report := RecoveryCheck.inspect_selected(path)
		_clear_details()
		features.add_child(_label("Recovery copy check",18))
		if report.has("error"):
			features.add_child(_label(report.error))
		else:
			features.add_child(_label("Readable paused Workbench; no saved worker approval."))
			features.add_child(_label("%d notes · %d tasks · %d queued · %d would be marked interrupted on reopen" % [
				report.notes,report.tasks,report.queued,report.interrupted_on_reopen]))
			features.add_child(_label("Nothing was restored. This check does not guarantee an older build can open the copy."))
		_btn("Back to lighting",_settings))
	_btn("Back without reading",_settings)

func _profile_recovery() -> void:
	_clear_details()
	features.add_child(_label("Local profile recovery copy",18))
	features.add_child(_label("This private copy includes local notes, chats and activity. It is not uploaded or restored automatically. It excludes any pending worker approval and keeps dispatch paused on reopen."))
	_btn("Save recovery copy", func() -> void:
		var result: Dictionary = profile.save_recovery_copy()
		if result.has("error"):
			status.text = result.error
			return
		_clear_details()
		features.add_child(_label("Recovery copy saved. Keep the file private and consult the Godot install guide before restoring it."))
		features.add_child(_label(result.path))
		_btn("Copy file path", func() -> void: DisplayServer.clipboard_set(result.path))
		_btn("Back to lighting", _settings))
	_btn("Back to lighting", _settings)

func _archive() -> void:
	_clear_details()
	features.add_child(_label("Archive · stored in this Godot profile", 18))
	_btn("Crew Memory", _memory_roster)
	_btn("Import one project text file…", _pick_text)
	_btn("Copy one Electron colony memory…", _pick_text.bind(true))
	var notes: Dictionary = profile.state.notes
	var name := LineEdit.new()
	name.placeholder_text = "Note title (1–60 characters)"
	name.max_length = 60
	features.add_child(name)
	var body := TextEdit.new()
	body.placeholder_text = "Write a local note"
	body.custom_minimum_size.y = 140
	body.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	features.add_child(body)
	_btn("Save note", func() -> void:
		var key := name.text.strip_edges()
		if key.is_empty() or body.text.length() > 20000:
			status.text = "Use a title and at most 20,000 characters."
			return
		_write("notes", key, body.text, "Saved note: " + key)
		_archive())
	var export_button := _btn("Export selected saved note for Electron…",func() -> void:
		if not notes.has(name.text) or notes[name.text] != body.text:
			status.text = "Select a saved note without unsaved edits."
			return
		_export_electron_memory(name.text,body.text))
	export_button.disabled = profile.read_only or not profile.load_error.is_empty()
	for key: String in notes.keys():
		_btn(key, func() -> void: name.text = key; body.text = str(notes[key]))
	_btn("Back to district", _select.bind(selected))
	# Append after established Archive controls, preserving their existing focus order.
	var source_profile: RefCounted = profile
	_btn("Read selected saved note links",func() -> void:
		if not is_instance_valid(name) or not is_instance_valid(body) or name.get_parent() != features or body.get_parent() != features or profile != source_profile: return
		if not profile.load_error.is_empty() or not profile.state.notes.has(name.text) or profile.state.notes[name.text] != body.text:
			status.text = "Select a readable saved note without unsaved edits."
			return
		_note_links(name.text))

func _note_links(note_title: String) -> void:
	var result := NoteLinks.read(profile.state.notes,note_title)
	_clear_details()
	features.add_child(_label("Archive · saved note links",18))
	features.add_child(_label("Read-only snapshot of exact [[Saved note title]] references in this local profile. Case-sensitive; no model inference, file paths, cross-profile search or changes. Titles containing brackets or control characters are unsupported in this view. Duplicate references count once per source; self-links are separate."))
	if result.has("error"):
		features.add_child(_label(result.error))
	else:
		features.add_child(_label("Selected note: " + result.selected))
		features.add_child(_label("Outgoing saved note links: %d" % result.outgoing.size()))
		for target: String in result.outgoing: features.add_child(_label("→ " + target))
		features.add_child(_label("Incoming saved note backlinks: %d" % result.incoming.size()))
		for source: String in result.incoming: features.add_child(_label("← " + source))
		features.add_child(_label("Unresolved distinct references: %d · Self-link: %s" % [result.unresolved,"yes" if result.self_link else "no"]))
		features.add_child(_label("This snapshot does not update itself. Return to Archive and read again for changes."))
	var marker: Label = features.get_child(0)
	var back := _btn("Back to Archive",func() -> void:
		if is_instance_valid(marker) and marker.get_parent() == features: _archive())
	back.grab_focus()

func _export_electron_memory(title: String, body: String) -> void:
	var review := ElectronMemory.preview_export(title,body)
	if review.has("error"):
		status.text = review.error
		return
	_clear_details()
	features.add_child(_label("Review one Electron memory export",18))
	features.add_child(_label("Only this saved note is included. This local file contains private text. Electron may normalize or redact it when importing."))
	features.add_child(_label(review.json))
	_btn("Save Electron memory export",func() -> void:
		var result := ElectronMemory.save_export(profile,title,body,review.json)
		if result.has("error"):
			status.text = result.error
			return
		_clear_details()
		features.add_child(_label("Memory exported locally. Keep this file private."))
		features.add_child(_label(result.path))
		_btn("Copy file path",func() -> void: DisplayServer.clipboard_set(result.path))
		_btn("Back to Archive",_archive))
	_btn("Back without saving",_archive)


func _pick_text(electron_memory: bool = false) -> void:
	var chooser := FileDialog.new()
	chooser.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	chooser.access = FileDialog.ACCESS_FILESYSTEM
	chooser.filters = PackedStringArray(["*.md, *.txt, *.json, *.csv ; Small UTF-8 text files"])
	if electron_memory:
		chooser.filters = PackedStringArray(["*.json ; Electron colony memory export"])
	chooser.use_native_dialog = true
	add_child(chooser)
	chooser.file_selected.connect(func(path: String) -> void:
		chooser.queue_free()
		_confirm_read_archive_file(path, electron_memory))
	chooser.canceled.connect(chooser.queue_free)
	chooser.popup_centered_ratio(.68)

func _confirm_read_archive_file(path: String, electron_memory: bool) -> void:
	_clear_details()
	features.add_child(_label("Read this selected file into a local preview?
" + path))
	_btn("Read selected file", func() -> void:
		if electron_memory:
			_open_electron_memory(path)
			return
		var file := ScopedText.read_selected(path)
		if file.has("error"):
			status.text = file.error
		else:
			_preview_import(file))
	_btn("Cancel import", _archive)

func _open_electron_memory(path: String) -> void:
	var result := ElectronMemory.read_selected(path)
	if result.has("error"):
		status.text = result.error
		return
	_clear_details()
	features.add_child(_label("Select one colony memory to copy", 18))
	features.add_child(_label("Only the current title and text are copied. Agent, project and department memories, source references and earlier versions are not copied."))
	var index := 0
	for entry: Dictionary in result.entries:
		index += 1
		_btn("%d. %s" % [index, Exact.shown(str(entry.title))], _preview_electron_memory.bind(entry))
	_btn("Back without saving", _archive)

func _preview_electron_memory(entry: Dictionary) -> void:
	_clear_details()
	features.add_child(_label("Copy to local Archive: " + Exact.shown(str(entry.title)), 18))
	_warn(str(entry.title) + "\n" + str(entry.body))
	features.add_child(_quote(Exact.shown(str(entry.body))))
	_btn("Save colony memory as new note", func() -> void:
		if profile.state.notes.has(entry.title):
			status.text = "A note with this title already exists. Nothing was overwritten."
			return
		_write("notes", entry.title, entry.body, "Saved local note: " + str(entry.title))
		_archive())
	_btn("Back without saving", _archive)

func _preview_import(file: Dictionary) -> void:
	_clear_details()
	features.add_child(_label("Copy into the local Archive: " + Exact.shown(str(file.name)), 18))
	features.add_child(_label("This copies only the previewed text into a new note. Nothing is sent to a provider or edited in the original file."))
	_warn(str(file.text))
	features.add_child(_quote(Exact.shown(str(file.text))))
	_btn("Save as new Archive note", func() -> void:
		_save_copied_note("Imported " + str(file.name).left(40), file.text)
		_archive())
	_btn("Back without saving", _archive)

func _save_copied_note(title_text: String, value: String) -> void:
	var name := title_text
	for i: int in range(1,65):
		if not profile.state.notes.has(name):
			_write("notes",name,value,"Saved separate Archive note: " + name)
			return
		name = title_text + " #" + str(i + 1)
	status.text = "Could not find a free Archive note name."

func _hr_department() -> void:
	_clear_details()
	title.text = "07  HR Department"
	info.text = "Personnel desk · Residential District"
	_show_keyboard_hint()
	features.add_child(_label("Hire a sub-agent",18))
	features.add_child(_label("Choose a lead for the staff file. Enable local work in Crew Permissions, then assign a task in Command Mode. Hiring starts no jobs."))
	var field := LineEdit.new()
	field.placeholder_text = "Sub-agent name"
	field.accessibility_name = "Sub-agent name"
	field.max_length = 64
	features.add_child(field)
	_name_keyboard_focus(field,"Sub-agent name")
	var lead := OptionButton.new()
	lead.accessibility_name = "Lead agent"
	for agent: String in CrewChat.ROLES:
		lead.add_icon_item(portraits[agent],"Reports to " + agent)
		lead.set_item_metadata(lead.item_count - 1,agent)
	features.add_child(lead)
	_name_keyboard_focus(lead,"Lead agent")
	var hire := _btn("Hire sub-agent",func() -> void:
		var result: Dictionary = multiverse.roster.hire(field.text,lead.get_item_metadata(lead.selected))
		status.text = result.get("error","Hired. Local permissions are off.")
		if result.get("ok",false): _hr_department())
	hire.disabled = profile.read_only
	_name_keyboard_focus(hire,"Hire sub-agent")
	_btn("Crew Permissions", _crew_permissions)
	_btn("Command Mode · task board", _task_board)
	_btn("Teams and leads",_teams)
	var members: Array = multiverse.roster.members()
	var leads: Dictionary = multiverse.roster.bosses()
	if multiverse.roster.teams_unreadable(): features.add_child(_label(TEAMS_UNREAD))
	for active: bool in [true,false]:
		var heading := "On staff" if active else "Former staff"
		var count := 0
		for member: Dictionary in members:
			if not member.has("lead") or member.active != active: continue
			if count == 0: features.add_child(_label(heading,18))
			count += 1
			var id := str(member.id)
			features.add_child(_label(_memory_name(id) + " · Lead " + _lead_name(leads.get(id,member.lead))))
			var action := _btn("Fire sub-agent" if active else "Rehire sub-agent",_hr_review.bind(id))
			action.disabled = profile.read_only
	var unread: String = profile.load_error
	if unread.is_empty() and multiverse.roster.unreadable(): unread = "The stored crew roster could not be read. It is left as saved."
	features.add_child(_label(unread if not unread.is_empty() else "%d of 16 custom crew files used, including travelers and former staff." % members.size()))
	_btn("Back to district",_select.bind("residential"))

const TEAMS_UNREAD := "The saved teams of sub-agents cannot be read. They are left as saved, everybody is listed under the original lead on their staff file, and nobody can be moved."

func _teams() -> void:
	var chart: Dictionary = core.organization()
	if chart.has("error"):
		status.text = chart.error
		return
	_clear_details()
	title.text = "07  Teams and Leads"
	info.text = "Personnel desk · Residential District"
	features.add_child(_label("A lead is a line on the staff file. It gives nobody a permission and starts no job. Task counts are read from the task board."))
	if not chart.board: features.add_child(_label("The saved task board cannot be read, so no tasks are counted."))
	if chart.unread: features.add_child(_label(TEAMS_UNREAD))
	for lead: String in chart.teams:
		var leader := _lead_name(lead)
		features.add_child(_label(leader + "’s team",18))
		features.add_child(_label("%s, lead%s%s" % [leader," · reports to " + _lead_name(chart.leads[lead]) if chart.leads.has(lead) else "",_task_counts(chart,lead)]))
		if chart.teams[lead].is_empty(): features.add_child(_label("Nobody reports to %s." % leader))
		for member: Dictionary in chart.teams[lead]:
			var who := _memory_name(member.id)
			features.add_child(_label(who + _task_counts(chart,member.id)))
			var move := _btn("Change lead",_lead_review.bind(member,lead))
			move.accessibility_name = "Change the lead of " + who
			move.disabled = profile.read_only or chart.unread
	if not chart.independent.is_empty():
		features.add_child(_label("Travelers without a lead",18))
		for member: Dictionary in chart.independent: features.add_child(_label(_memory_name(member.id) + _task_counts(chart,member.id)))
	_btn("Team report",_team_report)
	_btn("Back to the HR Department",_hr_department)

func _team_report() -> void:
	_clear_details()
	title.text = "07  Team Report"
	info.text = "Counts from this local profile, as %s. Names of your sub-agents are included; no task title, note, prompt or answer is. Nothing is sent anywhere." % (
		"this window read it when it started; another window may have changed it since" if profile.read_only else "saved now")
	var report: Dictionary = team_report.report()
	if report.has("error"):
		features.add_child(_label(report.error))
		_btn("Back to teams and leads",_teams)
		return
	for team: Dictionary in report.teams:
		features.add_child(_label(team.lead + "’s team",18))
		if not team.reports_to.is_empty(): features.add_child(_label("%s reports to %s." % [team.lead,team.reports_to]))
		_figure_labels(team.lead + ", lead",team.lead_work)
		for member: Dictionary in team.members: _figure_labels(member.name,member.work)
		if team.members.is_empty(): features.add_child(_label("Nobody reports to %s." % team.lead))
		else: _figure_labels("Whole team, %d people with everybody further down" % team.people,team.whole_team)
	features.add_child(_label("In no team",18))
	_figure_labels("Travelers and former staff",report.in_no_team)
	features.add_child(_label(report.coverage))
	features.add_child(_label("Actual expenses: unavailable. Check provider billing separately."))
	var payload := Exact.json(report,"  ")
	features.add_child(_label("Exactly what a saved file holds",18))
	_warn(payload)
	var preview := TextEdit.new()
	preview.editable = false
	preview.custom_minimum_size.y = 192
	preview.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	preview.accessibility_name = "Report as it would be saved"
	preview.text = Exact.shown(payload)
	features.add_child(preview)
	_btn("Save this report locally as JSON",func() -> void:
		var result: Dictionary = team_report.save(payload)
		status.text = result.get("error","Team report saved locally.")
		if result.ok: info.text = "Saved to: " + str(result.path)).disabled = profile.read_only
	_btn("Back to teams and leads",_teams)

func _figure_labels(who: String, work: Dictionary) -> void:
	var parts := PackedStringArray()
	for state: String in work.tasks:
		if work.tasks[state] > 0: parts.append("%d %s" % [work.tasks[state],state])
	if work.handed_to_others > 0: parts.append("%d handed to others" % work.handed_to_others)
	features.add_child(_label("%s: %s" % [who,", ".join(parts) if not parts.is_empty() else "no tasks"]))
	if work.completed_model_tasks.completed > 0: _measured_labels(work.completed_model_tasks)

func _task_counts(chart: Dictionary, crew: String) -> String:
	if not chart.board: return ""
	var counts: Dictionary = chart.work.get(crew,{})
	var parts := PackedStringArray()
	for state: String in ["running","queued","done","failed","cancelled"]:
		if counts.has(state): parts.append("%d %s" % [counts[state],state])
	return " · tasks: " + (", ".join(parts) if not parts.is_empty() else "none")

func _lead_name(lead: String) -> String:
	return lead if lead in CrewChat.ROLES else _memory_name(lead)

func _lead_review(member: Dictionary, now: String) -> void:
	_clear_details()
	var who := _memory_name(member.id)
	var roster: RefCounted = core.permissions.roster
	features.add_child(_label("Who should %s report to?" % who,18))
	features.add_child(_label("They report to %s now. Their permissions, tasks, memory and travel records stay as they are." % _lead_name(now)))
	var team: Array = roster.below(member.id)
	if not team.is_empty(): features.add_child(_label("Their own team goes with them: %s." % ", ".join(team.map(_memory_name))))
	var choice := OptionButton.new()
	choice.accessibility_name = "New lead"
	# A long name is cut short in the closed list rather than pushing the page off the window.
	choice.fit_to_longest_item = false
	choice.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	choice.add_item("Choose a lead")
	choice.set_item_metadata(0,"")
	for lead: String in roster.LEADS + roster.bosses().keys():
		if lead == now or lead == member.id or lead in team: continue
		choice.add_item(_lead_name(lead))
		choice.set_item_metadata(choice.item_count - 1,lead)
	features.add_child(choice)
	var chosen := _label("")
	features.add_child(chosen)
	choice.item_selected.connect(func(index: int) -> void: chosen.text = "New lead: " + choice.get_item_text(index) if index > 0 else "")
	_btn("Keep the lead",_teams)
	_btn("Confirm the move",func() -> void:
		var lead: String = choice.get_item_metadata(choice.selected)
		if lead.is_empty():
			status.text = "Choose a lead first."
			return
		var result: Dictionary = core.change_lead(member.id,member.revision,lead)
		status.text = result.get("error","%s reports to %s now." % [who,_lead_name(lead)])
		_teams()).disabled = profile.read_only

func _hr_review(id: String) -> void:
	var review: Dictionary = core.review_staff(id)
	if review.has("error"):
		status.text = review.error
		if crew_chat.running == id or crew_chat.held.has(id): _show_chat(id,"")
		return
	_clear_details()
	var firing: bool = review.member.active
	features.add_child(_label(("Fire " if firing else "Rehire ") + _memory_name(id) + "?",18))
	if firing:
		features.add_child(_label("Remove work permissions and cancel their queued tasks. Completed work, memory and travel records stay on file. Other tasks that depend on a cancelled task will remain blocked."))
		for item: Dictionary in review.queued:
			features.add_child(_label("Cancel #%d · %s" % [item.id,item.title]))
		if review.approval: features.add_child(_label("Revoke this worker approval."))
		if core.permissions.roster.teams_unreadable(): features.add_child(_label("The saved teams of sub-agents cannot be read, so it is not known who reports to them. The teams are left as saved."))
		if not review.team.is_empty(): features.add_child(_label("Their team reports to %s from then on: %s." % [_lead_name(review.lead),", ".join(review.team.map(_memory_name))]))
	else:
		features.add_child(_label("Restore this identity with permissions off. Cancelled work stays closed."))
	_btn("Keep on staff" if firing else "Keep off staff", _hr_department)
	_btn("Confirm firing" if firing else "Confirm rehire",func() -> void:
		var result: Dictionary = core.change_staff(review)
		status.text = result.get("error","Sub-agent dismissed." if firing else "Rehired. Local permissions are off.")
		_hr_department()).disabled = profile.read_only

func _crew_roster() -> void:
	_clear_details()
	open_chat = "*"
	_show_keyboard_hint()
	features.add_child(_label("Crew Quarters optional chat", 18))
	_name_keyboard_focus(_btn("Crew Permissions", _crew_permissions),"Crew Permissions")
	_name_keyboard_focus(_btn("HR Department", _hr_department),"HR Department")
	_btn("Crew Memory", _memory_roster)
	features.add_child(_label("Optional model chat. One request at a time. No files, tools, shell, or automatic dispatch. Their jobs on the task board are separate offline recipes."))
	for name: String in CrewChat.ROLES:
		var state := " · replying" if crew_chat.running == name else " · idle"
		var member := _btn(name + state, _show_chat.bind(name, ""))
		member.icon = portraits[name]
		features.add_child(_label(str(CrewChat.ROLES[name])))
	for member: Dictionary in multiverse.roster.staff():
		var id := str(member.id)
		var state := " · replying" if crew_chat.running == id else " · local chat"
		_btn(_memory_name(id) + state, _show_chat.bind(id,""))
	_btn("Back to district", _select.bind(selected))
	_btn("Review portable operations / workforce",_portable_counts_panel.bind("crew"))

func _memory_name(agent: String) -> String:
	if agent in CrewMemory.MEMBERS: return agent
	return "%s · %s" % [multiverse.rider_label(agent),agent.right(8)]

func _memory_roster() -> void:
	_clear_details()
	features.add_child(_label("Crew Memory",18))
	features.add_child(_label("Reviewed references to local Archive notes. They stay with the crew member across worlds and are never automatically sent to a model."))
	for agent: String in CrewMemory.MEMBERS:
		_btn("%s · %d references" % [agent,core.memory.entries(agent).size()], _agent_memory.bind(agent))
	for member: Dictionary in multiverse.roster.members():
		var id := str(member.id)
		_btn("%s · %d references" % [_memory_name(id),core.memory.entries(id).size()], _agent_memory.bind(id))
	_btn("Back to district", _select.bind(selected))

func _agent_memory(agent: String) -> void:
	_clear_details()
	features.add_child(_label(_memory_name(agent) + " · memory references",18))
	if core.memory.unreadable(agent):
		features.add_child(_label("These saved memory references use a format this build cannot read. What could be read is shown and nothing will be saved over them."))
	_btn("Add a reviewed Archive reference", _choose_memory.bind(agent))
	for row: Dictionary in core.memory.entries(agent):
		_btn("%s: %s (%s)" % [row.kind,row.title,row.state], _memory_detail.bind(agent,row))
	_btn("Back to Crew Memory", _memory_roster)

func _choose_memory(agent: String) -> void:
	_clear_details()
	features.add_child(_label("Choose one Archive note for " + _memory_name(agent),18))
	var titles: Array = profile.state.notes.keys()
	titles.sort()
	if titles.is_empty():
		features.add_child(_label("Create a note in the Archive first."))
		_btn("Open Archive", _archive)
	else:
		var notes := OptionButton.new()
		notes.accessibility_name = "Archive note"
		var kind := OptionButton.new()
		kind.accessibility_name = "Kind of memory"
		for name: String in titles: notes.add_item(name)
		for category: String in CrewMemory.KINDS: kind.add_item(category)
		features.add_child(notes)
		features.add_child(kind)
		_btn("Preview reference", func() -> void:
			_review_memory(agent,titles[notes.selected],CrewMemory.KINDS[kind.selected]))
	_btn("Back to " + _memory_name(agent), _agent_memory.bind(agent))

func _review_memory(agent: String, title_text: String, kind: String) -> void:
	var reviewed: Dictionary = core.memory.preview(agent,title_text,kind)
	if reviewed.has("error"):
		status.text = reviewed.error
		return
	_clear_details()
	features.add_child(_label("Remember as " + kind + " · " + _memory_name(agent),18))
	_warn(title_text + "\n" + str(reviewed.body))
	features.add_child(_quote(Exact.shown(title_text + "\n\n" + str(reviewed.body))))
	_btn("Save reviewed reference", func() -> void:
		var result: Dictionary = core.memory.remember(agent,title_text,kind,reviewed.proof)
		status.text = result.get("error","Local reference saved. No model request was sent.")
		if result.get("ok",false): _agent_memory(agent))
	_btn("Back without saving", _agent_memory.bind(agent))

func _memory_detail(agent: String, row: Dictionary) -> void:
	_clear_details()
	features.add_child(_label(str(row.kind),18))
	_warn(str(row.title))
	features.add_child(_quote(Exact.shown(str(row.title)),18))
	features.add_child(_label("Last reviewed %s UTC · %s" % [row.at,row.state]))
	if row.state == "changed":
		features.add_child(_label("The Archive text changed after this reference was approved. Review the new version before trusting it."))
		_btn("Review the changed note", _review_memory.bind(agent,row.title,row.kind))
	elif row.state == "current":
		var current: Dictionary = core.memory.preview(agent,row.title,row.kind)
		if current.has("body"):
			_warn(current.body)
			features.add_child(_quote(Exact.shown(current.body)))
		if agent in CrewMemory.MEMBERS:
			_btn("Queue model review from this reference", func() -> void:
				var result: Dictionary = workbench.add(("Review reference: " + str(row.title)).left(80),
					"model",agent,row.title,0,{"kind":row.kind,"proof":row.proof})
				status.text = result.get("error","Task queued. It still requires an exact model approval.")
				if result.get("ok",false): _task_details(int(result.id)))
		else:
			features.add_child(_label("Archive references stay local for this traveler and cannot be queued for model review."))
	_btn("Remove reference…", func() -> void:
		_clear_details()
		features.add_child(_label("Remove this memory reference? The Archive note will remain unchanged."))
		_btn("Remove reference only", func() -> void:
			var result: Dictionary = core.memory.forget(agent,row.title,row.kind,row.proof)
			status.text = result.get("error","Reference removed.")
			if result.get("ok",false): _agent_memory(agent))
		_btn("Keep reference", _agent_memory.bind(agent)))
	_btn("Back to " + _memory_name(agent), _agent_memory.bind(agent))

func _crew_permissions() -> void:
	_clear_details()
	features.add_child(_label("Crew Permissions",18))
	features.add_child(_label("These switches gate new requests for this agent in every world and in the worker. Turning a switch on still requires exact approval. Changing a switch does not cancel a request already sent."))
	if core.permissions.unreadable():
		features.add_child(_label("The saved crew permissions use a format this build cannot read. Every switch is shown off, model requests are blocked and nothing will be saved over that record."))
	var labels := {"ollama":"Ollama","claude":"Claude API","openai":"OpenAI GPT","lmstudio":"LM Studio local chat","archive_context":"Attach an Archive note","offline_fixture":"Run the offline Arcade sample","local_model":"Ollama Workbench tasks (text only)","local_worker":"Allow one-shot local worker handoffs","magnitude":"Magnitude local chat"}
	for agent: String in CrewChat.ROLES:
		features.add_child(_label(agent,17))
		var rules: Dictionary = core.permissions.rules(agent)
		for key: String in labels:
			if key in ["offline_fixture","local_model","local_worker"]: continue
			var action := CheckButton.new()
			action.text = labels[key]
			action.accessibility_name = agent
			action.button_pressed = rules[key]
			action.disabled = profile.read_only
			features.add_child(action)
			action.toggled.connect(func(allowed: bool) -> void:
				var result: Dictionary = core.permissions.set_permission(agent,key,allowed)
				status.text = result.get("error","Crew permissions saved.")
				if result.has("error"): action.set_pressed_no_signal(not allowed))
	for member: Dictionary in multiverse.roster.staff():
		var id := str(member.id)
		for key: String in ["ollama","offline_fixture","local_model","local_worker"]:
			var local := CheckButton.new()
			local.text = _memory_name(id) + " · " + ("Ollama text chat" if key == "ollama" else labels[key])
			local.button_pressed = core.permissions.rules(id)[key]
			local.disabled = profile.read_only
			features.add_child(local)
			local.toggled.connect(func(allowed: bool) -> void:
				var result: Dictionary = core.permissions.set_permission(id,key,allowed)
				status.text = result.get("error","Permission saved. Each run still needs approval.")
				if result.has("error"): local.set_pressed_no_signal(not allowed))
	var changes: Array = core.permissions.audit()
	changes.reverse()
	if not changes.is_empty():
		features.add_child(_label("Recent changes (UTC)",17))
		for event: Dictionary in changes.slice(0,6):
			features.add_child(_label("%s · %s · %s %s" % [event.utc,_memory_name(event.agent),labels[event.permission],"on" if event.enabled else "off"]))
	_btn("Back to crew roster", _crew_roster)

func _show_chat(agent: String, model_name: String, selected_provider: String = "ollama", task_id: int = 0) -> void:
	_clear_details()
	if model_name.is_empty():
		var preferred: Dictionary = core.default_model(agent)
		model_name = preferred.get("model",model_name)
		selected_provider = preferred.get("provider",selected_provider)
	open_chat = agent if task_id == 0 else ""
	viewed_task = task_id
	if task_id > 0 and not crew_chat.running.is_empty(): waiting_page = [agent,model_name,selected_provider,task_id]
	pending_model = model_name
	pending_provider = selected_provider
	var custom: bool = core.permissions.is_custom(agent)
	var label := _memory_name(agent)
	features.add_child(_label(label + " · " + ("replying" if crew_chat.running == agent else "model console"), 18))
	if custom:
		features.add_child(_label("Ollama text chat only. No history or Archive notes are sent. To opt in or revoke access, use Crew Permissions."))
		_btn("Crew Permissions", _crew_permissions)
	var previous: String = crew_chat.last.get(agent, "")
	if not previous.is_empty(): features.add_child(_label(previous))
	if crew_chat.unreadable(agent): features.add_child(_label(crew_chat.UNREADABLE + " No message is sent while it is there."))
	if crew_chat.held.has(agent):
		features.add_child(_label("Not saved yet, and lost when the app closes. Make room, then save again; no new request is sent."))
		for turn: Dictionary in crew_chat.held[agent]:
			features.add_child(_label("%s · %s\nYou:" % [turn.at,turn.model]))
			features.add_child(_quote(turn.prompt))
			_reply(label + ":",turn)
		_btn("Save unsaved replies again",func() -> void:
			status.text = "Saved." if crew_chat.save_held(agent) else "Still could not be saved."
			_show_chat(agent,model_name,selected_provider,task_id))
	if crew_chat.running == agent:
		_btn("Cancel current reply", crew_chat.cancel)
	if task_id == 0:
		var history: Array = crew_chat.history(agent)
		for entry: Dictionary in history:
			features.add_child(_label("%s · %s\nYou:" % [entry.at,entry.model]))
			features.add_child(_quote(entry.prompt))
			_reply(label + ":",entry)
		if not history.is_empty() and crew_chat.running != agent:
			_btn("Clear local history…", func() -> void:
				_clear_details()
				features.add_child(_label("Delete %s’s saved local chat turns? This cannot be undone." % label))
				_btn("Delete saved chat", func() -> void:
					var err: Error = profile.set_value("crew_chat", agent, [])
					status.text = "Local chat cleared." if err == OK else "Could not clear the history."
					_show_chat(agent,model_name,selected_provider))
				_btn("Keep saved chat", _show_chat.bind(agent,model_name,selected_provider)))
	if crew_chat.running.is_empty():
		var providers: Array = ["ollama"] if custom else Providers.INFO.keys()
		if task_id > 0:
			providers.erase("lmstudio")
			providers.erase("magnitude")
		var choice := OptionButton.new()
		choice.accessibility_name = "Model provider"
		for provider: String in providers: choice.add_item(Providers.INFO[provider].label)
		choice.select(maxi(0,providers.find(selected_provider)))
		features.add_child(choice)
		var model := LineEdit.new()
		model.max_length = 80
		model.placeholder_text = "Exact model ID from the selected provider"
		model.text = model_name
		features.add_child(model)
		if not custom:
			_btn("Save this agent’s model default", func() -> void:
				var result: Dictionary = core.save_default_model(agent,providers[choice.selected],model.text)
				status.text = result.get("error","Model default saved. It does not authorize future requests."))
		var message := TextEdit.new()
		message.placeholder_text = "One instruction for " + label
		if task_id > 0 and not custom:
			message.text = "Review the attached text. Summarize it, then point out gaps or corrections. Return an advisory draft."
		elif task_id == 0:
			message.text = crew_chat.unanswered.get(agent,"")
		message.custom_minimum_size.y = 105
		message.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
		features.add_child(message)
		var consent := CheckBox.new()
		features.add_child(consent)
		var consent_text := func(index: int) -> void:
			consent.button_pressed = false
			match providers[index]:
				"ollama": consent.text = "I disabled Ollama cloud features"
				"lmstudio": consent.text = "I trust this local LM Studio server and selected a local model"
				"magnitude": consent.text = "I trust this local Magnitude server and selected a downloaded local model"
				_: consent.text = "I understand this goes to an external API and may cost money"
		choice.item_selected.connect(consent_text)
		consent_text.call(choice.selected)
		_btn("Preview exact request", func() -> void:
			if workbench.board.paused:
				status.text = "Dispatch is paused. Resume from Command Mode."
				return
			var input: Dictionary = workbench.preview(task_id) if task_id > 0 else {}
			if input.has("error"):
				status.text = input.error
				return
			var provider: String = providers[choice.selected]
			var ready: Dictionary = crew_chat.preview_chat(agent, model.text, message.text, consent.button_pressed, provider, input.get("input",""),task_id)
			if ready.has("error"):
				status.text = ready.error
			else:
				var gate: Dictionary = {"ok":true} if custom and task_id > 0 else core.permissions.check(agent,provider,not ready.attachment.is_empty())
				if gate.has("error"): status.text = gate.error
				else: _chat_preview(agent, ready, task_id, input.get("fingerprint","")))
	if task_id > 0:
		_btn("Back to task", _task_details.bind(task_id))
	else:
		_btn("Back to crew roster", _crew_roster)

func _chat_preview(agent: String, ready: Dictionary, task_id: int = 0, task_approval: String = "") -> void:
	_clear_details()
	open_chat = agent if task_id == 0 else ""
	viewed_task = task_id
	pending_model = ready.model
	pending_provider = ready.provider
	features.add_child(_label("Approve one model request · " + _memory_name(agent), 18))
	if task_id > 0: features.add_child(_label("Workbench task #%d" % task_id))
	features.add_child(_label("To: %s\nModel: %s\n\nRole instructions:\n%s" % [ready.url,ready.model,ready.system]))
	features.add_child(_label("Your message:"))
	_warn(str(ready.prompt))
	features.add_child(_quote(Exact.shown(str(ready.prompt))))
	if ready.attachment.is_empty():
		features.add_child(_label("No attachment or chat history."))
	else:
		features.add_child(_label("Exact attached note (no path sent):"))
		_warn(str(ready.attachment))
		features.add_child(_quote(Exact.shown(str(ready.attachment))))
	# How long this app waits for the reply. It is not sent, so it is not part of the request above.
	var limit := OptionButton.new()
	limit.accessibility_name = "Reply time limit"
	for seconds: int in ReplyWait.SECONDS:
		limit.add_item(ReplyWait.choice(seconds))
	features.add_child(limit)
	_btn("Approve and send once", func() -> void:
		if workbench.board.paused or not crew_chat.running.is_empty():
			status.text = "Dispatch is paused or another model is busy."
			return
		var result: Dictionary
		var reply_wait: int = ReplyWait.SECONDS[limit.selected]
		if task_id > 0:
			result = core.dispatch_job(task_id,ready.model,ready.prompt,true,ready.provider,task_approval,ready.fingerprint,reply_wait)
		else:
			result = core.send_chat(agent,ready.model,ready.prompt,true,ready.fingerprint,ready.provider,reply_wait)
		status.text = result.get("error","Approved model reply started." if reply_wait == ReplyWait.DEFAULT
			else "Approved model reply started. It may take up to %d minutes." % ReplyWait.minutes(reply_wait))
		if task_id > 0 and result.get("ok",false): _task_details(task_id))
	if task_id > 0 and (workbench.task(task_id).get("recipe") == "model" or (
		workbench.task(task_id).get("recipe") == "local_model" and core.permissions.rules(agent).get("local_worker",false))):
		var delay := OptionButton.new()
		delay.accessibility_name = "When the worker may start"
		for label: String in ["Worker: start any time", "Worker: after 1 minute", "Worker: after 2 minutes", "Worker: after 5 minutes"]:
			delay.add_item(label)
		features.add_child(delay)
		_btn("Save one approval for headless worker", func() -> void:
			var reply_wait: int = ReplyWait.SECONDS[limit.selected]
			var result: Dictionary = core.stage_worker(task_id,ready.model,ready.prompt,true,ready.provider,
				task_approval,ready.fingerprint,Time.get_unix_time_from_system(),[0,60,120,300][delay.selected],reply_wait)
			status.text = result.get("error","Worker approval saved for 10 minutes. No request has been sent." + (
				"" if reply_wait == ReplyWait.DEFAULT else " The worker will wait up to %d minutes for the reply." % ReplyWait.minutes(reply_wait)))
			if result.get("ok",false): _task_details(task_id))
	_btn("Cancel preview", _show_chat.bind(agent,ready.model,ready.provider,task_id))

func _model_done(task_id: int, result: Dictionary) -> void:
	status.text = result.get("error","Model task reply saved; source note unchanged.")
	if viewed_task == task_id: _task_details(task_id)

func _chat_changed() -> void:
	if not crew_chat.running.is_empty():
		chatting = "" if crew_chat.on_task() else crew_chat.running
	elif not chatting.is_empty():
		var ended := str(crew_chat.last.get(chatting,""))
		# As with arrivals: during a ride across the colony the line belongs to its stops.
		if status.accessibility_live == AccessibilityServer.LIVE_OFF: arrivals.append(ended)
		else: status.text = ended
		chatting = ""
	if crew_chat.running.is_empty() and not waiting_page.is_empty():
		_show_chat.callv(waiting_page)
	elif open_chat == "*":
		_crew_roster()
	elif not open_chat.is_empty():
		_show_chat(open_chat, pending_model, pending_provider)

func _usage_panel() -> void:
	_clear_details()
	features.add_child(_label("Usage and request limits",18))
	var stats: Dictionary = core.usage.snapshot(Usage.utc_day())
	features.add_child(_label("UTC day: %s. Limits are local counts of request attempts, not a dollar cap. Cost is unavailable here. Missing provider usage is shown separately." % stats.utc_day))
	if core.usage.unreadable():
		features.add_child(_label("The saved usage record uses a format this build cannot read. Every limit is shown as zero, model requests are blocked and nothing will be saved over that record."))
	for provider: String in Providers.INFO:
		var row: Dictionary = stats.providers[provider]
		features.add_child(_label("%s: %d/%d attempts · %d input + %d output tokens reported · %d attempts without token data" %
			[Providers.INFO[provider].label,row.attempts,row.limit,row.input,row.output,row.attempts-row.reported]))
		var setting := SpinBox.new()
		setting.accessibility_name = "Daily request limit for " + str(Providers.INFO[provider].label)
		setting.get_line_edit().accessibility_name = "Daily request limit for " + str(Providers.INFO[provider].label)
		setting.min_value = 0
		setting.max_value = 100
		setting.value = row.limit
		features.add_child(setting)
		_btn("Save limit: " + str(Providers.INFO[provider].label), func() -> void:
			var result: Dictionary = core.usage.set_limit(provider,int(setting.value))
			status.text = result.get("error","Daily request limit saved.")
			_usage_panel())
	_btn(capture_panel.HEADING,capture_panel.open.bind(self))
	_btn("Back to Command Mode", _task_board)

func _task_board() -> void:
	_clear_details()
	_show_keyboard_hint()
	features.add_child(_label("Command Mode local scripted recipes", 18))
	if workbench.unreadable:
		features.add_child(_label("The saved task board uses a format this build cannot read. It is shown empty and nothing will be saved over it."))
	_btn("Crew chat · optional local model", _crew_roster)
	_btn("Usage and request limits", _usage_panel)
	features.add_child(_label("Queue bounded offline work, not AI. Choose a crew label and optional prerequisite, then approve each exact input. Nothing runs automatically."))
	var paused: bool = workbench.board.paused
	_btn("Resume dispatch" if paused else "Pause dispatch and cancel reply", func() -> void:
		_board_result(core.pause_dispatch(not paused), "Dispatch resumed." if paused else "Dispatch paused."))
	_name_keyboard_focus(_btn("Queue a new task", _new_task),"Queue a new task")
	for name: String in Workbench.CREW:
		var queued := 0
		var done := 0
		for item: Dictionary in workbench.tasks():
			if item.crew == name:
				if item.state == "queued": queued += 1
				if item.state == "done": done += 1
		features.add_child(_label("%s · %s · %d queued / %d finished" % [name, Workbench.CREW[name], queued, done]))
	for item: Dictionary in workbench.tasks():
		_btn("#%d  %s · %s" % [int(item.id), item.title, item.state], _task_details.bind(int(item.id)))
	if not workbench.board.events.is_empty():
		_btn("Open activity log", _task_events)
	if workbench.tasks().any(func(job: Dictionary) -> bool: return job.state in Workbench.FINISHED):
		_btn("Clear finished tasks", _clear_finished)
	_btn("Back to district", _select.bind(selected))

func _new_task() -> void:
	_clear_details()
	_show_keyboard_hint()
	features.add_child(_label("Queue a Workbench task", 18))
	var title_input := LineEdit.new()
	title_input.placeholder_text = "Task title"
	title_input.max_length = 80
	features.add_child(title_input)
	_name_keyboard_focus(title_input,"Task title")
	var recipe := OptionButton.new()
	recipe.accessibility_name = "Kind of task"
	recipe.add_item(Workbench.RECIPES.fixture)
	recipe.add_item(Workbench.RECIPES.note)
	recipe.add_item(Workbench.RECIPES.model)
	if multiverse.roster.members().any(func(row: Dictionary) -> bool: return workbench.eligible(row.id,"local_model")):
		recipe.add_item(Workbench.RECIPES.local_model)
	features.add_child(recipe)
	var titles: Array = profile.state.notes.keys()
	var note := OptionButton.new()
	note.accessibility_name = "Archive note"
	note.add_item("Choose an Archive note")
	for title_text: String in titles: note.add_item(title_text)
	features.add_child(note)
	note.hide()
	recipe.item_selected.connect(func(i: int) -> void: note.visible = i in [1,2])
	var names: Array = []
	var crew := OptionButton.new()
	crew.accessibility_name = "Crew member"
	features.add_child(crew)
	var refresh_crew := func(index: int) -> void:
		names.assign([] if index == 3 else Workbench.CREW.keys())
		crew.clear()
		if index in [0,3]:
			for member: Dictionary in multiverse.roster.members():
				if workbench.eligible(member.id,"fixture" if index == 0 else "local_model"): names.append(member.id)
		for n: String in names: crew.add_item(_memory_name(n))
	refresh_crew.call(recipe.selected)
	recipe.item_selected.connect(refresh_crew)
	var prior := OptionButton.new()
	prior.accessibility_name = "Prerequisite"
	prior.add_item("No prerequisite")
	var prerequisites: Array[int] = [0]
	for item: Dictionary in workbench.tasks():
		if item.state != "cancelled":
			prior.add_item("After #%d · %s" % [int(item.id), item.title])
			prerequisites.append(int(item.id))
	features.add_child(prior)
	var queue_button := _btn("Queue task", func() -> void:
		if crew.selected < 0:
			status.text = "No permitted crew member is available."
			return
		var kind: String = ["fixture","note","model","local_model"][recipe.selected]
		var input: String = titles[note.selected - 1] if kind in ["note","model"] and note.selected > 0 else ""
		_board_result(workbench.add(title_input.text, kind, names[crew.selected], input, prerequisites[prior.selected]), "Task queued; nothing ran."))
	_name_keyboard_focus(queue_button,"Queue task")
	_btn("Back to board", _task_board)

func _task_details(id: int) -> void:
	_clear_details()
	viewed_task = id
	var job: Dictionary = workbench.task(id)
	if job.is_empty():
		_task_board()
		return
	features.add_child(_label(job.title, 18))
	features.add_child(_label("#%d · %s · %s" % [id, _memory_name(job.crew), job.state]))
	if job.has("handed"): features.add_child(_label("Handed down by " + ", then ".join(job.handed.map(_lead_name)) + "."))
	if not job.get("memory_ref",{}).is_empty():
		features.add_child(_label("Reviewed Crew Memory: " + str(job.note)))
	if int(job.after) > 0:
		features.add_child(_label(("Came after task #%d, which was cleared off the board." if workbench.task(int(job.after)).is_empty() else "Requires task #%d to finish.") % int(job.after)))
	if job.state == "done":
		var words: Dictionary = job.result
		if job.recipe == "note":
			features.add_child(_label("%s\n%d words · %d characters\nInput SHA-256: %s" % [words.get("note",""), int(words.get("words",0)),
				int(words.get("characters",0)), words.get("input_sha256","")]))
		elif job.recipe in Workbench.MODEL_RECIPES:
			_reply("The reply:",words)
			_btn("Save answer as a new Archive note", func() -> void:
				_save_copied_note("Draft from task " + str(id), str(words.get("answer",""))))
		else:
			features.add_child(_label("Original passed: %s\nDraft passed: %s" % [str(words.get("original_passed")),str(words.get("draft_passed"))]))
	if job.state in ["failed","cancelled"] and job.result.has("error"):
		features.add_child(_label(str(job.result.error)))
	if job.state == "running" and core.held.has(id):
		var answered: bool = core.held[id].has("answer")
		features.add_child(_label(("A reply to this task came in" if answered else "This request ended without a reply") + " but that could not be saved. It is kept until the app closes. Make room for it, then save it again; no new request is sent."))
		if answered: _reply("The reply:",core.held[id])
		else: features.add_child(_label(str(core.held[id].get("error",""))))
		_btn("Save this reply again" if answered else "Save how it ended",func() -> void: core.save_held(id))
	elif job.state == "running":
		_btn("Cancel model request", crew_chat.cancel)
	if job.state == "queued" and profile.state.worker_handoff.get("id",0) == id:
		var ticket: Dictionary = profile.state.worker_handoff
		var earliest: float = float(ticket.get("not_before",ticket.get("at",0)))
		var local_bias: int = Time.get_time_zone_from_system().bias * 60
		var soon := Time.get_datetime_string_from_unix_time(int(earliest) + local_bias,true)
		features.add_child(_label("Worker approval saved. Earliest local start: " + soon + ". Close this app before running the worker. The approval expires 10 minutes after it was saved." + (
			"" if int(ticket.get("wait",ReplyWait.DEFAULT)) == ReplyWait.DEFAULT
			else " The worker will wait up to %d minutes for the reply." % ReplyWait.minutes(int(ticket.wait)))))
		var line := WorkerRun.line()
		if not line.is_empty():
			features.add_child(_label("To run it, copy the line below, open a terminal in the folder this app is in and paste it there. Close this app before you press Enter. Keep the terminal open until the worker has ended; an answer can take %d minutes. Then open the app again to see it. If the app is read-only or still shows this task as running, close it and open it later. If that does not pass, the worker was cut off and left a writer lock.\n" % ReplyWait.minutes(int(ticket.get("wait",ReplyWait.DEFAULT))) + line))
		elif OS.has_feature("template"):
			features.add_child(_label("To run it, close this app and give the program a name of letters and digits, for example LiminalOS.exe. Then open it again: this page shows the line to enter."))
		_btn("Revoke worker approval", func() -> void:
			var result: Dictionary = core.revoke_worker()
			status.text = result.get("error","Worker approval revoked.")
			_task_details(id))
		if not line.is_empty():
			_btn("Copy this line", func() -> void:
				DisplayServer.clipboard_set(line)
				status.text = "Line copied. Paste it in the terminal, then close this app before you press Enter.")
	elif job.state == "queued":
		var preview: Dictionary = workbench.preview(id)
		if preview.has("error"):
			features.add_child(_label(preview.error))
		elif job.recipe in Workbench.MODEL_RECIPES:
			_btn("Review inputs and select model", _show_chat.bind(job.crew,"","ollama",id))
		else:
			features.add_child(_label("Approve: " + Workbench.RECIPES[preview.recipe] + "\n" + (
				"Note: " + preview.note + "\nInput SHA-256: " + preview.input.sha256_text() if preview.recipe == "note" else
				"Bundled fixture only.\n" + Demo.ORIGINAL + "\n" + Demo.DRAFT)))
			_btn("Approve exact input and run", func() -> void:
				var result: Dictionary = workbench.run(id, preview.fingerprint)
				status.text = result.get("error","Task complete. No input was edited.")
				_task_details(id))
			if preview.recipe == "fixture" and preview.crew in Workbench.CREW:
				_btn("Approve sample for one offline worker run", func() -> void:
					var result: Dictionary = core.stage_fixture_worker(id,preview.fingerprint,Time.get_unix_time_from_system())
					status.text = result.get("error","Worker approval saved. No task ran yet.")
					_task_details(id))
		_btn("Cancel queued task", func() -> void: _board_result(workbench.cancel(id), "Queued task cancelled."))
		if hand_down.has_team(job.crew): _btn("Hand down to their team",_hand_down.bind(id)).disabled = profile.read_only
	_btn("Back to board", _task_board)

func _hand_down(id: int) -> void:
	var review: Dictionary = hand_down.review(id)
	if review.has("error"):
		status.text = review.error
		return
	_clear_details()
	var from := _lead_name(review.from)
	features.add_child(_label("Who should take this task from %s?" % from,18))
	features.add_child(_label("#%d · %s · %s" % [id,review.title,Workbench.RECIPES[review.recipe]]))
	features.add_child(_label("Only the owner changes. Nothing runs now: the task waits for your approval as before, and an approval given earlier no longer fits."))
	for rider: String in multiverse.rider_ids():
		if Multiverse.CREW.get(rider,rider) == review.from and rail_desk.desk(rider).task == id:
			features.add_child(_label("It is pinned at %s’s carriage desk. The pin stays behind and shows nothing." % from))
	var choice := OptionButton.new()
	choice.accessibility_name = "New owner"
	choice.fit_to_longest_item = false
	choice.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	choice.add_item("Choose somebody on the team")
	choice.set_item_metadata(0,"")
	for member: Dictionary in review.team:
		if member.reason.is_empty():
			choice.add_item(_memory_name(member.id))
			choice.set_item_metadata(choice.item_count - 1,member.id)
		else: features.add_child(_label("%s %s." % [_memory_name(member.id),member.reason]))
	features.add_child(choice)
	var chosen := _label("")
	features.add_child(chosen)
	choice.item_selected.connect(func(index: int) -> void: chosen.text = "New owner: " + choice.get_item_text(index) if index > 0 else "")
	_btn("Keep the task with them",_task_details.bind(id))
	var hand := _btn("Confirm the handover",func() -> void:
		var to: String = choice.get_item_metadata(choice.selected)
		if to.is_empty():
			status.text = "Choose somebody first."
			return
		var result: Dictionary = hand_down.confirm(id,to,review.proof)
		status.text = result.get("error","Task #%d is with %s now. Nothing ran." % [id,_memory_name(to)])
		_task_details(id))
	hand.disabled = profile.read_only or choice.item_count == 1

func _clear_finished() -> void:
	var review: Dictionary = board_clearing.review()
	if review.has("error"):
		status.text = review.error
		return
	_clear_details()
	features.add_child(_label("Clear finished tasks",18))
	features.add_child(_label("The board holds %d tasks and has %d. The tasks you choose are first saved whole to a file beside this profile, with their replies, and then taken off the board. This app cannot put them back. Nothing is sent anywhere." % [Workbench.TASK_LIMIT,workbench.tasks().size()]))
	features.add_child(_label("The AFTERHOURS and team reports count tasks only while they are on the board, so these leave those counts. Handoffs and model requests already recorded are still counted."))
	var rows := []
	for row: Dictionary in review.tasks:
		if not row.stays.is_empty(): continue
		var notes: Array = row.notes.duplicate()
		for rider: String in multiverse.rider_ids():
			if rail_desk.desk(rider).task == row.id: notes.append("It is pinned at %s’s carriage desk. The pin stays behind and shows nothing." % _lead_name(Multiverse.CREW.get(rider,rider)))
		rows.append({"id":row.id,"notes":notes,"text":"#%d · %s · %s · %s" % [row.id,row.title,_memory_name(row.crew),row.state]})
	var ticks := _tick_rows(rows)
	var staying: Array = review.tasks.filter(func(row: Dictionary) -> bool: return not row.stays.is_empty())
	if not staying.is_empty(): features.add_child(_label("Finished, but staying",18))
	for row: Dictionary in staying: features.add_child(_label("#%d · %s · %s\n%s" % [row.id,Exact.shown(row.title),row.state,row.stays]))
	_tick_action(ticks,"Save a copy and clear the chosen tasks",func(ids: Array) -> void:
		var result: Dictionary = board_clearing.confirm(ids,review.proof)
		if result.has("error"):
			status.text = result.error
			return
		_task_board()
		status.text = "1 task was cleared off the board." if ids.size() == 1 else "%d tasks were cleared off the board." % ids.size()
		info.text = "Copy saved to: " + str(result.path))
	_btn("Back to board",_task_board)

func _task_events() -> void:
	_clear_details()
	features.add_child(_label("Task activity · recorded actions only", 18))
	var events: Array = workbench.board.events.duplicate()
	events.reverse()
	for event: Dictionary in events:
		features.add_child(_label("%s · %s%s" % [event.time, "Task #%d " % int(event.id) if int(event.id) else "", event.action]))
	_btn("Back to board", _task_board)

func _board_result(result: Dictionary, message: String) -> void:
	status.text = result.get("error", message)
	if result.get("ok", false):
		_task_board()

func _sample() -> void:
	_clear_details()
	features.add_child(_label("Arcade QA · offline fixture (not AI)", 18))
	features.add_child(_label("Scope: two app-owned sample strings. Nothing in your workspace is read or changed.\n\nOriginal: " + Demo.ORIGINAL + "\nDraft: " + Demo.DRAFT))
	var fingerprint := Demo.approval()
	_btn("Approve and run exact fixture", func() -> void:
		var out := Demo.run(fingerprint)
		if out.is_empty():
			status.text = "The preview no longer matches. Reopen the fixture."
			return
		_write("receipt", "", out, "Offline check finished; fixture left intact.")
		_receipt())
	_btn("Open the sample guide checks", func() -> void: guide_check_panel.open(self))
	_btn("Back to district", _select.bind(selected))

func _receipt() -> void:
	_clear_details()
	var receipt: Dictionary = profile.state.receipt
	features.add_child(_label("Latest saved receipt", 18))
	if receipt.is_empty():
		features.add_child(_label("No check yet. Run the Arcade QA fixture first."))
	else:
		features.add_child(_label("%s\n%s (local)\n\n%s\n%s\n\n%s\n%s" % [receipt.get("kind", ""), receipt.get("at", ""),
			"Original passed: " + str(receipt.get("original_passed")), receipt.get("original", ""),
			"Draft passed: " + str(receipt.get("draft_passed")), receipt.get("draft", "")]))
	_btn("Back to district", _select.bind(selected))

func _enter_wing(gate: Dictionary) -> void:
	wing = gate
	block = 0
	_wing_details()

func _wing_details() -> void:
	_clear_details()
	features.add_child(_label("%s · Block %d" % [wing.name, block + 1], 18))
	var rng := RandomNumberGenerator.new()
	rng.seed = (str(wing.side) + ":" + str(block)).hash()
	var corridor := PackedStringArray()
	for i: int in range(6):
		corridor.append("%s%s%s" % ["■".repeat(rng.randi_range(1, 4)), "◉", "■".repeat(rng.randi_range(1, 4))])
	features.add_child(_label("Threshold → " + " ─ ".join(corridor) + " → Outward"))
	var key := "%s:%d" % [wing.side, block]
	var bay := LineEdit.new()
	bay.placeholder_text = "Name this block’s bay"
	bay.max_length = 40
	bay.text = str(profile.state.bays.get(key, ""))
	features.add_child(bay)
	_btn("Save bay", func() -> void:
		if not bay.text.strip_edges().is_empty():
			_write("bays", key, bay.text.strip_edges(), "Bay saved."))
	if block < 4095:
		_btn("Explore outward", func() -> void: block += 1; _wing_details())
	if block > 0:
		_btn("Previous block", func() -> void: block -= 1; _wing_details())
	_btn("Return to station", _select.bind(selected))

func _write(section: String, key: String, value: Variant, message: String) -> void:
	var err: Error = profile.set_value(section, key, value)
	status.text = message if err == OK else "Could not save: " + error_string(err)

func _calculator_entry(from_directory: bool) -> void:
	var entry := Button.new()
	entry.text = "Calculator · local arithmetic"
	entry.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	entry.pressed.connect(func() -> void:
		if is_instance_valid(entry) and entry.get_parent() == features:
			_calculator_panel(from_directory))
	features.add_child(entry)

func _calculator_panel(from_directory: bool) -> void:
	_clear_details()
	title.text = "Calculator · local arithmetic"
	info.text = "Offline personal calculator. Nothing is saved or sent."
	features.add_child(_label("Use decimal numbers, + − * / × ÷ and parentheses, up to 256 characters and 32 levels. Ordinary binary floating-point rounding; not exact financial arithmetic. Magnitude limited to 1e100."))
	var field := LineEdit.new()
	field.accessibility_name = "Arithmetic expression"
	field.placeholder_text = "Arithmetic expression"
	# Keep one extra input character so a too-long expression is rejected,
	# rather than accidentally evaluating a truncated valid 256-character prefix.
	field.max_length = Calculator.MAX_CHARS + 1
	field.keep_editing_on_text_submit = true
	field.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	features.add_child(field)
	calculator_source = field
	var result := _label("No calculation yet.")
	result.accessibility_live = AccessibilityServer.LIVE_POLITE
	features.add_child(result)
	calculator_result = result
	var current := func() -> bool: return is_instance_valid(field) and is_instance_valid(result) and calculator_source == field and calculator_result == result and field.get_parent() == features
	var run := func() -> void:
		if not current.call(): return
		calculator_last_evaluated = field.text
		var answer := Calculator.calculate(calculator_last_evaluated)
		result.text = "Result: " + JSON.stringify(answer.value,"",true,true) if answer.ok else "Error: " + answer.error
	field.text_changed.connect(func(_changed: String) -> void:
		if current.call() and field.text != calculator_last_evaluated:
			calculator_last_evaluated = ""
			result.text = "No calculation yet.")
	field.text_submitted.connect(func(_submitted: String) -> void: run.call())
	_btn("Calculate",run)
	_btn("Clear",func() -> void:
		if not current.call(): return
		calculator_last_evaluated = ""
		field.clear()
		result.text = "No calculation yet."
		field.grab_focus())
	if from_directory:
		_btn("Back to World Directory",func() -> void:
			if current.call(): _world_panel())
	else:
		_btn("Back to district",func() -> void:
			if current.call(): _select(selected))
	_btn("Exact decimal SUM scratchpad",func() -> void:
		if current.call(): _decimal_sum_page(from_directory))
	field.grab_focus()

func _decimal_sum_page(from_directory:bool)->void:
	_clear_details()
	title.text="Calculator · exact decimal SUM"
	info.text="Session-only selected values. No spreadsheet file or saved table."
	decimal_sum_panel=DecimalSumPanel.new()
	var tool:Control=decimal_sum_panel
	features.add_child(tool)
	tool.back_requested.connect(func():
		if decimal_sum_panel==tool and tool.is_inside_tree(): _calculator_panel(from_directory))
	tool.focus_input()

func _radio_entries() -> void:
	# Keep the existing traveler picker first and existing keyboard routes stable.
	_btn("Open DREAM RADIO 88.7",_dream_radio_panel)
	if dream_radio.playing or dream_radio.stream_paused: _btn("Stop DREAM RADIO",_stop_dream_radio)

func _stop_dream_radio() -> void:
	dream_radio.stop_listening()
	_world_panel()

func _dream_radio_panel() -> void:
	preload("res://src/dream_radio_panel.gd").new().open(self,dream_radio)

func _show_keyboard_hint() -> void:
	keyboard_hint.text = "Keyboard focus: Other control"
	keyboard_hint.show()

func _name_keyboard_focus(control: Control, caption: String) -> void:
	var label := "Keyboard focus: " + caption
	control.focus_entered.connect(func() -> void:
		if keyboard_hint.visible and control.has_focus(): keyboard_hint.text = label)
	control.focus_exited.connect(func() -> void:
		if keyboard_hint.visible and keyboard_hint.text == label: keyboard_hint.text = "Keyboard focus: Other control")

func _clear_details(keep_update: bool = false, reserve_scroll: bool = false) -> void:
	if is_instance_valid(decimal_sum_panel):
		decimal_sum_panel.close()
		decimal_sum_panel=null
	local_ai_scope=Callable()
	local_ai_revoke=Callable()
	set_process(false)
	if core!=null and core.local_ai_inventory!=null: core.local_ai_inventory.cancel_owner(self)
	if is_instance_valid(keyboard_hint): keyboard_hint.hide()
	# Comfort and the Update Center are long, wrapped pages. Reserve the vertical
	# gutter before building either so showing/hiding its scrollbar cannot change
	# the labels' line breaks on the first layout or a theme refresh. Other tools
	# keep their previous auto-scroll layout.
	var scroll := features.get_parent() as ScrollContainer
	scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_RESERVE if reserve_scroll else ScrollContainer.SCROLL_MODE_AUTO
	if is_instance_valid(time_history_link):
		time_history_link.close()
		time_history_link=null
	time_tracker_reviewed = ""
	time_tracker_rejected = false
	if is_instance_valid(time_tracker_source):
		var old := time_tracker_source
		time_tracker_source = null
		old.clear()
		old.clear_undo_history()
		old.editable = false
	if is_instance_valid(time_tracker_result):
		time_tracker_result.text = "No historical counts reviewed."
		time_tracker_result = null
	calculator_last_evaluated = ""
	if is_instance_valid(calculator_source):
		calculator_source.clear()
		calculator_source.editable = false
		calculator_source = null
	if is_instance_valid(calculator_result):
		calculator_result.text = "No calculation yet."
		calculator_result = null
	if is_instance_valid(portable_counts_link):
		portable_counts_link.close()
		portable_counts_link=null
	if is_instance_valid(portable_counts_source):
		portable_counts_source.clear()
		portable_counts_source.clear_undo_history()
		_portable_counts_invalidate()
		portable_counts_source=null
		portable_counts_result=null
		portable_counts_review_button=null
		portable_counts_rejected=false
	if is_instance_valid(retail_layout_source):
		retail_layout_source.clear()
		retail_layout_source.clear_undo_history()
		_retail_layout_invalidate()
		retail_layout_source=null
		retail_layout_summary=null
		retail_layout_diagram=null
	if update_open and not keep_update:
		update_open = false
		update_checker.cancel()
	_hide_room()
	get_window().title = str(ProjectSettings.get_setting("application/config/name"))
	if poolnet_panel != null: poolnet_panel.hide_view()
	showing_world = false
	world_clock = null
	open_chat = ""
	viewed_task = 0
	waiting_page = []
	for child: Node in features.get_children():
		features.remove_child(child)
		child.queue_free()

func _btn(caption: String, action: Callable) -> Button:
	var control := Button.new()
	control.text = caption
	control.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	control.pressed.connect(action)
	features.add_child(control)
	return control

func _resize_label(label: Label) -> void:
	var base := int(label.get_meta("reading_base"))
	label.add_theme_font_size_override("font_size", roundi(base * float(profile.state.reading_size) / 100.0))

func _resize_panel_text(parent: Node) -> void:
	for child: Node in parent.get_children():
		if child is Label and child.has_meta("reading_base"): _resize_label(child)
		_resize_panel_text(child)

func _label(copy: String, font_size: int = 15, scalable: bool = true) -> Label:
	var label := Label.new()
	label.text = copy
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	if scalable:
		label.set_meta("reading_base",font_size)
		_resize_label(label)
	else:
		label.add_theme_font_size_override("font_size", font_size)
	return label

## Words that are not the application's own, with a bar down their side for all of their length. No text
## of the application has one, so nothing in them can pass for it.
func _quote(words: String, font_size: int = 15) -> Label:
	var label := _label(words,font_size)
	var bar := StyleBoxFlat.new()
	bar.draw_center = false
	bar.border_color = Color("#b9a8e8")
	bar.border_width_left = 3
	bar.content_margin_left = 12
	label.add_theme_stylebox_override("normal",bar)
	# The bar cannot be heard, so it is said as well.
	label.accessibility_description = "Quoted. Not the application's own words."
	return label

## Says it when a text has characters that cannot be seen.
func _warn(words: String) -> void:
	var warning := Exact.warning(words)
	if not warning.is_empty(): features.add_child(_label(warning))

func _reply(intro: String, reply: Dictionary) -> void:
	features.add_child(_label(intro))
	features.add_child(_quote(str(reply.get("answer",""))))
	if reply.get("cut_short") is bool and reply.cut_short:
		features.add_child(_label("The provider stopped this reply at its length limit, so it is not whole."))

func _smoke() -> void:
	var ok: bool = atlas.districts.size() == 12 and atlas.data.gates.size() == 4
	for from: String in atlas.districts:
		for to: String in atlas.districts:
			if from != to:
				var path := atlas.ride(from, to)
				if path.is_empty() or path.front() != from or path.back() != to:
					ok = false
	for pair: Array in [[5,"Night"],[6,"Dawn"],[7,"Day"],[18,"Dusk"],[20,"Night"]]:
		ok = ok and Atlas.phase(pair[0]) == pair[1]
	_select("archive")
	ok = ok and title.text == "04  The Archive" and ":" in time_label.text
	ok = ok and not floor_view.path(Vector2i(5,2)).is_empty() and floor_view.path(Vector2i(5,6)).is_empty()
	_archive()
	ok = ok and profile.set_value("notes", "Smoke note", "Stored locally.") == OK
	var receipt := Demo.run(Demo.approval())
	ok = ok and not receipt.is_empty() and not receipt.original_passed and receipt.draft_passed
	ok = ok and Demo.run("stale").is_empty() and profile.set_value("receipt", "", receipt) == OK
	_enter_wing(atlas.data.gates[1])
	ok = ok and profile.set_value("bays", "E:0", "Freight test bay") == OK
	var reopened := Profile.new(profile.path)
	ok = ok and reopened.state.notes.get("Smoke note") == "Stored locally." and reopened.state.receipt.get("draft_passed") == true
	ok = ok and reopened.state.bays.get("E:0") == "Freight test bay"
	# Exercise the same visible task controls used in a normal app session.
	_select("nexus")
	for button: Node in features.get_children():
		if button is Button and button.text == "Command Mode · task board":
			button.pressed.emit()
			break
	ok = ok and features.get_child(0).text == "Command Mode local scripted recipes"
	var first: Dictionary = workbench.add("Count an Archive note", "note", "June", "Smoke note")
	var second: Dictionary = workbench.add("Run a check after the note", "fixture", "Kit", "", 1)
	ok = ok and first.get("ok",false) and second.get("ok",false) and workbench.preview(2).has("error")
	var stale: Dictionary = workbench.preview(1)
	ok = ok and profile.set_value("notes", "Smoke note", "Two real words") == OK
	ok = ok and workbench.run(1,stale.get("fingerprint","")).has("error")
	var approved: Dictionary = workbench.preview(1)
	_task_details(1)
	for button: Node in features.get_children():
		if button is Button and button.text == "Approve exact input and run":
			button.pressed.emit()
			break
	ok = ok and not approved.has("error") and workbench.task(1).get("state") == "done"
	ok = ok and int(workbench.task(1).get("result",{}).get("words",0)) == 3
	ok = ok and workbench.pause(true).get("ok",false) and workbench.preview(2).has("error")
	ok = ok and workbench.pause(false).get("ok",false)
	var second_approval: Dictionary = workbench.preview(2)
	ok = ok and workbench.run(2,second_approval.get("fingerprint","")).get("ok",false)
	ok = ok and workbench.run(2,second_approval.get("fingerprint","")).has("error")
	ok = ok and workbench.add("Cancel me","fixture","Moss").get("ok",false)
	ok = ok and workbench.cancel(3).get("ok",false) and workbench.preview(3).has("error")
	var reopened_board := Workbench.new(Profile.new(profile.path))
	ok = ok and reopened_board.task(2).get("state") == "done" and reopened_board.task(3).get("state") == "cancelled"
	ok = ok and reopened_board.board.events.size() == 8
	var chat_ready := CrewChat.preview("June","test-model:local","Preview fixture",true)
	ok = ok and not chat_ready.has("error") and CrewChat.preview("June","test-cloud","x",true).has("error")
	ok = ok and CrewChat.preview("Moss","test-model:local","x",false).has("error")
	ok = ok and crew_chat.send("June","test-model:local","Changed",true,chat_ready.get("fingerprint","")).has("error")
	var decoded := CrewChat.decode(HTTPRequest.RESULT_SUCCESS,200, '{"done":true,"message":{"role":"assistant","content":"Fixture reply"}}'.to_utf8_buffer())
	ok = ok and decoded.get("answer") == "Fixture reply"
	ok = ok and CrewChat.decode(HTTPRequest.RESULT_SUCCESS,200, '{"done":true,"message":{"role":"assistant","content":"no","tool_calls":[{}]}}'.to_utf8_buffer()).has("error")
	_select("residential")
	_crew_roster()
	ok = ok and portraits.size() == 3 and features.get_child(0).text == "Crew Quarters optional chat"
	ok = ok and Array(features.get_children()).any(func(control: Node) -> bool:
		return control is Label and control.text == "Optional model chat. One request at a time. No files, tools, shell, or automatic dispatch. Their jobs on the task board are separate offline recipes.")
	var claude := CrewChat.preview("Moss","claude-fixture","Review",true,"claude","Example note")
	var gpt := CrewChat.preview("Moss","gpt-fixture","Review",true,"openai","Example note")
	var claude_body: Dictionary = JSON.parse_string(claude.body)
	var gpt_body: Dictionary = JSON.parse_string(gpt.body)
	ok = ok and claude.url == "https://api.anthropic.com/v1/messages" and claude_body.messages.size() == 1
	ok = ok and gpt.url == "https://api.openai.com/v1/chat/completions" and gpt_body.store == false
	ok = ok and not claude_body.has("tools") and not gpt_body.has("tools")
	ok = ok and gpt.fingerprint != claude.fingerprint
	ok = ok and CrewChat.preview("Kit","gpt-fixture","Review",false,"openai").has("error")
	ok = ok and CrewChat.preview("Kit","gpt-fixture","Review",true,"custom").has("error")
	ok = ok and Providers.headers("openai","dummy")[-1] == "Authorization: Bearer dummy"
	ok = ok and Providers.headers("claude","bad\nheader").is_empty()
	ok = ok and Providers.text("claude",{"stop_reason":"end_turn","content":[{"type":"text","text":"Draft"}]}) == "Draft"
	ok = ok and Providers.text("openai",{"choices":[{"finish_reason":"stop","message":{"role":"assistant","content":"Draft"}}]}) == "Draft"
	ok = ok and Providers.text("openai",{"choices":[{"finish_reason":"tool_calls","message":{"role":"assistant","content":"Draft"}}]}).is_empty()
	var source_path := ProjectSettings.globalize_path(profile.path + ".txt")
	var source := FileAccess.open(source_path, FileAccess.WRITE)
	source.store_string("Example note")
	source.close()
	var imported := ScopedText.read_selected(source_path)
	ok = ok and imported.get("text") == "Example note" and ScopedText.read_selected(profile.path+".env").has("error")
	DirAccess.remove_absolute(source_path)
	ok = ok and workbench.add("Model note review","model","Moss","Smoke note").get("ok",false)
	var approval: Dictionary = workbench.preview(4)
	ok = ok and workbench.start_model(4,"invalid").has("error")
	ok = ok and not approval.has("error") and workbench.start_model(4,approval.get("fingerprint","")).get("ok",false)
	var interrupted := Workbench.new(Profile.new(profile.path))
	ok = ok and interrupted.task(4).get("state") == "failed"

	ok = ok and world_registry.valid and world_registry.route("mall","somnia") == ["mall","eternal-transit","somnia"]
	_select("hypernet")
	floor_button.pressed.emit()
	ok = ok and floor_view.visible and floor_view.has_focus()
	var before_navigation: Dictionary = multiverse.ledger.duplicate(true)
	var tasks_before_navigation: Array = workbench.tasks()
	var directory_key := InputEventKey.new()
	directory_key.keycode = KEY_F6
	directory_key.pressed = true
	get_viewport().push_input(directory_key)
	ok = ok and title.text == "Multiverse World Directory"
	ok = ok and get_viewport().gui_get_focus_owner() is OptionButton
	var tab_key := InputEventKey.new()
	tab_key.keycode = KEY_TAB
	tab_key.pressed = true
	get_viewport().push_input(tab_key)
	var next_control := get_viewport().gui_get_focus_owner() as Button
	ok = ok and next_control != null and next_control.text.begins_with("Board to ")
	var enter_key := InputEventKey.new()
	enter_key.keycode = KEY_ENTER
	enter_key.pressed = true
	for action: String in ["Shared Command Mode","Shared Crew Quarters","Shared Archive"]:
		for step in range(20):
			var focused := get_viewport().gui_get_focus_owner() as Button
			if focused != null and focused.text == action: break
			get_viewport().push_input(tab_key)
		var target := get_viewport().gui_get_focus_owner() as Button
		ok = ok and target != null and target.text == action
		get_viewport().push_input(enter_key)
		var release := enter_key.duplicate() as InputEventKey
		release.pressed = false
		get_viewport().push_input(release)
		var expected: String = {"Shared Command Mode":"Crew chat · optional local model",
			"Shared Crew Quarters":"Crew Permissions","Shared Archive":"Crew Memory"}[action]
		var landing := get_viewport().gui_get_focus_owner() as Button
		ok = ok and landing != null and landing.text == expected
		get_viewport().push_input(directory_key)
		ok = ok and get_viewport().gui_get_focus_owner() is OptionButton
	for control in features.get_children():
		if control is Button and control.text == "Plan a destination":
			control.pressed.emit()
			break
	ok = ok and title.text == "ETERNAL TRANSIT · Plan a destination"
	for control in features.get_children():
		if control is OptionButton:
			for option in control.item_count:
				if "ABYSSAL" in control.get_item_text(option).to_upper(): control.select(option)
	for control in features.get_children():
		if control is Button and control.text == "Preview route":
			control.pressed.emit()
			break
	ok = ok and title.text == "ETERNAL TRANSIT · Review destination" and rail_desk.destination("you").is_empty()
	for control in features.get_children():
		if control is Button and control.text == "Save this destination":
			control.pressed.emit()
			break
	ok = ok and title.text == "Multiverse World Directory" and rail_desk.destination("you") == "abyssal"
	ok = ok and multiverse.ledger == before_navigation and workbench.tasks() == tasks_before_navigation
	floor_button.pressed.emit()
	var test_day := "2026-12-16"
	ok = ok and core.usage.set_limit("openai",1).get("ok",false)
	ok = ok and core.usage.reserve("openai",test_day).get("ok",false)
	ok = ok and core.usage.reserve("openai",test_day).has("error")
	ok = ok and Providers.usage("openai",{"usage":{"prompt_tokens":12,"completion_tokens":3}}) == {"input":12,"output":3}
	ok = ok and Providers.usage("claude",{"usage":{"input_tokens":6,"output_tokens":3,"cache_read_input_tokens":4}}) == {"input":10,"output":3}
	ok = ok and Providers.usage("ollama",{"prompt_eval_count":3}).is_empty()
	ok = ok and core.usage.report("openai",test_day,{"input":12,"output":3}).get("ok",false)
	ok = ok and core.usage.report("openai",test_day,{"input":99,"output":0}).has("error")
	var restored_usage := Usage.new(Profile.new(profile.path))
	ok = ok and restored_usage.snapshot(test_day).providers.openai.input == 12
	ok = ok and restored_usage.snapshot("2026-12-17").providers.openai.attempts == 0
	ok = ok and core.usage.reserve("openai","2026-12-17").get("ok",false)
	var fresh_usage := Usage.new(Profile.new(profile.path))
	var retained: Dictionary = fresh_usage.retained_report()
	ok = ok and retained.days.size() == 2 and retained.days[0].utc_day == test_day and not retained.cost_available
	var measured: Dictionary = retained.providers.openai
	ok = ok and measured.attempts == 2 and measured.reported == 1 and measured.input == 12 and measured.output == 3
	fresh_usage.profile.state.model_usage.days["2026-02-30"] = {"openai":{"attempts":99}}
	fresh_usage.profile.state.model_usage.days["2026-12-18"] = "invalid cell"
	ok = ok and fresh_usage.retained_report() == retained
	_afterhours_floor()
	for control in features.get_children():
		if control is Button and control.text == "View recorded provider usage":
			control.pressed.emit()
			break
	ok = ok and title.text == "AFTERHOURS · Recorded Provider Usage"
	var missing_usage_visible := false
	for control in features.get_children():
		if control is Label and control.text.contains("2 attempts") and control.text.contains("1 missing token reports"):
			missing_usage_visible = true
	ok = ok and missing_usage_visible
	_department("operations")
	for control in features.get_children():
		if control is Button and control.text == "View linked model task usage":
			control.pressed.emit()
			break
	ok = ok and title.text == "AFTERHOURS · Linked task usage"
	ok = ok and Array(features.get_children()).any(func(control: Node) -> bool:
		return control is Label and "0 completed model tasks" in control.text)
	ok = ok and core.usage.set_limit("claude",0).get("ok",false)
	ok = ok and core.usage.reserve("claude",test_day).has("error")
	ok = ok and core.permissions.set_permission("June","ollama",false).get("ok",false)
	var denied := CrewChat.preview("June","fixture-only:local","Denied chat",true)
	var permission_block: Dictionary = core.send_chat("June","fixture-only:local","Denied chat",true,denied.fingerprint,"ollama")
	ok = ok and "disabled for this agent" in permission_block.get("error","")
	ok = ok and core.usage.snapshot(Usage.utc_day()).providers.ollama.attempts == 0
	ok = ok and core.permissions.set_permission("Moss","archive_context",false).get("ok",false)
	ok = ok and core.permissions.check("Moss","ollama",true).has("error") and core.permissions.check("Moss","ollama",false).get("ok",false)
	ok = ok and core.permissions.check("Kit","ollama",true).get("ok",false)
	ok = ok and core.permissions.audit().size() == 2
	ok = ok and profile.set_value("notes","Crew memory fixture","Version one.") == OK
	var saved_memory: Dictionary = core.memory.preview("June","Crew memory fixture","Decision")
	ok = ok and core.memory.remember("June","Crew memory fixture","Decision",saved_memory.get("proof","")).get("ok",false)
	ok = ok and core.memory.entries("Kit").is_empty() and core.memory.entries("June")[0].state == "current"
	ok = ok and profile.set_value("notes","Crew memory fixture","Version two.") == OK
	ok = ok and core.memory.entries("June")[0].state == "changed"
	ok = ok and core.memory.remember("June","Crew memory fixture","Decision",saved_memory.get("proof","")).has("error")
	var refreshed_memory: Dictionary = core.memory.preview("June","Crew memory fixture","Decision")
	ok = ok and core.memory.remember("June","Crew memory fixture","Decision",refreshed_memory.get("proof","")).get("ok",false)
	_memory_roster()
	ok = ok and features.get_child(0).text == "Crew Memory"
	var from_memory: Dictionary = workbench.add("Review the selected memory","model","June","Crew memory fixture",0,
		{"kind":"Decision","proof":refreshed_memory.get("proof","")})
	ok = ok and from_memory.get("ok",false) and not workbench.preview(int(from_memory.get("id",0))).has("error")
	var wrong_crew: Dictionary = workbench.add("Try another crew","model","Kit","Crew memory fixture",0,
		{"kind":"Decision","proof":refreshed_memory.get("proof","")})
	ok = ok and wrong_crew.has("error")

	var queue_before: Array = workbench.tasks()
	ok = ok and multiverse.board("you","somnia",100.0).has("error")
	ok = ok and multiverse.board("you","eternal-transit",100.0).get("ok",false)
	ok = ok and multiverse.board("you","eternal-transit",101.0).has("error")
	ok = ok and multiverse.board("june","eternal-transit",101.0).get("ok",false)
	var travel := Multiverse.new(Profile.new(profile.path),world_registry)
	ok = ok and travel.reconcile(111.0).get("arrived",[]) == []
	ok = ok and travel.reconcile(112.0).get("arrived",[]) == ["you"]
	ok = ok and travel.reconcile(113.0).get("arrived",[]) == ["june"]
	ok = ok and travel.board("you","somnia",114.0).get("ok",false)
	ok = ok and travel.board("june","somnia",114.0).get("ok",false)
	ok = ok and travel.reconcile(126.0).get("arrived",[]) == ["you","june"]
	ok = ok and travel.reconcile(127.0).get("arrived",[]) == []
	ok = ok and travel.record_site("quiet-stack","First observation").get("ok",false)
	var restored := Multiverse.new(Profile.new(profile.path),world_registry)
	ok = ok and restored.visitor("june").world == "somnia" and restored.ledger.sites.get("quiet-stack") == "First observation"
	ok = ok and restored.ledger.log.size() == 8 and queue_before == workbench.tasks()
	ok = ok and restored.board("you","eternal-transit",128.0).get("ok",false)
	ok = ok and restored.reconcile(140.0).get("arrived",[]) == ["you"]
	ok = ok and restored.board("you","mall",141.0).get("ok",false)
	ok = ok and restored.reconcile(153.0).get("arrived",[]) == ["you"]
	ok = ok and restored.visitor("you").world == "mall" and restored.visitor("june").world == "somnia"
	ok = ok and restored.record_site("no-such-site","Unlisted site").has("error")
	ok = ok and restored.ledger.sites.get("quiet-stack") == "First observation" and queue_before == workbench.tasks()
	ok = ok and restored.record_site("quiet-stack","Seen from the mall").get("ok",false)
	ok = ok and Multiverse.new(Profile.new(profile.path),world_registry).ledger.sites.get("quiet-stack") == "Seen from the mall"
	ok = ok and restored.visitor("you").world == "mall" and restored.ledger.log.size() == 12 and queue_before == workbench.tasks()
	var reopened_memory := CrewMemory.new(Profile.new(profile.path))
	ok = ok and reopened_memory.entries("June").size() == 1 and reopened_memory.entries("June")[0].state == "current"
	ok = ok and core.memory.forget("June","Crew memory fixture","Decision",refreshed_memory.get("proof","")).get("ok",false)
	ok = ok and core.memory.entries("June").is_empty() and profile.state.notes.get("Crew memory fixture") == "Version two."
	ok = ok and workbench.preview(int(from_memory.get("id",0))).has("error")

	ok = ok and world_registry.route("mall","afterhours") == ["mall","eternal-transit","afterhours"]
	ok = ok and restored.board("you","eternal-transit",154.0).get("ok",false)
	ok = ok and restored.reconcile(166.0).get("arrived",[]) == ["you"]
	ok = ok and restored.board("you","afterhours",167.0).get("ok",false)
	ok = ok and restored.reconcile(179.0).get("arrived",[]) == ["you"]
	_afterhours_floor()
	ok = ok and title.text == "AFTERHOURS · Operations Floor" and afterhours.departments().size() == 4
	var board_before: Array = workbench.tasks()
	ok = ok and afterhours.assign("June","research").get("ok",false)
	ok = ok and afterhours.link_task("operations",1).has("error")
	ok = ok and afterhours.link_task("research",1).get("ok",false)
	ok = ok and afterhours.save_brief("research","Keep local notes.").get("ok",false)
	var saved_department := Afterhours.new(Profile.new(profile.path),workbench)
	ok = ok and saved_department.brief("research") == "Keep local notes."
	ok = ok and saved_department.tasks("research").size() == 1 and saved_department.tasks("research")[0].state == "done"
	var department_preview: Dictionary = afterhours.preview_handoff("research","engineering",1)
	ok = ok and afterhours.metrics("research").done == 1 and department_preview.has("proof")
	ok = ok and afterhours.create_handoff("research","operations",1,department_preview.get("proof","")).has("error")
	ok = ok and afterhours.create_handoff("research","engineering",1,department_preview.get("proof","")).get("ok",false)
	ok = ok and afterhours.create_handoff("research","engineering",1,department_preview.get("proof","")).has("error")
	ok = ok and afterhours.metrics("engineering").inbox == 1
	ok = ok and afterhours.receive_handoff("operations",1,department_preview.get("revision","")).has("error")
	ok = ok and afterhours.receive_handoff("engineering",1,"wrong revision").has("error")
	ok = ok and afterhours.assign("June","creative").get("ok",false)
	ok = ok and afterhours.receive_handoff("engineering",1,department_preview.get("revision","")).has("error")
	ok = ok and afterhours.assign("June","research").get("ok",false)

	var reopened_handoffs := Afterhours.new(Profile.new(profile.path),workbench)
	ok = ok and reopened_handoffs.metrics("engineering").inbox == 1
	_department("engineering")
	ok = ok and afterhours.receive_handoff("engineering",1,department_preview.get("revision","")).get("ok",false)
	ok = ok and afterhours.receive_handoff("engineering",1,department_preview.get("revision","")).has("error")
	ok = ok and afterhours.withdraw_handoff("research",1).has("error")
	ok = ok and afterhours.metrics("engineering").inbox == 0
	ok = ok and afterhours.assign("June","creative").get("ok",false)
	ok = ok and afterhours.tasks("research").is_empty() and afterhours.tasks("creative").size() == 1
	ok = ok and afterhours.unlink_task("creative",1).get("ok",false) and afterhours.tasks("creative").is_empty()
	var later_handoffs: Array = afterhours.handoffs("engineering")
	ok = ok and later_handoffs.size() == 1
	if later_handoffs.size() == 1:
		ok = ok and later_handoffs[0].state == "received" and not later_handoffs[0].current


	var traveler_desk := RailDesk.new(profile,restored,workbench)
	var blank_desk := traveler_desk.desk("june")
	ok = ok and not traveler_desk.accessible("you")
	ok = ok and traveler_desk.task_for("kit",1).is_empty() and traveler_desk.task_for("june",1).get("state") == "done"
	ok = ok and traveler_desk.save("june","Research desk","Keep this note across trips.",1,blank_desk.revision).get("ok",false)
	ok = ok and traveler_desk.save("june","Quiet cabin","Do not overwrite a newer note.",0,blank_desk.revision).has("error")
	var reloaded_desk := RailDesk.new(Profile.new(profile.path),restored,workbench)
	ok = ok and reloaded_desk.desk("june").notes == "Keep this note across trips."
	ok = ok and int(reloaded_desk.desk("june").task) == 1 and reloaded_desk.desk("kit").notes.is_empty()
	ok = ok and restored.board("june","eternal-transit",180.0).get("ok",false)
	ok = ok and traveler_desk.accessible("june") and restored.reconcile(192.0).get("arrived",[]) == ["june"]
	ok = ok and traveler_desk.accessible("june") and traveler_desk.desk("june").notes == "Keep this note across trips."
	_rail_workspace("june")
	ok = ok and title.text == "ETERNAL TRANSIT · June"
	ok = ok and board_before == workbench.tasks()
	ok = ok and world_registry.route("mall","dead-signal") == ["mall","eternal-transit","dead-signal"]
	ok = ok and restored.board("you","eternal-transit",180.0).get("ok",false)
	ok = ok and restored.reconcile(192.0).get("arrived",[]) == ["you"]
	ok = ok and restored.board("you","dead-signal",193.0).get("ok",false)
	ok = ok and restored.reconcile(205.0).get("arrived",[]) == ["you"]
	_dead_signal_terminal()
	ok = ok and title.text == "DEAD SIGNAL · Local Review"
	ok = ok and profile.set_value("notes","Review sample","# Heading\nTODO draft") == OK
	var before_review: Dictionary = dead_signal.preview("Review sample")
	ok = ok and before_review.get("ok",false)
	ok = ok and profile.set_value("notes","Review sample","# Heading\nTODO draft\nDEMO_FLAG=fixture") == OK
	ok = ok and dead_signal.run("Review sample",before_review.get("fingerprint","")).has("error")
	var fresh_review: Dictionary = dead_signal.preview("Review sample")
	var checked: Dictionary = dead_signal.run("Review sample",fresh_review.get("fingerprint",""))
	ok = ok and checked.get("ok",false)
	var report: Dictionary = DeadSignal.new(Profile.new(profile.path)).latest()
	ok = ok and report.get("headings") == 1 and report.get("todos") == 1 and report.get("assignment_lines") == 1
	ok = ok and "DEMO_FLAG" not in JSON.stringify(report) and "Review sample" not in JSON.stringify(report)
	var sample_source := "# Fixture\n# TODO inspect layout\nDEMO_MODE=synthetic_private_fixture"
	var source_preview: Dictionary = dead_signal.preview_source("src/sample.gd",sample_source)
	ok = ok and source_preview.get("ok",false)
	ok = ok and not dead_signal.preview_source("../sample.gd",sample_source).get("ok",false)
	ok = ok and not dead_signal.preview_source("src/sample.gd","é".repeat(16385)).get("ok",false)
	ok = ok and dead_signal.run_source("src/renamed.gd",sample_source,source_preview.get("fingerprint","")).has("error")
	ok = ok and dead_signal.run_source("src/sample.gd",sample_source + "\n",source_preview.get("fingerprint","")).has("error")
	ok = ok and report == dead_signal.latest()
	_dead_signal_terminal()
	for control: Node in features.get_children():
		if control is Button and control.text == "Review pasted source snapshot": control.pressed.emit()
	ok = ok and title.text == "DEAD SIGNAL · Source Snapshot"
	for control: Node in features.get_children():
		if control is LineEdit: control.text = "src/sample.gd"
		if control is TextEdit: control.text = sample_source
		if control is Button and control.text == "Preview source review": control.pressed.emit()
	ok = ok and title.text == "DEAD SIGNAL · Approve Snapshot"
	ok = ok and report == dead_signal.latest()
	for control: Node in features.get_children():
		if control is TextEdit: ok = ok and not control.editable and control.text == sample_source
		if control is Button and control.text == "Approve exact source and count": control.pressed.emit()
	var reopened_source: Dictionary = DeadSignal.new(Profile.new(profile.path)).latest()
	ok = ok and reopened_source.get("source_label") == "src/sample.gd" and reopened_source.get("source_sha256") == sample_source.sha256_text()
	ok = ok and reopened_source.get("todos") == 1 and reopened_source.get("assignment_lines") == 1
	ok = ok and "synthetic_private_fixture" not in FileAccess.get_file_as_string(profile.path)
	for control: Node in features.get_children():
		if control is Button and control.text == "Preview report for copying": control.pressed.emit()
	ok = ok and title.text == "DEAD SIGNAL · Report Preview"
	for control: Node in features.get_children():
		if control is TextEdit: ok = ok and JSON.stringify(reopened_source,"  ") == control.text and not control.editable
	var selected_source := ProjectSettings.globalize_path("user://review-%d.gd" % OS.get_process_id())
	var selected_file := FileAccess.open(selected_source,FileAccess.WRITE)
	var original_source := "# TODO: clean up\nvar synthetic_review_only = 3"
	if selected_file != null:
		selected_file.store_string(original_source)
		selected_file.close()
	_dead_signal_review_file(selected_source)
	ok = ok and title.text == "DEAD SIGNAL · Review selected source file" and dead_signal.latest() == reopened_source
	for control: Node in features.get_children():
		if control is Button and control.text == "Read selected file for local review":
			control.pressed.emit()
			break
	ok = ok and title.text == "DEAD SIGNAL · Source Snapshot" and dead_signal.latest() == reopened_source
	var edited_file := FileAccess.open(selected_source,FileAccess.WRITE)
	if edited_file != null:
		edited_file.store_string("# replacement")
		edited_file.close()
	for control: Node in features.get_children():
		if control is LineEdit: control.text = "src/selected.gd"
		if control is TextEdit: ok = ok and not control.editable and control.text == original_source
		if control is Button and control.text == "Preview source review": control.pressed.emit()
	ok = ok and title.text == "DEAD SIGNAL · Approve Snapshot" and dead_signal.latest() == reopened_source
	for control: Node in features.get_children():
		if control is Button and control.text == "Approve exact source and count": control.pressed.emit()
	var selected_receipt: Dictionary = DeadSignal.new(Profile.new(profile.path)).latest()
	ok = ok and selected_receipt.get("source_label") == "src/selected.gd" and selected_receipt.get("source_sha256") == original_source.sha256_text()
	ok = ok and selected_receipt.get("todos") == 1 and FileAccess.get_file_as_string(selected_source) == "# replacement"
	var raw_profile := FileAccess.get_file_as_string(profile.path)
	ok = ok and not raw_profile.contains(selected_source) and not raw_profile.contains("synthetic_review_only")
	ok = ok and selected_receipt.get("check_set") == DeadSignal.CHECK_SET and selected_receipt.get("checks",{}).size() == 4
	for id: String in DeadSignal.CHECKS: ok = ok and selected_receipt.get("checks",{}).get(id) == {"count":0,"lines":[]}
	var marked_source := "api_key = \"synthetic-marked-value\"\nrun = eval(text)\nsite = \"http://example.com\"\nfetch(site, verify=False)\nfound = pattern.exec(text)\nhome = \"http://localhost:8080\""
	var marked_preview: Dictionary = dead_signal.preview_source("src/marked.py",marked_source)
	var marked: Dictionary = dead_signal.run_source("src/marked.py",marked_source,marked_preview.get("fingerprint","")).get("report",{})
	ok = ok and marked.get("checks") == {"credential_like":{"count":1,"lines":[1]},"runs_commands":{"count":1,"lines":[2]},
		"plain_http":{"count":1,"lines":[3]},"tls_off":{"count":1,"lines":[4]}}
	ok = ok and DeadSignal.new(Profile.new(profile.path)).latest() == marked
	ok = ok and not FileAccess.get_file_as_string(profile.path).contains("synthetic-marked-value")
	_dead_signal_terminal()
	var marked_rows := ""
	for control: Node in features.get_children():
		if control is Label and control.text.begins_with("Four fixed text patterns"): marked_rows = control.text
	ok = ok and marked_rows.contains("A secret-like name given a quoted value: line 1") and marked_rows.contains("Turns off certificate checking: line 4")
	ok = ok and not marked_rows.contains("synthetic-marked-value")
	DirAccess.remove_absolute(selected_source)
	ok = ok and world_registry.route("mall","crossroads") == ["mall","eternal-transit","crossroads"]
	ok = ok and restored.board("you","eternal-transit",206.0).get("ok",false)
	ok = ok and restored.reconcile(218.0).get("arrived",[]) == ["you"]
	ok = ok and restored.board("you","crossroads",219.0).get("ok",false)
	ok = ok and restored.reconcile(231.0).get("arrived",[]) == ["you"]
	crossroads_panel.open(self)
	ok = ok and title.text == "CROSSROADS · Story Depot"
	var fiction: RefCounted = crossroads_panel.store
	var universe: Dictionary = fiction.create_universe("Smoke fiction")
	ok = ok and universe.ok and fiction.create_character(universe.id,"Mira").ok
	var draft: Dictionary = fiction.save_draft(universe.id,"Approved scene","On the platform.",[1])
	ok = ok and draft.ok and fiction.approve_canon(universe.id,draft.id,fiction.preview_canon(universe.id,draft.id).fingerprint).ok
	crossroads_panel._universe(self,universe.id,1)
	for control: Node in features.get_children():
		if control is Button and control.text == "Preview character canon export":
			control.pressed.emit()
			break
	ok = ok and title.text == "CROSSROADS · Review Canon Export"
	var preview_valid := false
	for control: Node in features.get_children():
		if control is TextEdit:
			var packet: Variant = JSON.parse_string(control.text)
			preview_valid = packet is Dictionary and packet.character.name == "Mira" and packet.canon.size() == 1
	ok = ok and preview_valid
	crossroads_panel._universe(self,universe.id)
	for control in features.get_children():
		if control is Button and control.text == "Branch current canon…":
			control.pressed.emit()
			break
	ok = ok and title.text == "CROSSROADS · Branch current canon"
	for control in features.get_children():
		if control is LineEdit: control.text = "Alternate platform"
	for control in features.get_children():
		if control is Button and control.text == "Preview canon branch":
			control.pressed.emit()
			break
	ok = ok and title.text == "CROSSROADS · Review canon branch" and fiction.universes().size() == 1
	for control in features.get_children():
		if control is Button and control.text == "Create this private branch":
			control.pressed.emit()
			break
	ok = ok and title.text == "CROSSROADS · Universe" and fiction.universes().size() == 2
	ok = ok and fiction.entries(2,1)[0].body == "On the platform."
	ok = ok and world_registry.route("mall","abyssal") == ["mall","eternal-transit","abyssal"]
	ok = ok and restored.board("you","eternal-transit",232.0).get("ok",false)
	ok = ok and restored.reconcile(244.0).get("arrived",[]) == ["you"]
	ok = ok and restored.board("you","abyssal",245.0).get("ok",false)
	ok = ok and restored.reconcile(257.0).get("arrived",[]) == ["you"]
	abyssal_panel.open(self)
	for control in features.get_children():
		if control is Button and control.text == "Review pasted source":
			control.pressed.emit()
			break
	for control in features.get_children():
		if control is LineEdit: control.text = "Abyssal smoke source"
		if control is TextEdit: control.text = "Synthetic passage."
	for control in features.get_children():
		if control is Button and control.text == "Preview source import":
			control.pressed.emit()
			break
	ok = ok and title.text == "ABYSSAL · Confirm source import" and not profile.state.notes.has("Abyssal smoke source")
	for control in features.get_children():
		if control is Button and control.text == "Save source locally":
			control.pressed.emit()
			break
	ok = ok and Profile.new(profile.path).state.notes.get("Abyssal smoke source") == "Synthetic passage."

	ok = ok and title.text == "ABYSSAL · Evidence Archive"
	# Drive the selected-file handler and the three real approval buttons.
	# The OS picker itself cannot be verified in headless mode.
	var evidence_path := ProjectSettings.globalize_path("user://abyssal-fixture-%d.txt" % OS.get_process_id())
	var evidence_file := FileAccess.open(evidence_path,FileAccess.WRITE)
	if evidence_file != null:
		evidence_file.store_string("Heading\nLocal tide log verified.\nSurrounding context is private.")
		evidence_file.close()
	abyssal_panel._review_selected(self,evidence_path)
	ok = ok and title.text == "ABYSSAL · Review selected file"
	for control in features.get_children():
		if control is Button and control.text == "Read selected source into preview":
			control.pressed.emit()
			break
	ok = ok and title.text == "ABYSSAL · Import source"
	var reread := FileAccess.open(evidence_path,FileAccess.WRITE)
	if reread != null:
		reread.store_string("Replacement after preview")
		reread.close()
	for control in features.get_children():
		if control is LineEdit: control.text = "Tide report fixture"
	for control in features.get_children():
		if control is Button and control.text == "Preview source import":
			control.pressed.emit()
			break
	ok = ok and title.text == "ABYSSAL · Confirm source import" and not profile.state.notes.has("Tide report fixture")
	for control in features.get_children():
		if control is Button and control.text == "Save source locally":
			control.pressed.emit()
			break
	ok = ok and FileAccess.get_file_as_string(evidence_path) == "Replacement after preview"
	DirAccess.remove_absolute(evidence_path)
	var passage: Dictionary = abyssal_panel.store.find_evidence("Tide report fixture","tide log")
	ok = ok and passage.get("matches",[]) == [{"line":2,"excerpt":"Local tide log verified."}]
	var quoted: Dictionary = abyssal_panel.store.preview("Tide report fixture","tide log verified","confirmed_in_source",2)
	ok = ok and abyssal_panel.store.save_citation("Tide report fixture","tide log verified",quoted.get("fingerprint",""),"confirmed_in_source",2).get("ok",false)
	var inferred: Dictionary = abyssal_panel.store.preview("Tide report fixture","The station was staffed","inferred",2)
	ok = ok and abyssal_panel.store.save_citation("Tide report fixture","The station was staffed",inferred.get("fingerprint",""),"inferred",2).get("ok",false)
	var evidence: Dictionary = abyssal_panel.store.preview("Review sample","Fixture interpretation; unverified.")
	ok = ok and evidence.get("ok",false)
	ok = ok and abyssal_panel.store.save_citation(evidence.get("note",""),evidence.get("claim",""),evidence.get("fingerprint","")).get("ok",false)
	abyssal_panel.open(self)
	for control in features.get_children():
		if control is Button and control.text == "Preview citation report":
			control.pressed.emit()
			break
	ok = ok and title.text == "ABYSSAL · Review citation report"
	var report_seen := false
	for control in features.get_children():
		if control is TextEdit:
			var packet: Variant = JSON.parse_string(control.text)
			report_seen = packet is Dictionary and packet.get("version") == 2 and packet.claims.unknown.size() == 1 and packet.claims.confirmed_in_source.size() == 1 and packet.claims.inferred.size() == 1 and not control.text.contains(evidence_path) and not control.text.contains("Surrounding context")
	ok = ok and report_seen
	var evidence_reopen := AbyssalPanel.new(Profile.new(profile.path))
	ok = ok and evidence_reopen.store.citations().size() == 3 and evidence_reopen.store.citations()[0].status == "current"
	ok = ok and world_registry.route("mall","poolnet") == ["mall","eternal-transit","poolnet"]
	ok = ok and restored.board("you","eternal-transit",258.0).get("ok",false)
	ok = ok and restored.reconcile(270.0).get("arrived",[]) == ["you"]
	ok = ok and restored.board("you","poolnet",271.0).get("ok",false)
	ok = ok and restored.reconcile(283.0).get("arrived",[]) == ["you"]
	poolnet_panel.open(self)
	ok = ok and title.text == "POOLNET · Focus Sanctuary"
	ok = ok and poolnet_panel.clock_timer == null and poolnet_panel.audio == null
	ok = ok and get_viewport().gui_get_focus_owner().text == "Open quiet writing room"
	var next_key := InputEventKey.new()
	next_key.keycode = KEY_TAB
	next_key.pressed = true
	get_viewport().push_input(next_key)
	ok = ok and get_viewport().gui_get_focus_owner() is HSlider
	ok = ok and poolnet_panel.store.start(1).get("ok",false)
	poolnet_panel.open(self)
	ok = ok and is_instance_valid(poolnet_panel.clock_label) and not poolnet_panel.clock_timer.is_stopped()
	ok = ok and poolnet_panel.stop_button.disabled == false and poolnet_panel.finish_button.disabled == true
	ok = ok and poolnet_panel.audio == null and poolnet_panel.sound_button.text == "Play pool ventilation"
	for control in features.get_children():
		if control is HSlider: control.value = 42
	for control in features.get_children():
		if control is Button and control.text == "Save ventilation volume":
			control.pressed.emit()
			break
	var sound_reopened := PoolnetPanel.new(Profile.new(profile.path))
	ok = ok and sound_reopened.store.ambience_level() == 42 and sound_reopened.audio == null
	poolnet_panel.sound_button.pressed.emit()
	ok = ok and is_instance_valid(poolnet_panel.audio) and poolnet_panel.audio.playing
	ok = ok and poolnet_panel.audio.stream.data.size() == 128000
	await get_tree().create_timer(0.12).timeout
	_notification(NOTIFICATION_APPLICATION_FOCUS_OUT)
	ok = ok and poolnet_panel.audio == null and poolnet_panel.clock_timer.is_stopped()
	_notification(NOTIFICATION_APPLICATION_FOCUS_IN)
	ok = ok and not poolnet_panel.clock_timer.is_stopped()
	poolnet_panel.sound_button.pressed.emit()
	ok = ok and is_instance_valid(poolnet_panel.audio) and poolnet_panel.audio.playing
	await get_tree().create_timer(0.12).timeout
	poolnet_panel.writing_room(self)
	ok = ok and poolnet_panel.audio == null
	# Let the audio mixer retire its stopped playback references before the
	# smoke quits the process. The runtime never waits here outside smoke mode.
	await get_tree().create_timer(0.15).timeout
	ok = ok and title.text == "POOLNET · Quiet Writing Room" and not poolnet_panel.clock_label.text.is_empty()
	ok = ok and get_viewport().gui_get_focus_owner() is TextEdit
	var exit_editor := InputEventKey.new()
	exit_editor.keycode = KEY_ESCAPE
	exit_editor.pressed = true
	get_viewport().push_input(exit_editor)
	var save_focus := get_viewport().gui_get_focus_owner()
	ok = ok and save_focus is Button and save_focus.text == "Save draft and preferences"
	var saved_before_roaming: Dictionary = poolnet_panel.store.desk()
	var bytes_before_roaming := FileAccess.get_file_as_bytes(profile.path)
	for control: Node in features.get_children():
		if control is TextEdit:
			control.text = "Keep editing after a detour"
			control.grab_focus()
	get_viewport().push_input(directory_key)
	ok = ok and title.text == "Multiverse World Directory"
	ok = ok and poolnet_panel.clock_timer == null and poolnet_panel.audio == null
	ok = ok and FileAccess.get_file_as_bytes(profile.path) == bytes_before_roaming
	poolnet_panel.writing_room(self)
	var restored_editor := get_viewport().gui_get_focus_owner() as TextEdit
	ok = ok and restored_editor != null and restored_editor.text == "Keep editing after a detour"
	for control: Node in features.get_children():
		if control is Button and control.text == "Review discarding unsaved edits":
			control.pressed.emit()
			break
	ok = ok and title.text == "POOLNET · Discard unsaved edits?"
	for control: Node in features.get_children():
		if control is Button and control.text == "Keep unsaved edits":
			control.pressed.emit()
			break
	restored_editor = get_viewport().gui_get_focus_owner() as TextEdit
	ok = ok and restored_editor != null and restored_editor.text == "Keep editing after a detour"
	for control: Node in features.get_children():
		if control is Button and control.text == "Review discarding unsaved edits":
			control.pressed.emit()
			break
	for control: Node in features.get_children():
		if control is Button and control.text == "Discard unsaved edits":
			control.pressed.emit()
			break
	restored_editor = get_viewport().gui_get_focus_owner() as TextEdit
	ok = ok and restored_editor != null and restored_editor.text == saved_before_roaming.draft
	ok = ok and poolnet_panel.store.desk() == saved_before_roaming
	for control: Node in features.get_children():
		if control is TextEdit: control.text = "Quiet room smoke draft"
	for control: Node in features.get_children():
		if control is Button and control.text == "Save draft and preferences":
			control.pressed.emit()
			break
	ok = ok and poolnet_panel.store.desk().draft == "Quiet room smoke draft"

	var focus_reopen := PoolnetPanel.new(Profile.new(profile.path))
	ok = ok and focus_reopen.store.current().get("duration_seconds",0) == 60
	ok = ok and poolnet_panel.store.stop().get("ok",false)
	world_packages_panel.open(self)
	ok = ok and title.text == "HYPERNET · Community Catalog"
	ok = ok and poolnet_panel.clock_timer == null and poolnet_panel.audio == null
	var sample := '{"schema":1,"id":"community-fixture","title":"Fixture","version":1,"description":"Local metadata only.","accent":"#123456","dependencies":{}}'
	var pkg_review: Dictionary = world_packages_panel.store.preview(sample)
	ok = ok and pkg_review.get("ok",false) and world_packages_panel.store.apply(sample,pkg_review.get("fingerprint","")).get("ok",false)
	var pkg_reopen := WorldPackagesPanel.new(Profile.new(profile.path))
	ok = ok and pkg_reopen.store.installed().size() == 1 and world_registry.world("community-fixture").is_empty()
	var grid_payload := '{"id":"community-fixture","version":1,"rows":["#####","#SE.#","#####"]}'
	var grid_review: Dictionary = world_packages_panel.layouts.preview("community-fixture",grid_payload)
	ok = ok and world_packages_panel.layouts.save("community-fixture",grid_payload,grid_review.get("proof","")).get("ok",false)
	var installed_room: Dictionary = world_packages_panel.layouts.load_room("community-fixture")
	ok = ok and not installed_room.is_empty()
	if not installed_room.is_empty():
		world_packages_panel._show_room(self,installed_room)
		var moved := false
		for control: Node in features.get_children():
			if control is Button and control.text == "Move East":
				control.pressed.emit()
				moved = true
				break
		ok = ok and moved and Array(features.get_children()).any(func(control: Node) -> bool:
			return control is Label and "Exit reached" in control.text)
	ok = ok and world_packages_panel.store.remove("community-fixture",str(world_packages_panel.store.preview_removal("community-fixture").get("proof",""))).get("ok",false)
	ok = ok and world_packages_panel.layouts.load_room("community-fixture").is_empty()

	world_packages_panel.open(self)
	for control: Node in features.get_children():
		if control is Button and control.text == "Install or update a manifest + tile bundle": control.pressed.emit()
	ok = ok and title.text == "HYPERNET · Bundle Import"
	for control: Node in features.get_children():
		if control is TextEdit:
			control.text = JSON.stringify({"schema":1,"manifest":JSON.parse_string(sample),"layout":JSON.parse_string(grid_payload)})
		if control is Button and control.text == "Validate and preview bundle": control.pressed.emit()
	ok = ok and title.text == "HYPERNET · Review Bundle" and world_packages_panel.store.installed().is_empty()
	for control: Node in features.get_children():
		if control is Button and control.text == "Approve bundle install": control.pressed.emit()
	ok = ok and title.text == "HYPERNET · Community Catalog" and not world_packages_panel.layouts.load_room("community-fixture").is_empty()
	for control in features.get_children():
		if control is Button and control.text == "Preview bundle export: community-fixture":
			control.pressed.emit()
			break
	ok = ok and title.text == "HYPERNET · Review Bundle Export"
	for control in features.get_children():
		if control is TextEdit:
			var room_export: Variant = JSON.parse_string(control.text)
			ok = ok and not control.editable and room_export is Dictionary and room_export.get("schema") == 1 and room_export.manifest.id == "community-fixture"

	ok = ok and world_packages_panel.store.remove("community-fixture",str(world_packages_panel.store.preview_removal("community-fixture").get("proof",""))).get("ok",false)

	ok = ok and restored.board("you","eternal-transit",284.0).get("ok",false)
	ok = ok and restored.reconcile(296.0).get("arrived",[]) == ["you"]
	ok = ok and restored.board("you","somnia",297.0).get("ok",false)
	ok = ok and restored.reconcile(309.0).get("arrived",[]) == ["you"]
	somnia_panel.open(self)
	ok = ok and title.text == "SOMNIA · Outpost Planner"
	var outpost_preview: Dictionary = somnia_panel.store.preview("mint skylight")
	ok = ok and outpost_preview.get("ok",false)
	ok = ok and somnia_panel.store.regenerate("mint skylight").get("ok",false)
	var bay: String = somnia_panel.store.layout().rooms[0].id
	ok = ok and somnia_panel.store.assign("june",bay).get("ok",false)
	var outpost_reopen := SomniaPanel.new(Profile.new(profile.path))
	ok = ok and outpost_reopen.store.assignments().get("june","") == bay
	ok = ok and outpost_reopen.store.layout().seed == "mint skylight"
	ok = ok and somnia_panel.store.assign("kit", somnia_panel.store.layout().rooms[1].id).get("ok",false)
	_somnia()
	for control in features.get_children():
		if control is Button and control.text == "Review crew collaboration":
			control.pressed.emit()
			break
	ok = ok and title.text == "SOMNIA · Crew Collaboration"
	for control in features.get_children():
		if control is Button and control.text == "Prepare Arcade QA after #1":
			control.pressed.emit()
			break
	ok = ok and title.text == "SOMNIA · Choose a coworker"
	for control in features.get_children():
		if control is Button and control.text == "Kit":
			control.pressed.emit()
			break
	ok = ok and title.text == "SOMNIA · Review Arcade Follow-up"
	for control in features.get_children():
		if control is Button and control.text == "Back without queueing":
			control.pressed.emit()
			break
	ok = ok and title.text == "SOMNIA · Crew Collaboration"
	var pairs: Array = somnia_panel.store.collaborations(workbench)
	ok = ok and pairs.any(func(pair: Dictionary) -> bool: return pair.first_id == 1 and pair.next_id == 2 and pair.complete)
	for control in features.get_children():
		if control is Button and control.text == "Open follow-up #2":
			control.pressed.emit()
			break
	ok = ok and viewed_task == 2
	ok = ok and board_before == workbench.tasks()
	_custom_crew_panel()
	ok = ok and title.text == "Crew Quarters · Local Identities"
	var local_crew: Dictionary = multiverse.roster.create("Rowan")
	ok = ok and local_crew.get("ok",false)
	var crew_id := str(local_crew.get("id",""))
	var crew_trip := Multiverse.new(profile,world_registry)
	crew_trip.reconcile(390.0)
	ok = ok and crew_trip.visitor(crew_id).get("world","") == "mall"
	ok = ok and crew_trip.board(crew_id,"eternal-transit",400.0).get("ok",false)
	ok = ok and crew_trip.roster.rename(crew_id,"River").get("ok",false)
	ok = ok and crew_trip.reconcile(412.0).get("arrived",[]) == [crew_id]
	var crew_reopen := Multiverse.new(Profile.new(profile.path),world_registry)
	ok = ok and crew_reopen.rider_label(crew_id) == "River"
	ok = ok and crew_reopen.visitor(crew_id).get("world","") == "eternal-transit"
	ok = ok and crew_reopen.ledger.log.back().rider == crew_id
	ok = ok and not crew_reopen.board("crew-unknown","eternal-transit",425.0).get("ok",false)
	ok = ok and not core.permissions.check(crew_id,"ollama",false).get("ok",false)
	ok = ok and board_before == workbench.tasks()
	ok = ok and profile.set_value("notes","Custom memory fixture","Reviewed local text.") == OK
	var same_name: Dictionary = multiverse.roster.create("River")
	var other_id := str(same_name.get("id",""))
	var memo: Dictionary = core.memory.preview(crew_id,"Custom memory fixture","Reference")
	ok = ok and memo.has("proof")
	ok = ok and core.memory.remember(crew_id,"Custom memory fixture","Reference",memo.get("proof","")).get("ok",false)
	ok = ok and core.memory.remember(other_id,"Custom memory fixture","Reference",memo.get("proof","")).has("error")
	ok = ok and core.memory.entries(other_id).is_empty()
	ok = ok and multiverse.roster.rename(crew_id,"Willow").get("ok",false)
	var memory_again := CrewMemory.new(Profile.new(profile.path))
	ok = ok and memory_again.verify_reference(crew_id,"Custom memory fixture","Reference",memo.get("proof","")).get("ok",false)
	ok = ok and workbench.add("No model for new traveler","model",crew_id,"Custom memory fixture").has("error")
	ok = ok and profile.set_value("notes","Custom memory fixture","Changed after review.") == OK
	ok = ok and core.memory.entries(crew_id)[0].state == "changed" and board_before == workbench.tasks()
	ok = ok and not workbench.eligible(crew_id,"fixture")
	ok = ok and core.permissions.set_permission(crew_id,"offline_fixture",true).get("ok",false)
	ok = ok and not workbench.eligible(other_id,"fixture") and not workbench.eligible(crew_id,"note")
	ok = ok and not core.permissions.rules(crew_id).ollama
	var local_task: Dictionary = workbench.add("Run bundled check","fixture",crew_id)
	var local_id: int = int(local_task.get("id",0))
	var reviewed: Dictionary = workbench.preview(local_id)
	ok = ok and local_id > 0 and reviewed.has("fingerprint")
	_task_details(local_id)
	ok = ok and core.permissions.set_permission(crew_id,"offline_fixture",false).get("ok",false)
	ok = ok and workbench.run(local_id,reviewed.get("fingerprint","")).has("error")
	var saved_board := Workbench.new(Profile.new(profile.path))
	ok = ok and saved_board.task(local_id).get("crew","") == crew_id and saved_board.preview(local_id).has("error")
	ok = ok and core.permissions.set_permission(crew_id,"offline_fixture",true).get("ok",false)
	ok = ok and multiverse.roster.rename(crew_id,"River Again").get("ok",false)
	ok = ok and workbench.run(local_id,"wrong approval").has("error")
	var custom_fixture_review: Dictionary = workbench.preview(local_id)
	ok = ok and workbench.run(local_id,custom_fixture_review.get("fingerprint","")).get("ok",false)
	ok = ok and workbench.run(local_id,custom_fixture_review.get("fingerprint","")).has("error")
	var persisted := Workbench.new(Profile.new(profile.path))
	var fixture_result: Dictionary = persisted.task(local_id).get("result",{})
	ok = ok and fixture_result.get("draft_passed",false) and not fixture_result.get("original_passed",true)

	var offline: Dictionary = workbench.add("Stage the bundled check","fixture","Kit")
	var offline_id := int(offline.get("id",0))
	var offline_review: Dictionary = workbench.preview(offline_id)
	_task_details(offline_id)
	for button: Node in features.get_children():
		if button is Button and button.text == "Approve sample for one offline worker run":
			button.pressed.emit()
			break
	ok = ok and profile.state.worker_handoff.get("version") == 3 and profile.state.worker_handoff.get("id") == offline_id
	ok = ok and workbench.run(offline_id,offline_review.get("fingerprint","")).has("error")
	for button: Node in features.get_children():
		if button is Button and button.text == "Revoke worker approval":
			button.pressed.emit()
			break
	ok = ok and profile.state.worker_handoff.is_empty() and workbench.task(offline_id).get("state") == "queued"

	ok = ok and afterhours.assign("Moss","operations").get("ok",false) and afterhours.assign("Kit","engineering").get("ok",false)
	var closed_task: Dictionary = workbench.add("Operations handoff source","fixture","Moss")
	var closed_id := int(closed_task.get("id",0))
	ok = ok and workbench.run(closed_id,workbench.preview(closed_id).get("fingerprint","")).get("ok",false)
	ok = ok and afterhours.link_task("operations",closed_id).get("ok",false)
	var ready_handoff: Dictionary = afterhours.preview_handoff("operations","engineering",closed_id)
	ok = ok and afterhours.create_handoff("operations","engineering",closed_id,ready_handoff.get("proof","")).get("ok",false)
	ok = ok and afterhours.preview_followup("engineering",closed_id,"Kit").has("error")
	ok = ok and afterhours.receive_handoff("engineering",closed_id,ready_handoff.get("revision","")).get("ok",false)
	var follow: Dictionary = afterhours.preview_followup("engineering",closed_id,"Kit")
	ok = ok and follow.has("proof") and afterhours.preview_followup("engineering",closed_id,"Moss").has("error")
	ok = ok and afterhours.assign("Kit","creative").get("ok",false)
	ok = ok and afterhours.queue_followup("engineering",closed_id,"Kit",follow.get("proof","")).has("error")
	ok = ok and afterhours.assign("Kit","engineering").get("ok",false)
	profile.read_only = true
	var board_snapshot: Dictionary = workbench.board.duplicate(true)
	var department_snapshot: Dictionary = profile.state.afterhours.duplicate(true)
	ok = ok and afterhours.queue_followup("engineering",closed_id,"Kit",follow.get("proof","")).has("error")
	ok = ok and board_snapshot == workbench.board and department_snapshot == profile.state.afterhours
	profile.read_only = false
	_review_handoff_followup("engineering",closed_id,"Kit")
	for button: Node in features.get_children():
		if button is Button and button.text == "Confirm and queue offline follow-up":
			button.pressed.emit()
			break
	var follow_id := closed_id + 1
	ok = ok and afterhours.queue_followup("engineering",closed_id,"Kit",follow.get("proof","")).has("error")
	var after_reopen := Profile.new(profile.path)
	var reopened_tasks := Workbench.new(after_reopen)
	var followup_row: Dictionary = reopened_tasks.task(follow_id)
	var reopened_department := Afterhours.new(after_reopen,reopened_tasks)
	ok = ok and followup_row.get("state") == "queued" and followup_row.get("after") == closed_id and followup_row.get("note") == ""
	ok = ok and followup_row.get("crew") == "Kit" and followup_row.get("recipe") == "fixture" and followup_row.get("result") == {}
	ok = ok and reopened_department.tasks("engineering").size() == afterhours.tasks("engineering").size()
	ok = ok and reopened_department.handoffs("engineering")[-1].get("followup") == follow_id

	DirAccess.remove_absolute(ProjectSettings.globalize_path(profile.path))
	if ok:
		print("GODOT_SMOKE_OK")
	else:
		push_error("Godot smoke failed")
	get_tree().quit(0 if ok else 1)

func _crew_http_smoke() -> void:
	var allowed: Dictionary = core.usage.set_limit("ollama",2)
	var ready := CrewChat.preview("June", "fixture-only:local", "Claim scope test", true)
	var result: Dictionary = crew_chat.send("June","fixture-only:local","Claim scope test",true,ready.fingerprint)
	var ok: bool = allowed.get("ok",false) and result.get("ok", false) == true
	if ok:
		ok = crew_chat.running == "June" and crew_chat.send("Kit","fixture-only:local","Claim scope test",true,ready.fingerprint).has("error")
		for i: int in range(200):
			if crew_chat.running.is_empty(): break
			await get_tree().create_timer(.025).timeout
		var reopened := Profile.new(profile.path)
		var history: Array = reopened.state.crew_chat.get("June",[])
		ok = ok and history.size() == 1 and history[0].get("answer") == "Loopback protocol verified."
		crew_chat.cancel()
		ok = ok and profile.set_value("notes","Fixture","Synthetic note only.") == OK
		ok = ok and workbench.add("Review fixture","model","Moss","Fixture").get("ok",false)
		var job: Dictionary = workbench.preview(1)
		var model := CrewChat.preview("Moss","fixture-only:local","Claim scope test",true,"ollama",job.get("input",""))
		ok = ok and core.dispatch_job(1,"fixture-only:local","Claim scope test",true,"ollama",job.get("fingerprint",""),model.get("fingerprint","")).get("ok",false)
		for i: int in range(200):
			if crew_chat.running.is_empty(): break
			await get_tree().create_timer(.025).timeout
		crew_chat.cancel()
		var fresh := Workbench.new(Profile.new(profile.path))
		ok = ok and fresh.task(1).get("state") == "done" and fresh.task(1).get("result",{}).get("answer") == "Loopback protocol verified."
		ok = ok and profile.state.notes.get("Fixture") == "Synthetic note only."
		var over_limit: Dictionary = core.send_chat("June","fixture-only:local","Claim scope test",true,ready.fingerprint,"ollama")
		ok = ok and over_limit.has("error") and "daily request limit" in over_limit.get("error","")
		var stats: Dictionary = core.usage.snapshot(Usage.utc_day()).providers.ollama
		ok = ok and stats.attempts == 2 and stats.reported == 2 and stats.input == 14 and stats.output == 6
		ok = ok and afterhours.link_task("operations",1).get("ok",false)
		var report: Dictionary = afterhours.linked_usage("operations")
		ok = ok and report.completed == 1 and report.with_usage == 1 and report.without_usage == 0
		ok = ok and report.providers.get("ollama") == {"tasks":1,"input":7,"output":3}
		var persisted := Profile.new(profile.path)
		var reopened_department := Afterhours.new(persisted,Workbench.new(persisted))
		ok = ok and reopened_department.linked_usage("operations") == report
		ok = ok and afterhours.linked_usage("research").completed == 0
		ok = ok and afterhours.assign("Moss","engineering").get("ok",false)
		ok = ok and afterhours.linked_usage("operations").completed == 0
		ok = ok and afterhours.linked_usage("engineering").providers.get("ollama") == {"tasks":1,"input":7,"output":3}
		ok = ok and workbench.add("No counts fixture","model","Moss","Fixture").get("ok",false)
		ok = ok and workbench.start_model(2,workbench.preview(2).get("fingerprint","")).get("ok",false)
		ok = ok and workbench.finish_model(2,{"answer":"Fixture","provider":"ollama","usage":{"input":-1,"output":3}}).get("ok",false)
		ok = ok and afterhours.link_task("engineering",2).get("ok",false)
		var incomplete: Dictionary = afterhours.linked_usage("engineering")
		ok = ok and incomplete.completed == 2 and incomplete.with_usage == 1 and incomplete.without_usage == 1
		ok = ok and incomplete.providers.get("ollama") == {"tasks":1,"input":7,"output":3}
		ok = ok and not JSON.stringify(incomplete).contains("Fixture")


	DirAccess.remove_absolute(ProjectSettings.globalize_path(profile.path))
	if ok: print("GODOT_CREW_HTTP_OK")
	else: push_error("Crew HTTP acceptance failed: " + str(crew_chat.last))
	get_tree().quit(0 if ok else 1)
