extends SceneTree
const RAW := "\\\\?\\pipe\\discord-ipc-"
func _frame(t: String) -> PackedByteArray:
	var b := PackedByteArray(); b.resize(8); b.encode_u32(0,0); b.encode_u32(4,t.length()); b.append_array(t.to_utf8_buffer()); return b
func _initialize() -> void:
	print("EXISTS 0 ",FileAccess.file_exists(RAW+"0")," 7 ",FileAccess.file_exists(RAW+"7"))
	print("DIR ",Array(DirAccess.get_files_at("\\\\?\\pipe\\")).filter(func(x): return "discord" in x)," err ",DirAccess.get_open_error())
	print("DIR2 ",Array(DirAccess.get_files_at("//./pipe/")).filter(func(x): return "discord" in x)," err ",DirAccess.get_open_error())
	var p := FileAccess.open("pipe://..\\discord-ipc-0",FileAccess.READ_WRITE)
	print("PIPE open ",p," ",FileAccess.get_open_error())
	if p != null:
		print("PIPE len before ",p.get_length()," store ",p.store_buffer(_frame("pipe hello")))
		for i in 20:
			OS.delay_msec(50)
			if p.get_length() >= 8: break
		print("PIPE len after ",p.get_length()); print("PIPE got ",p.get_buffer(p.get_length()).slice(8).get_string_from_utf8())
		print("PIPE again ",p.store_buffer(_frame("pipe two"))); OS.delay_msec(600); print("PIPE got2 ",p.get_buffer(p.get_length()).slice(8).get_string_from_utf8())
		print("PIPE bye ",p.store_buffer(_frame("bye"))); OS.delay_msec(500)
		print("PIPE len gone ",p.get_length()," err ",p.get_error()); print("PIPE store gone ",p.store_buffer(_frame("x"))," err ",p.get_error())
		p.close()
	OS.delay_msec(200)
	var f := FileAccess.open(RAW+"0",FileAccess.READ_WRITE)
	print("FILE open ",f," ",FileAccess.get_open_error())
	if f != null:
		print("FILE store ",f.store_buffer(_frame("file hello"))); f.flush()
		var h := f.get_buffer(8); print("FILE head ",h); print("FILE body ",f.get_buffer(h.decode_u32(4)).get_string_from_utf8() if h.size() == 8 else "none")
		print("FILE store2 ",f.store_buffer(_frame("file two"))," err ",f.get_error()); f.flush(); h = f.get_buffer(8); print("FILE head2 ",h)
	quit()
