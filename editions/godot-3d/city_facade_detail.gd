extends RefCounted
## Original modular low-poly facade inlays. Render-only and pinned to the
## existing building bands; no new structure, route, service or collision.
## Two batched meshes, no added lights, shadows, textures or animation.

const GLASS_TINTS := [Color("#35484b"),Color("#49605d"),Color("#56564c"),Color("#39494e")]

static func decorate(parent: Node3D) -> Node3D:
	var existing := parent.get_node_or_null("FacadeDetail") as Node3D
	if existing != null: return existing
	var detail := Node3D.new()
	detail.name = "FacadeDetail"
	detail.set_meta("decorative_only",true)
	parent.add_child(detail)
	var panes: Array[Transform3D] = []
	var pane_colors: Array[Color] = []
	var sills: Array[Transform3D] = []
	for side: int in [-1,1]:
		for building in range(3):
			var z := 55.0 + building * 12.5
			for row in range(3):
				var y := 1.55 + row * 2.0
				# The existing band begins at |x|=10.005. Its original
				# mullions already project to |x|=9.94; these inlays stay
				# behind that face and within the band's 8.6 m span.
				for column in range(4):
					var offset: float = [-3.72,-1.55,1.55,3.72][column]
					var width := 0.87 if column in [0,3] else 2.76
					panes.append(Transform3D(Basis.from_scale(Vector3(0.035,0.43,width)),
						Vector3(side*9.99,y,z+offset)))
					pane_colors.append(GLASS_TINTS[(building+row*2+column+(1 if side>0 else 0))%GLASS_TINTS.size()])
				sills.append(Transform3D(Basis.from_scale(Vector3(0.044,0.055,8.5)),
					Vector3(side*9.98,y-0.33,z)))
	_batch(detail,"InsetGlazing",panes,pane_colors,Color.WHITE,0.42)
	_batch(detail,"SillTrim",sills,[],Color("#a99b80"),0.78)
	return detail

static func _batch(parent: Node3D, label: String, transforms: Array[Transform3D], colors: Array[Color], tint: Color, roughness: float) -> void:
	var cube := BoxMesh.new()
	cube.size = Vector3.ONE
	var batch := SurfaceTool.new()
	# Bake the bounded low-poly modules into one CPU-verifiable surface.
	# No per-window draw node or external mesh loading.
	var arrays := cube.surface_get_arrays(0)
	var vertices: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
	var normals: PackedVector3Array = arrays[Mesh.ARRAY_NORMAL]
	var indices: PackedInt32Array = arrays[Mesh.ARRAY_INDEX]
	batch.begin(Mesh.PRIMITIVE_TRIANGLES)
	for index in transforms.size():
		for corner: int in indices:
			# Box axes retain their normal directions under the positive,
			# axis-aligned scaling of these fixed inlays.
			batch.set_normal(normals[corner])
			if not colors.is_empty(): batch.set_color(colors[index])
			batch.add_vertex(transforms[index] * vertices[corner])
	var material := StandardMaterial3D.new()
	material.albedo_color = tint
	material.vertex_color_use_as_albedo = not colors.is_empty()
	material.roughness = roughness
	var instance := MeshInstance3D.new()
	instance.name = label
	instance.mesh = batch.commit()
	instance.material_override = material
	instance.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	instance.set_meta("decorative_only",true)
	parent.add_child(instance)
