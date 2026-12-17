extends SceneTree
const Profile := preload("res://src/profile.gd")
const Layout := preload("res://src/community_layout.gd")
const SDK := preload("res://src/world_packages.gd")
var failed := false

func check(predicate: bool, label: String) -> void:
	if not predicate:
		failed = true
		printerr("FAIL: ",label)

func manifest(id: String, v: int, deps := {}) -> String:
	return JSON.stringify({"schema":1,"id":id,"title":"Quiet Room","description":"A local discovery.","accent":"#AACCEF","version":v,"dependencies":deps})

func _initialize() -> void:
	var path := "user://sdk-test-%s.json" % Time.get_ticks_usec()
	var profile := Profile.new(path)
	var sdk := SDK.new(profile)
	var a := manifest("community-quiet",1)
	var b := manifest("community-shore",1,{"community-quiet":1})
	check(not sdk.preview(manifest("mall",1)).ok,"built-in rejected")
	check(not sdk.preview(manifest("community-../room",1)).ok,"unsafe identifier rejected")
	check(not sdk.preview(a.trim_suffix("}") + ",\"script\":\"res://run.gd\"}").ok,"executable field rejected")
	check(not sdk.preview(a.replace("A local discovery.","https://external.example")).ok,"URL rejected")
	check(not sdk.preview(b).ok,"requires installed dependency")
	var pre := sdk.preview(a)
	check(pre.ok and pre.action == "install","valid manifest")
	check(not sdk.apply(a + " ",pre.fingerprint).ok,"exact bytes")
	profile.read_only = true
	check(not sdk.apply(a,pre.fingerprint).ok and sdk.installed().is_empty(),"read-only rollback")
	profile.read_only = false
	check(sdk.apply(a,pre.fingerprint).ok,"install")
	var old := sdk.preview(manifest("community-shore",1))
	pre = sdk.preview(b)
	check(pre.ok and sdk.apply(b,pre.fingerprint).ok,"install dependent")
	check(not sdk.apply(manifest("community-shore",1),old.fingerprint).ok,"cannot replay approval or reinstall same version")
	check(not sdk.preview(manifest("community-quiet",2,{"community-shore":1})).ok,"reject circular update")
	check(not sdk.preview(manifest("community-extra",1,{"community-shore":2})).ok,"reject incompatible dependency")
	check(not sdk.remove("community-quiet").ok,"protect dependent")
	var grids := Layout.new(profile)
	var grid := JSON.stringify({"id":"community-quiet","version":1,"rows":["#####","#S.E#","#####"]})
	var review := grids.preview("community-quiet",grid)
	check(review.has("proof"),"safe tile layout")
	check(grids.preview("community-quiet",grid.replace("S.E","S#E")).has("error"),"blocked exit")
	check(grids.preview("community-quiet",grid.replace("S.E","SXE")).has("error"),"unknown tile cannot load")
	check(grids.preview("community-quiet",grid.trim_suffix("}") + ",\"script\":\"res://x\"}").has("error"),"unknown executable field refused")
	check(grids.save("community-quiet",grid+" ",review.get("proof","")).has("error"),"exact layout approval")
	check(grids.save("community-quiet",grid,review.get("proof","")).get("ok",false),"save approved layout")
	var room := Layout.new(Profile.new(path)).load_room("community-quiet")
	check(not room.is_empty(),"room survives reopen")
	if not room.is_empty():
		check(Layout.step(room.rows,room.start,Vector2i.UP) == room.start,"wall collision")
		var middle := Layout.step(room.rows,room.start,Vector2i.RIGHT)
		check(Layout.step(room.rows,middle,Vector2i.RIGHT) == room.exit,"walk to exit")

	sdk = SDK.new(Profile.new(path))
	check(sdk.installed().size() == 2,"restore exact packages")
	a = manifest("community-quiet",2)
	pre = sdk.preview(a)
	check(pre.ok and pre.action == "update" and sdk.apply(a,pre.fingerprint).ok,"compatible higher version updates")
	check(Layout.new(Profile.new(path)).load_room("community-quiet").is_empty(),"manifest update invalidates saved layout")
	check(sdk.remove("community-shore").ok and sdk.remove("community-quiet").ok,"safe removal")
	check(SDK.new(Profile.new(path)).installed().is_empty(),"removal durable")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	if not failed: print("WORLD_SDK_SMOKE_OK")
	quit(int(failed))
