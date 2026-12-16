extends SceneTree
const Profile = preload("res://src/profile.gd")
const Crossroads = preload("res://src/crossroads.gd")
var failed := false

func verify(value: bool, name: String) -> void:
	if not value:
		failed = true
		printerr("FAILED: ", name)

func _initialize() -> void:
	var path := "user://crossroads_%s.json" % Time.get_ticks_usec()
	var profile := Profile.new(path)
	var book := Crossroads.new(profile)
	verify(book.universes().is_empty(), "initial blank notebook")
	verify(book.create_universe(" Rail Yard ").ok and book.create_universe("Mirror City").ok, "create universes")
	verify(not book.create_universe("rail yard").ok, "no duplicate title")
	verify(book.create_character(1,"Lio").ok and book.create_character(1,"Etta").ok and book.create_character(2,"Etta").ok, "scoped character IDs")
	verify(not book.create_character(1,"lio").ok and not book.create_character(9,"Ann").ok, "reject invalid characters")
	verify(not book.save_draft(1,"Shift","The train did not arrive.",[3]).ok, "no unknown audience")
	verify(not book.save_draft(1,"Shift","é".repeat(1501),[]).ok, "bounded UTF-8 body")
	var first := book.save_draft(1,"Shift","First ending",[2,1,2])
	verify(first.ok and first.revision == 1, "draft saved")
	verify(book.entries(1).size() == 1 and book.entries(1)[0].status == "draft" and book.entries(1)[0].characters == [1,2], "draft and audience shown")
	verify(book.entries(1,1).is_empty() and book.entries(1,2).is_empty() and book.entries(2).is_empty(), "draft does not leak into knowledge or another universe")
	var stale := book.preview_canon(1,1)
	var second := book.save_draft(1,"Shift","Second ending",[2],1)
	verify(second.ok and second.revision == 2, "draft version increments")
	verify(not book.approve_canon(1,1,stale.fingerprint).ok and not book.approve_canon(1,1,"").ok, "exact approval")
	var approved := book.preview_canon(1,1)
	profile = Profile.new(path)
	book = Crossroads.new(profile)
	verify(book.approve_canon(1,1,approved.fingerprint).ok, "approval fingerprint survives persistence normalization")
	verify(book.entries(1,1).is_empty() and book.entries(1,2)[0].body == "Second ending", "approved audience only")
	verify(book.save_draft(1,"Shift","Third ending",[1],1).ok and book.entries(1).size() == 2, "replacement draft coexists with canon")
	verify(book.entries(1,1).is_empty() and book.entries(1,2)[0].body == "Second ending", "pending audience edit cannot alter knowledge")
	approved = book.preview_canon(1,1)
	profile.read_only = true
	verify(not book.approve_canon(1,1,approved.fingerprint).ok and book.entries(1,2)[0].body == "Second ending", "write failure restores prior canon")
	profile.read_only = false
	verify(book.approve_canon(1,1,approved.fingerprint).ok, "promote approved replacement")
	verify(book.entries(1,2).is_empty() and book.entries(1,1)[0].body == "Third ending", "knowledge changes only at approval")
	verify(book.history(1,1).size() == 2 and book.history(1,1)[0].status == "superseded", "retained canon history")
	profile = Profile.new(path)
	book = Crossroads.new(profile)
	verify(book.entries(1,1)[0].revision == 3 and book.characters(2).size() == 1, "full reopen")
	profile.state.crossroads = {"version":2}
	verify(not book.create_universe("New").ok and profile.state.crossroads.version == 2, "unsupported data fails without overwrite")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	if not failed: print("CROSSROADS native assertions passed")
	quit(int(failed))
