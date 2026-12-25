extends RefCounted
## One data-only manifest and layout, previewed and committed as a unit.
const Registry := preload("res://src/world_packages.gd")
const Layout := preload("res://src/community_layout.gd")
const LIMIT := 6144
## A furnished room to start from, also printed in docs/multiverse/WORLD_SDK.md.
const EXAMPLE := """{
  "schema": 1,
  "manifest": {
    "schema": 1,
    "id": "community-rain-glass",
    "title": "Rain Glass Pavilion",
    "version": 1,
    "description": "A quiet glass walkway beyond a closed food court.",
    "accent": "#79AAB1",
    "dependencies": {}
  },
  "layout": {
    "schema": 3,
    "id": "community-rain-glass",
    "version": 1,
    "rows": [
      "############",
      "#PK1KL..WWW#",
      "#S....R.WWW#",
      "#..TB.R..aP#",
      "#..B..R....#",
      "#P....R.CC.#",
      "##.######..#",
      "#L..B......E",
      "############"
    ],
    "doors": {"1": "community-night-kiosk"},
    "notices": {"a": "Rain is collected here. Please do not ask from where."}
  }
}"""
## The room behind its door.
const NEXT_DOOR := """{
  "schema": 1,
  "manifest": {
    "schema": 1,
    "id": "community-night-kiosk",
    "title": "Night Kiosk",
    "version": 1,
    "description": "A small shop that keeps its lamp on.",
    "accent": "#B58AC9",
    "dependencies": {}
  },
  "layout": {
    "schema": 3,
    "id": "community-night-kiosk",
    "version": 1,
    "rows": [
      "#########",
      "#1.K.L.P#",
      "#..R....#",
      "#B.R.TB.#",
      "#..R..a.#",
      "#S......E",
      "#########"
    ],
    "doors": {"1": "community-rain-glass"},
    "notices": {"a": "Back in five minutes. This sign is older than the shop."}
  }
}"""

var _profile: RefCounted
var _registry: RefCounted

func _init(profile: RefCounted) -> void:
	_profile = profile
	_registry = Registry.new(profile)

func preview(raw: String) -> Dictionary:
	if raw.length() > LIMIT or raw.to_utf8_buffer().size() > LIMIT:
		return {"error":"Bundle is over 6 KiB."}
	var json := JSON.new()
	if json.parse(raw) != OK:
		return {"error":"Bundle must be a valid JSON object."}
	var input: Variant = json.data
	if not input is Dictionary or input.size() != 3 or (not input.get("schema") is int and not input.get("schema") is float) or input.schema != 1 or (
			not input.get("manifest") is Dictionary or not input.get("layout") is Dictionary):
		return {"error":"Bundle must contain schema 1, manifest, and layout only."}
	var manifest_preview: Dictionary = _registry.preview(JSON.stringify(input.manifest))
	if not manifest_preview.get("ok",false): return {"error":manifest_preview.error}
	var manifest: Dictionary = manifest_preview.manifest
	var layout_raw := JSON.stringify(input.layout)
	var room := Layout.parse_layout(layout_raw,manifest)
	if room.is_empty():
		return {"error":"The layout must match the manifest ID and version and have a reachable exit." + Layout.hint(input.layout)}
	var current: Variant = _profile.state.world_layouts.get(manifest.id)
	return {"manifest":manifest,"rows":room.rows,"doors":room.doors,"notices":room.notices,"layout":layout_raw,"action":manifest_preview.action,
		"replaces_layout":manifest_preview.replaces_layout,
		"proof":JSON.stringify(["world-bundle-v1",raw,manifest_preview.fingerprint,current]).sha256_text()}

## Export a single selected, currently valid room. Other packages and
## profile data are deliberately not serialized.
func export_room(id: String) -> String:
	var manifest: Dictionary = _registry.installed_manifest(id)
	var raw: Variant = _profile.state.world_layouts.get(id)
	if not raw is String: return ""
	var room := Layout.parse_layout(raw,manifest)
	if room.is_empty(): return ""
	var layout := {"id":manifest.id,"version":manifest.version,"rows":room.rows}
	if room.schema > 1: layout["schema"] = room.schema
	if room.schema == 3: layout.merge({"doors":room.doors,"notices":room.notices})
	var packet := JSON.stringify({"schema":1,"manifest":manifest,"layout":layout})
	return packet if packet.to_utf8_buffer().size() <= LIMIT else ""

func reviewed_export(id: String, previewed: String) -> String:
	var current := export_room(id)
	return current if not previewed.is_empty() and current == previewed else ""

func apply(raw: String, proof: String) -> Dictionary:
	var approved := preview(raw)
	if approved.has("error"): return approved
	if approved.proof != proof:
		return {"error":"Bundle, dependencies, or existing layout changed. Preview again."}
	var rows := {}
	for item: Dictionary in _registry.installed():
		rows[item.id] = item
	var layouts: Dictionary = _profile.state.world_layouts.duplicate(true)
	rows[approved.manifest.id] = approved.manifest
	layouts[approved.manifest.id] = approved.layout
	if _profile.set_values({"world_packages":rows,"world_layouts":layouts}) != OK:
		return {"error":"Could not save the bundle; the prior catalog and layout were kept."}
	return {"ok":true}
