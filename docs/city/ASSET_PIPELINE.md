# Original city asset pipeline

M1 uses Godot primitives only, with meter-scale boxes, simple collision
shapes, shared material palette names and a small fixed block inventory.
No downloaded models, textures, external asset licenses or audio are
required. Visual strips and facade details have no collision bodies;
solid perimeter, towers, plinths, lamp posts and kiosks do.

The [original Blender starter kit](../../assets/city/README.md) now
provides four real authored GLBs, editable Blender source, collision metadata
and validation tools. All four GLBs reproduced byte-for-byte and reimported
successfully; the documentation render is an actual asset render, not game
footage. Live GLB loading, collision-engine integration, light baking and
streaming remain later work.
Keep the prototype primitive geometry independent until native package
tests support nested model files in all platforms. Reuse an original
repository-owned library rather than pulling copyrighted assets.
Imported assets must be treated as untrusted data, validated for limits
and scripts/URI references before they can enter a future renderer.
