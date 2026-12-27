extends RefCounted
## Original procedural architectural finishes. No external textures, importer,
## file access or renderer-specific shader. These are bounded static PBR maps
## for the existing meter-scale meshes, not a geometry or collision replacement.

const SIZE := 256
const KINDS := ["terrazzo","plaster","metal","water","asphalt","paving","fabric"]

# StandardMaterial3D maps exist in these actual Godot renderers. This is
# compatibility only, not a prediction of GPU speed or proof of pixels.
static func available() -> bool:
	return not OS.low_processor_usage_mode and RenderingServer.get_current_rendering_method() in ["gl_compatibility","mobile","forward_plus"]

static func _hash(x: int,y: int,salt: int) -> float:
	var n := ((x*73856093) ^ (y*19349663) ^ (salt*83492791)) & 0x7fffffff
	n = ((n ^ (n >> 13))*1274126177) & 0x7fffffff
	return float(n)/2147483647.0

## Periodic value noise; the coarse and fine layers both tile exactly.
static func _soft(x: int,y: int,step: int,salt: int) -> float:
	var count: int = SIZE/step
	var ix: int = x/step
	var iy: int = y/step
	var fx := float(x%step)/float(step)
	var fy := float(y%step)/float(step)
	fx=fx*fx*(3.0-2.0*fx)
	fy=fy*fy*(3.0-2.0*fy)
	return lerpf(lerpf(_hash(ix,iy,salt),_hash((ix+1)%count,iy,salt),fx),
		lerpf(_hash(ix,(iy+1)%count,salt),_hash((ix+1)%count,(iy+1)%count,salt),fx),fy)

static func _byte(value: float) -> int:
	return roundi(clampf(value,0.0,1.0)*255.0)

## CPU-verifiable, deterministic maps. Each family has exactly three
## 256-square RGB8 images plus mipmaps; a profile never samples a user file.
static func maps(kind: String) -> Dictionary:
	if not KINDS.has(kind): return {}
	var color := PackedByteArray()
	var rough := PackedByteArray()
	var normal := PackedByteArray()
	var height := PackedFloat32Array()
	var pixels := SIZE*SIZE
	color.resize(pixels*3)
	rough.resize(pixels*3)
	normal.resize(pixels*3)
	height.resize(pixels)
	for y in SIZE:
		for x in SIZE:
			var i := y*SIZE+x
			var fine := _hash(x,y,19)
			var coarse := _soft(x,y,32,31)
			var medium := _soft(x,y,8,43)
			var tint := Vector3.ONE
			var r := .7
			var h := 0.0
			match kind:
				"terrazzo":
					# Polished aggregate with restrained warm and pale chips,
					# and a thin recessed grout joint at each full tile.
					var edge := mini(mini(x,SIZE-1-x),mini(y,SIZE-1-y))
					var chip := _hash(x/3,y/3,53)
					var stone := .82+coarse*.13+fine*.035
					tint=Vector3(stone,stone*.99,stone*.96)
					if chip<.12 and fine>.19:
						tint=Vector3(.48+medium*.16,.51+medium*.15,.49+medium*.13)
					elif chip>.85 and fine>.12:
						tint=Vector3(.98,.94+medium*.045,.86+medium*.08)
					r=.32+medium*.14
					h=.12+medium*.05+fine*.015
					if edge<2:
						tint=Vector3(.45,.43,.39)
						r=.86
						h=.025
					elif edge<4:
						h*=.65
						tint*=.85
				"plaster":
					var stone := .80+coarse*.15+medium*.045+fine*.025
					tint=Vector3(stone,stone*.995,stone*.98)
					r=.78+medium*.17
					h=.09+medium*.06+fine*.025
				"metal":
					# Parallel brushed marks rather than mirror/chrome neon.
					var grain := .82+_hash(0,y,67)*.09+fine*.035
					tint=Vector3(grain*.97,grain,grain)
					r=.34+_hash(0,y,71)*.25
					h=.1+_hash(0,y,73)*.012+fine*.004
				"asphalt":
					# Coarse mineral aggregate bound by dark bitumen.
					var aggregate:=_hash(x/2,y/2,83)
					var stone:=.67+coarse*.12+medium*.08+fine*.055
					if aggregate>.80: stone+=.14
					elif aggregate<.10: stone-=.13
					tint=Vector3(stone*.98,stone,stone*1.02)
					r=.86+medium*.11
					h=.08+fine*.04+aggregate*.055
				"paving":
					# Periodic concrete slabs, not indoor terrazzo.
					var edge:=mini(mini(x%128,127-x%128),mini(y%128,127-y%128))
					var slab:=.80+_hash(x/128,y/128,89)*.10+medium*.04+fine*.03
					tint=Vector3(slab,slab*.99,slab*.96)
					r=.75+medium*.17
					h=.10+medium*.04+fine*.022
					if edge<2:
						tint*=.48
						r=.94
						h=.02
					elif edge<4:
						tint*=.82
						h*=.63
				"fabric":
					# Original periodic fine cross-weave, no source image.
					var warp:=.5+.5*cos(TAU*float(x%4)/4.0)
					var weft:=.5+.5*cos(TAU*float(y%4)/4.0)
					var thread:=warp if ((x/4+y/4)%2==0) else weft
					var fibre:=.86+thread*.07+medium*.03+fine*.025
					tint=Vector3(fibre,fibre,fibre)
					r=.84+medium*.10
					h=.05+thread*.025+fine*.012
				"water":
					# Quiet, still-water ripple normals; no animated surface,
					# fake reflection, transparent sorting or current claim.
					var ripple := sin(TAU*float(x*3+y*4)/SIZE)*.045+sin(TAU*float(x*7-y*2)/SIZE)*.025
					tint=Vector3(.92+coarse*.05,.96+coarse*.035,.98)
					r=.13+medium*.05
					h=.12+ripple
			var offset := i*3
			color[offset]=_byte(tint.x)
			color[offset+1]=_byte(tint.y)
			color[offset+2]=_byte(tint.z)
			var rv := _byte(r)
			for channel in 3: rough[offset+channel]=rv
			height[i]=h
	for y in SIZE:
		for x in SIZE:
			var i := y*SIZE+x
			var dx := (height[y*SIZE+posmod(x-1,SIZE)]-height[y*SIZE+(x+1)%SIZE])*1.8
			var dy := (height[posmod(y-1,SIZE)*SIZE+x]-height[((y+1)%SIZE)*SIZE+x])*1.8
			var n := Vector3(dx,dy,1).normalized()
			normal[i*3]=_byte(n.x*.5+.5)
			normal[i*3+1]=_byte(n.y*.5+.5)
			normal[i*3+2]=_byte(n.z*.5+.5)
	var albedo := Image.create_from_data(SIZE,SIZE,false,Image.FORMAT_RGB8,color)
	var roughness := Image.create_from_data(SIZE,SIZE,false,Image.FORMAT_RGB8,rough)
	var normals := Image.create_from_data(SIZE,SIZE,false,Image.FORMAT_RGB8,normal)
	albedo.generate_mipmaps()
	roughness.generate_mipmaps()
	normals.generate_mipmaps(true)
	return {"albedo":albedo,"roughness":roughness,"normal":normals}

static func textures(kind: String) -> Dictionary:
	var images := maps(kind)
	if images.is_empty(): return {}
	var result: Dictionary = {}
	for field in ["albedo","roughness","normal"]:
		var texture := ImageTexture.create_from_image(images[field])
		if texture==null or texture.get_width()!=SIZE or texture.get_height()!=SIZE: return {}
		result[field]=texture
	return result

static func finish(original: StandardMaterial3D,kind: String,textured: Dictionary) -> StandardMaterial3D:
	if not KINDS.has(kind) or original==null or textured.size()!=3: return null
	var surface := original.duplicate() as StandardMaterial3D
	if surface==null: return null
	surface.shading_mode=BaseMaterial3D.SHADING_MODE_PER_PIXEL
	surface.albedo_color=original.albedo_color if kind=="fabric" else original.albedo_color.lightened(.075)
	surface.albedo_texture=textured.albedo
	surface.roughness=1.0
	surface.roughness_texture=textured.roughness
	surface.roughness_texture_channel=BaseMaterial3D.TEXTURE_CHANNEL_RED
	surface.normal_enabled=true
	surface.normal_texture=textured.normal
	surface.normal_scale=.35 if kind=="fabric" else .8
	surface.metallic=.58 if kind=="metal" else 0.0
	surface.metallic_specular=.65 if kind=="water" else .48
	surface.uv1_triplanar=true
	surface.uv1_world_triplanar=true
	# A single tile across roughly a metre, not stretched to each wall.
	var scale := 6.0 if kind=="fabric" else (.85 if kind=="terrazzo" else 1.1)
	surface.uv1_scale=Vector3.ONE*scale
	surface.texture_filter=BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	return surface
