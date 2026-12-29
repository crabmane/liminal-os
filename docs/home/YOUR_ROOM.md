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
- Nothing in the room starts work, grants anything or stands for a real record.

## Files

| File | What it holds |
| --- | --- |
| `src/core/home/room.mjs` | The contract: the room document, limits, changes, resting heights, pictures, notes, PC settings. Everything saved goes through it. |
| `src/core/home/catalog.mjs` | Every piece of furniture as data, the lists of walls, floors, light and views. |
| `src/core/home/finish.mjs` | Wall and floor patterns and what is outside a window, as flat rectangles both views draw. |
| `src/core/home/ideas.mjs` | Furnished rooms to start from. |
| `src/core/home/talk.mjs` | The words of a task made from a chat message. |
| `src/core/home-store.js` | Saving, undo and redo, pictures, notes, PC settings, which tasks came from the chat. |
| `src/ui/home/plan.mjs` | The 2D view: a drawing program of its own, one coloured dot at a time, with real lamp light and picking. |
| `src/ui/home/scene.mjs` | The 3D view's lists for the city's renderer (`src/ui/city/gl.mjs`, used and never edited). |
| `src/ui/home/view.mjs` | The room on the screen: cameras, walking, the decorating tools. |
| `src/ui/home/pc.mjs`, `src/ui/home/apps/` | NIGHTDESK: windows, icons, taskbar and its programs. |
| `src/ui/home/home.css`, `pc.css`, `apps.css` | Their styles. |

## The PC: the contract between the room and NIGHTDESK

`src/ui/home/pc.mjs` exports `createPc(host)`. `host` gives it everything it may use:

```
{ doc,                       // the document
  root,                      // an element it may fill (class home-pc); hidden while the PC is off
  call(name, ...args),       // the window's allowlisted actions; at most three arguments; rejects with a plain sentence
  say(text),                 // one line for the owner, also read out
  data(),                    // { worldLabel, projectId, projects: [{ id, label }], crew: [{ id, label, role, agent, status, color }], paused, receipts, jobs }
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
`homeTalkForget(agentId)`, `harnessState()`, `harnessTaskCreate({ projectId, agentId, title, goal })`, `harnessTask(id)`,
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
  el(tag, text, attrs),      // an element; attrs with null or false are left out; never markup from text
  button(label, press, attrs),
  title(text),               // what stands in the title bar after the program's name
  say(text, bad),            // the line at the foot of the window (role="status")
  alert(),                   // marks the taskbar button when the window is not in front
  front(),                   // true while it is the front window
  close() }                  // closes the window (the program's close() runs first)
```

`show(arg)` is called when a program that is open is opened again. `refresh()` runs after `host.state()` or `host.data()`
changed. Timers a program sets are cleared in its `close()`; the shell closes every program when the PC is left.
