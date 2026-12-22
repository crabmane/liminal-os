extends RefCounted
## What a screen reader is told about a view that is only painted. A painted view has no text of its
## own for the engine to pass on, so each one says in words what it shows and how it is used.

const KEYS := {Vector2i.LEFT:"left", Vector2i.RIGHT:"right", Vector2i.UP:"up", Vector2i.DOWN:"down"}

## The name is what is said first, and what is said again when it changes. The rest is for whoever
## asks for more.
static func tell(view: Control, name: String, more: String) -> void:
	if view.accessibility_name != name: view.accessibility_name = name
	if view.accessibility_description != more: view.accessibility_description = more

## Called from the view's _notification: without a role a painted view is passed over.
static func role(view: Control, what: int, kind: int) -> void:
	if what == Node.NOTIFICATION_ACCESSIBILITY_UPDATE: AccessibilityServer.update_set_role(view.get_accessibility_element(), kind)

## The arrow keys that lead on from a cell: "Open: left, up." A closed way answers no key.
static func ways(view: Control, from: Vector2i) -> String:
	var keys := PackedStringArray()
	for key: Vector2i in KEYS:
		if view.open(from + key): keys.append(KEYS[key])
	return "Open: %s." % ", ".join(keys)

## The way from one cell to another, by the arrow keys that lead there: "2 left and 1 up".
static func way(from: Vector2i, to: Vector2i) -> String:
	var parts := PackedStringArray()
	for key: Vector2i in KEYS:
		var steps := maxi(0, (to - from).x * key.x) + maxi(0, (to - from).y * key.y)
		if steps > 0: parts.append("%d %s" % [steps, KEYS[key]])
	return " and ".join(parts)
