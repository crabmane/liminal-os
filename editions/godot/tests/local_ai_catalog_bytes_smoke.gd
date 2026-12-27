extends SceneTree
const Reader=preload("res://src/local_ai_catalog_bytes.gd")
var failures:=PackedStringArray()
func need(ok:bool,why:String)->void:
	if not ok: failures.append(why)
func _initialize()->void:
	var valid:Dictionary=Reader.decode('{"models":[]}'.to_utf8_buffer())
	need(valid=={"format":"liminal-local-ai-catalog/1","models":[]},"Empty catalog refused")
	var model:="".join(PackedStringArray(['{"models":[{"name":"good:1","model":"good:1","digest":"','A'.repeat(64),'","details":{"format":"gguf"},"size":9007199254740991}],"unknown":{"private":"hidden"}}']))
	var record:=Reader.decode(model.to_utf8_buffer())
	need(record.get("models",[]).size()==1 and record.models[0]=={"name":"good:1","digest":"A".repeat(64),"sizeBytes":9007199254740991},"Exact permitted record lost")
	need(not str(record).contains("hidden"),"Untrusted metadata escaped")
	var escaped:=model.replace('"name"','"na\\u006de"')
	need(Reader.decode(escaped.to_utf8_buffer())==record,"Equivalent escaped field not understood")
	for bad:String in [
		'{"models":[],"models":[]}', '{"models":[],"m\\u006fdels":[]}', '{"models":[{"name":"x","na\\u006de":"y"}]}',
		'{"models":[],"other":{"a":0,"a":1}}', '{"models":[],}', '{"models":[1,]}', '{"models":[] } trailing',
		'{"models":[],"x":01}', '{"models":[],"x":+1}', '{"models":[],"x":1.}', '{"models":[],"x":1e}', '{"models":[],"x":NaN}',
		'{"models":[],"x":"bad\\v"}', '{"models":[],"x":"bad\\u0000"}', '{"models":[],"x":"bad\\uD800"}',
		'{"models":[],"x":"bad\\uDC00"}', '{"models":[],"x":"bad\\uD800\\u0041"}', '{"models":[],"x":"bad\\u00G0"}',
		'{"models":[],"x":"a\nb"}', '{"models":[],"\\uD83D\\uDE00":1,"😀":2}',
		'{\n"models":[],"x":1e999}', '{"models":[],"x":1e-999}', '{"models":[],"x":9007199254740992}', '{"models":[],"x":1.0}',
		model.replace("9007199254740991","9007199254740991.1"),
		model.replace("9007199254740991","9007199254740992"),
		'{"models":[],"x":'+'['.repeat(24)+'0'+']'.repeat(24)+'}',
		'{"models":[],"x":['+'0,'.repeat(24576)+'0]}',
		char(0xfeff)+'{"models":[]}','[]'
	]:
		need(Reader.decode(bad.to_utf8_buffer())=={"error":Reader.ERROR},"Malformed raw case accepted: "+bad.left(70))
	for byte:PackedByteArray in [PackedByteArray([123,125,0]),PackedByteArray([0xff]),PackedByteArray([0xc0,0xaf]),PackedByteArray([0xed,0xa0,0x80]),PackedByteArray([0xef,0xbb,0xbf,123,125])]:
		need(Reader.decode(byte)=={"error":Reader.ERROR},"Invalid UTF-8 accepted")
	# Construct boundary by byte count to avoid assumptions about literals.
	var prefix:='{"models":[],"pad":"'
	var exact:=prefix+'z'.repeat(Reader.MAX_BYTES-prefix.length()-2)+'"}'
	need(exact.to_utf8_buffer().size()==Reader.MAX_BYTES and Reader.decode(exact.to_utf8_buffer())==valid,"Exact byte limit refused")
	need(Reader.decode((exact+" ").to_utf8_buffer())=={"error":Reader.ERROR},"Oversize accepted")
	var legitimate:='{"models":[],"extra":{"array":[1,-1,0,1.25,true,false,null],"unicode":"Olá 😀","escaped":"\\uD83D\\uDE00"}}'
	need(Reader.decode(legitimate.to_utf8_buffer())==valid,"Allowed nested metadata refused")
	if failures.is_empty():
		print("LOCAL_AI_CATALOG_BYTES_OK")
		quit()
	else:
		for why in failures: printerr(why)
		quit(1)
