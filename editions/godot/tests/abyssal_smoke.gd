extends SceneTree

const Abyssal = preload("res://src/abyssal.gd")

class FakeProfile:
	extends RefCounted
	var state := {"notes":{"Source":"Test-only source body"}, "abyssal":{}}
	var blocked := false
	func set_value(section: String, key: String, value: Variant) -> Error:
		assert(key.is_empty())
		if blocked: return ERR_CANT_CREATE
		state[section] = value
		return OK

func check(value: bool, label: String) -> bool:
	if not value: push_error(label)
	return value

func _initialize() -> void:
	var p := FakeProfile.new()
	var service := Abyssal.new(p)
	var scope := service.preview("Source", "A user claim")
	var failed := not check(scope.ok, "valid scope")
	if failed:
		quit(1)
		return
	failed = not check(not service.save_citation("Source", "Modified claim", scope.fingerprint).ok, "edited claim rejected") or failed
	p.state.notes.Source = "Different revision"
	failed = not check(not service.save_citation("Source", "A user claim", scope.fingerprint).ok, "edited source rejected") or failed
	p.state.notes.Source = "Test-only source body"
	p.blocked = true
	failed = not check(not service.save_citation("Source", "A user claim", scope.fingerprint).ok and service.citations().is_empty(), "write failure leaves no row") or failed
	p.blocked = false
	var saved := service.save_citation("Source", "A user claim", scope.fingerprint)
	failed = not check(saved.ok and saved.id == 1, "valid approval saves") or failed
	p.state = JSON.parse_string(JSON.stringify(p.state))
	service = Abyssal.new(p)
	var rows := service.citations()
	failed = not check(rows.size() == 1 and rows[0].status == "current", "roundtrip persists and current") or failed
	failed = not check(not JSON.stringify(p.state.abyssal).contains("Test-only source body"), "no copied source body") or failed
	p.state.notes.Source = "Changed"
	failed = not check(service.citations()[0].status == "changed", "revision change") or failed
	p.state.notes.erase("Source")
	failed = not check(service.citations()[0].status == "missing", "missing source") or failed
	p.blocked = true
	failed = not check(not service.remove_citation(1).ok and service.citations().size() == 1, "failed removal preserves receipt") or failed
	p.blocked = false
	failed = not check(service.remove_citation(1).ok and service.citations().is_empty(), "remove only citation") or failed
	if not failed: print("ABYSSAL citation checks passed")
	quit(1 if failed else 0)
