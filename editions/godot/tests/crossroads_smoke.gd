extends SceneTree
const Profile = preload("res://src/profile.gd")
const Crossroads = preload("res://src/crossroads.gd")
var failed := false

## Bringing a branch's entry home: exact, whole or not at all, and within the notebook's limits.
func _returns(profile: RefCounted, book: RefCounted) -> bool:
	verify(book.has_origin(3) and not book.has_origin(1) and not book.compare_branch(1).ok and not book.preview_return(1,1).ok, "only a branch has an original")
	verify(book.save_draft(1,"Kept at home","x").ok and book.approve_canon(1,2,book.preview_canon(1,2).fingerprint).ok, "publish an entry the branch never had")
	verify(book.compare_branch(3).rows.size() == 2 and book.compare_branch(3).rows[0].state == "changed", "branch change found")
	verify(book.compare_branch(3).rows[1].state == "missing", "canon only the original has is named")
	verify(not book.preview_return(3,99).ok and not book.preview_return(99,1).ok, "unknown entry or branch")
	var saved := JSON.stringify(profile.state.crossroads)
	var plan: Dictionary = book.preview_return(3,1)
	verify(plan.ok and plan.after.body == "New branch ending" and JSON.stringify(profile.state.crossroads) == saved, "return preview is read-only")
	verify(not book.return_entry(3,1,"").ok, "approval needs a review")
	var kept: Dictionary = profile.state.crossroads.duplicate(true)
	verify(_publish(book,3,"Twin",[]) and _publish(book,3,"Twin",[]) and not book.return_entry(3,2,plan.fingerprint).ok, "one entry's review does not approve another")
	verify(book.preview_return(3,3).ok and not book.return_entry(3,3,book.preview_return(3,2).fingerprint).ok, "not even one with the same words")
	profile.state.crossroads = kept
	profile.read_only = true
	verify(not book.return_entry(3,1,plan.fingerprint).ok and JSON.stringify(profile.state.crossroads) == saved, "failed return is atomic")
	profile.read_only = false
	# A review goes stale when either side moves.
	verify(book.save_draft(1,"Shift","Original moved",[1],1).ok and book.approve_canon(1,1,book.preview_canon(1,1).fingerprint).ok, "original moves")
	verify(not book.return_entry(3,1,plan.fingerprint).ok, "review stale after the original changed")
	plan = book.preview_return(3,1)
	verify(plan.state == "both" and book.save_draft(3,"Alternate title","Newer ending",[1],1).ok and book.approve_canon(3,1,book.preview_canon(3,1).fingerprint).ok, "branch moves")
	verify(not book.return_entry(3,1,plan.fingerprint).ok, "review stale after the branch changed")
	# A draft already numbered above the new canon keeps its number.
	for words: String in ["one","two","three"]: verify(book.save_draft(1,"Shift",words,[1],1).ok, "revise the pending draft")
	plan = book.preview_return(3,1)
	verify(plan.ok and plan.draft.is_empty() and book.return_entry(3,1,plan.fingerprint).ok, "return beside a later draft")
	verify(book.entries(1)[0].body == "Newer ending" and book.entries(1)[1].body == "three" and book.history(1,1).size() == 3, "draft kept, history bounded")
	verify(book.compare_branch(3).rows[0].state == "same" and not book.preview_return(3,1).ok and not book.return_entry(3,1,plan.fingerprint).ok, "nothing newer after a return, and no replay")
	# A branch of a branch goes home to its own original only.
	var inner: Dictionary = book.preview_branch(3,"Inner line")
	verify(book.create_branch(3,"Inner line",inner.fingerprint).ok and book.save_draft(4,"Inner","Deepest ending",[2],1).ok and book.approve_canon(4,1,book.preview_canon(4,1).fingerprint).ok, "branch a branch")
	verify(book.return_entry(4,1,book.preview_return(4,1).fingerprint).ok and book.entries(3)[0].body == "Deepest ending" and book.entries(1)[0].body == "Newer ending", "one step home")
	verify(book.compare_branch(3).rows[0].state == "changed", "and then the next")
	# The same name in another case is the same character; a full cast or a full notebook refuses.
	verify(book.create_character(1,"NOVA").ok and book.create_character(3,"Nova").ok and book.save_draft(3,"Shared","For Nova",[3],1).ok and book.approve_canon(3,1,book.preview_canon(3,1).fingerprint).ok, "add one name to both casts")
	plan = book.preview_return(3,1)
	verify(plan.ok and plan.joins.is_empty() and plan.after.known_to == PackedStringArray(["NOVA"]), "match a character by name")
	verify(book.create_character(3,"Late arrival").ok and book.save_draft(3,"Shared","For the late one",[4],1).ok and book.approve_canon(3,1,book.preview_canon(3,1).fingerprint).ok, "add a character to the branch only")
	plan = book.preview_return(3,1)
	verify(plan.joins == ["Late arrival"], "name who joins")
	var whole: Dictionary = profile.state.crossroads.duplicate(true)
	verify(book.create_character(1,"Late arrival").ok and not book.return_entry(3,1,plan.fingerprint).ok, "review stale after only the cast changed")
	profile.state.crossroads = whole.duplicate(true)
	while book.characters(1).size() < 24: book.create_character(1,"Extra %d" % book.characters(1).size())
	verify(not book.preview_return(3,1).ok, "a full cast refuses a new character")
	profile.state.crossroads = whole.duplicate(true)
	while book.save_draft(1,"Filler","x").ok: pass
	verify(book.save_draft(3,"Only here","x").ok and book.approve_canon(3,2,book.preview_canon(3,2).fingerprint).ok and book.compare_branch(3).rows[1].state == "new" and not book.preview_return(3,2).ok, "a full original refuses a new entry")
	profile.state.crossroads = whole.duplicate(true)
	profile.state.crossroads.universes[0].entries[0].draft = {}
	profile.state.crossroads.universes[0].entries[0].canon.back().revision = 1000000
	verify(book.compare_branch(3).ok and not book.preview_return(3,1).ok, "the revision limit refuses")
	# Agreement counts however it came about, so a later change on one side is that side's alone.
	profile.state.crossroads = {}
	verify(book.create_universe("Harbor").ok and book.create_character(1,"Νίκος").ok, "a fresh notebook")
	verify(_publish(book,1,"one",[1]) and book.create_branch(1,"Harbor two",book.preview_branch(1,"Harbor two").fingerprint).ok, "branch it")
	verify(_publish(book,2,"two",[1],1) and _publish(book,1,"two",[1],1) and book.compare_branch(2).rows[0].state == "same", "the same words on both sides")
	verify(_publish(book,1,"three",[1],1) and book.compare_branch(2).rows[0].state == "home" and not book.preview_return(2,1).ok, "then only the original moves")
	verify(_publish(book,2,"three",[],1) and book.compare_branch(2).rows[0].state == "both", "an audience alone is a difference")
	verify(_publish(book,2,"three",[1],1) and _publish(book,2,"four",[1],1) and book.compare_branch(2).rows[0].state == "changed", "then only the branch moves")
	# Names match by one rule, letters with more than one lower case included.
	verify(book.create_universe("Second harbor").ok and book.create_character(3,"Mara").ok and _publish(book,3,"one",[1]), "another original")
	verify(book.create_branch(3,"Far harbor",book.preview_branch(3,"Far harbor").fingerprint).ok and book.create_character(3,"Νίκος").ok and book.create_character(4,"ΝΊΚΟΣ").ok, "one name in two cases")
	verify(_publish(book,4,"two",[2],1) and book.preview_return(4,1).joins.is_empty() and book.return_entry(4,1,book.preview_return(4,1).fingerprint).ok, "bring it home")
	verify(book.compare_branch(4).rows[0].state == "same" and book.characters(3).size() == 2, "same character after the return")
	# A title alone, or another audience of the same size, is a change to bring home.
	verify(book.save_draft(4,"Tide table","two",[2],1).ok and book.approve_canon(4,1,book.preview_canon(4,1).fingerprint).ok and book.compare_branch(4).rows[0].state == "changed", "a title alone is a difference")
	verify(book.return_entry(4,1,book.preview_return(4,1).fingerprint).ok and book.compare_branch(4).rows[0].state == "same", "bring the title home")
	verify(book.save_draft(4,"Tide table","two",[1],1).ok and book.approve_canon(4,1,book.preview_canon(4,1).fingerprint).ok and book.compare_branch(4).rows[0].state == "changed", "one reader for another is a difference")
	# A draft in the original may not be pushed past the revision limit: that would close the notebook.
	profile.state.crossroads.universes[2].entries[0].canon.back().revision = 999999
	profile.state.crossroads.universes[2].entries[0].draft = {"revision":1000000,"title":"Tide","body":"waiting","characters":[]}
	verify(not book.unreadable() and not book.preview_return(4,1).ok and not book.return_entry(4,1,"x").ok and not book.unreadable(), "a draft at the revision limit refuses")
	# A branch saved before origins were recorded stays readable and is not guessed at.
	profile.state.crossroads = whole.duplicate(true)
	profile.state.crossroads.universes[2].erase("origin")
	profile.state.crossroads.universes[3].erase("origin")
	verify(book.universes().size() == 4 and not book.has_origin(3) and not book.preview_return(3,1).ok, "an older branch has no recorded original")
	profile.state.crossroads = whole
	return true

func _publish(book: RefCounted, universe: int, body: String, audience: Array, entry: int = 0) -> bool:
	var draft: Dictionary = book.save_draft(universe,"Tide",body,audience,entry)
	return draft.ok and book.approve_canon(universe,int(draft.id),book.preview_canon(universe,int(draft.id)).fingerprint).ok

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
	var past := book.knowledge_history(1,2)
	verify(past.size() == 1 and past[0].body == "Second ending" and past[0].status == "superseded", "prior shared revision survives reboot")
	verify(book.knowledge_history(1,1).is_empty() and book.knowledge_history(2,1).is_empty(), "no disclosure to other audiences or worlds")
	verify(book.save_draft(1,"Secret draft","Do not export",[2],1).ok, "prepare a private pending draft")
	var lio := book.export_canon(1,1)
	var etta := book.export_canon(1,2)
	var all := book.export_canon(1)
	verify(lio.character.name == "Lio" and lio.canon.size() == 1 and lio.canon[0].body == "Third ending" and not lio.canon[0].has("characters"), "character export includes only their current canon")
	verify(etta.character.name == "Etta" and etta.canon.is_empty() and not etta.has("characters"), "former audience does not export withdrawn canon")
	verify(all.canon.size() == 1 and all.characters.size() == 2 and not JSON.stringify(all).contains("Do not export"), "owner export omits drafts")
	verify(book.export_canon(1,99).is_empty(), "invalid character cannot fall back to owner export")
	verify(not book.preview_branch(2,"No canon").ok and not book.preview_branch(1,"mirror city").ok, "reject empty source and duplicate title")
	var branch := book.preview_branch(1,"Diverging Rail Yard")
	verify(branch.ok and book.universes().size() == 2 and branch.world.entries.size() == 1, "preview is read-only")
	verify(not JSON.stringify(branch).contains("Do not export") and not JSON.stringify(branch).contains("Second ending"), "preview excludes drafts and past canon")
	verify(book.approve_canon(1,1,book.preview_canon(1,1).fingerprint).ok, "publish a revision after preview")
	verify(not book.create_branch(1,"Diverging Rail Yard",branch.fingerprint).ok, "stale canon approval rejected")
	branch = book.preview_branch(1,"Diverging Rail Yard")
	var alien := book.create_branch(1,"Wrong name",branch.fingerprint)
	verify(not alien.ok, "exact new title required")
	profile.read_only = true
	verify(not book.create_branch(1,"Diverging Rail Yard",branch.fingerprint).ok and book.universes().size() == 2, "failed save is atomic")
	profile.read_only = false
	verify(book.create_branch(1,"Diverging Rail Yard",branch.fingerprint).get("id") == 3, "new branch saved")
	verify(not book.create_branch(1,"Diverging Rail Yard",branch.fingerprint).ok, "branch replay protected")
	profile = Profile.new(path)
	book = Crossroads.new(profile)
	verify(book.entries(3,1).is_empty() and book.entries(3,2)[0].body == "Do not export", "published audience survives separately in branch")
	verify(book.history(3,1).size() == 1 and book.history(1,1).size() == 3, "only current canon copied")
	verify(book.save_draft(3,"Alternate title","New branch ending",[1],1).ok and book.approve_canon(3,1,book.preview_canon(3,1).fingerprint).ok, "branch can diverge")
	verify(book.entries(1,2)[0].body == "Do not export" and book.entries(3,1)[0].body == "New branch ending", "source stays untouched by changes in branch")
	verify(_returns(profile,book), "every return check ran")
	profile.state.crossroads = {"version":2}
	verify(not book.create_universe("New").ok and profile.state.crossroads.version == 2, "unsupported data fails without overwrite")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	if not failed: print("CROSSROADS native assertions passed")
	quit(int(failed))
