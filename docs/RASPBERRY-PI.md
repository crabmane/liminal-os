# LIMINAL OS on a Raspberry Pi 5

The 2D Electron workspace targets 64-bit Raspberry Pi OS. It uses the same maps, local storage and agent tools as the Linux desktop edition.

**Status:** the arm64 build is made and tested on GitHub's hosted Linux arm64 runner (tests, the scripted rehearsal, the packaged folder and the window test against it, under a virtual display). It has **not yet been run on a real Raspberry Pi 5**. The display driver, frame rate and memory on real Pi hardware are still unchecked.

## Lightweight Godot 2D (separate edition)

The existing Godot 4 2D ARM64 preview uses the GL Compatibility renderer
and embeds its game data. This does not install a second database or
change the Godot profile. It is a separate edition from Electron and 3D;
the existing Electron setup instructions below are not prerequisites.

Use the **64-bit** desktop OS; `uname -m` should report `aarch64`. If
the ARM64 preview is available from a passing build, download the matching
`LIMINAL-OS-Godot-linux-arm64.zip` and `SHA256SUMS.txt` from the same
run, verify its entry, unpack and launch the actual binary:

```sh
# Only the exact ARM64 archive, with one canonical checksum entry.
# Stop the launch sequence if the line is absent, duplicated or invalid.
checksum=$(awk '$2 == "LIMINAL-OS-Godot-linux-arm64.zip" {
    n++; if (length($1) == 64 && $1 !~ /[^0-9a-f]/ && $0 == $1 "  " $2) line=$0
} END {if (n != 1 || line == "") exit 1; print line}' SHA256SUMS.txt) &&
printf '%s\n' "$checksum" | sha256sum --check - &&
unzip LIMINAL-OS-Godot-linux-arm64.zip -d liminal-godot &&
(
    cd liminal-godot &&
    chmod u+x LiminalOS.arm64 &&
    ./LiminalOS.arm64 -- --pi-lightweight
)
```

The explicit `--pi-lightweight` user argument caps the app at **30 FPS**
(or retains a lower already configured cap), activates its existing Low
effects in all four 2D views, and locks that setting for the session.
This is a cap, **not a benchmark or guarantee of 30 FPS**. The settings
panel describes it; start without the argument to return to saved
preferences. Navigation, task timestamps, tools and local profile remain
the same. The flag neither enables a provider nor changes OS, GPU,
firmware, or network settings. It also works for the x64 preview and
source runs with Godot 4.8 (`godot --path editions/godot -- --pi-lightweight`).

Physical Pi 5/4, graphics driver, measured CPU/RAM/frame times and
sustained thermal behavior are still unverified. For a blank window, first
check the extracted binary architecture, checksum and desktop session;
do not change the kernel or bypass security just to try this Godot preview.

## What you need

- Raspberry Pi 5 (4 GB or more is the safer choice).
- Raspberry Pi OS **64-bit with desktop** (Trixie or Bookworm). The 32-bit OS will not work, because Electron's Linux build for the Pi is arm64.
- About 600 MB free for the portable build.

## Way 1: the portable build (no Node.js needed)

1. Get `LIMINAL-OS-Closing-Shift-<version>-linux-arm64.tar.gz`, either from the **linux-arm64** artifact of a passing Linux workflow run on GitHub, or by building it yourself (Way 3).
2. Unpack it with `tar` (a zip tool can drop the run permissions):

   ```sh
   tar -xzf LIMINAL-OS-Closing-Shift-*-linux-arm64.tar.gz
   cd LIMINAL-OS-Closing-Shift-*-linux-arm64
   ./liminal-os
   ```

3. To check the copy is whole: `node scripts/package-linux.js --verify <folder>` from a source checkout, or compare files with `SHA256SUMS.json` in the folder.

### Low-power 2D launcher

Quit any running LIMINAL OS window first. In the unpacked ARM64 folder, use your normal desktop account and Python 3. No extra Python packages are needed.

```sh
python3 liminal_pi.py --check
python3 liminal_pi.py
```

The first command checks the system architecture, desktop environment variables, user, executable permissions, Electron header and app entry point. It does not open a window or verify the graphics driver. The second starts the app. The normal `./liminal-os` launcher works without Python.

**Comfort and display** shows a low-power notice and holds three settings for this run. Less motion and Low effects keep Palm Court still. Night lighting avoids the daylight filter. The maps skip building hidden clouds, stars, glints, light pools and dust. You can still use the districts, local floor, transit and station tools. Size, sound, idle delay and pins still save as usual.

Station Finder searches the entire existing catalog but renders only 25 matching rows at a time. Previous/Next matches or Page Up/Page Down reach other pages; the arrow keys still select and wrap across the full result set. The count reports the complete match total and displayed range. The source DOM fixture verifies all 1,000 synthetic crew results are reachable with no more than 25 mounted rows, including keyboard and pointer navigation. This limits list rendering work; it is not a measured Pi memory, latency or FPS result. Native assistive technology remains unverified.

Source evidence: detached `eb7088c356428201fd25adc4b6114734e19e14b7`, tree `8c3fdc349bf2fd5dcdde6b30e9aa07efd9cbf6ae`. Focused Finder, shortcut and Pi low-power fixtures: 11/11. Independent exact review: 7/7 focused plus 1,003-row full-order, partial-page, ARIA, stale modal/world/trip negative fixture. Full source (default optional-fixture settings): 1,690 tests, 1,640 passed, 31 skips, 19 existing Discord local AF_UNIX listen EPERM sandbox failures; offline CORE rehearsal exit 0. No native renderer or physical Pi performance claim.

While the window is hidden or Palm Court is showing, low power skips clock updates and periodic colony refreshes. On return the clock catches up and the map requests one fresh reading if needed. Agent work continues and approval requests can still wake Palm Court. With less motion, the train updates at stops.

- To restore your usual settings, quit and run `./liminal-os` or `python3 liminal_pi.py --standard`.
- If the driver has trouble, try `python3 liminal_pi.py --software`. Software drawing may increase CPU use.
- For a device trial, use `python3 liminal_pi.py --report`. Try the same route with `python3 liminal_pi.py --standard --report` after quitting. Each run writes a private `liminal-pi-*.jsonl` file in your home folder. The terminal prints its path.
- Reports record page size, requested options, elapsed time, system memory and thermal zone 0 when readable, and the launcher exit code on normal completion. Up to 60 samples are taken five seconds apart. The app stays open after sampling. Nothing is uploaded. The report also samples the launched process tree when Linux exposes it. No process names, IDs, command lines or environment variables are logged.

| Measurement | How to read it |
| --- | --- |
| `tree_processes` | Count of visible processes under the launcher, including Electron and any child tools running as your user. |
| `tree_rss_MiB` | Sum of their resident memory. Shared pages can count more than once. This is not unique RAM usage. |
| `tree_cpu_pct` | CPU time used since the previous sample by processes present in both readings. One fully occupied core is 100%. The first sample has no CPU reading. |

Short-lived or inaccessible processes can be missed. Missing values are unknown. The first sample can catch the shell before Electron has started. These figures do not measure frames per second or watts.

For a first device check, visit the Archive, switch to Local view with C, open the Passage Gate, then preview Palm Court and wake it. Reopen with the standard launcher and confirm that your original lighting and motion choices return.

### Compare two runs offline

After quitting the app, pass one or two report paths to the launcher. Substitute the actual paths it printed. This also works over SSH on Linux without a running desktop.

```sh
python3 liminal_pi.py --summarize ~/liminal-pi-FIRST.jsonl
python3 liminal_pi.py --summarize ~/liminal-pi-FIRST.jsonl ~/liminal-pi-SECOND.jsonl
```

For a useful comparison, run the same route on the same Pi and build, with the same background apps and rendering choice. Try low power first and standard second. Keep both runs open for five minutes to collect 60 samples each. The summary lists peak resident memory, mean sampled CPU, lowest available system RAM and peak thermal zone 0 temperature. Counts in parentheses show how many readings went into each figure. Older reports will have gaps. `n/a` means there is no usable value.

**B − A** subtracts the first report from the second. A positive CPU difference means the second run used more CPU, in percentage points. Differences require two successful exits, equal page sizes and software rendering requests, and at least two samples with equal counts and timestamps within one second of each other. Each metric needs readings at matching positions. The tool cannot check whether the device, saved settings or route were the same.

### Choose a display profile at launch

Run `python3 liminal_pi.py --check --auto` to preview the choice without opening the app. Use `python3 liminal_pi.py --auto` to make the choice at launch. Each launch takes a fresh reading and keeps its choice for the whole session.

The automatic option uses your saved display settings when **at least 2,048 MiB of system memory is available** and thermal zone 0 reports a recognized processor temperature **above 0°C and below 65°C**. Otherwise it selects low power, including when a reading is missing. These are provisional startup targets pending Pi measurements. The launcher does no thermal control. Without either `--auto` or `--standard`, you always start in low power.

### App menu and desktop sign-in

Both shortcuts start off. Keep the extracted folder somewhere permanent under your control. From a terminal there, as your usual desktop user, run either or both setup commands. The shortcuts use `/usr/bin/python3`.

```sh
python3 liminal_pi.py --menu on
python3 liminal_pi.py --autostart on --auto
python3 liminal_pi.py --status
```

The first adds **LIMINAL OS** to your app menu in low power. The second asks a desktop that supports [XDG autostart](https://specifications.freedesktop.org/autostart/latest/) to open the app at sign-in with automatic display selection. It leaves system login, boot services and the headless worker alone. You can use `--auto` or `--standard` with either shortcut and optionally add `--software`. Reports require a manual launch.

`--status` shows the two files and their launch options. It cannot verify whether the desktop honors them. The default folders are `~/.local/share/applications` and `~/.config/autostart`. Absolute `XDG_DATA_HOME` and `XDG_CONFIG_HOME` override those base directories.

To change a shortcut's options, turn it off first, then enable it again. Remove both before moving or deleting this build. You can remove them over SSH with the same account and XDG paths.

```sh
python3 liminal_pi.py --autostart off
python3 liminal_pi.py --menu off
```

The launcher leaves edited entries, links and entries for a different copy in place. Inspect the reported path if it refuses a change.

## Way 2: from source

Needs Node.js 24 and git. Raspberry Pi OS ships an older Node, so install Node 24 first: the **Linux ARM64** build from [nodejs.org](https://nodejs.org/en/download), or NodeSource's `setup_24.x` package.

```sh
git clone https://github.com/crabmane/liminal-os.git
cd liminal-os
./setup-linux.sh      # npm ci, fetches Electron for this machine, runs the tests
./start-liminal.sh
```

For the same temporary display settings from a Linux checkout, run `LIMINAL_LOW_POWER=1 ./start-liminal.sh`.

## Way 3: build the portable folder yourself

On the Pi, after Way 2's setup: `npm run package:linux`. The folder lands in `release/`. Then pack it with `tar -czf`.

From another Linux machine, pass a downloaded and checksum-verified Electron linux-arm64 folder: `node scripts/package-linux.js --arch arm64 --electron-dist <unzipped-electron-folder>`.

## Optional: talk to the crew

- **Local Ollama:** Ollama has a Linux arm64 build (`curl -fsSL https://ollama.com/install.sh | sh`, see [Ollama's Linux docs](https://docs.ollama.com/linux)). The Pi runs models on its CPU, so pick a small model (a few billion parameters or fewer) and expect replies to take a while. The app never installs or pulls models; you choose one you already have.
- **Claude Code:** the native installer supports Linux ARM64 and needs 4 GB of RAM or more (`curl -fsSL https://claude.ai/install.sh | bash`, see [Claude Code setup](https://code.claude.com/docs/en/setup)). Sign in once in a terminal; the app then finds `claude` on your PATH.

## Use the Pi as a worker for a colony on another computer

The Pi can run model calls for a colony on your PC instead of running the whole app. Open the link and make a join code in that colony's **Relay Tower**, then in the portable folder on the Pi run `./liminal-worker join LW1.…` once and `./liminal-worker run` to start. It needs no open desktop session, so it can run over SSH or as a service (the libraries the app needs must still be installed). The Pi offers whatever it has: Ollama models (above), its own Claude Code, or the scripted demo. How it works and how it is secured: `docs/WORKERS.md` in a source checkout.

## Troubleshooting

**The window is blank, black or garbled.** Chromium (inside Electron) has had drawing problems on kernels that use 16K memory pages, and the Pi 5's default kernel does. Both launchers print a note when the page size is not 4K. To switch to the 4K kernel, add this line to `/boot/firmware/config.txt` and reboot (see [Raspberry Pi kernel docs](https://www.raspberrypi.com/documentation/computers/linux_kernel.html)):

```
kernel=kernel8.img
```

**Graphics errors (GBM, GLES, EGL) or crashes on start.** Draw without the graphics card:

```sh
LIMINAL_GPU=off ./liminal-os        # portable build
LIMINAL_GPU=off ./start-liminal.sh  # from source
```

The town is drawn with SVG, so it stays usable without the GPU. Once the window opens, **Comfort and display** (in the station tools) can keep this choice for you ("Draw without the graphics card", used from the next start), and **Effects: Low** stops the light pools, dust and every animation, which saves the Pi's processor. Night light costs least; Dusk and Day brighten the map with a filter.

**"The SUID sandbox helper binary was found, but is not configured correctly."** Give Chromium's sandbox helper its permissions once, inside the app folder (`node_modules/electron/dist` when running from source):

```sh
sudo chown root:root chrome-sandbox
sudo chmod 4755 chrome-sandbox
```

Do not turn the sandbox off with `--no-sandbox`.

## Still needs a real Pi

- A first launch on Raspberry Pi OS (Wayland desktop), with and without `kernel=kernel8.img`.
- Launch from the app menu, sign out and back in with autostart enabled, then disable it and confirm it stays closed at the next sign-in. Compare `--check --auto` with the readings in a manual `--auto --report` run.
- Whether the GPU path works or `LIMINAL_GPU=off` is needed.
- Frame feel while walking, memory use, and an Ollama reply time with a small model.
- A worker run: `./liminal-worker join` and `run` on the Pi against a colony on another computer (proven only between processes on one Linux x64 machine so far).

### Verified lightweight preview evidence

Exact source 39541c048c6662bdf51091633084635d918e4b6f,
tree 7128e8539f8d5b925d378ecb2d0cfa1d63f290d5, preserved
37144bbd47bf1011852ee363444468bd5c0c27f7. Author and independent
actual Godot 4.8 standard/30/17/normal caps and existing mall/worker
journeys passed; default and explicit Pi main entries succeed, typo
and mixed worker options refuse. Independent twenty seeded profile
source/mounted cases and sixteen main entries preserve saved Low/Full
settings and note bytes/mtime, no writer residue; normal0/17 and
opt-in30/17/120→30. The explicit cap and all four views' Low effects
are disclosed, and the locked control cannot persist. Both authors'
ARM64-preset data PCKs mounted via x64 editor (not ARM64 execution),
new source scripts excluded. Root combined source four cap runs, actual
entry/refusal and isolated worker line pass. No measured rendered FPS,
processor load, thermal or native Pi claim.

An independently repeated **standalone ARM64 archive** at the exact
source above was produced with the repository's official hash-pinned
Godot 4.8 template bundle and existing packers. Verified official
SHA-512 bundle (1,351,038,273 bytes), extracted trusted ARM template
SHA-256 db7d7d06119746bfc039cf647f54cf751326271d172c1a9c668e74eaac99d15b.
Two independently exported ELF and normalized ZIP bytes compare equal:
archive 30,871,134 bytes SHA-256
39729049238d5760cbb1188a7e3ddb2fd2510dfa7c21bc816fc140e17bde44f2;
ELF 71,948,176 bytes SHA-256
676c053e0de453f4573aa068786a65b963bda8e7af47c45082e69ed5ecafa892,
actual ELF64 AArch64 interpreter /lib/ld-linux-aarch64.so.1.
Moved extraction verifies manifest, ZIP CRC, four members and original
notices, executable mode 0755; embedded data section 3,731,348 bytes,
SHA-256 37696ec098f61686386f75dc82704c594150c1573e0814f901b0c9c82f2f2a98
matches the earlier exact data PCK. Extracted data runs lightweight and
default under available x64 Godot, malformed options refuse. No ARM64
emulator/sysroot is available on that host; the native ARM64 executable
has **not** been launched here. This is a private experimental preview
candidate, not a public stable release or physical Raspberry Pi 5
compatibility certification. The artifact relates to this exact
source, not a later combined candidate.
