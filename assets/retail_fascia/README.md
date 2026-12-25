# Original Retail shelf fascia

MIT (repository license). Original procedural mesh authored for LIMINAL OS;
no logos, proprietary retailer, referenced commercial assets, textures or
third-party geometry. Blender 4.3.2, meters. Three beveled face channels,
restrained blank end caps and a broad header. The decorative mesh is not
storage, inventory, a functional shelf controller or operational UI.

Rebuild and validate from the repository root:

```sh
blender -b -t 2 --python assets/retail_fascia/build_fascia.py -- --output /tmp/retail-fascia-rebuild
python3 assets/retail_fascia/validate_asset.py assets/retail_fascia/generated --compare /tmp/retail-fascia-rebuild
blender -b -t 2 --python assets/retail_fascia/validate_blender.py -- assets/retail_fascia/generated
blender -b -t 2 --python assets/retail_fascia/render_preview.py -- assets/retail_fascia/generated/RETAIL_FASCIA.glb /tmp/retail-fascia-preview.jpg
```

The preview-only backing bay is not part of the GLB. The runtime primary
seed-colored box and collision remain; the 2D portable schematic is unchanged.
