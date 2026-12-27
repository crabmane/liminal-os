extends RefCounted
## Small arithmetic grammar matching Electron Calculator. No Expression,
## eval, file access, network, models, or persistence.
const MAX_CHARS := 256
const MAX_DEPTH := 32
const MAX_MAGNITUDE := 1e100
const MALFORMED := "Enter a valid arithmetic expression."
const LENGTH := "Use at most 256 characters."
const NESTING := "Use at most 32 nested parentheses or unary signs."
const ZERO := "Cannot divide by zero."
const OVERFLOW := "The number is outside the supported range (absolute value at most 1e100)."
const UNDERFLOW := "The value is too small to represent."
var source := ""
var pos := 0
var error := ""

static func calculate(input: Variant) -> Dictionary:
	if not input is String: return {"ok":false,"error":MALFORMED}
	if input.length() > MAX_CHARS: return {"ok":false,"error":LENGTH}
	# Electron counts UTF-16 units; bounded Godot strings use Unicode codepoints.
	var units := 0
	for i: int in input.length():
		units += 2 if input.unicode_at(i) > 0xffff else 1
	if units > MAX_CHARS: return {"ok":false,"error":LENGTH}
	var parser = new()
	parser.source = input
	var value: float = parser._sum(0)
	if parser.error.is_empty() and parser._peek() != -1: parser.error = MALFORMED
	if not parser.error.is_empty(): return {"ok":false,"error":parser.error}
	return {"ok":true,"value":value}

func _fail(message: String) -> float:
	if error.is_empty(): error = message
	return 0.0

func _bounded(value: float) -> float:
	if not is_finite(value) or absf(value) > MAX_MAGNITUDE: return _fail(OVERFLOW)
	return 0.0 if value == 0.0 else value

func _peek() -> int:
	while pos < source.length() and source.unicode_at(pos) in [32,9]: pos += 1
	return source.unicode_at(pos) if pos < source.length() else -1

func _digit(c: int) -> bool:
	return c >= 48 and c <= 57

func _factor(depth: int) -> float:
	if depth > MAX_DEPTH: return _fail(NESTING)
	var c := _peek()
	if c in [43,45,0x2212]:
		pos += 1
		var value := _factor(depth+1)
		return _bounded(value if c == 43 else -value)
	if c == 40:
		pos += 1
		var value := _sum(depth+1)
		if _peek() != 41: return _fail(MALFORMED)
		pos += 1
		return value
	var digits := 0
	var digits_text := ""
	var before_dot := 0
	while pos < source.length() and _digit(source.unicode_at(pos)):
		digits_text += source[pos]
		digits += 1
		before_dot += 1
		pos += 1
	if pos < source.length() and source.unicode_at(pos) == 46:
		pos += 1
		while pos < source.length() and _digit(source.unicode_at(pos)):
			digits_text += source[pos]
			digits += 1
			pos += 1
	if digits == 0: return _fail(MALFORMED)
	# Godot's decimal conversion can drop significant digits after many leading
	# zeroes. Normalize only already-validated digits to internal scientific
	# notation, while still refusing scientific notation in user input.
	var first := 0
	while first < digits_text.length() and digits_text[first] == "0": first += 1
	if first == digits_text.length(): return 0.0
	var mantissa := digits_text[first] + "." + digits_text.substr(first+1)
	var exponent := before_dot-first-1
	var number := _bounded((mantissa+"e"+str(exponent)).to_float())
	if number == 0.0: return _fail(UNDERFLOW)
	return number

func _product(depth: int) -> float:
	var left := _factor(depth)
	while error.is_empty():
		var c := _peek()
		if c not in [42,47,0xd7,0xf7]: return left
		pos += 1
		var right := _factor(depth)
		if not error.is_empty(): return 0.0
		var divide := c in [47,0xf7]
		if divide and right == 0.0: return _fail(ZERO)
		var value := _bounded(left / right if divide else left * right)
		if value == 0.0 and left != 0.0 and right != 0.0: return _fail(UNDERFLOW)
		left = value
	return left

func _sum(depth: int) -> float:
	var left := _product(depth)
	while error.is_empty():
		var c := _peek()
		if c not in [43,45,0x2212]: return left
		pos += 1
		var right := _product(depth)
		if not error.is_empty(): return 0.0
		left = _bounded(left + right if c == 43 else left - right)
	return left
