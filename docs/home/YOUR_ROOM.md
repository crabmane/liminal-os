# Your Room

A private room for the owner of this app, in 2D and in 3D, to furnish as they like, with a PC in it. The PC has a
desktop of its own, NIGHTDESK, where the owner chats with their AI agents, writes notes, draws pictures and hangs them
on the wall. Asked for on 2026-12-29: "a 2d/3d personal customisable room that the user can do whatever in like decorate
and have a pc with the built in desktop like hypernet explorer that the user can chat with their ai agents".

*Hypernet Explorer* is a game by nocoldiz. It is where the idea of a computer inside a room inside a game comes from.
Nothing of it is copied: every piece, picture, name and word here is this project's own.

## What it is, and is not

- One room for each world, kept in that world's `housing.db` (tables `home_*`), so the world backup covers it.
- Nothing refuses to stand somewhere. Things may overlap; they only stay inside the walls. Small things rest on what is
  under them. The owner's own walk is stopped by big things, never trapped by them.
- The PC is a simulated desktop. It has no shell, no files of the computer and no network. It says so.
- The chat is real. A message to a Command Mode agent becomes an ordinary task of that agent (`harnessTaskCreate`), and
  the answer is the task's recorded report. A message to a crew member goes through crew chat, approved one message at a
  time. There is no second way to a model. A scripted agent is labelled "scripted (not AI)" beside its name.
  Like any task's report, an answer is also filed in the Memory Archive, where the agents of that project can be given it
  and the owner can delete it. Clearing a chat clears it on the PC only.
- Nothing in the room starts work, grants anything or stands for a real record.

## Files

| File | What it holds |
| --- | --- |
| `src/core/home/room.mjs` | The contract: the room document, limits, changes, resting heights, pictures, notes, PC settings. Everything saved goes through it. |
| `src/core/home/catalog.mjs` | Every piece of furniture as data, the lists of walls, floors, light and views. |
| `src/core/home/finish.mjs` | Wall and floor patterns and what is outside a window, as flat rectangles both views draw. |
| `src/core/home/ideas.mjs` | Furnished rooms to start from. |
| `src/core/home/letters.mjs` | The letters on signs, plates and notes, as rectangles both views draw. |
| `src/core/home/talk.mjs` | The words of a task made from a chat message. |
| `src/core/home-store.js` | Saving, undo and redo, pictures, notes, PC settings, which tasks came from the chat. |
| `src/ui/home/plan.mjs` | The 2D view: a drawing program of its own, one coloured dot at a time, with real lamp light and picking. |
| `src/ui/home/scene.mjs` | The 3D view's lists for the city's renderer (`src/ui/city/gl.mjs`, used and never edited). |
| `src/ui/home/view.mjs`, `src/ui/home/panel.mjs` | The room on the screen: cameras, walking, the decorating tools; and the console's page that leads to it. |
| `src/ui/home/pc.mjs`, `src/ui/home/apps/` | NIGHTDESK: windows, icons, taskbar and its programs. |
| `src/ui/home/home.css`, `pc.css`, `apps.css` | Their styles. |

## What is saved

`housing.db` of the world: `home_steps` (the room as JSON, one row a step, 80 at most), `home_state` (which step is now,
the PC's settings, a revision), `home_pictures`, `home_notes`, and `home_talks` (the owner's words and the id of the task
each became: never an answer). A row that cannot be read is refused and left alone; "Start over" makes a new room beside
it. A picture
that is removed is taken out of its frames in every step. The window reaches all of it through the allowlisted actions `homeState`, `homeChange`, `homeIdea`, `homeUndo`,
`homeRedo`, `homeStartOver`, `homeDesk`, `homePictureSave`, `homePictureRemove`, `homeNoteSave`, `homeNoteRemove`,
`homeTalks`, `homeTalkKeep` and `homeTalkForget`.

A change is `{ do, ... }`: `add`, `move`, `change`, `remove`, `copy`, `finish`, `setting` or `clear` (CHANGES in room.mjs).
A list of changes is kept and undone as one. Switching a lamp is kept but is no step to undo.

## The views

- **2D.** Each dot remembers its colour, its height, which thing it belongs to and which way it faces. Of two dots in one
  place the higher one wins, which is right for a view from above and in front. Light is worked out for each dot from its
  place in the room, so a lamp lights the wall behind it and the desk under it. What hangs on the near wall is cut low
  with it; turn the room to face that wall.
- **3D.** `buildScene` makes the lists the city's renderer draws. A wall between the camera and the room is left out with
  what hangs on it. In the simple light the lamps are mixed into the colours of the solids; in the rich light
  (the Cinematic look) they are lamps. "Automatic" takes the rich light only on a graphics card, and gives it up when it
  is too slow. In the simple light nothing is drawn while nothing changes.
- **First person.** The 3D view through the owner's own eyes (`F`, or the button beside 2D and 3D; the PC keeps
  `look: 'first'`, so the room opens that way the next time). The mouse is held and turns the head, WASD walks, Shift
  hurries. A dot in the middle says what is looked at: `aimed()` takes the thing the dot is on, or else what is closest
  to it, up to 2.6 metres away, and E or a press uses it from where one stands. Escape lets the mouse go, and only a
  second one goes on. Without a mouse: the arrow keys and Page Up and Page Down look round, or a drag does. Decorating
  works from inside. Look speed, field of view and which way is up are the owner's choices for the city
  (`cityPrefsGet`, `cityPrefsSet`), shown under "Room and light". Holding the mouse is the one permission the main
  process gives the page (`pointerLock`, for the app's own window); everything else is still refused.

## The PC: the contract between the room and NIGHTDESK

`src/ui/home/pc.mjs` exports `createPc(host)`. `host` gives it everything it may use:

```
{ doc,                       // the document
  root,                      // an element it may fill (class home-pc); hidden while the PC is off
  call(name, ...args),       // the window's allowlisted actions; at most three arguments; rejects with a plain sentence
  say(text),                 // one line for the owner, also read out
  data(),                    // { worldId, worldLabel, projectId, projects: [{ id, label }], crew: [{ id, label, role, agent, status, color }], paused, receipts, jobs }
  state(),                   // the last homeState(): { room, desk, pictures: [{ id, name, side, dots }], notes: [{ id, title, text }], ... }
  changed(part),             // tell the room that desk, pictures or notes were saved: { desk } | { pictures } | { notes } (or several)
  hang(pictureId),           // put a picture on the wall (closes the PC and puts a frame in the owner's hand)
  open(panelId),             // leave the PC and the room for one of the app's own panels
  hasPanel(id),
  still(),                   // true when nothing may move (reduced motion)
  closed() }                 // the owner stood up
```

It returns `{ show(app?, arg?), hide(), active(), refresh(), heard(message), key(event) }`. `show` starts the PC (with a
short start screen unless `still()`), or brings a program to the front; `refresh` reads `data()` and `state()` again;
`heard(message)` is told every live harness event of this world: `{ worldId, event: { type, agentId, taskId, data } }`.

Actions it uses: `homeDesk(change)`, `homePictureSave({ id?, name, side, dots })`, `homePictureRemove(id)`,
`homeNoteSave({ id?, title, text })`, `homeNoteRemove(id)`, `homeTalks(agentId)`, `homeTalkKeep(taskId, agentId, message)`,
`homeTalkForget(agentId)`, `harnessState()`, `harnessModels()` (who else may answer for an agent), `harnessTaskCreate({ projectId, agentId, title, goal })`, `harnessTask(id)`,
`harnessDecide(approvalId, 'approved' | 'denied')`, `harnessCancel(taskId)`, `harnessProjectCreate({ name })`,
`crewChatLog(projectId, staffId)`, `crewChat(projectId, staffId, { text, route, model, approved: true })`, `models(true)`.

### A program of NIGHTDESK

Each file in `src/ui/home/apps/` exports `app`:

```
{ id,                        // a short lower-case word: 'chat', 'notes', 'pad', 'hypernet', 'floor', 'control', 'station'
  name,                      // as written under its icon and in its title bar
  about,                     // one short sentence for the start menu
  size: [w, h],              // the window it opens with, in page pixels
  icon,                      // 256 characters of DOTS and '.', a 16 by 16 picture in INKS (room.mjs)
  start(win, arg) }          // fills win.body and returns { show(arg), refresh(), heard(message), close(), key(event) }, each optional
```

`win` is what the shell gives a program for its one window:

```
{ doc, body, host,           // body is an empty element; host is the PC's own host
  world,                     // the world the window was opened in: the key for whatever a program keeps by itself
  el(tag, text, attrs),      // an element; attrs with null or false are left out; never markup from text
  button(label, press, attrs),
  title(text),               // what stands in the title bar after the program's name
  say(text, bad),            // the line at the foot of the window (role="status")
  alert(),                   // marks the taskbar button when the window is not in front
  front(),                   // true while it is the front window
  close() }                  // closes the window (the program's close() runs first)
```

`win.say(text, true)` also tells the room (`host.say`), so a program does not do both. An element with `data-first` in a
window gets the keyboard when the window opens. The front window's program sees a key first (`key(event)`); true keeps it.
`win.host` is the host whose `changed()` also refreshes the desktop and whose `open()` switches the PC off first. Its
`call()` refuses once the owner is in another world, so a late save never lands in the wrong room; keep what was refused.

`show(arg)` is called when a program that is open is opened again. `refresh()` runs after `host.state()` or `host.data()`
changed. Timers a program sets are cleared in its `close()`; the shell closes every program when the PC is left.

## Checks

`node --test "test/home-*.test.*"`: the contract, the catalogue, the store, both views, the screen with a stand-in page and
renderer, the shell and every program. `npm run accept:ui` puts a lamp down in the real window, chats with a scripted agent
from the PC and keeps a note. `npm run accept:city` draws the room in 3D and switches its lamps off.
A new piece is one line in `catalog.mjs`; its id never changes once shipped, because saved rooms name it. A new table or
column needs a new captured profile (`test/fixtures/profile-upgrade/capture.js`).
