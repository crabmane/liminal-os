# The Infinite City: security

What the city may touch, what it treats as hostile, what was reviewed for M11, what the review
found, and what is not built. The app's own rules (`AGENTS.md`, the Dream Colony and Multiverse
threat models) stay binding; this page adds the city's part and takes nothing away.

## What the city is allowed to do

| Part | May | May not |
|---|---|---|
| The city in the window (`src/ui/city`, `src/core/city`) | Draw. Ask the main process for one of 36 named `city*` operations through the app's one IPC entry. | Open a file, a socket or a web address; run text as script; keep storage of its own. A test reads every city source file for these. |
| The main process (`src/desktop/main.js`, `src/core/city-store.js`) | Save the owner's edits in the active world's `housing.db`. Read a layout file or a `.glb` model the owner picked in a system dialog. Write a layout file to a new name the owner picked. | Take a path from the window. Overwrite a file. Reach another world. Make a network request. |
| A plugin (capability `city-buildings`) | Declare building types as data: a name, a look, floors, one line of text and at most one of the app's own panels to open. | Bring code, a screen or a permission. |
| The Godot 3D edition | Read the shared tables and a layout file the owner picked. Show task counts the owner read by hand in the Archive's report panel. | Open the Electron edition's data, listen on a port, or save anything about the city. |
| An agent | Nothing. No harness tool reaches the city store. | Change the city. Only the owner does, from the window. |

## What is treated as hostile

- **Everything the window sends.** Each operation's arguments are checked by the contract
  (`schema.mjs`) before anything is saved: ids by pattern, names without control characters,
  numbers as whole numbers inside the city's limits, unknown fields refused. The IPC entry accepts
  calls only from the app's own window and main frame, only for names on its list, and (except the
  view's own settings) only for the world that is active.
- **A layout file.** At most 512 KB, read through one opened handle that answers for the file's
  kind, size and bytes, decoded as strict UTF-8, parsed, then checked field by field. A refused
  file changes nothing. The Godot reader applies the same limits and is tested against the same
  thirty-four refused files.
- **A building template file.** At most 64 KB, read the same way as a layout, and checked whole:
  only the fields a building and a furnished room have, every value by the contract. It carries
  no id (the store mints them), no place and no app. Furniture that does not fit the room the
  building gets is refused and nothing is placed. A test throws 1,500 damaged copies at it: each
  is either still a valid template or refused in plain words.
- **Furniture.** A piece is one of eighteen floor-standing parts on a half-metre grid. The main
  process refuses one that would stand in a wall, on another piece, in a doorway, or between the
  way in and a door, the terminal or a seat; it never takes out a door or an agent's seat. A
  layout file that furnishes a room against these rules is loaded without that room.
- **A 3D model.** At most 2 MB, 20,000 triangles and 60 m across. Static triangles only: no
  external buffer or image, no required extension, no animation or script (the format has none
  that the reader looks at). Every index and offset is checked, every number read counts against
  a work limit, and anything else that goes wrong while reading is answered as "it is damaged".
- **Text from a file in a message.** A field name quoted back in a refusal is cut to 30
  characters and stripped of control and direction-changing characters.
- **A saved city that was changed behind the app's back.** It is checked on every read like a file.
- **An agent's home and clothing.** A home is a building id by pattern, and the store takes only
  a building that is there. Clothing is two indexes into fixed lists and one of five hat names;
  a colour, a file or any other field is refused, in the window's call and in a layout file alike
  (ten more refused files in the shared fixture, which the Godot reader is tested against).
- **An agent's record on its card.** Read-only: when a card opens the view asks for the three
  answers the HR, class and Treasury screens are drawn from, and for nothing that writes. Every
  name and title is cut to length and stripped of control and direction-changing characters and
  set as text. A test feeds the card 2,197 combinations of malformed answers: it never throws
  and never prints "undefined".
- **Names in recorded state.** A scene writes a project's name, an agent's name or a task's title
  on a sign, a card and a list. Each is cut to length and stripped of control and
  direction-changing characters before it is shown, and is set as text, never as markup.

## Reviewed for M11

Tests in `test/city-security.test.mjs`, `test/city-recovery.test.mjs` and `test/city-backup.test.js`:

- More than 4,000 damaged and hostile layout files (characters cut, doubled and swapped; every value
  and every key replaced by `__proto__`, paths, script, 5,000-character strings, huge numbers;
  nesting 200,000 deep): each is refused in plain words or is exactly a layout of the contract.
  Nothing is added to `Object.prototype`.
- More than 8,000 damaged and hostile `.glb` files (bytes flipped, cut short, every JSON field
  replaced, a node that is its own child, a tree 400 deep, data outside the file): each is refused
  in plain words or is a model inside the limits. The whole set runs in a few seconds.
- Every store operation called with every hostile value: none is used before it is checked, and
  the city is unchanged afterwards.
- The city sources contain no network call, no script from text, no storage and no `require`.
- All 36 operations exist, only the two for the view's settings work without the active world,
  and no file under `src/harness` names the city store.
- Two worlds' cities do not see each other. An exported layout holds a format, a seed, a name and
  the edits, and nothing else.

**Found and fixed:**

1. A model file under the size limit could name one small mesh millions of times and keep the
   main process busy for minutes. A work limit now refuses it at once (the test fails after 60
   seconds without the limit).
2. Several malformed model files were refused with a program error instead of a reason. All
   refusals now read "This 3D file cannot be used: ...".
3. A refusal quoted a hostile field name raw, control characters included.
4. A chosen file was sized by its path and then read by its path. It is now opened once and
   sized and read through that handle.
5. The message that tells the owner how to recover a damaged city never reached the window: the
   IPC entry replaced it with a bare code. It passes now; the system's own errors are still
   reduced to their code, because their text can name a path.
6. A damaged seed or a missing row gave a program error instead of the recovery message, and
   City Hall could not open on a damaged city, so the reset it names could not be pressed.
7. A named pipe chosen as a layout or a model would have held the main process for good: opening
   one the plain way waits for a writer. The chosen file is now opened without waiting and a pipe
   is refused like any other thing that is not a file. (Pointed at by the second reader below,
   then proven: the read did not return in five seconds before the fix.)
8. A model file without a scene made the reader compare every node with every other node's list
   of children (289 ms for a file inside the limits). The links are counted once now, and more
   links than nodes is refused.

## Records, backup and recovery

- **Audit.** Every city change writes a line (what, which building, when) to `city_log`, the
  newest 500 kept. Undo keeps 40 steps.
- **Backup.** Maintenance's world backup copies the whole `housing.db`. A test backs up a world
  with a rearranged city and an imported model, damages the live city, restores the backup to a
  new profile and finds the edits, the undo history, the model and the audit lines there.
- **Recovery.** A saved city damaged in eight ways (cut short, not JSON, empty, wrong shape,
  unknown field, out-of-range value, bad seed, row gone) is named in plain words, left as found,
  and recovered from City Hall with one press: the city from its seed, the unreadable copy kept
  and marked, earlier undo steps still there. `accept:city` does this in the real window between
  two launches. A model whose saved bytes are damaged is left out of the picture and can be
  removed. A damaged settings file gives the default settings.

## What a layout file tells whoever you give it to

The seed, the names you typed for buildings and districts, your edits (the furniture you stood
in rooms among them), and for each agent you seated in a building: the agent's id and the
building. A building template file tells less: one building's name, look and size and its
room's furniture. No agent name, task, memory, key, file
path or anything else from the harness. If the agents' workplaces are nobody's business, do not
share the file as it is; the Godot edition already ignores them.

## Fiction and play (M16)

- **The depths of the Forgotten District** are fiction and say so in every name and on arrival.
  They are made from the seed and a stretch's number, which is checked before a link is followed
  (a whole number from 0 to 100,000; anything else is "that way is closed"). No door there opens
  an app, nothing is saved, not even that the door was found, and a test asserts that walking
  them calls nothing but the reads the view always makes.
- **The game** is a dialog of the city view. Its two modules import the seeded number maker and
  each other, and nothing else: no call to the main process, no storage, no network, no score.
  A test counts the calls made while a round is played and won: none.
- **The monorail and its cars** are drawn from the seed and the clock. A ride changes where the
  walker stands and writes nothing.
- **Road and sidewalk pieces** are two more parts on the kit's allowlist, saved like a bench.

## Not built, on purpose

- **Multiplayer.** There is none: no listener, no peer protocol, no account, no shared session.
  The design it would have to follow is below.
- **Network use by the city.** None. Live weather is the app's existing opt-in reading; the city
  only reads what the app already holds.
- **Roles.** The app has one owner per profile. The city adds no roles, and agents have no way
  to change it.

## If multiplayer is ever built

The brief asks for a design that could carry it later, switched off by default. Nothing below
exists in code. It is the shape a change would have to take to be accepted.

- **Off unless the owner turns it on,** per world, with a visible indicator while it is on and
  one press to end it. A fresh profile, an upgrade and a restored backup all start with it off.
- **A separate process and a separate record.** A visitor's session never talks to the main
  process's IPC entry or to a store. It gets a read-only *presence view*: a seed, a layout the
  owner chose to publish (the same file City Hall exports, with the agents' workplaces left
  out), and other visitors' positions and looks. The city document, the harness, memory, files,
  keys and logs are not reachable from it by construction, not by a permission check. Scenes,
  boards and overlays are read from the harness in the owner's own window and are not part of
  that view: a visitor would see a city with dark signs.
- **Doors do nothing for a visitor.** A building shows its name and look. What it opens, what is
  recorded about it and who works there are the owner's, and are not sent.
- **Invitations, not discovery.** The owner gives a one-time invitation to a named person. No
  directory, no public server list, no account system of the app's own.
- **Everything received is hostile.** A visitor's name, position and look are checked like a
  layout file: bounded, plain text, no markup. A visitor cannot place, move or change anything
  unless a later design adds a separate, reviewed "shared office" with its own limits.
- **A written threat model first,** in `docs/multiverse/` beside the existing one, and tests
  that a visitor's session cannot name a store, an agent, a task or a file.

## Not reviewed

- An independent review of all of it. A second reader with no part in writing this code was
  asked to go through the trust boundary and stopped early, having read only the chosen-file
  reader and the model reader. Its two leads there were real and are items 7 and 8 above; its
  other three were checked and needed no change (the model reader's caller always passes bytes,
  only the kit's own script reads node names, and every refusal is shown as text, never as
  markup). The contract's checks, the store, the IPC entry, City Hall's pages and the Godot
  reader have had the author's review and the tests above, nobody else's.
- The plugin manifest reader outside the city's part (`src/harness/plugins.js`), which quotes
  an unknown field name back at 40 characters without stripping control characters. It was noted,
  not changed here.
- Windows and macOS file-system corners of the chosen-file reader (it was run on Linux).
