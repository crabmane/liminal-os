# Threat model of the isometric Godot edition (draft for the project owner to accept)

Scope: the isometric desktop in `editions/godot`, its headless worker and reports, the packages CI builds from it, and the way someone gets one. The Electron edition and its harness have their own: [Dream Colony threat model](../dream-colony/THREAT_MODEL.md). The 3D Archive preview is not covered.

Method: four passes over the source and an exported Linux app (package, outside content, saved record, model requests). Every claim of a weakness was reproduced by a second pass that ran code before it was accepted. What was found is in "Found and changed" below. Nobody outside the project has reviewed this, and it is not accepted until the project owner says so.

## What is worth protecting

1. The record: notes, tasks, approvals, chats and usage counts, which must stay readable and true.
2. Provider keys in the environment, and the money they spend.
3. What leaves the machine: only what the person saw and approved.
4. The person's other files.
5. The app itself: what is started is what `main` holds.

## Who can reach it

| Who | How |
|---|---|
| The person | The window, the worker and report arguments |
| Somebody whose text they use | A file they choose, a pasted room or manifest, a recovery copy or memory export from elsewhere |
| A model, or what answers on its port | The text and headers of one reply |
| Another program or account on the machine | Files in the data folder, files beside the launcher, the two fixed local ports |
| Somebody who offers a package | A copied or changed download, the artifact of an unreviewed run |

The app has no listener, runs no command, gives a model no tool and opens no address. If the person turns the Discord status on, it also speaks to the Discord app on the same computer (G15).

## Threats and what stops them

| # | Threat | What stops it | Held by |
|---|---|---|---|
| G1 | What is sent is not what was approved: another note, model, crew member, provider or prompt | A SHA-256 over the address and the exact body, and one over the task and its input, both made again when it is sent | `custom_chat_smoke.gd`, `crew_http_smoke.py`, `lmstudio_smoke.py`, `model_parity_smoke.py` |
| G2 | The approved text holds something the person cannot see | On the pages where a request, an imported file or memory, a crew memory or a source snapshot is approved, each character that is not drawn, or that turns the writing direction, is written as its number, and the page says how many there are. The text itself is not changed | `safety_smoke.py` |
| G3 | A paid request is sent twice, also after a crash | One request at a time; the task is saved as running before it is sent; a worker approval is removed first and lasts ten minutes; nothing is sent again by itself | `crew_http_smoke.py`, `model_interrupt_smoke.py`, `worker_preflight_smoke.py` |
| G4 | More requests than wanted | A daily count, saved before each request; permissions per crew member; a count, permission record or task board that cannot be read stops sending | `usage_record_guard_smoke.py`, `permission_record_guard_smoke.py`, `safety_smoke.py` |
| G5 | A key or text goes elsewhere | Four fixed addresses, no redirect followed; a model name with `://` is refused, and any other goes to the chosen provider as text; the key is read when needed and never saved; an error never repeats the server's words | `lmstudio_smoke.py`, `safety_smoke.py`, the built-in smoke |
| G6 | A reply harms or misleads: huge, malformed, cut short, or written like the app | 64 KiB, 120 seconds, 5,000 characters and strict shapes; a reply that asks for a tool is refused; a reply stands in its own bar; one that was cut short says so | `safety_smoke.py`, the built-in smoke |
| G7 | A pasted room or manifest carries code, an address or a path, or poses as the app | Exact fields and types, a fixed kit of pieces, no path or script; its words stand in their own bar, and characters that cannot be seen are refused; an update says when it removes a room | `world_packages_smoke.gd`, `community_catalog_smoke.py`, `safety_smoke.py` |
| G8 | A chosen file is another one than its name says, or changes after the preview | A link is refused; short list of types, 8 KiB (64 KiB a file, 4 MiB in all, 512 folders and 2,048 file names for a whole-folder search, which keeps nothing), plain text only; the text is read once and that text is used | `safety_smoke.py`, `electron_memory_smoke.py`, for the size `abyssal_desktop_smoke.py`, `dead_signal_desktop_smoke.py` and `dead_signal_folder_smoke.py`, the built-in smoke |
| G9 | The record is lost, replaced or made unreadable | One writer; checked that it can be opened again, written beside its place, read back, then moved; a profile, board, travel record, permission, count, department, carriage desk, crew memory, chat or list of typed expenses of an unknown version, type or shape is not saved over; travelers, places, trips and journals this build does not know are saved again as they were | `profile_lease_smoke.py`, the five `*_guard_smoke.py`, `safety_smoke.py`, `typed_expenses_smoke.gd`, `recovery_restore_smoke.py` |
| G10 | A paid reply is lost because it could not be saved | In the desktop it is kept and shown until the app closes, and can be saved again without a new request; a next chat message does not remove it, and at five of them no further message is sent until they are saved | `safety_smoke.py` |
| G11 | Another account on the machine reads notes and chats | The profile, recovery copies, reports and memory exports can be read by their owner only (Linux and macOS); those of an earlier version are closed when the desktop or the worker next starts. On Windows the user folder does that | `safety_smoke.py` (Linux) |
| G12 | A file beside the launcher runs code in the app, with its keys | The package ignores engine settings, sound layouts and extension lists beside it | `packaged_start_smoke.py`, on every packaged runner |
| G13 | Somebody runs a changed or unreviewed package | Archives are checked against a list, and the list against a number on the run's own page. People are told to take packages from a run on `main` only. The name an unreviewed package gets helps against a mix-up, not against intent: a pull request can change the workflow that names it | `test_verify_godot_release.py`; the rest is written in [GODOT-PORT.md](../GODOT-PORT.md) |
| G14 | The build is changed on its way | Engine and actions are pinned by hash, the job can only read, no secret is in it, and a second Linux machine, one with an ARM processor, an Intel Mac and a Windows machine must each get the same four checksums | `export_twice_compare.py`, `second_machine_compare.py` |
| G15 | The Discord status tells more than the person agreed to, or tells somebody else | Off until turned on, and not possible in a build without an application ID. Every text it can send is written in one file: one line, and the name of one of eight built-in worlds; a community room is never named. What Discord answers about the account is not read. On Linux and macOS a folder that others may write to is not looked in. On Windows another program can hold a pipe with Discord's name; it would get those texts, the application's ID and the process number, and could hold the window still while the switch is on | `discord_status_smoke.py`, on Linux and Windows |

## Found and changed

| Weight | What | Now |
|---|---|---|
| High | One vertical tab in any saved text made the whole profile and its recovery copies unreadable at the next start, while saving said it had worked. A file, a paste or a reply could carry it. Nothing was deleted, but nothing could be opened | Written as JSON asks; such an earlier profile opens again; every save is checked and read back before it takes the old one's place |
| Medium | Three kinds of file beside the launcher ran code in the packaged app | Ignored (G12) |
| Medium | "Exact attached note" left out characters that are not drawn, so a shared file could steer a review unseen | Written out and counted (G2) |
| Medium | A pasted room with a wrong type ended the release build | Refused |
| Medium | A profile whose version was a text was taken for a new one and saved over | Left alone |
| Medium | A manifest's words could look like the app's own lines in its approval | In a bar, unseen characters refused when it is installed (G7) |
| Low | A reply could write further chat turns; a cut-off reply looked whole; a reply that could not be saved was lost | G6, G10 |
| Low | A link was followed; files were readable by everyone; an update removed a room without saying so; the download rule fitted an unreviewed run; a board with the same number twice was taken; a board that could not be read counted as not paused | G8, G11, G7, G13, G9, G4 |

One claim was not true: that a cancelled task leaves its worker approval behind. The window offers no such button while an approval is saved.

## Test scripts in the package

About half of the entries in a package are this project's test scripts. The release build of the engine ignores `--script`, `--path` and `--main-pack`, so they cannot be started by name, and with G12 no file beside the app can load them. They are dead weight, not a way in, and leaving them out would change every package's contents for no gain in safety. `tests/macos_signed_list.py` puts the entries of the Mac app's signed list in name order and updates that list's hashes in the executable, and changes nothing else; it refuses a list that does not match its hash, and leaves an app signed with an identity alone. CI then checks the seal with Apple's own tool.

## What stays open

- **The local ports.** Whatever answers on 11434 or 1234 gets the approved text, and LM Studio's token if one is set. The app cannot tell who it is.
- **Endless headers.** A program on that port that never ends its headers holds the window still until it stops; the time limit and Cancel do not act on it. The engine's threaded mode avoids it but can hang on Cancel, so it was not taken.
- **Libraries beside the program.** The system, not the app, decides which it loads. Unpack into a new, empty folder.
- **No signature.** Packages are not signed by a known identity and the Mac app is not notarized, so nothing proves who made one apart from the run it came from.
- **A folder that is a link.** Only the chosen name is checked, because system folders are links on some systems.
- **The worker.** A reply it cannot save is lost when it ends; it says that saving failed. A packaged app can be the worker too, since the owner asked for it on 23 December 2026: started with `--headless -- --worker-once` it sends one request that was approved in the window in the last ten minutes, without showing one. It takes nothing else on the command line, and refuses while the app is open or dispatch is paused. Whoever can start programs in the person's account can start it, but only what was approved is sent, once.
- **An older build** does not know what is new here: it saves over a travel record's unknown parts, and it cannot open a profile with a vertical tab that it wrote itself.
- **Somebody with the person's own account** can change every file, approvals included. Nothing here is meant to stop that.

## For the project owner to decide

1. Whether this is accepted as the threat review of the release baseline.
2. Whether a release is worth a signing identity on Windows and macOS.
3. Whether someone outside the project should review it first.
