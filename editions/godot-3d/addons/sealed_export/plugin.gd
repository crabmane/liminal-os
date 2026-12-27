@tool
extends EditorPlugin
## Runs in the editor when the project is exported, never in the app.

const Seal = preload("res://addons/sealed_export/seal.gd")
var _seal: EditorExportPlugin

func _enter_tree() -> void:
	_seal = Seal.new()
	add_export_plugin(_seal)

func _exit_tree() -> void:
	remove_export_plugin(_seal)
