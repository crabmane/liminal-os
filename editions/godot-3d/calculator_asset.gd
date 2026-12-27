extends RefCounted
## Passive, separately pinned Atrium directory prop. No caller-supplied asset paths.
const Assets = preload("res://city_assets.gd")
const ID = "ATRIUM_CALCULATOR"
const PATH = "res://calculator_assets/ATRIUM_CALCULATOR.glb.raw"
const EXPECTED = {"bytes":35356,"sha":"e1aa384cd77d6a89e0dbd762c58f9c80bff04c49f547b4db697981a14527b870"}

static func load_console() -> PackedScene:
	var bytes := Assets._read_pinned(PATH,EXPECTED)
	# A changed/missing file fails closed, even after an earlier valid decode.
	if bytes.is_empty(): return null
	if Assets.scenes.has(ID): return Assets.scenes[ID]
	return Assets._decode_pinned(ID,bytes)
