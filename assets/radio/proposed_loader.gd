extends RefCounted
## Candidate fixed resource loader for future explicit physical radio mount.
## This file is not in the live Godot project or package.
const Assets=preload("res://city_assets.gd")
const ID="LOUNGE_RADIO"
const PATH="res://radio_assets/LOUNGE_RADIO.glb.raw"
const EXPECTED={"bytes":41792,"sha":"27864e624ba0007fb900a500c17029bda104a73b69e994cad9ec8ea17e0cd0af"}

static func load_radio() -> PackedScene:
	var bytes:=Assets._read_pinned(PATH,EXPECTED)
	if bytes.is_empty(): return null
	if Assets.scenes.has(ID): return Assets.scenes[ID]
	return Assets._decode_pinned(ID,bytes)
