extends RefCounted
## Strict bounded JSON ingestion for catalog metadata. No network, OS lookup,
## profile, approval, renderer, or tool authority. Never return raw text.
const Catalog=preload("local_ai_catalog.gd")
const MAX_BYTES:=196608
const MAX_DEPTH:=24
const MAX_NODES:=24576
const MAX_SAFE:=9007199254740991
const ERROR:="Invalid or ambiguous local AI catalog."
var raw:String
var offset:=0
var nodes:=0
var valid:=true

func _space()->void:
	while offset<raw.length() and raw.unicode_at(offset) in [32,9,10,13]: offset+=1

func _take(token:String)->bool:
	if raw.substr(offset,token.length())!=token: return false
	offset+=token.length()
	return true

func _bad()->Variant:
	valid=false
	return null

func _hex()->int:
	if offset+4>raw.length(): return -1
	var value:=0
	for _i:int in range(4):
		var digit:=raw.unicode_at(offset)
		offset+=1
		if digit>=48 and digit<=57: value=value*16+digit-48
		elif digit>=65 and digit<=70: value=value*16+digit-55
		elif digit>=97 and digit<=102: value=value*16+digit-87
		else: return -1
	return value

func _string()->Variant:
	if not _take('"'): return _bad()
	var start:=offset-1
	while offset<raw.length():
		var cp:=raw.unicode_at(offset)
		offset+=1
		if cp==34:
			# The strict scanner checks every escape and codepoint before
			# the engine decodes the isolated token. Key equality uses
			# decoded strings, so escaped duplicate fields are refused.
			var parsed:=JSON.new()
			if parsed.parse(raw.substr(start,offset-start))!=OK or not parsed.data is String: return _bad()
			return parsed.data
		if cp<32 or (cp>=0xd800 and cp<=0xdfff): return _bad()
		if cp!=92: continue
		if offset>=raw.length(): return _bad()
		var esc:=raw.unicode_at(offset)
		offset+=1
		if esc in [34,92,47,98,102,110,114,116]: continue
		if esc!=117: return _bad()
		var value:=_hex()
		# Godot strings cannot safely represent NUL; unpaired surrogate
		# escapes are not valid Unicode scalar values either.
		if value<=0 or (value>=0xdc00 and value<=0xdfff): return _bad()
		if value>=0xd800 and value<=0xdbff:
			if not _take("\\u"): return _bad()
			var low:=_hex()
			if low<0xdc00 or low>0xdfff: return _bad()
	return _bad()

func _digit()->bool:
	return offset<raw.length() and raw.unicode_at(offset)>=48 and raw.unicode_at(offset)<=57

func _number()->Variant:
	var start:=offset
	_take("-")
	if not _digit(): return _bad()
	if _take("0"):
		if _digit(): return _bad()
	else:
		while _digit(): offset+=1
	var integral:=true
	if _take("."):
		integral=false
		if not _digit(): return _bad()
		while _digit(): offset+=1
	if _take("e") or _take("E"):
		integral=false
		if not _take("+"): _take("-")
		if not _digit(): return _bad()
		var exponent_start:=offset
		while _digit(): offset+=1
		var exponent:=raw.substr(exponent_start,offset-exponent_start)
		if exponent.length()>3 or int(exponent)>308: return _bad()
	var token:=raw.substr(start,offset-start)
	if token.length()>64: return _bad()
	if integral:
		# Compare decimal digits before conversion; never turn an
		# inexact large byte count into a safe rounded integer.
		var digits:=token.trim_prefix("-")
		if digits.length()>16 or (digits.length()==16 and digits>"9007199254740991"): return _bad()
		return int(token)
	var value:=float(token)
	# The daemon's disk bytes are canonical integer literals, not
	# floating point. Reject floating-point integral values rather
	# than create an exact size from an inexact representation.
	if not is_finite(value) or value==floorf(value): return _bad()
	return value

func _value(depth:int)->Variant:
	_space()
	nodes+=1
	if depth>MAX_DEPTH or nodes>MAX_NODES or offset>=raw.length(): return _bad()
	if _take("{"):
		var object:Dictionary={}
		_space()
		if _take("}"): return object
		while valid:
			_space()
			var key:Variant=_string()
			if not valid or object.has(key): return _bad()
			_space()
			if not _take(":"): return _bad()
			object[key]=_value(depth+1)
			if not valid: return null
			_space()
			if _take("}"): return object
			if not _take(","): return _bad()
		return _bad()
	if _take("["):
		var array:=[]
		_space()
		if _take("]"): return array
		while valid:
			array.append(_value(depth+1))
			if not valid: return null
			_space()
			if _take("]"): return array
			if not _take(","): return _bad()
		return _bad()
	if raw.unicode_at(offset)==34: return _string()
	if _take("true"): return true
	if _take("false"): return false
	if _take("null"): return null
	return _number()

## Reject malformed bytes before Godot decoding so the engine never prints
## provider-controlled invalid-byte diagnostics. Strict shortest scalar UTF-8.
static func _utf8(bytes:PackedByteArray)->bool:
	var at:=0
	while at<bytes.size():
		var first:=bytes[at]
		at+=1
		if first==0: return false
		if first<128: continue
		var count:=0
		var low:=128
		var high:=191
		if first>=194 and first<=223: count=1
		elif first>=224 and first<=239:
			count=2
			if first==224: low=160
			if first==237: high=159
		elif first>=240 and first<=244:
			count=3
			if first==240: low=144
			if first==244: high=143
		else: return false
		if at+count>bytes.size() or bytes[at]<low or bytes[at]>high: return false
		for i:int in range(1,count):
			if bytes[at+i]<128 or bytes[at+i]>191: return false
		at+=count
	return true

static func decode(bytes:PackedByteArray)->Dictionary:
	if bytes.is_empty() or bytes.size()>MAX_BYTES or not _utf8(bytes): return {"error":ERROR}
	var text:=bytes.get_string_from_utf8()
	if text.to_utf8_buffer()!=bytes or text.begins_with(char(0xfeff)): return {"error":ERROR}
	var reader:=new() # isolated one-use reader; no stored source after call
	reader.raw=text
	var value:Variant=reader._value(1)
	reader._space()
	if not reader.valid or reader.offset!=text.length() or not value is Dictionary: return {"error":ERROR}
	return Catalog.inspect({"format":Catalog.FORMAT,"catalog":value})
