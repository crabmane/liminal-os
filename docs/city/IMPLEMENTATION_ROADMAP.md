# Infinite City implementation roadmap

M0 audit maps the city to the existing Godot 3D scene and authority
boundaries, not a replacement runtime. M1 supplies the first Central
District vertical slice: real collision/physical and menu access,
registered district/building identifiers, original geometry and explicit
cosmetic seed persistence. Full acceptance remains evidence-based.
See [status manifest](CITY_STATUS.json) and [M12 release handoff](RELEASE_READINESS.md).

| Gate | Source progress and next required evidence |
|---|---|
| M0 audit | Source architecture identified; exact current-head review required |
| M1 foundation | First playable Central plaza, isolated spatial save, fixed registry (v10 with Memory, Technology, Agent, Research, Enterprise, Retail, Curtain, Transit and Broadcast annexes, old saved layouts unchanged), existing tool access. Native graphics and shared operational integration open |
| M2 navigation | Existing first-person movement, solid boundaries, keyboard-accessible coordinate/facing schematic, and bounded fast travel to thirteen fixed kiosk approaches, preserving four original Central indices. Source collision refusal and viewport/focus tested. Actual keyboard-accessible bounded overhead Camera3D and Escape restore verified. Searchable bounded literal district/building/service/coordinate filter for all fifteen existing fixed approaches, explicit selection and collision-gated Travel; original route indices, compact focus, persistence and invalid registry refusal tested. Session-only first-person FOV controls (60°–90° in exact 5° steps, reset to 75°) use the existing camera and conventional keyboard HUD, preserve overhead framing and pose, refuse hidden/modal/foreign and off-grid changes; actual compact source checks pass. Other viewing modes, persistent accessibility preference, controller, native accessibility/device validation open |
| M3 modular architecture | Original primitive city block and verified reusable Blender/GLB source kit; exact original GLBs loaded as four decorative instances in Central; clean resource packs repeat and mounted navigation passes. Six Central facades now have original muted glazing and brass-like sills (90 modules, two batches, 1080 triangles), hidden by existing Minimal decor. Independent real mesh, route, seed, collision, viewport controls and byte-identical resource packs verified. Imported colliders, interiors, graphical/device validation open |
| M4 functional buildings | Four Central kiosks route to existing local tools; Crew gallery now has a read-only civilization census using the real Electron counts export and explicit file confirmation. Walkable Memory annex uses the same local 3D traveler notebook; Technology annex reuses explicit manual CORE observer; Agent annex reuses existing imported crew roster/manual exact-ID observer; added local pasted-evidence review room with SHA-256/literal search, no AI or fetch; Enterprise adds historical operations-count review only. Full enterprise department spaces, hardware telemetry/control, real AI-memory retrieval, shared documents and live telemetry/projects remain open |
| M5 living employees | Manual identity-scoped actual Electron observer counts displayed in physical Crew kiosk with neutral/expiry states and accessible report. Actual positions, schedules, employment event integration and native graphics open |
| M6 management | Explicit cosmetic seed and four fixed GLB decoration variants; canonical v1→v2 migration on explicit save. Construction, ownership, zoning, free-form layout editing open |
| M7 procedural expansion | One adjacent bounded explorable courtyard with stable versioned block identifiers, seed-derived geometry, solid corridor and walls, and keyboard-accessible safe travel/return. Separate Retail expedition uses twelve bounded deterministic procedural chunks, three resident and two solid frontier caps, actual bidirectional walking and checked return. Large-world streaming, layout merging and other district functions open |
| M8 transportation | Continuous pedestrian path, checked menu travel and two signed physical fixed-transfer stops linking Central and courtyard. Real train movement, stairs/elevators and world connections open |
| M9 atmosphere | Opt-in outdoor-only local wall-clock camera lighting and fixed palette interpolation; original indoor lighting preserved. Opt-in bounded fictional Retail supply activity with active-time day/night, stationary non-colliding silhouettes and calm visuals; no productivity gate. Native graphics, weather, season, broader narrative and sound work open |
| M10 cross-platform | Godot 2D has a keyboard-accessible read-only city reference from the World Directory and existing local tools; canonical registry byte-identical across source/2D/3D. Native city, shared writable persistence and full parity open |
| M11 optimization and security | Bounded local seed/decoration, explicit save, matching 2D/3D registry SHA-256 pins and reproduced tamper refusal. Eight headless lifecycle cycles stable; optional explicit session-only 3D MSAA Off/2×/4× plus Reset updates actual viewport, preserves existing renderer/default and FOV, validates keyboard/compact bounds and ownership restoration. Native visual efficacy/performance profiling and final package/plugin review open |
| M12 release | Independent exact staged db301f1 source route/persistence, directory/refusal, overview/atmosphere, registry and package fixture tests pass. Device acceptance, backup/rollback and release handoff documented; final synced exact-head native/packaged checks, signing/trust, screenshots and publication remain open |

A milestone source slice is not final release acceptance. Keep stable
publication blocked until the actual edition release gates are satisfied.

Strict manifest: 11 partial criteria, zero fully accepted; neither native
parity nor the complete city vision follows from completing a source slice.
