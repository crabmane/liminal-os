extends RefCounted
## Fixed original offline-baked texture family, not a file importer.
## Only explicit Atrium high-detail activation may decode these bytes.
const Assets=preload("res://city_assets.gd")
const SIZE:=512
const BASE:="res://surface_maps/"
const MAPS:={"albedo":{"file":"atrium_terrazzo_512_albedo.png.raw","bytes":342620,"sha":"0c4c104ed2c9237c666280724e897676f022baf13c99fda65dc01aff986f92db"},
	"roughness":{"file":"atrium_terrazzo_512_roughness.png.raw","bytes":171551,"sha":"48efb7baf9f115af7cd1ecd6bf351c6d05df3aab83fd104b9589aa1f6d4441b3"},
	"normal":{"file":"atrium_terrazzo_512_normal.png.raw","bytes":310735,"sha":"5a5d761f629c5f175c59a73428c2ac84ee9251285b398939c61cd38de861998e"}}
const MANIFEST:={"file":"manifest.json","bytes":695,"sha":"9ab9e9257f3f6fc3fe410cfa460bdf007ea9bd0d8601982e31ad4789359d6a93"}

static func _fixed_bytes() -> Dictionary:
	var root:=DirAccess.open("res://")
	if root==null or root.is_link("surface_maps") or not root.dir_exists("surface_maps"): return {}
	var dir:=DirAccess.open(BASE)
	if dir==null: return {}
	var result:Dictionary={}
	for field in ["manifest","albedo","roughness","normal"]:
		var pin:Dictionary=MANIFEST if field=="manifest" else MAPS[field]
		var name:String=pin.file
		# Fixed allowlist only. Reject nonregular and linked source copies
		# before reading; exact packed bytes are still checked after open.
		if dir.is_link(name) or dir.dir_exists(name) or not FileAccess.file_exists(BASE+name): return {}
		var raw:=Assets._read_pinned(BASE+name,pin)
		if raw.is_empty(): return {}
		result[field]=raw
	return result

static func pins_current() -> bool:
	return _fixed_bytes().size()==4

static func maps() -> Dictionary:
	var raw:=_fixed_bytes()
	if raw.size()!=4: return {}
	var result:Dictionary={}
	for field in ["albedo","roughness","normal"]:
		var image:=Image.new()
		# All three PNG bytes and the manifest are pinned before any
		# decoder; no arbitrary compressed payload, image size or format.
		if image.load_png_from_buffer(raw[field])!=OK or image.get_size()!=Vector2i(SIZE,SIZE) or image.get_format()!=Image.FORMAT_RGB8 or image.has_mipmaps(): return {}
		image.generate_mipmaps(field=="normal")
		result[field]=image
	return result

static func textures() -> Dictionary:
	var images:=maps()
	if images.size()!=3: return {}
	var result:Dictionary={}
	for field in ["albedo","roughness","normal"]:
		var texture:=ImageTexture.create_from_image(images[field])
		if texture==null or texture.get_width()!=SIZE or texture.get_height()!=SIZE: return {}
		result[field]=texture
	return result
