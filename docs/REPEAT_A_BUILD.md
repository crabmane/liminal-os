# Make the same files on your own computer

The hosted runs build the packages. This page shows how to build them again yourself and see that the bytes are the same, so that nobody has to take the hosted machines on trust. Nothing here installs the app, changes a profile or publishes anything.

Use a passing run on `main`. A run on a pull request builds a merge commit that is not on any branch, so its files differ from a build of the branch.

Work in a fresh clone at the run's commit. A clone made before 2026-12-23 on Windows may still have rewritten line ends, and those are other bytes.

    git clone https://github.com/crabmane/liminal-os.git
    cd liminal-os
    git checkout COMMIT-OF-THE-RUN

## The main app (Windows or Linux)

You need Node.js 24, the same kind of processor as the package, and the internet for `npm ci`.

1. From the run "Windows acceptance" or "Linux acceptance", download the package artifact and open the outer ZIP that GitHub puts around it.
2. Print the SHA-256 of the file inside: `Get-FileHash FILE` on Windows, `sha256sum FILE` on Linux.
3. In the clone, run `npm ci`, then `node scripts/install-electron.js`, then `npm run release:check`.
4. Compare its `archiveSha256` with the number from step 2. They must be the same, and `problems` must be empty.

If the numbers differ, compare Node.js versions first: the run's log prints its own (`node: v24…`), and another release may compress a file differently. The checksum file in both packages (`SHA256SUMS.json`) then tells whether any file inside differs.

## The Godot edition (all four archives, on Windows, Linux or a Mac)

You need Python 3 (3.13 and 3.14 have been used), the official Godot 4.8 stable editor for your system, and its export templates, installed from the editor. `.github/workflows/godot.yml` holds the SHA-512 of each download.

1. From the run "Godot preview builds", download the artifact `liminal-os-godot-preview` and unpack it into an empty folder.
2. Check the four archives against the number on the run's summary page:

       python3 editions/godot/tests/verify_godot_release.py FOLDER --manifest-sha256 NUMBER

3. Export them again and compare:

       python3 editions/godot/tests/second_machine_compare.py EDITOR FOLDER --own-machine

It exports the commit's files for all four systems, which takes a few minutes, and ends with `GODOT_SECOND_MACHINE_OK` when all four have the same checksum. Otherwise it says which one differs and where. Leave every other export of this project until it has ended. The editor puts each macOS app together in one shared temporary folder, whichever project copy or account folder it runs from, so two exports at once spoil each other's macOS archive.

## What has been repeated so far

On 2026-12-23, on a cloud machine that is not one of GitHub's hosted runners:

| Files | Commit | Result |
| --- | --- | --- |
| Godot archives for Linux x64, Linux ARM64, Windows x64 and macOS | `62ddd5c` on `main` | The same four checksums |
| Main app, Linux x64 `.tar.gz` | `62ddd5c` on `main` | The same checksum |
| Main app, Windows x64 `.zip` | the test merge of `898e126` | The same checksum, once the line ends that the hosted Windows checkout had rewritten were rewritten here too. The rewriting is stopped since then |
| Main app, Windows x64 `.zip` | the test merge of `8504592` | The same checksum, from an ordinary checkout |
| Main app, Linux ARM64 `.tar.gz`, first made on a hosted machine with an ARM processor | the test merge of `8504592` | The same checksum, from a machine with an Intel processor |

A person has not done this on a computer of their own yet. On a computer with an ARM processor, use a commit that has `import_s3tc_bptc=true` in `editions/godot/project.godot`: before it, the editor for ARM refused to make the macOS app. Since then the exported files are the same from the editors for Intel and for ARM, the second one run under emulation; the hosted check does the same on a real ARM machine.
