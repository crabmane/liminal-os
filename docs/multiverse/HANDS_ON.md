# What only a person can check

For the owner. The hosted machines press real keys in the packaged apps, but nobody has yet sat in front of one. This list holds what is left for a person in the **Godot 2D preview**, in an order that fits one sitting. The rest of a release is in the [release checklist](../RELEASE_CHECKLIST.md).

Nothing here publishes, pays or signs anything. Each part stands alone, so stop after any of them. A part that goes wrong is worth as much as one that goes right: write down what you did, what you saw and what you expected.

The number after each heading is the row of the [evidence ledger](DEVELOPMENT_STATUS.md#roadmap-evidence-ledger) it answers.

## Before you start

- Use a spare account on your computer, or a spare computer. The preview keeps its own profile and never opens the Electron app's, but a first try belongs beside nothing you would miss.
- Take only the artifact `liminal-os-godot-preview`, from a run on `main` whose checks passed. Never one named `unreviewed`.
- Write down the commit, the system and its version, the processor, and the SHA-256 of the archive. [How to compare it](../GODOT-PORT.md#build).
- If the system warns about the app or refuses it, write down its words and stop there. Do not turn SmartScreen or Gatekeeper off. The builds are not signed, so a warning is expected.

## 1. Open it, leave it, come back (rows 1, 5, 14)

1. Unpack into a new folder and start the app.
2. Walk the mall with the arrow keys, then with the mouse. Press F6 for the directory and open a world from there.
3. Open **Shared Archive**, write a note and press **Save note**.
4. Close the window, start the app again and find the note.

Right: the note is there word for word, and nothing ran by itself.

## 2. By ear (row 5)

Turn on Narrator, VoiceOver or Orca, and put the mouse away.

1. Press F6 and go through the directory with Tab.
2. Open **POOLNET focus sanctuary** and press **Start quiet focus session**.
3. Write another note and save it.

Right: you hear where you are at each step, and you hear that the note was saved. Write down each place where you had to look.

## 3. The system's own windows (rows 3, 9, 11, 13)

1. In **DEAD SIGNAL local review terminal**, choose a folder of your own with **Choose one folder of source files**, and search it with **Look for a word in every listed file**.
2. In **ABYSSAL evidence archive**, take in a text of your own with **Choose a local text source**, look something up with **Find source passages**, and keep a sentence with **Preview citation** and **Save citation locally**.
3. In **Community world manifests**, open **Install or update a manifest + tile bundle** and take a room somebody else made, if you have one.
4. If you have a crew file from the Electron app, read it with **Read an Electron crew file**.

Right: the system's usual window opens, a cancel changes nothing, and the app reads only what you chose.

## 4. Out into another program (rows 10, 11)

1. In **CROSSROADS story depot**, write and approve a page of something you are really writing.
2. Copy it with **Copy reviewed canon as JSON** and paste it into the program you write in.

Right: every letter arrives, accents and dashes too.

## 5. A traveler and a ride (rows 3, 6)

1. Open **Manage local crew identities** and make somebody with **Create local traveler**.
2. Open **World Directory · Eternal Transit**, plan a ride and press **Board train or lift**.
3. While the train is on its way, set the computer's clock an hour ahead, then back. Then board another train and cancel it.

Right: the ride ends once, at its stop, and neither clock change makes it arrive twice or never.

## 6. The outpost and the office (rows 7, 8)

1. In **SOMNIA field journal**, use **Open outpost planner**, type a seed, preview it, approve the layout and give two people a room.
2. In **AFTERHOURS operations floor**, link a finished sample to a department, hand it to another department, move its owner with **Assign crew to departments** so that the handoff is blocked, then withdraw it.

Right: what was real work before is untouched, and each refusal says why.

## 7. With the sound on (row 12)

1. In **POOLNET focus sanctuary** press **Play pool ventilation** and change its volume.
2. Leave the app at rest for a while, on a machine with a graphics card. Look at its processor use in the system's own monitor.

Right: you hear a steady hum with no clicks, and at rest the app costs next to nothing.

## 8. Up a version and back (rows 1, 3, 14)

1. In **Comfort and display** use **Make a local recovery copy…**, then **Save recovery copy**. The page shows where it went. Close the app and copy the folder that holds `colony-v1.json` somewhere else.
2. Start the newer version on the same account. Look for the note, the tasks and the crew.
3. Close it, put the copied folder back and start the older version again.

Right: both versions show what you left. [What a recovery copy holds](../GODOT-PORT.md#save-a-recovery-copy-before-changing-versions).

## 9. A real model, only if you want one (rows 2, 3, 7, 8)

This is the only part that asks a model anything. A local one through Ollama costs nothing, and with its cloud features off, as the page asks, sends nothing off your computer. A paid provider costs what it costs, so leave it out unless you mean it.

1. In **Crew Permissions**, allow one person **Ollama text chat**.
2. In **Command Mode · task board**, queue one task for them, read the exact request and press **Approve and send once**.
3. Compare the reply's token counts in **Usage and request limits** with what Ollama itself reports.

Right: one approval sends one request, and nothing goes out before you approve it.

## What needs your decision, not your hands

- Whether anything is ever signed, and with whose certificate.
- Whether the findings of the [threat review](THREAT_MODEL.md) are accepted.
- Whether a version is released at all. No version has been, so an upgrade from a released one cannot be tried yet.

A Raspberry Pi and a second computer that builds the same files are welcome but have pages of their own: [Raspberry Pi](../RASPBERRY-PI.md), [make the same files yourself](../REPEAT_A_BUILD.md).
