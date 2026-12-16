extends RefCounted

static func draw(agent: String) -> ImageTexture:
	var palettes := {"June":["#bba2e7","#453052"],"Kit":["#7edeef","#2f435f"],"Moss":["#8fd49f","#294b3f"]}
	var colors: Array = palettes[agent]
	var image := Image.create_empty(24,24,false,Image.FORMAT_RGBA8)
	image.fill(Color("#171a31"))
	var light := Color(colors[0])
	var shade := Color(colors[1])
	image.fill_rect(Rect2i(3,17,18,5),shade)
	image.fill_rect(Rect2i(6,15,12,3),light.darkened(.28))
	image.fill_rect(Rect2i(5,4,14,12),shade)
	image.fill_rect(Rect2i(6,5,12,10),light)
	image.fill_rect(Rect2i(8,8,8,8),Color("#f2c7a1"))
	image.fill_rect(Rect2i(8,10,2,2),Color("#202036"))
	image.fill_rect(Rect2i(14,10,2,2),Color("#202036"))
	image.fill_rect(Rect2i(11,14,3,1),shade)
	match agent:
		"June":
			image.fill_rect(Rect2i(5,5,3,10),light)
			image.fill_rect(Rect2i(16,7,2,9),light)
		"Kit":
			image.fill_rect(Rect2i(5,5,14,3),Color("#f9ca7d"))
			image.fill_rect(Rect2i(7,9,10,2),shade)
		"Moss":
			image.fill_rect(Rect2i(6,4,12,4),shade)
			image.fill_rect(Rect2i(10,3,4,3),light)
	return ImageTexture.create_from_image(image)
