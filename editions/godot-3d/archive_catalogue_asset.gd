extends RefCounted
## Passive, separately pinned Memory notebook cabinet. No caller-supplied asset paths.
const Assets = preload("res://city_assets.gd")
const ID = "MEMORY_CATALOGUE"
const PATH = "res://archive_catalogue_assets/MEMORY_CATALOGUE.glb.raw"
const EXPECTED = {"bytes":32624,"sha":"eb344594a98e89ea879d053fe9da209b2e4c2d7e40ab51ec8396592deaf9bbce"}

static func load_catalogue() -> PackedScene:
	var bytes := Assets._read_pinned(PATH,EXPECTED)
	# A changed/missing file fails closed, even after an earlier valid decode.
	if bytes.is_empty(): return null
	if Assets.scenes.has(ID): return Assets.scenes[ID]
	return Assets._decode_pinned(ID,bytes)
