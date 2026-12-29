"""Rebuild the Infinite City kit in Blender from the shared tables.

Every part becomes one object named after the part (lower_snake_case, never renamed), with one
material per colour (city_<name>) and, where the part stops a walker, a child named
<part>-colonly holding its collision boxes. Each part is exported with Blender's own glTF
exporter, then stood on a shelf grid and the whole library is saved as one .blend.

    blender --background --python tools/blender/build_kit.py -- --out <folder> [--report <file>]
    python tools/blender/build_kit.py --out <folder> [--report <file>]
"""
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import citykit  # noqa: E402


def material(name, hex_color, glow):
    key = "city_" + name.lstrip("$") + ("_glow" if glow else "")
    found = bpy.data.materials.get(key)
    if found:
        return found
    made = bpy.data.materials.new(key)
    color = citykit.linear(hex_color) + [1.0]
    made.diffuse_color = color
    made.use_nodes = True
    shader = made.node_tree.nodes.get("Principled BSDF")
    if shader:
        shader.inputs["Base Color"].default_value = color
        shader.inputs["Roughness"].default_value = 1.0
        shader.inputs["Metallic"].default_value = 0.0
        if glow and "Emission Color" in shader.inputs:
            shader.inputs["Emission Color"].default_value = color
            shader.inputs["Emission Strength"].default_value = 1.0
    return made


def mesh_object(name, solids, data, colours):
    """One object from a list of solids [mesh, x, y, z, sx, sy, sz, colour, kind]."""
    verts, faces, slots, mats = [], [], [], []
    for solid in solids:
        unit, (x, y, z, sx, sy, sz) = data["meshes"][solid[0]], solid[1:7]
        colour = solid[7] if len(solid) > 7 else None
        glow = len(solid) > 8 and solid[8] == "glow"
        if colour is not None:
            mat = material(colour, colours(colour), glow)
            if mat not in mats:
                mats.append(mat)
        for i in range(0, len(unit), 9):
            start = len(verts)
            for k in range(0, 9, 3):
                verts.append(citykit.to_blender(x + unit[i + k] * sx, y + unit[i + k + 1] * sy, z + unit[i + k + 2] * sz))
            faces.append((start, start + 1, start + 2))
            slots.append(mats.index(mat) if colour is not None else 0)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    for mat in mats:
        mesh.materials.append(mat)
    if mats:
        mesh.polygons.foreach_set("material_index", slots)
    mesh.update()
    made = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(made)
    return made, len(faces)


def main():
    opts = citykit.options()
    out = os.path.abspath(opts.get("out") or os.path.join(citykit.ROOT, "dist", "blender-kit"))
    os.makedirs(out, exist_ok=True)
    data = citykit.tables()
    palette, slot_defaults = data["palette"], data["slotDefaults"]
    colours = lambda name: slot_defaults[name] if name.startswith("$") else palette[name]  # noqa: E731
    bpy.ops.wm.read_factory_settings(use_empty=True)
    report = {"blender": bpy.app.version_string, "out": os.path.basename(out), "parts": []}
    shelf_x = 0.0
    for part in data["kit"]:
        root, triangles = mesh_object(part["id"], part["solids"], data, colours)
        root["liminalCityKit"] = 1
        root["category"] = part["category"]
        root["title"] = part["name"]
        root["size"] = part["size"]
        selected = [root]
        if part["collision"]:
            boxes = [["box", c[0], c[1], c[2], c[3], c[4], c[5]] for c in part["collision"]]
            collider, _ = mesh_object(part["id"] + citykit.COLLISION_SUFFIX, boxes, data, colours)
            collider.parent = root
            collider.display_type = "WIRE"
            collider.hide_render = True
            selected.append(collider)
        bpy.ops.object.select_all(action="DESELECT")
        for item in selected:
            item.select_set(True)
        bpy.context.view_layer.objects.active = root
        target = os.path.join(out, part["id"] + ".glb")
        bpy.ops.export_scene.gltf(filepath=target, export_format="GLB", use_selection=True, export_yup=True,
                                  export_extras=True, export_animations=False)
        report["parts"].append({"id": part["id"], "file": os.path.basename(target), "bytes": os.path.getsize(target), "triangles": triangles,
                                "materials": [m.name for m in root.data.materials], "collider": len(selected) > 1})
        # Stand the part on the library shelf, in kit order, with a metre between neighbours.
        root.location.x = shelf_x + part["size"][0] / 2.0
        shelf_x += part["size"][0] + 1.0
    blend = os.path.join(out, "city_kit.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend)
    report["library"] = os.path.basename(blend)
    report["objects"] = len(bpy.data.objects)
    report["materials"] = sorted(m.name for m in bpy.data.materials)
    if opts.get("report"):
        citykit.write_report(opts["report"], report)
    print("CITY KIT BUILT parts=%d objects=%d library=%s" % (len(report["parts"]), report["objects"], blend))


main()
