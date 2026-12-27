extends RefCounted
## Exact 6-place fixed-point SUM matching Electron Spreadsheet's selected
## values grammar. Thirty cells × 999999999999999 millionths fits signed64.
const MAX_ROWS:=30
const MAX_UNITS:=120
const MAX_CELL_BYTES:=240
const MAX_TEXT_CHARS:=MAX_ROWS*MAX_UNITS+MAX_ROWS-1
const MAX_TEXT_BYTES:=MAX_ROWS*MAX_CELL_BYTES+MAX_ROWS-1
const CELL_ERROR:="Use single-line bounded cells."
const NONNUMERIC:="Selected nonnumeric cell. Use up to 9 whole and 6 decimal digits."
const ROW_ERROR:="Use at most 30 values."
const SCALE:=1000000

static func _error(message:String)->Dictionary: return {"ok":false,"error":message}

static func _valid(text:Variant,excluded:RegEx)->bool:
	if not text is String or text.length()>MAX_UNITS or text.to_utf8_buffer().size()>MAX_CELL_BYTES: return false
	var units:=0
	for i:int in text.length():
		units+=2 if text.unicode_at(i)>0xffff else 1
	return units<=MAX_UNITS and excluded.search(text)==null

static func sum_values(values:Variant)->Dictionary:
	if not values is Array: return _error(CELL_ERROR)
	if values.size()>MAX_ROWS: return _error(ROW_ERROR)
	var excluded:=RegEx.create_from_string("[\\p{Cc}\\p{Cf}\\p{Cs}\\p{Zl}\\p{Zp}\\x{FFFD}]")
	var grammar:=RegEx.create_from_string("\\A([+-]?)([0-9]{1,9})(?:\\.([0-9]{1,6}))?\\z")
	var total:int=0
	for cell:Variant in values:
		if not _valid(cell,excluded): return _error(CELL_ERROR)
		if cell=="": continue
		var match_value:=grammar.search(cell)
		if match_value==null: return _error(NONNUMERIC)
		var fraction:=match_value.get_string(3)
		var millionths:int=int(match_value.get_string(2))*SCALE+int(fraction+"0".repeat(6-fraction.length()))
		total+=-millionths if match_value.get_string(1)=="-" else millionths
	var negative:=total<0
	if negative: total=-total
	@warning_ignore("integer_division")
	var whole:int=total/SCALE
	var fraction_text:="%06d" % (total%SCALE)
	while fraction_text.ends_with("0"): fraction_text=fraction_text.left(-1)
	return {"ok":true,"value":("-" if negative else "")+str(whole)+("." + fraction_text if not fraction_text.is_empty() else "")}

## The scratchpad treats line breaks as deliberate separate selected values.
## It never trims cells, accepts formula text, or joins split content.
static func sum_lines(text:Variant)->Dictionary:
	if not text is String or text.length()>MAX_TEXT_CHARS or text.to_utf8_buffer().size()>MAX_TEXT_BYTES: return _error(CELL_ERROR)
	return sum_values(Array(text.split("\n",true)))
