extends RefCounted
## Paints one line of text on a canvas and writes down what was painted and where, so a
## check can compare the text's colour with what is really behind it. Every line the
## application paints itself goes through here; tests/contrast_x11_smoke.py refuses any
## other draw_string in src.

## A check turns this off for one frame to see what is behind the text. Nothing in the
## application changes it.
static var ink := true

## marks receives the words, the size and colour they were painted in, and the box they
## occupy in the canvas's own coordinates. scale is the canvas's draw transform, if any, and
## is in place again afterwards.
static func paint(canvas: Control, marks: Array, at: Vector2, words: String, font_size: int,
		color: Color, width := -1.0, scale := Vector2.ONE) -> void:
	var font := canvas.get_theme_default_font()
	# On an enlarged canvas the letters are drawn in the larger size, not small and then enlarged.
	at *= scale
	font_size = roundi(font_size * minf(scale.x, scale.y))
	if width >= 0.0: width *= scale.x
	# Start on a whole pixel of the window, whatever size it has, so that small letters stay sharp.
	var to_window := canvas.get_viewport_transform() * canvas.get_global_transform()
	if not is_zero_approx(to_window.determinant()): at = to_window.affine_inverse() * (to_window * at).round()
	if ink:
		canvas.draw_set_transform(Vector2.ZERO)
		canvas.draw_string(font, at, words, HORIZONTAL_ALIGNMENT_LEFT, width, font_size, color)
		canvas.draw_set_transform(Vector2.ZERO, 0.0, scale)
	var wide := font.get_string_size(words, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x
	if width >= 0.0: wide = minf(wide, width)
	marks.append({"text": words, "size": font_size, "color": color,
		"rect": Rect2(at - Vector2(0, font.get_ascent(font_size)), Vector2(wide, font.get_height(font_size)))})
