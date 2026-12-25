extends RefCounted

const ScopedText = preload("res://src/scoped_text.gd")
const Contract = preload("res://src/civilization_contract.gd")

static func read_selected(path: String) -> Dictionary:
	if path.get_extension().to_lower() != "json":
		return {"error":"Choose a civilization report (.json)."}
	var result := ScopedText.read_selected(path)
	if result.has("error"): return result
	return Contract.decode(result.text)
