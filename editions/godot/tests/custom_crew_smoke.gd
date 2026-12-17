extends SceneTree
const Profile = preload("res://src/profile.gd")
const Crew = preload("res://src/custom_crew.gd")
class CollisionCrew extends Crew:
	var fixed := ""
	func _new_id() -> String: return fixed
func _initialize() -> void:
	var path := "user://custom_crew_%d.json" % Time.get_ticks_usec()
	var p := Profile.new(path)
	var roster := Crew.new(p)
	var first := roster.create("Snow")
	assert(first.ok and roster.has(first.id))
	assert(not roster.create("A\nB").ok)
	var colliding := CollisionCrew.new(p)
	colliding.fixed = first.id
	assert(not colliding.create("Rival").ok and roster.members().size() == 1)
	p.read_only = true
	assert(not roster.rename(first.id,"Rival").ok and roster.members()[0].name == "Snow")
	assert(not roster.create("Rival").ok and roster.members().size() == 1)
	p.read_only = false
	assert(roster.rename(first.id,"Lantern").ok)
	p = Profile.new(path)
	roster = Crew.new(p)
	assert(roster.has(first.id) and roster.members()[0] == {"id":first.id,"name":"Lantern"})
	for index in 15: assert(roster.create("Crew %d" % index).ok)
	assert(not roster.create("Over limit").ok)
	p.state.custom_crew = {"version":2}
	assert(not roster.create("No overwrite").ok and p.state.custom_crew.version == 2)
	print("Custom crew native assertions passed")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	quit()
