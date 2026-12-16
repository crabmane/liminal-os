extends RefCounted

# This fixture deliberately never touches a user's files. There is no shell, network or AI.
const FILES := {"README.md": "[Opening guide](docs/missing.md)", "docs/opening.md": "# Opening guide"}
const ORIGINAL := "[Opening guide](docs/missing.md)"
const DRAFT := "[Opening guide](docs/opening.md)"

static func approval() -> String:
	return JSON.stringify([FILES, ORIGINAL, DRAFT]).sha256_text()

static func check(link: String) -> bool:
	var start := link.find("](")
	if start < 0 or not link.ends_with(")"):
		return false
	return FILES.has(link.substr(start + 2, link.length() - start - 3))

static func run(fingerprint: String) -> Dictionary:
	if fingerprint != approval():
		return {}
	return {"kind": "Scoped offline fixture (not AI)", "original": ORIGINAL, "draft": DRAFT,
		"original_passed": check(ORIGINAL), "draft_passed": check(DRAFT),
		"at": Time.get_datetime_string_from_system(), "approval": fingerprint}
