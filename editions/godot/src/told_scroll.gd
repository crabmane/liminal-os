extends ScrollContainer
## A scrolled panel that is told whole. The engine marks what a scroll container clips, and what is
## out of view is then left out of the page a screen reader is given; what comes into view later is
## listed there but cannot be asked about. Without the mark everything in the panel can be read at
## once, and moving to a control still scrolls to it.
func _notification(what: int) -> void:
	if what == NOTIFICATION_ACCESSIBILITY_UPDATE:
		AccessibilityServer.update_set_flag(get_accessibility_element(), AccessibilityServer.FLAG_CLIPS_CHILDREN, false)
