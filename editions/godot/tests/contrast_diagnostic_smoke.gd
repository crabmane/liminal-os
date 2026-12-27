extends "res://tests/contrast_x11_stage.gd"
## Synthetic image math and genuine headless Control geometry. No real display,
## font rasterization, contrast or native rewrap claim from these test cases.
func _initialize() -> void:
	_probe.call_deferred()

var failed := false

func verify(ok: bool) -> void:
	if not ok:
		failed = true
		printerr("Diagnostic assertion failed: ", get_stack())

func _probe() -> void:
	var first := Image.create_empty(5, 4, false, Image.FORMAT_RGBA8)
	first.fill(Color.BLACK)
	var third := first.duplicate() as Image
	verify(_changed_pixels(first, third).changed_pixels == 0)
	third.set_pixel(1, 1, Color.WHITE)
	third.set_pixel(3, 3, Color.RED)
	var diff := _changed_pixels(first, third)
	verify(diff.changed_pixels == 2 and diff.pixel_bounds == str(Rect2i(1, 1, 3, 3)))
	verify(_changed_pixels(first, Image.create_empty(6, 4, false, Image.FORMAT_RGBA8)).has("before_size"))
	station = Station.instantiate()
	root.add_child(station)
	for child: Node in station.get_children():
		if child is Timer: child.stop()
	station._settings()
	for frame in 10: await process_frame
	# This is the real Station's current clock, not a fake label. The contrast
	# stage stops its Timer; that does not stop the focus notification path.
	station._set_time()
	var before := _capture_state(station.time_label)
	verify(not before.controls.is_empty())
	var started := Time.get_ticks_msec()
	while Time.get_time_string_from_system() == before.clock.left(8) and Time.get_ticks_msec() - started < 3000:
		await create_timer(0.05).timeout
	verify(Time.get_time_string_from_system() != before.clock.left(8))
	verify(station.time_label.text == before.clock)
	# Deliver the same notification the engine delivers on gaining native
	# application focus. This is synthetic focus delivery in a headless test,
	# not evidence of when a native window actually gained focus.
	var clock_just_before := Time.get_time_string_from_system()
	station.notification(NOTIFICATION_APPLICATION_FOCUS_IN)
	var clock_just_after := Time.get_time_string_from_system()
	var after := _capture_state(station.time_label)
	verify(after.clock.left(8) in [clock_just_before, clock_just_after])
	verify(after.clock.contains("  ·  "))
	# During a contrast capture, the station points at an invisible spare.
	# Diagnostics must still report the actual displayed clock.
	var visible_clock: Label = station.time_label
	var spare := Label.new()
	spare.text = "not the visible clock"
	station.time_label = spare
	var frozen := _capture_state(visible_clock)
	verify(frozen.clock == visible_clock.text and frozen.clock != spare.text)
	station.time_label = visible_clock
	spare.free()
	if not failed: print("FOCUS_REFRESHES_STOPPED_TIMER_CLOCK:", before.clock, " -> ", after.clock)
	var evidence := _rewrap_evidence(0, first, third, before, after)
	verify(evidence.clock_before != evidence.clock_after)
	verify(evidence.pixels.changed_pixels == 2)
	# A changing clock may itself change geometry. A pixel difference with
	# exactly the same observed geometry must remain independently visible.
	var raster_only := _rewrap_evidence(0, first, third, before, before)
	verify(raster_only.changed_controls == 0 and raster_only.pixels.changed_pixels == 2)
	# Actual tree geometry change, not a fabricated comparison: adding a
	# visible Control must be distinguishable from a raster-only difference.
	var child := Control.new()
	station.add_child(child)
	child.size = Vector2(120, 40)
	for frame in 10: await process_frame
	var resized := _rewrap_evidence(1, first, third, after, _capture_state(station.time_label))
	verify(resized.changed_controls > 0 and not resized.first_controls.is_empty())
	verify(resized.pixels.changed_pixels == 2 and resized.page == 1)
	if not failed: print("CONTRAST_DIAGNOSTIC_OK")
	quit(1 if failed else 0)
