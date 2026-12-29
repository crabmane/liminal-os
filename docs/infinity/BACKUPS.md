# Backups and the Time Machine

A backup is one file that holds one world: its databases and the files of its projects. **Maintenance → Open Time Machine**, the Station Finder and the Archive Warehouse in the city lead to the page.

## What is in it, and what is not

- **In:** every database of the world (agents, tasks, memories, workflows, the business departments, the city, your room) and the files in the project workspaces.
- **Not in, and counted on the page:** links, Git repositories (a restored project has its files and no history; branches that were never merged are not there), names that some systems cannot write, files over 2 GB, and files that changed while they were read.
- **Never covered:** the operating system, other programs, other worlds, and the app's own comfort and display choices.
- A world may take 20 GB. The free space is checked before anything is written.

## Sealed or not

A backup can be sealed with a passphrase of 12 characters or more. The passphrase is never saved: without it nobody can open the file, and nobody can help. An unsealed backup is still checked piece by piece, but anyone who has the file can read it, and nothing shows who wrote it.

## When one is made

By hand, every day or every week while the app is open, and before a newer version of the app changes a world's database. Kept are the newest 7, then one a week for 8 weeks, then one a month for 12 months, within the space you allow. Backups with a label or a pin are never rotated away. A second folder, such as an external disk or a folder another program syncs, can take a copy of each one; the copy is read back.

## Bringing something back

- **Look inside** writes nothing. It lists the projects, what was added, changed and lost since, and what a restore would switch off.
- **One file, one project, missing memories, chosen workflows** come into the world you are in. A safety backup is made first. Workflows arrive switched off. Files you made after the backup are kept.
- **The whole world** joins the World Directory as a new, paused world. Nothing in it can start by itself: unfinished tasks are cancelled, approvals are void, remote models are set to local only, plugins, checks and worker links are removed. The sandbox for checks stays on if it was on.

## Without the app

With Node.js 24 and this repository:

```
node scripts/restore-backup.js <backup file or older backup folder> <new profile folder>
```

The passphrase is asked for, or read from `LIMINAL_BACKUP_PASSPHRASE`; it is never an argument. Start the app with `LIMINAL_2D_PROFILE` set to the new folder. Backup folders made by earlier versions restore the same way.

## The file (version 3)

`src/core/vault.js` writes and reads it. A line `LIMINAL-BACKUP/3`, the length of a JSON header (4 bytes, big-endian), the header, then chunks of 1 MiB.

- **Sealed:** the key comes from the passphrase through scrypt (N 131072, r 8, p 1) with a random salt; each chunk is AES-256-GCM. The nonce is a random prefix, the number of the chunk and whether it is the last. **Not sealed:** each chunk ends with a SHA-256 of the same parts.
- The hash of the header is bound into every chunk, so a changed, moved, repeated or missing chunk is refused, and so is a file that ends early.
- Inside: for each file a small JSON record with its name and size, then its bytes; at the end a summary with the SHA-256 of every file. The order of the names is the same for every restore.
- The header can be read without the passphrase and holds only the date, the version of the app and whether the file is sealed.

Nothing is restored until the whole file was read and every check passed. A restore is built in a private folder beside its destination and renamed into place at the end.
