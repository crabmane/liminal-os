# The Infinite City: design

The city is a second way to look at the same app. It adds no agent runtime, no database and no
service. The plan and the status ledger are in [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md);
the districts are in [DISTRICTS.md](DISTRICTS.md).

## One contract, three readers

```
src/core/city/            the contract "liminal-city/1": pure data and functions; blocks in whole metres
  rng.mjs  districts.mjs  types.mjs  looks.mjs  generate.mjs  schema.mjs  controls.mjs
  meshes.mjs  kit.mjs  glb.mjs  interior.mjs      (the kit, its files and rooms: ASSET_PIPELINE.md)
        |                         |                               |
  Node (main process)       the window (renderer)          the Godot 3D edition
  src/core/city-store.js    src/ui/city/                   editions/godot-3d/city_gen.gd, city.gd
  saves the owner's edits   draws and walks the city       draws and walks the same city
        |                         |                               |
        +---- scripts/city-contract.js writes the tables and sample blocks both sides are tested against
              editions/godot-3d/city_data.json     test/fixtures/city/contract.json
```

- **The city is generated, never stored.** `chunk(seed, cx, cz)` returns one 64 m block: its roads,
  lots, buildings, doors and props. The same seed gives the same block on every machine and in both
  editions, because every step is 32-bit integer arithmetic. `npm test` and `smoke_city.gd` compare
  both generators with the same sample blocks.
- **Only the owner's edits are saved.** Renames, assigned apps, placed and removed buildings live as
  one validated document in the world's `housing.db` (tables `city_state`, `city_history`,
  `city_log`), beside the layout and construction stores. The existing world backup covers it.
  Every change is one transaction with undo (40 steps) and an audit line.
- **Stable identifiers.** A named building is `<district>.<slug>` (`central.admin-tower`) and stands
  in the same place for every seed. A generated building is `g_<cx>_<cz>_<lot>`. A building the
  owner placed is `u_<uuid>`. A district past the first twelve is `outer_<dx>_<dz>`. Operational
  records (agents, departments, projects, tasks, organizations) keep the IDs the harness gave them;
  the city never mints its own.
- **Unknown input is refused.** `schema.mjs` checks every value that crosses a boundary: an IPC
  argument from the window, a layout file the owner picks, a saved document read back. Unknown
  fields, unknown versions, control characters in names and oversized files are errors, and a
  refused change saves nothing.

## A building is a way in

Each building type names the real panel or action it opens (`types.mjs`). Entering a building calls
the same `openPanel` the colony map and the Station desktop call. Three honest cases:

| Case | What the door says |
| --- | --- |
| The panel exists in this build | "E · Enter …" and the panel opens, with "Back to the city". |
| The panel belongs to work that has not landed (for example the Enterprise District's Treasury) | "Not built yet: this version has no “treasury” screen." Nothing opens. |
| Scenery, or a vacant generated building | "Scenery. Nothing runs here." or "No app is assigned to this building." |

A test reads the app's own panel list and fails if any panel has no building, so no existing tool
is left out of the city. The reverse holds too: City Hall's panel lists every named building with
an Open button, so no tool needs walking to reach.

## What a building shows

- **Recorded state only.** `pulseOf` counts what the app recorded and what the Server Room measures;
  `liveOf` turns that into one reading for a building's type. The share of lit windows, the line
  on the card and the mark on the sign all come from that reading. A type with no source is
  scenery and says so. Details: [BUILDING_API.md](BUILDING_API.md).
- **The city reads, it does not ask for more.** Three read-only calls that other panels already
  use; no new operation, no write, no model call.
- **Scenes stand for recorded events** (`scenes.mjs`, M15). `scenesOf` counts the same recorded
  state once more, and `scenesAt` says what one building shows for it:

  | Scene | On while the record says | Shown at |
  | --- | --- | --- |
  | Meeting | two or more agents in a working state each have a task running in the same project (a task that is queued or waiting is open, and nobody is working on it) | Planning Rooms |
  | Project office | a project has an open task | Research Lab, Research Terminals |
  | Alert | a task's status is failed and it finished within the last day | Network Operations Center, Operations Center |
  | Counter | memories are kept (the count) | Archive Warehouse, Memory Bank |
  | Budget | the listed tasks recorded token use (in, out, and whether any is an estimate) | Treasury |
  | Board | an agent who works here used tokens in the listed tasks | every workplace, inside |

  A scene that is on is a steady lit sign over the building's door, a few words after its name
  on its label ("Planning Rooms · meeting: Harbour"), a full sentence on its card and in City
  Hall's **At work now** list, and, for a board, a line read out while you stand in the room.
  When the record no longer says so the sign is dark and the sentence says that instead. An
  empty record lights nothing (a test walks every building). The state lists the 50 newest
  tasks, so "the listed tasks" is said wherever a sum is shown. Nothing blinks or moves to look
  busy, and no agent is moved to a meeting: a character is where its own recorded state puts it.
- **The map answers one question at a time** (`overlayOf`). An overlay chosen in the city's bar
  or in City controls colours the buildings the question concerns, on the 2D map, the minimap
  and the roofs in 3D, greys the others on the flat map, and puts a legend in words beside the
  picture: *Projects* (one colour per project with open tasks, on the buildings where its agents
  work), *Infrastructure* (the buildings that measure this computer, the relay, plugins and
  checks, by their reading: quiet, busy, needs a look, no reading) and *Usage* (where the tokens
  of the listed tasks were used, in four steps). The building's card says the same in a
  sentence, so no answer is in colour alone.

## People

- **An agent is a persistent character.** `staffing` gives every agent on the recorded roster one
  workplace (by profession) and one seat there, handed out in hiring order so a later hire never
  moves an earlier one. `peopleOf` then puts each agent somewhere from its recorded state alone:
  at its seat, sitting, when a working state is recorded; at its seat, standing, when it is held;
  on the street by the workplace door when idle or waiting for the owner; by its home door when
  HR has it off duty. No model is called and nothing is random.
- **Idle looks idle.** Only a recorded working state sits at a desk and gets a green light. An
  idle agent stands outside with no light. A scripted agent is always named as scripted, not AI.
- **A change of state is walked.** When the city reads a new recorded state and an agent's place
  has changed, `walkBetween` (`walks.mjs`) finds a way from the old place to the new one: along
  the street to the door (a grid search round the buildings), then through the room to the seat,
  or the other way. The view moves the character along it at walking pace. The walk is scenery
  between two recorded states: the label says the recorded state from the first step, nothing is
  written, and an agent seen for the first time, one more than 140 metres away, or any agent when
  motion is reduced, is simply where it belongs.
- **An agent is an individual** (M17). Two things about its character are the owner's to choose,
  and both are saved with the city: a home (`homes`, agent to building: any building that is
  there, where the character stands when HR has it off duty) and clothing (`wear`, agent to a top
  and trousers picked by index from fixed lists of eight and six colours, and one of four hats or
  none). What is not chosen stays as the agent's HR avatar has it. A choice changes the look and
  the home and nothing else: a test compares pose, sentence, task, workplace and seat with and
  without it.
- **Its card shows its record** (`records.mjs`). The use key next to an agent (when it is nearer
  than any door or stop), or **About** in City Hall's list, opens a card: the recorded state,
  where it works and lives, what it wears, and then eleven kinds of line read from the app's own
  answers when the card opens: profession and what runs it, department, lead and whom it leads
  (`harnessState`); title, rank, how far it may go and whether HR suspended it, and what it has
  done (`harnessPersonnel`); its class (`harnessClasses`); tokens used today, this month and in
  all, and every spending limit that covers it, its own, its department's and the
  organization's, with what is used and left (`harnessTreasury`). The three extra reads happen
  only then; the city keeps no copy. A read that fails is named on the card and its lines say
  "Not read", never "none". The Treasury's building card says what is left under the
  organization's limits the same way. The card shows records and changes none: "HR file" opens
  the app's own HR screen.
- **Passers-by are scenery.** `passersBy(seed, cx, cz)` makes up to two unnamed walkers per
  block from the seed. They carry no state, are never listed with the people, can be switched off,
  and stand still under reduced motion.
- **The scenery takes notice** (M21, `folk.mjs`). `folkOf(seed, block, { density, hours })` gives
  those walkers company: a friend beside them, joggers, dog walkers, neighbours by a door, people
  on the benches, and on open ground strollers, a busker with listeners and a flock of pigeons.
  Fewer are out at night. `createCrowd()` then moves everybody near the walker, a fraction of a
  second at a time, by plain rules:

  | What happens | What they do |
  | --- | --- |
  | The walker comes near | Heads turn. The friendlier ones wave or say hello, once |
  | Somebody stands in their way | They walk round; whoever stands keeps the place |
  | The walker heads straight at them | They step aside, never into a wall or the road, and go back to their way |
  | The walker runs at them | They jump out of the way, and say so when greeted later |
  | The walker stands in their way | They stop and look; after a while they go round |
  | The walker follows them | They turn round and ask |
  | The use key, within 2.2 m, when no door, stop or agent is in reach | They stop and answer: by the hour and the weather first, then about themselves, the nearest station and where it lies, the district, and then they must be going |
  | Rain | Two in three open an umbrella; the rest hurry |
  | Two of them meet | Some stop for a word; whoever passes the busker may stay for a song |
  | A task that was open at the last reading of the record is done at this one, and that reading is less than a minute old | Whoever is within 45 metres of that agent's workplace turns to it and claps, within 14 seconds or never. Clapping means this and nothing else: the busker's listeners only sway |
  | Somebody walks into the pigeons | The flock goes up, circles and comes down when it is quiet |

  **What they are not.** Nobody here is an agent, a person or an AI. Every line they say is written
  in `LINES`; a line may name a fact the city knows (a station, a district, a workplace where an
  agent waits for the owner), and nothing else is ever put in. What the use key brings back is
  marked "(scenery)" in the notice line, and City controls says what they are beside their switch;
  the words over their heads carry no mark of their own. They have no name sign and no state light: those are an agent's.
  They ask the app for nothing, save nothing and start nothing; the clapping reads the same recorded
  state as everything else in the city, and a first reading is no news. The rules hold no chance:
  the same steps give the same street, which is how the tests hold it. With motion reduced nobody
  moves and they still answer. A change to the saved city moves nobody it does not touch. **City controls** has one switch for all of it, agents' manners and
  braking traffic included; switched off, the streets are the clockwork they were before.
- **Agents have manners, not more state.** An agent on its feet that is not at work turns to a
  walker who comes within 4.5 metres, and one that waits for the owner waves from as far as 14.
  The label and the light say the recorded state, as always, and an agent at work does neither.
- **Street life is a choice of three.** Quiet, usual or busy (City controls) is one factor on the
  passers-by and on the gaps between vehicles. At the usual setting a block has exactly the
  walkers and a street exactly the stream the seed always gave; quiet keeps the first of them and
  busy adds more after them, so nobody changes place when the choice changes.

## Inside a building

- **A room is generated, like the street.** `interior(building)` returns one room of kit parts from
  the building's id, type and size, with a way out and, for a building that opens something, one
  terminal. Nothing about a room is saved, and a room opens nothing by itself: the terminal calls
  the same `openBuilding` the door calls, so "Not built yet" and "Scenery" read the same inside.
- **Walking in is a choice.** E at a door opens the app at once; R (or **Go inside** on the card)
  walks into the room. The room takes the street's place in the renderer and the street is
  uploaded again on the way out, at the same door.
- **Limits kept on purpose for now:** one room per building, first person only, no room in the 2D
  city or in the Godot edition.

**One game** (`game.mjs`, M16). A cabinet in the Arcade of the Entertainment District, and a
button in City Hall, open Lamp Round: a lamplighter on a small grid of street corners, lamps that
light when walked onto and burn for a number of moves, and a round that is won when every lamp
is lit at once. Twelve rounds are made from the city's seed, each with a way to win that a test
walks. It is turn by turn (nothing moves by itself), played with four buttons ("Step north" and so on) or the arrow keys,
and every position is said in words in a live region. It is a game and nothing else: its module
imports nothing of the app, makes no call, keeps no score, and forgets the round when it closes
(a test counts the calls: none). It is original to this project.

## Arranging the city

City Hall has a section **Build and arrange the city**. Every tool there is an ordinary form and
one allowlisted operation; none is locked, and there is no currency.

| Tool | What it changes | Rule the main process keeps |
| --- | --- | --- |
| Theme | One of five looks (standard, corporate noir, Frutiger Aero, empty mall, long dusk): a tint on walls, lamps and air | Changes no building and no app |
| This block | A park or a plaza in place of generated buildings; its two streets closed to traffic; an outer district's name and colour | A block with a named building keeps its plan; the first twelve districts keep their names |
| Place a building | One of the building templates around the spot where you stand | Inside one block, clear of the streets and of every other building |
| Street furniture, trees and vehicles | A part of the kit three metres in front of you | Only street parts; not inside a building; a placed vehicle is scenery and does not drive |
| Your own 3D models | A `.glb` file kept with the world and stood in the street | Checked by `modelFromGlb` first, see [the asset pipeline](ASSET_PIPELINE.md) |
| Change a building | Name, style, floors, room inside, the app behind the door; move or turn a building you placed; save it as a template file | A named building can be changed but not moved or removed |
| This room (only while you stand in one) | Furniture of the kit stood a step and a half in front of you; any piece moved there, turned or taken out; the room given back as generated | Doors and agents' seats stay. A piece stays inside the walls and off other pieces, and the way in, every door, the terminal and every seat must still be reached on foot |
| Place a building from a template file | A building you saved, with its room as it was furnished | The file is checked whole; it carries no id, place or app; the furniture must fit the room here or nothing is placed |
| Where the agents work | A workplace for an agent other than its profession's | Only a building with a room; the character's pose still comes from recorded state |
| Where an agent lives | A home other than the city's staff housing | Any building that is there; it is where the character stands off duty, and nothing else |
| What an agent wears | A top, trousers and a hat | Picked from fixed lists; what is not picked stays as the HR avatar has it |
| Layouts | Save your changes as a file, load one, start from one of three examples, grow the streets from another seed, clear every change | A loaded file is validated whole before anything is replaced; Undo brings your own changes back |

The saved document grew with these, and stays one small JSON value: `buildings`, `overrides`,
`removed`, and now `posts` (agent to building), `homes` and `wear` (M17), `districts`, `blocks`,
`props`, `models`, `rooms` and `theme`. A document saved by an earlier version has none of the new fields and reads as before; a
layout file leaves out every field its owner never used, so it still opens in an earlier version.
Imported model files are the one thing kept beside the document, in the table `city_assets`, as
the checked file's own bytes.

**A furnished room** (`furnish.mjs`, M14). `rooms` maps a building's id to `{ added, removed }`:
pieces of the kit the owner stood in the room (an id `f_…`, a part, a place on a half-metre grid
in the room's own coordinates, a quarter turn) and generated pieces taken out, each named by its
part and place (`desk@6,6`). `roomOf` lays that over the generated room after the doors are
placed, so no furniture ever moves a door. What stood on a piece that is taken out goes with it
(the terminal on a desk). A door and the chair or bench an agent's seat is on stay even if a
file lists them. The store checks every change twice: the piece fits (inside the walls, on free
floor), and the room can still be used. "Used" is measured, not guessed: a flood from the way in
over a 30 cm grid with the walker's own width has to reach every door (the walker stands in it),
the terminal and every seat that it reached in the room as generated. The same check runs when a
building's kind of room is changed (refused if the owner's furniture no longer fits), when the
city is grown from another seed and when a layout file is loaded (a room that no longer holds is
given back as generated, and the count is said). Furniture is scenery: agents sit where their
recorded state puts them, and walk round it.

**One building as a file.** "Save as a template file" writes `liminal-city-building/1`: the
building's name, type, style, tint, floors and size, its kind of room, the key its room's small
differences are drawn from, and its `rooms` entry. No id, no place, no app, nothing else of the
world. "Place a building from a template file" reads at most 64 KB through one opened handle,
checks the whole file with the contract, mints every id, and places the building around the spot
where you stand with the same room, piece for piece. If the furniture does not fit, nothing is
placed.

**Road and sidewalk pieces** (M16) are two parts of the kit, four metres square and flat: a
piece of roadway with a centre line and a piece of paving. City Hall lays them like any street
part, three metres in front of the walker, and snaps these two to a four-metre grid so that
pieces join into a lane, a yard or a path inside a block. They are saved as street parts
(`props`), so the document did not change, and a walker goes over them. They are ground to look
at: traffic keeps to the generated streets.

Not built: the generated roads stay on the grid (a street can be closed to traffic, not moved or
added, and laid pieces carry no traffic); the
first twelve districts cannot be redrawn; furniture is placed from where you stand, not dragged;
a room's walls, floor and size are its building's. In Godot 3D, load the city layout to walk
through furnished rooms. Edit or save the furniture in Electron.

## Past the first plan

**The city has no edge.** `chunk(seed, cx, cz)` answers for any block up to 262 km from the plaza,
and the window keeps at most 160 blocks loaded: blocks are generated around the camera and the
farthest are dropped (`world.mjs`). A block walked back to is generated again and is the same block.

**A district past the first twelve** has a stable id (`outer_<x>_<y>`), a name made from the seed
(`outerName`) and a zone the seed picked. Its owner can rename it and zone it from City Hall, one of
twelve kinds from office towers to houses. Zoning grows other buildings on the district's nine blocks
and never touches what the owner did:

- a building the owner placed stays where it is, and a generated building that would now stand in
  the same place gives way (`applyEdits`), after a new zone and after a new seed alike;
- a change to a generated building belongs to its lot (`g_<cx>_<cz>_<lot>`), so it is still there as
  long as that lot is;
- the twelve named districts keep their plans whatever the document says.

**Below, above and between** (`src/core/city/spaces.mjs`). All three are generated from the seed,
the edits and one building, like rooms: nothing is stored, and each is the same after every restart.

| Place | Where | How you get there |
| --- | --- | --- |
| The service level | One corridor under every block that has a building of three floors or more, a station, a garage, a data centre or a warehouse | "Stairs down" in the room of each such building; a tunnel leads on wherever the next block has a service level too |
| A roof | The flat roof of a building of two floors or more, at least 10 m square (16 m under a crown) | "Lift to the roof" in its room. The roof is a place in the city, not a separate scene: you look down on the streets. You keep back from the edge and walk around the vents, the tank, the lift head and, on homes and hotels, a small garden |
| An unmarked passage | Behind the room of about one generated building in sixteen (one in four in the Forgotten District) | An unmarked door. Passages come in pairs that lead to each other; one without a partner comes out on the service level or the roof, one way |

A door of any of these only moves the walker. Every door is generated together with its other side,
and `test/city-expand.test.mjs` walks to every door of every room, service level, roof and passage
in the first twelve districts and a ring around them (about 850 rooms) and follows it back.

The one thing any of this saves is which unmarked doors the owner has walked through
(`city_found`, per seed, by the operation `cityFound`), so fast travel can list them. It is not an
edit: Undo and "Clear every change" leave it. A passage is scenery; it runs and opens nothing.

**The depths of the Forgotten District** (`depths.mjs`, M16). One door in the room of the
Abandoned Corporate Tower, marked "A corridor that is on no plan (fiction)", leads into the long
corridor: stretch after stretch, 5 m by 36 m, each made from the seed and its number, each with
a door on and a door back, dimly lit. About one stretch in three (never the first) has a side
door onto a mall level: an empty floor with a dry fountain, benches, bare shop counters and
shelves, a staircase that leads nowhere and one door, back to the stretch it came from. Every stretch and level carries "(fiction)" in its name, the
words on arrival say that nothing there is real and nothing is saved, and no door of the depths
opens an app. Nothing is stored and nothing is written, not even that the door was found. The
way out is the way in, door by door; fast travel leaves from anywhere, and the view's own
"leave" comes out at the tower's street door. A stretch's number is checked
before a link is followed (a whole number from 0 to 100,000), and a test walks 400 stretches and
every mall level behind them to each door. It is a chain of rooms joined by doors: the brief's
"non-Euclidean architecture" as impossible geometry in one space is not built.

Not built: a second storey inside a building (a room is one floor, the roof is the other place you
can stand); stairs and lifts are doors, not rides. The Godot edition has the streets and, since
M18, each building's generated room; it has no service level, roofs or passages (see Editions).

## Getting around

`src/core/city/transit.mjs` works everything out from the seed and the edits. Nothing is stored, no
model is asked, and a ride is a change of place and nothing more: it reads the saved city and
recorded state like the rest of the view and writes nothing (a test checks the calls).

| Way | What it is | How you use it |
| --- | --- | --- |
| On foot | Walking and sprinting; stairs to the service level are doors, and the lift to a roof is a ride on the face of the building | The keys and the controller |
| Fast travel | A cut to any building, app, agent, project, document, named outer district, found passage or subway station | T, or the Travel button |
| Subway | One station under the middle block of every district, without end. A station is on two lines: its column (Line A, B, C, D inside the first plan) and its row (Line 1, 2, 3) | Down the stairs that stand on a plaza or a park, or through any building over the station (stairs down, then the platform door on the service level). On the platform, "Board a train" lists the other stations nearest first, each with its lines and stops; picking one puts you on that platform |
| Bus | The stops the generator put on a block's west walk, read as one line per north-south street (Bus 1, Bus 2 and so on) | At a stop, the use key lists the other stops of that street within twelve blocks |
| Other worlds and the colony | Buildings that were there before: the World Terminal opens the world directory, the four gates open the colony's expansion wings, the City Map opens the map | Their doors |

**The planner.** A building's card says how to get there from where you stand: on foot, counted
along the street grid at walking pace, or by subway where that is quicker, with the stations, lines,
stops and the walk at both ends. It never offers the train inside one district.

**Traffic is scenery.** Each street carries two endless streams of cars and vans, one each way, at
a steady speed; a street with bus stops also carries buses. Where a vehicle is at a moment follows
from the seed and the clock, so the same street looks the same in two windows. A vehicle carries
nobody and does not touch the walker. Since M21 it gives way (`brakes.mjs`): a vehicle brakes for the
walker, or for an agent crossing, in its lane, and waits before a crossing rather than on it; the ones behind queue; a driver who waits honks; and
when the lane is free each makes up its delay, so after a while the street is the clock's again. It
does so with the passers-by hidden too: only the reactions' own switch, or the traffic's, ends it.
Streets an owner closed to traffic have none. Traffic is drawn on its own layer of the renderer, left out indoors and in the lightest
preset, stands still under reduced motion, and has a switch in City controls.

**A ride is watched.** `rides.mjs` gives each ride as pure geometry: where the rider's eye is at
each moment. A bus keeps to the middle of its roadway from stop to stop (3 to 9 seconds by
distance). A lift rises or sinks in front of the door, a step out from the wall, looking out over
the city (2 to 6 seconds by height). A train is the carriage that stands on the platform's west
track: the rider sees that platform without it, pulls out into a tunnel of ribs, rails and lamps
that are fixed to the tunnel and pass by, and pulls in at the next platform, where the carriage
stands again (4 to 9 seconds by stops). The rider may look about; walking keys do nothing; the
use key skips to the end. A skipped ride and a watched one end in the same place with the same
words (a test compares them). With motion reduced, and on the 2D map, there is no ride: only
the cut that was there before. Fast travel stays a cut and gives up a ride in progress.

**On the 2D map** there are no platforms: a station's stairs list the stations at once, and a ride
ends on the street by the other station's stairs or at a building over it.

**The monorail** (`transit.mjs`, M16) is one line: two beams 7 m over the street along the north
side of the Central District's row of districts, without end to east and west. It has a stop at
every district it passes, by the middle block of the district (`monorailStop`, id `mono_<n>`): a
platform between the beams and a lift that stands on the two-metre walk between the road and
the block's lots, where no building ever stands (a test checks every stop it looks at). **E** at
the lift lists the three stops either side, and the four of the first plan when they are farther,
nearest first; the ride runs along the beam at the height of the car, 4 to 10 seconds by
distance, with the same rules as the other rides. Fast travel lists the four stops of the first
plan. Cars pass on both beams as scenery, a pure function of the seed and the clock like the
traffic under them. The line is not part of a block: it is drawn by the view, on the street
layer, from the seed alone, so the saved city and the other edition's tables did not change.

The building card's route line now compares walking, subway and a directly selectable monorail
ride. It chooses the nearest actual lift at either end; walk legs use grid distance, the ride
uses the existing scenery speed (13 m/s) plus a 1.5-minute modeled wait, and the whole journey
is an estimate, not a timetable or the shortened ride animation. Walking wins ties, then
subway. If a destination lift is not in the boarding menu's direct range, no direct monorail
route is offered. Direct bus routes also compare the existing generated north-south stops: three nearby columns and five rows at either end, at most 12 blocks directly rideable, omitting pedestrian-only road segments. The estimate uses an 8 m/s modeled bus speed plus the same 1.5-minute wait. Existing modes win rounded ties before bus. These are bounded suggestions, not a timetable or a transfer planner.

Not built: more than one monorail line; buses on west-east streets; traffic that stops, turns, parks or
queues; timetables; other riders. A bus ride shows the street, not the inside of a bus, a
monorail ride shows the street from the beam, and stairs are still doors.

## The air

`src/core/city/atmosphere.mjs` works out the hour, the season and the sky on this computer. The
city view never fetches anything for them.

| Thing | Where it comes from | The owner's choice (City controls) |
| --- | --- | --- |
| The hour | The device clock, read every twenty seconds | Follow the clock, or always dawn, noon, dusk or night |
| The season | The month on the device clock | By the calendar (northern or southern), or one season. It colours leaves and lawns |
| The weather | "Automatic": made up from the seed and the calendar, one result per three-hour slot, the same on every computer with that seed, and not a forecast. If the owner already enabled live weather in Comfort and display, the reading the app holds is used instead and named as live | Automatic, or clear, overcast, rain, fog, snow |
| What the sky does | Clouds dim the sun, mist thickens the fog, rain wets the streets (`weathered`); rain and snow fall around the camera on a renderer layer of their own (`precipitation`) | None indoors or in the lightest preset; under reduced motion drops hang still |
| Lit windows | Recorded occupancy where a building has a live source, else scenery (M4); brighter at night | |
| Ambient sound | `src/ui/city/ambience.mjs`: air, wind, rain and a room's hum made from noise and two tones with Web Audio. No sound file, nothing fetched | Plays only while the city is open, sound is on in Comfort and display and "Ambient city sound" is on. With either off, no audio context is created |

The line under the minimap says what the sky is and where it comes from ("Rain · autumn · generated
weather, not a forecast"). Live weather stays the app's own optional feature with its own consent
prompt and its rounded location; the city adds no request and learns no place.

**Strange hours** are off until the owner switches them on. Then, in the Forgotten District at
night only, a block may have one of two things: a dark figure far down the street that is not there
when you come near, or a light that flickers on a tower. Both are scenery made from the seed and
the date, both are marked `fiction`, and the place line says "strange hours (fiction)" while one is
near. They are not agents, records or events of the app. A test walks the district with them on and
checks that the view called nothing but its usual reads and the saving of its own view choices.

Not built: thunder and lightning; snow that settles; puddles; wind that moves trees; music;
sounds of traffic or footsteps; a story for the strange hours beyond the two kinds of scenery (the
casebook remains the app's fiction).

## Editions

Two programs draw this city: the Electron window and the Godot 3D edition. They share files that
are checked in or that the owner hands over, and nothing else.

- **The same tables and the same generator.** `scripts/city-contract.js` writes
  `editions/godot-3d/city_data.json` (districts, types, looks, kit, themes) and
  `test/fixtures/city/contract.json` (sample blocks, and since M18 the sky on 192 dates and
  hours, the stations with six rides, twelve rooms whole and 436 more as one number each).
  `npm test` and `smoke_city.gd` each build those and compare them with the file, so a difference between the editions fails a test
  on one side or the other. The packaged Godot build carries `city_data.json`.
- **A layout travels one way.** City Hall's "Save the layout as a file" writes the owner's edits.
  The Godot city loads that file from "Load a city layout…" (512 KB at most, checked field by
  field with the same limits as `schema.mjs`; a refused file changes nothing and the reason is
  shown). It then applies placed, changed and removed buildings, parks, plazas and pedestrian
  streets, outer district names and zoning, street parts and the theme's wall tint, through
  `block_of`, the GDScript twin of `blockOf`. The fixture holds one sample layout, the twelve
  blocks it must produce and thirty-four files that must be refused; both editions are tested
  against it. Imported models and agents’ workplaces, homes and outfits are counted separately
  from room edits. The layout label names the parts this edition cannot show.
  "Back to the generated city" drops the layout. Nothing is saved: the Godot edition keeps no city
  state, so there is nothing to carry back, and it has no building tools.
- **Task counts, if the owner reads them.** The 3D Archive already has an optional report panel:
  one read-only request to the Electron edition's local observer, started by hand with a token
  that is never stored, or a report file chosen by hand. When that panel holds a valid task
  report, the city launched from the Archive lights the buildings that show tasks by the share of
  open work that is running, and a building's card says "Tasks in the Electron edition, read at
  14:05 (not live): 3 running, 2 waiting, 1 queued". With no report the card says no counts were
  read and the windows stay scenery. The city makes no request of its own and keeps nothing.
- **The same air, stations and rooms** (M18). `city_gen.gd` works out the season and the
  generated weather from the device's calendar and the seed with the Electron edition's tables
  (`data.air`), so both editions show the same sky in the same three-hour slot; the Godot city
  says it in words with "generated weather, not a forecast", dims the sun under cloud, thickens
  the air in mist and lets rain or snow fall. It lists the subway stations (**T**, or **F** at a
  station's stairs) with the ride to each in the same words, and a ride is a change of place: to
  the other station's stairs, or to the door of a building over a station that has none, because
  this edition has no platforms. **R** at a door walks into the building's room, generated by
  the GDScript twin of `interior` and compared with the Electron edition's part for part: walls
  and furniture stop the walker, the terminal shows what it opens in the Electron edition, the
  Arcade's cabinet says where the game is played, and the way out leads back to the door. A room
  is one number in the fixture (`roomDigest`: every part, point and seat by its place in whole
  centimetres), so every room of the first plan is compared, not a sample.
- **Furnished rooms (M22).** On entry, `city_furniture.gd` applies the room edit to a fresh
  interior. Removing a desk removes the device that stood on it. Doors and assigned seats stay.
  A placement must fit the floor, leave the entrance clear and preserve every previously available
  route to a door, terminal or seat. A failed check leaves the whole generated room intact and
  explains why. Drawing and collision use the same parts. Both editions exercise the same edits
  in `test/fixtures/city/furniture.json` across all 18 furniture types.
- **What the Godot city does not have.** Furniture editing, the service level, roofs,
  passages and the depths, platforms, trains and buses,
  the monorail, people, the hour or weather as a choice, sound, imported models, the game, City
  Hall's tools. A door or a terminal shows what the building opens in the Electron edition and
  runs nothing.
- **Where each has run.** See the ledger in [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md).
  `scripts/accept-city.js` takes `--package <folder>` and drives a packaged build's own window.

## Reaching everything without sight, a mouse or a steady hand

- **Nothing needs walking.** City Hall lists every building with "Open" and "Go there", the
  people, the layout tools and the view's settings, as ordinary forms. Fast travel is a search
  box and a list.
- **The keyboard does all of it,** and every key can be changed. The help line under the picture,
  the picture's own description and the prompt at a door are written from the keys as they are
  set, so a changed key is never taught wrongly. Tab, Escape and the app's own keys cannot be
  taken. A controller works through the browser's gamepad support (not tried with a real one).
- **A screen reader hears where you are and what is in reach.** The district is a live status
  line; the prompt's words ("E · Enter Central Administration Tower", or why a door is closed) are
  repeated in a second live line when they change; a fault (no WebGL2, a damaged city) is an
  alert. The list of figures and the name labels are decoration and are hidden from it.
- **Text over the picture stays readable.** Labels, the place, the weather line, the figures and
  the help line sit on a dark backing; a test computes their contrast over a white picture and
  asks for 4.5 to 1. Building labels keep out of the minimap corner and the button row. A state
  is always written in words ("needs you", "held"), never shown by colour alone.
- **Motion can be stilled.** With reduced motion set in Comfort and display, rain hangs, traffic
  stands and fast travel stays a cut. Rides are cuts for everybody.
- **Sound carries nothing you need.** Ambient sound is off unless sound is on, and has its own
  switch.
- **Not checked:** a real screen reader reading the city aloud, a real controller, switch access.
  What is tested is the markup and the behaviour behind it.

## Decisions

**No third-party 3D library in the Electron edition.** The brief prefers Three.js. This repository
ships zero runtime npm packages: `scripts/release-check.js` fails the build if a package would be
copied into a release, the licence audit assumes it, and the archives are reproducible because of
it. The city therefore has its own small WebGL2 renderer (`src/ui/city/gl.mjs`, about 250 lines):
four unit meshes drawn with instancing, blocks out of the camera's view left out, flat shading from screen-space derivatives, fog, procedural
windows, and a small picture that the page scales up to the window. That is also what gives the PS1 and
PS2 presets their look, and it keeps the lightest preset light. Godot 4 remains the native 3D city.
Since M20 the same renderer carries a second way of drawing the same city, the Cinematic look,
described below; it adds no package and no image file either.

**A 2D city is always available.** Without WebGL2 (a Raspberry Pi with the graphics card off, a
remote desktop) the same city is drawn from above on an ordinary canvas, walked with the same keys,
with the same doors. It can also be chosen by hand. It is the "simplified 2D city" of the brief.

**The window stays unprivileged.** The renderer imports the generator and draws; it has no file,
shell or network access. It reaches saved state through the one existing IPC entry
(`liminal2d:call`), where 36 `city*` operations are allowlisted and world-scoped (a test counts
them against this line). Layout files and 3D model files are chosen in the system's own dialogs by
the main process; the window never sees a path.

**Editions exchange files, never profiles.** The Godot edition reads the shared tables and a
layout file the owner exported. It opens no Electron database and no listener, as the existing
threat model requires; the one request it can make is the Archive's existing read-only observer
request, by hand. In the 3D edition a door shows what the building opens in the
Electron edition and runs nothing.

**Fiction is fenced.** The Forgotten District, the cinema and the Midnight Bureau are marked
`fiction` in the type table, drawn with their own sign colour, and open only the existing optional
casebook. City edits live in `housing.db`; nothing in the city writes to `harness.db`.

## The window's city view (`src/ui/city/`)

| File | Role |
| --- | --- |
| `gl.mjs` | WebGL2 renderer. Instance layers: the loaded city, drawn as the blocks in view, and what moves each frame. |
| `cull.mjs` | Which loaded blocks the camera can see: a matrix and boxes in, runs of instances out. No window. |
| `scene.mjs` | One block to instances; the presets; light for an hour of the day. |
| `cine/` | The Cinematic look (M20): `pipeline.mjs` (the passes of a frame), `glsl.mjs`, `passes.mjs` and `bake.mjs` (its shaders and the surfaces they make), `meshes.mjs`, `materials.mjs` and `build.mjs` (finer shapes, what they are made of, a block, a room and a person in them), `light.mjs` (sun and moon), `detail.mjs` (how much this machine can carry). |
| `world.mjs` | Blocks loaded around the camera and dropped behind it, each with the box its solids stand in; collision, doors, signs. |
| `walk.mjs`, `camera.mjs` | Walking rules and the five cameras, with no window, so they are unit-tested. |
| `folk.mjs` | Draws the folk of the streets, their umbrellas and lamps, dogs and pigeons, in any look. Who does what is decided in `src/core/city/folk.mjs`. |
| `map2d.mjs` | The flat city: minimap, world map and the fallback view. |
| `view.mjs` | The layer over the map area: input, loop, HUD. |
| `panel.mjs` | City Hall's conventional screen: the whole city as a list. |

Presets: Automatic (Cinematic where a graphics card draws; Enhanced PS2 where the processor does,
and on the small graphics chips of boards such as a Raspberry Pi),
Cinematic (below), Retro PS1 (240 lines, vertex snapping, 15-bit colour with ordered dither),
Enhanced PS2 (448 lines), Modern atmospheric (native resolution), Ultra-lightweight (180 lines, no
windows or props, one block of view distance), and the 2D map. What was measured, and on what, is
in [PERFORMANCE.md](PERFORMANCE.md).

## The Cinematic look (`src/ui/city/cine/`)

It is the same city. A block still comes from `blockOf`, a room from `roomOf`; from that same plan
the look builds its own, richer lists of instances. The
buildings, doors, signs, lit windows, people and furniture stand where they stand in every other
look (`test/city-cine.test.mjs` compares them), and collision, labels and picking know nothing of it.

What a frame does, in order:

1. **Shapes.** Twenty-three meshes in place of four: rounded edges, trees with leaves, cars, buses
   and train cars with wheels and glass, people with jointed arms and legs. A block near the
   camera has them all; further out it has fewer.
2. **Surfaces.** Seventeen surfaces (brick, stone, concrete, paving, asphalt, grass, wood, cloth
   and so on), each a colour, a relief and a roughness. They are computed once on the device by a
   shader when the look is first used. There is no image file, so there is nothing to license.
3. **Facades.** A window is set back in its wall and has a frame, sometimes a blind, and a
   furnished room behind the glass, worked out in the shader. Which windows are alight comes from
   the same recorded numbers as before.
4. **Light.** One sun or moon with soft shadows in two or three rings around the camera; a sky with
   clouds, sun, moon and stars that also lights what the sun does not reach; how much of that sky a
   street sees; corners that darken; up to 1,024 street lamps, door lamps, headlights and room lamps
   as real lights (`lamps.mjs` tells each part of the picture which ones reach it); reflections on glass, water and wet streets; haze that shows the sun's shafts.
5. **Picture.** Frames are settled over time to smooth edges, bright things bleed a little, the
   exposure follows how bright the scene is, and a film curve ends it.

Rules it keeps:

- **It never stops the city.** Its programs are compiled and its surfaces made a little each frame
  while the lighter look is still on the screen (`renderer.fine(true)` answers `'wait'`). A device
  that cannot keep light in floating-point pictures, or whose driver gives up half way, keeps a
  lighter look; the city says so when Cinematic was asked for by name.
- **It fits itself to the machine.** Four levels of detail (`LEVELS`: the size of the picture, the
  shadows, which effects). `detail.mjs` goes down a level when frames are late for about a second,
  up again after five good seconds, and tries a level that was too much once more, then not
  again until the city is next opened. A screen that shows 30 frames a second is not taken for a
  slow card. Under
  *Automatic*, when even the lowest level stays under 22 frames a second for four seconds, the city
  goes back to Enhanced PS2 and says so. A choice by name is never overruled. While the city is
  closed the look gives its pictures back to the card.
- **What moves keeps still under reduced motion**, as in the other looks: no drifting clouds,
  swaying leaves or running grain.
- **The map from above stays readable**: it is always lit as by day, under a clear sky.

What it is not: a picture drawn from a scan of real things, or lighting computed in advance. The
people and vehicles are built from numbers and look it when you stand close to them.
