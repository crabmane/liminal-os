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
	var source := service.preview_import("New note", "First line\nA Signal is here.\nLast line")
	failed = not check(source.ok and not p.state.notes.has("New note"), "review does not save") or failed
	failed = not check(not service.save_import("New note", "changed", source.fingerprint).ok, "edited import blocked") or failed
	failed = not check(not service.preview_import("Source", "new content").ok, "existing note protected") or failed
	failed = not check(not service.preview_import("Large", "β".repeat(16385)).ok, "UTF-8 import bound") or failed
	p.blocked = true
	failed = not check(not service.save_import(source.note, source.body, source.fingerprint).ok and not p.state.notes.has("New note"), "failed import is atomic") or failed
	p.blocked = false
	failed = not check(service.save_import(source.note, source.body, source.fingerprint).ok, "approved content saved") or failed
	failed = not check(not service.save_import(source.note, source.body, source.fingerprint).ok, "replay does not overwrite") or failed
	var matches := service.find_evidence("New note", "signal")
	failed = not check(matches.ok and matches.matches == [{"line":2,"excerpt":"A Signal is here."}], "exact local search with line number") or failed
	failed = not check(service.find_evidence("New note", "no-such-word").matches.is_empty(), "no fictional matches") or failed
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
	var original: String = p.state.notes["New note"]
	failed = not check(not service.preview("New note", "Fabricated", "confirmed_in_source", 2).ok, "fabricated quote refused") or failed
	failed = not check(not service.preview("New note", "A Signal", "confirmed_in_source", 3).ok, "wrong line refused") or failed
	failed = not check(not service.preview("New note", "An interpretation", "inferred").ok, "inference requires a line") or failed
	var quote := service.preview("New note", "A Signal", "confirmed_in_source", 2)
	failed = not check(quote.ok and quote.excerpt == "A Signal is here.", "review exact source line") or failed
	failed = not check(not service.save_citation("New note", "A Signal", quote.fingerprint, "inferred", 2).ok, "assessment bound to approval") or failed
	failed = not check(service.save_citation("New note", "A Signal", quote.fingerprint, "confirmed_in_source", 2).ok, "store reviewed quote") or failed
	var inference := service.preview("New note", "An interpretation", "inferred", 2)
	failed = not check(service.save_citation("New note", "An interpretation", inference.fingerprint, "inferred", 2).ok, "store reviewed inference") or failed
	var unknown := service.preview("New note", "Not yet known")
	failed = not check(service.save_citation("New note", "Not yet known", unknown.fingerprint).ok, "store an unknown") or failed
	var legacy: Dictionary = p.state.abyssal.rows[2]
	legacy.erase("assessment")
	legacy.erase("line")
	p.state = JSON.parse_string(JSON.stringify(p.state))
	service = Abyssal.new(p)
	var report := service.report()
	var groups: Dictionary = report.claims
	failed = not check(groups.confirmed_in_source.size() == 1 and groups.inferred.size() == 1 and groups.unknown.size() == 1, "three separate classes including legacy rows") or failed
	var quoted: Dictionary = groups.confirmed_in_source[0]
	failed = not check(quoted.source_line == 2 and quoted.source_revision_sha256.length() == 64 and not JSON.stringify(report).contains("is here."), "traceable report without surrounding excerpt") or failed
	p.state.notes["New note"] = original + " edited"
	groups = service.report().claims
	failed = not check(groups.confirmed_in_source.is_empty() and groups.inferred.is_empty() and groups.unknown.size() == 3 and groups.unknown[0].reviewed_assessment == "confirmed_in_source", "stale rows demoted without losing review history") or failed
	if not failed: print("ABYSSAL citation checks passed")
	quit(1 if failed else 0)
