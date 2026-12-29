# The Infinite City: building registration

Every building in the city has one record with thirteen fields. The window, the directory, tests
and plugins all read this shape. A record is worked out when it is asked for, from three places:
the generated city (the seed), the owner's saved edits, and the app's recorded state. It is never
stored, so it cannot drift from any of them.

```js
import { registration, BUILDING_FIELDS } from 'src/core/city/index.mjs';
registration(building, { pulse, hasPanel, employees });   // in the window: cityView.record(building)
```

| # | Field | What it holds |
| --- | --- | --- |
| 1 | `id` | The stable identifier. A named building is `<district>.<slug>`, a generated one `g_<cx>_<cz>_<lot>`, a placed one `u_<uuid>`. It never changes. |
| 2 | `type` | The building type: one of the built-in types in `src/core/city/types.mjs`, or `plugin.<plugin id>.<id>`. |
| 3 | `districtId` | One of the twelve districts, or `outer_<dx>_<dz>` past them. |
| 4 | `coordinates` | `x`, `z`, `w`, `d` in whole metres, `h` and `floors`, the side the door is on (`rot`), the `door` point and the `chunk` it stands in. |
| 5 | `app` | The application or service behind the door: `{ panel, label }` or `{ action, arg, label }`, or `null`. |
| 6 | `points` | The authorized interaction points: the street door, and inside, the way out and the terminal. Each says what it does: `open`, `leave` or `explain`. Nothing else in or on a building does anything. |
| 7 | `interior` | The generated room: kind, name, size, number of parts and seats. `null` for a street kiosk. |
| 8 | `status` | `state` is `open`, `not_built` (the screen is not in this version), `unassigned`, `scenery` or `plugin_off`, with the `reason` in words. `activity` and `line` say what is recorded right now, or `null`. `fiction` marks the optional story buildings. |
| 9 | `employees` | Ids of the agents whose workplace this is, from the recorded roster (`staffing` in `src/core/city/people.mjs`). |
| 10 | `telemetry` | `{ source, share, readings }` from the app's recorded state or from measurements of this computer, or `null`. `share` is the part of the windows that are lit. A reading the source does not have is left out, never shown as zero. |
| 11 | `permissions` | What the owner may do here through the city: `open`, `enter`, `rename`, `assign`, `restyle`, `move`, `remove`. A named building cannot be removed or moved: it is the door to an app. |
| 12 | `customization` | The name, style, tint, floors and assigned app as they are now, and whether the owner changed them. |
| 13 | `persistence` | The contract format, the building's `origin` (`landmark`, `generated`, `user`), what is saved of it (`generated`, `changed`, `placed`) and the plugin its type came from. |

## Where live values come from

`pulseOf(harnessState, serverRoom)` in `src/core/city/live.mjs` counts what the app has recorded:
agents by state, open tasks, approvals waiting, projects, memories, plugins, lab checks, worker
machines, and the processor and memory figures the Server Room already measures. `liveOf(building,
pulse)` turns that into one reading for the building's type:

| Source | Building types | Shows |
| --- | --- | --- |
| `tasks` | Administration Tower, dashboard, workflow and planning buildings | open tasks, approvals waiting, agents working |
| `agents` | Headquarters, HR, Staff Tower, Employee Offices, apartments, academy | agents on staff, working, waiting for you, held |
| `approvals` | Executive Suite, Cybersecurity, Notification Center | approvals waiting |
| `memory` | Library, Memory Bank, archives, vault | memories kept |
| `projects` | Project Office, Research Lab | projects, open tasks |
| `lab` | Model Testing, Dev Studio, Diagnostics | checks running and recorded, repositories |
| `plugins` | Plugin Marketplace, storefront, Ecosystem Wing | plugins installed, switched on, running |
| `relay` | Relay Tower, Network Operations | worker machines enrolled and online |
| `machine` | Data Center | processor load, memory in use, this app's memory, measured on this computer |
| `graphics` | GPU Room | graphics cards, their memory, and memory in use where the driver reports it |
| `inference` | Inference Facility | model calls, tokens and model time recorded for this world's tasks, and models answering now. Scripted steps are not counted |

A building whose type has no source has no reading. Its card says "Its lit windows are scenery:
nothing is measured here", and its windows keep the fixed scenery pattern. Nothing is simulated:
with no agents on staff the Headquarters is dark and says "No agent is on staff"; on a system that
reports no load average the Data Center says so and uses memory instead. The window reads the
state when the city opens, when the app refreshes, and every fifteen seconds; the city is redrawn
only when a count changed.

The window makes three read-only calls for this, `harnessState`, `serverRoom` and `modelFit`, all
already on the allowlist and used by other panels. `modelFit('cards')` reads the graphics cards,
which can start the driver's own `nvidia-smi`, so an open city asks at most once a minute and a
closed one never does. The city adds no new operation and writes nothing.

## Finding things

`cityIndex(buildings, harnessState)` lists everything fast travel (T) can find: districts,
buildings, every app a building opens, and from recorded state agents, projects and departments.
Documents are looked up in the Memory Archive's own index (`harnessMemories`) once three letters
are typed. Every entry leads to a building: an agent to the Employee Offices, a project to the
Administration Tower, a document to the Infinite Library. Names from recorded state are shown as
text, with control characters removed.

## Building types from plugins

A plugin can add building types under the capability `city-buildings` (see
[PLUGIN_SDK.md](../PLUGIN_SDK.md)):

```json
"capabilities": ["city-buildings"],
"permissions": [],
"contributes": { "cityBuildings": [
  { "id": "depot", "name": "Acme Depot", "style": "warehouse", "floors": 2,
    "about": "Spare parts.", "opens": { "panel": "market" } } ] }
```

- It is data, checked by `validPluginType` in the city contract: a name, a style from the city's
  list, 1 to 60 floors, one line about it, and at most one of the app's own panels to open. It
  cannot name an action, a file, a command or a screen of its own, and it needs no permission.
- The type is known as `plugin.<plugin id>.<id>` while the plugin is switched on. The main process
  tells the contract the current list before each city call, and the saved-city answer carries it
  to the window.
- Placing a building of that type is refused while the plugin is off. A building already placed
  stays in the saved city, which remains valid; it is drawn as an empty unit and says "The plugin
  this building came from is not switched on."

## What is not here yet

Buildings are placed, moved and changed from City Hall (see "Arranging the city" in
[the design](CITY_DESIGN.md)); a plugin's building type is offered there while its plugin is on. Per-building token and cost figures wait for the Treasury's recorded
limits to reach main.
