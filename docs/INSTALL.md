# Installing LIMINAL OS: The Dream Colony

LIMINAL OS is a portable desktop app: you unpack a folder and run it. There is no installer, nothing is written outside your user profile, and the release is not code-signed. It works offline by default. Your chosen model may use the network when an agent runs; the System Update Center contacts the public GitHub releases endpoint only after you press its check button and confirm the native prompt. An optional [Discord status](DISCORD.md), off by default, talks to the Discord app on the same computer.

| Machine | What to get | Start it |
|---|---|---|
| Windows 10 or 11, x64 | `LIMINAL-OS-Closing-Shift-<version>-win-x64` (a zip of the folder) | **Launch LIMINAL OS.cmd** |
| Linux x64 | `LIMINAL-OS-Closing-Shift-<version>-linux-x64.tar.gz` | `./liminal-os` |
| Raspberry Pi 5 (64-bit Raspberry Pi OS) or other Linux arm64 | `LIMINAL-OS-Closing-Shift-<version>-linux-arm64.tar.gz` | `./liminal-os` ([RASPBERRY-PI.md](RASPBERRY-PI.md)) |
| Any of these, from source | a git checkout and Node.js 24 | [DEVELOPING.md](DEVELOPING.md) |

Packages come from the artifacts of a passing GitHub Actions run on this repository, or you build them yourself (below). Nothing is published anywhere else. GitHub puts each download into a ZIP of its own: open that one first, and the package is inside.

## 1. Unpack and check the copy

**Windows.** Extract the whole zip to a folder you control (not into another project). In PowerShell, in that folder:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\smoke-windows.ps1 -VerifyOnly
```

It checks every file against `SHA256SUMS.json` and launches nothing. `-ExecutionPolicy Bypass` applies to that one command only. Windows may warn that the app is unsigned; only run a copy you built or got from this repository's own CI. More in the package's `PORTABLE-READ-ME.md`.

**Linux and the Pi.** Unpack with `tar` (a zip tool can drop the run permissions):

```sh
tar -xzf LIMINAL-OS-Closing-Shift-<version>-linux-<arch>.tar.gz
cd LIMINAL-OS-Closing-Shift-<version>-linux-<arch>
./liminal-os
```

To check the copy, run `node scripts/package-linux.js --verify <folder>` from a source checkout. The archive itself is reproducible: building the same commit gives the same bytes, so `sha256sum` of your own build should match the CI artifact's (see [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md)).

## 2. First run

The window opens on the colony map. Your worlds, agents and settings live in your user profile, not in the app folder, so you can replace the folder with a newer version and keep everything:

- Windows: `%APPDATA%\liminal-os-closing-shift-2d`
- Linux and the Pi: `~/.config/liminal-os-closing-shift-2d`

Set `LIMINAL_2D_PROFILE` to a folder to use a separate profile (for a test, say).

## 3. Give your agents a real model

Agents do nothing until you give them a model. Open **Command Mode** and add an agent with one of:

- **Claude Code**, using your own subscription: install Claude Code ([setup](https://code.claude.com/docs/en/setup)), run `claude` once in a terminal to sign in, and make sure `claude` is on your PATH. Each turn starts a fresh `claude` process, so a turn takes some seconds.
- **Ollama**, on this computer only: install Ollama, pull a model (for example `ollama pull qwen3:8b`), and turn its cloud features off ([Ollama FAQ](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features)). The app only talks to Ollama at 127.0.0.1.
- **An OpenAI-compatible server** on this computer, or a remote one over HTTPS if you allow it; its key comes from an environment variable you name, never from the app's files.
- **Scripted** (not AI): a labelled demo crew that runs fixed steps, for trying the app without a model.

Every file write and plugin call waits for your approval, and so does every check run unless you turn asking off for that check. **Stop All** stops every agent at once.

Without graphics, the same harness runs from a source checkout: `npm run harness -- help` lists the commands, and `npm run harness -- smoke --provider claude-code` checks a real model end to end.

## 4. Optional extras

- **Worker machines** (a Pi or a second PC running model calls for your colony): [WORKERS.md](WORKERS.md).
- **Plugins** (agent tools, professions, workflows, themes) from the catalog in the Plugin Store, or a folder you pick: [PLUGIN_SDK.md](PLUGIN_SDK.md).
- **Comfort and display** (motion, effects, light, size, sound cues): press `?` in the app.

## 5. Back up and restore

**Maintenance → Open Time Machine** makes a backup of the current world in one file: agents, tasks, memories, workflows and the files in project workspaces, sealed with a passphrase if you want. Git history is not in it. What is in a backup, when one is made and how to bring back a single file: [Backups and the Time Machine](infinity/BACKUPS.md).

Restore always goes into a new profile folder and never touches the world it came from:

```sh
node scripts/restore-backup.js <backup file or older backup folder> <new-profile-folder>
```

A backup is treated as untrusted: one with a changed database layout is refused, and a restored colony starts with nothing armed (unfinished tasks cancelled, approvals void, remote models switched to local only, plugins, checks and worker links removed). Turn back on what you still want.

## 6. Upgrade and remove

- **Upgrade:** the Electron **System Update Center** (Desktop or Midnight district) checks for a public stable release on demand, not on startup, and identifies the exact platform archive where published. See [SYSTEM_UPDATE.md](SYSTEM_UPDATE.md) for the manual download and local checksum process. Close the app and workers, back up your worlds, separate project files and profile, unpack the verified new version beside the old one and test a disposable profile first. Worlds upgrade their databases in place on first open; an older app refuses a world a newer one has upgraded. Do not overwrite an existing installation or reopen upgraded data with the old app.
- **Remove:** delete the app folder. To remove your data too, delete the profile folder above, and `~/.liminal-worker` on a worker machine (or run `liminal-worker forget`).

## 7. Build the packages yourself

From a source checkout with Node.js 24 (`npm ci` first):

- Linux: `npm run package:linux`, then `node scripts/release-check.js archive release/<folder>` for the reproducible `.tar.gz`.
- A Pi package from an x64 Linux machine: `node scripts/package-linux.js --arch arm64 --electron-dist <checksum-verified Electron linux-arm64 folder>`.
- Windows (on Windows): `npm run package:win`, then `node scripts/release-check.js archive release/<folder>` for the reproducible `.zip`; see `docs/M6-packaging.md` for the Windows smoke steps.

`npm run release:check` checks that the versions agree, audits licences, and builds the package of the system it runs on (Linux or Windows) twice to prove the build repeats.
