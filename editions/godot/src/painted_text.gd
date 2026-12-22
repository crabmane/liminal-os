extends RefCounted
## Paints one line of text on a canvas and writes down what was painted and where, so a
## check can compare the text's colour with what is really behind it. Every line the
## application paints itself goes through here; tests/contrast_x11_smoke.py refuses any
## other draw_string in src.

## A check turns this off for one frame to see what is behind the text. Nothing in the
## application changes it.
static var ink := true

## marks receives the words, the size and colour they were painted in, and the box they
## occupy in the canvas's own coordinates. scale is the canvas's draw transform, if any.
static func paint(canvas: Control, marks: Array, at: Vector2, words: String, font_size: int,
		color: Color, width := -1.0, scale := Vector2.ONE) -> void:
	var font := canvas.get_theme_default_font()
	if ink: canvas.draw_string(font, at, words, HORIZONTAL_ALIGNMENT_LEFT, width, font_size, color)
	var wide := font.get_string_size(words, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x
	if width >= 0.0: wide = minf(wide, width)
	var box := Rect2(at - Vector2(0, font.get_ascent(font_size)), Vector2(wide, font.get_height(font_size)))
	marks.append({"text": words, "size": font_size, "grow": scale.y, "color": color,
		"rect": Rect2(box.position * scale, box.size * scale)})
