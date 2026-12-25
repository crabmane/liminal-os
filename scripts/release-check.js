#!/usr/bin/env node
'use strict';
// Release checks (M13). Nothing here publishes, tags or uploads anything: it only checks that a
// release could be made, and made again with the same bytes.
//
//   node scripts/release-check.js                  versions, licenses and repro
//   node scripts/release-check.js versions         package.json, package-lock.json and the top of
//                                                  docs/BUILD_STATUS.md name the same version
//   node scripts/release-check.js licenses [--write]
//                                                  every lockfile package has an allowed licence; only
//                                                  the exact approved runtime dependency may ship, and
//                                                  docs/THIRD_PARTY_LICENSES.md matches the lockfile
//                                                  (--write makes it again)
//   node scripts/release-check.js repro            makes this system's portable folder twice from
//                                                  this tree (Linux or Windows), compares every
//                                                  file, then archives both and compares the
//                                                  archives byte for byte
//   node scripts/release-check.js archive <folder> writes <folder>.tar.gz with sorted names, one
//                                                  fixed time, no owners, and the same modes
//                                                  whatever the umask (Linux, GNU tar); for a
//                                                  Windows portable folder it checks every file
//                                                  first and writes <folder>.zip (any system)
//
// repro and archive also name the project's files whose line ends the checkout rewrote: a package
// with such files cannot be made again on another machine.
//
// The archive time is SOURCE_DATE_EPOCH when set, otherwise the time of the checked-out commit.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const { writeZip } = require('./zip');
const win = require('./package-win');
const runtime=require('./runtime-dependencies');

const ROOT = path.resolve(__dirname, '..');
const MANIFEST = 'SHA256SUMS.json';
const ALLOWED = new Set(['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'BlueOak-1.0.0', '0BSD']);
// Notices the portable folder must carry: the app's own licence, Electron's, and Chromium's (which
// covers Chromium, Node.js and the third-party code built into them).
const NOTICES = ['LICENSE', 'LICENSES.chromium.html', 'resources/app/LICENSE'];
const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

function versions(root = ROOT) {
  const problems = [];
  const pkg = json(path.join(root, 'package.json')), lock = json(path.join(root, 'package-lock.json'));
  const status = fs.readFileSync(path.join(root, 'docs', 'BUILD_STATUS.md'), 'utf8').match(/^## v(\S+)/m)?.[1];
  for (const [where, v] of [['package-lock.json', lock.version], ['package-lock.json packages[""]', lock.packages?.['']?.version], ['docs/BUILD_STATUS.md', status]])
    if (v !== pkg.version) problems.push(`${where} says ${v ?? 'nothing'}, package.json says ${pkg.version}.`);
  return { version: pkg.version, problems };
}

function auditLock(lock) {
  const rows = [], problems = [];
  for (const [key, p] of Object.entries(lock.packages || {})) {
    if (!key) continue;
    const row = { name: key.replace(/^node_modules\//, '').replace(/\/node_modules\//g, ' > '), version: p.version, license: p.license || null, dev: p.dev === true };
    rows.push(row);
    if (!row.dev && !(key==='node_modules/ws'&&runtime.approvedLockRow(p)&&lock.packages?.['']?.dependencies?.ws===runtime.pin.version&&Object.keys(lock.packages[''].dependencies).length===1)) problems.push(`${row.name} ${row.version} would ship with the app; only the exact approved pinned runtime package may ship, so review it first.`);
    if (!row.license) problems.push(`${row.name} ${row.version} names no licence.`);
    else if (!ALLOWED.has(row.license)) problems.push(`${row.name} ${row.version} is under ${row.license}, which is not on the allowed list (${[...ALLOWED].join(', ')}).`);
  }
  const declared=lock.packages?.['']?.dependencies;
  if(declared&&Object.hasOwn(declared,'ws')&&!rows.some(r=>!r.dev&&r.name==='ws'))problems.push('Declared ws runtime package is missing from the lockfile.');
  rows.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  return { rows, problems };
}

function notice(rows, electron) {
  const ws=rows.find(r=>!r.dev&&r.name==='ws'&&r.version===runtime.pin.version);
  const lines = [
    '# Third-party licences',
    '',
    'Made by `node scripts/release-check.js licenses --write` from `package-lock.json`; `npm test` fails if this file falls behind it.',
    '',
    '## What ships in a release package',
    '',
    '| Part | Licence | Notice in the package |',
    '|---|---|---|',
    '| LIMINAL OS (this repository, including its pixel art, icon, sounds made at run time and catalog plugins) | MIT | `resources/app/LICENSE` |',
    `| Electron ${electron} | MIT | \`LICENSE\` |`,
    '| Chromium, Node.js and the third-party code built into them, as distributed with Electron | Various (BSD-3-Clause, MIT, Apache-2.0 and others) | `LICENSES.chromium.html` |',
    ...(ws?[`| ws ${ws.version} | MIT | \`resources/app/node_modules/ws/LICENSE\` (macOS: Contents/Resources/app/node_modules/ws/LICENSE) |`]:[]),
    '',
    (ws?'The exact reviewed ws package is the only npm runtime package shipped; optional native peers are not shipped.':'No npm package is copied into a release package: every package in the lockfile is a development tool.')+' The app uses system fonts and draws its own art, so no font, image or sound from anyone else ships.',
    '',
    '## Development tools (not shipped)',
    '',
    '| Package | Version | Licence |',
    '|---|---|---|',
    ...rows.filter(r=>r.dev).map(r => `| ${r.name} | ${r.version} | ${r.license} |`),
    '',
  ];
  return lines.join('\n');
}

function licenses(root = ROOT, { write = false } = {}) {
  const lock = json(path.join(root, 'package-lock.json'));
  const { rows, problems } = auditLock(lock);
  const electron = lock.packages?.['node_modules/electron']?.version;
  const text = notice(rows, electron), doc = path.join(root, 'docs', 'THIRD_PARTY_LICENSES.md');
  if (write) fs.writeFileSync(doc, text);
  // A Windows checkout may turn the file's line endings into CRLF (core.autocrlf); compare the text.
  else if (!fs.existsSync(doc) || fs.readFileSync(doc, 'utf8').replace(/\r\n/g, '\n') !== text) problems.push('docs/THIRD_PARTY_LICENSES.md does not match the lockfile; run node scripts/release-check.js licenses --write.');
  return { packages: rows.length, licences: [...new Set(rows.map(r => r.license))].sort(), problems };
}

function packageNotices(folder) {
  const pkg=json(path.join(folder,'resources','app','package.json'));
  const notices=runtime.declared(pkg)?[...NOTICES,'resources/app/node_modules/ws/LICENSE','resources/app/THIRD_PARTY_LICENSES.md']:NOTICES;
  return notices.filter(f => !fs.existsSync(path.join(folder, f))).map(f => `The package has no ${f}.`);
}

// What the packagers copy out of the repository. A checkout that rewrote the line ends of these files
// (Git for Windows does where nothing tells it otherwise) makes a package that works, but whose bytes
// are not the commit's, so nobody can make the same archive on another machine.
const OWN = /^(resources\/app\/|PORTABLE-READ-ME\.md$|smoke-windows\.ps1$)/;
function lineEnds(folder) {
  const manifest = path.join(folder, MANIFEST);
  if (!fs.existsSync(manifest)) return [];
  const changed = json(manifest).files.map(r => r.file).filter(f => OWN.test(f)&&!f.startsWith('resources/app/node_modules/ws/')).filter((f) => {
    const bytes = fs.readFileSync(path.join(folder, ...f.split('/')));
    return !bytes.includes(0) && bytes.includes('\r\n');
  });
  if (!changed.length) return [];
  const more = changed.length > 3 ? ` and ${changed.length - 3} more` : '';
  return [`This checkout has other line ends than the commit in ${changed.slice(0, 3).join(', ')}${more}, so the archive is not the one another machine makes. Package from a fresh clone.`];
}

function compareManifests(a, b) {
  const diffs = [];
  for (const k of ['format', 'platform', 'arch', 'appVersion', 'electronVersion']) if (a[k] !== b[k]) diffs.push(`${k}: ${a[k]} / ${b[k]}`);
  const A = new Map(a.files.map(r => [r.file, r])), B = new Map(b.files.map(r => [r.file, r]));
  for (const [file, r] of A) {
    const s = B.get(file);
    if (!s) diffs.push(`only in the first: ${file}`);
    else if (r.sha256 !== s.sha256 || r.bytes !== s.bytes || r.executable !== s.executable) diffs.push(`differs: ${file}`);
  }
  for (const file of B.keys()) if (!A.has(file)) diffs.push(`only in the second: ${file}`);
  return diffs;
}

function cleanEnv() {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_')) delete env[k];
  return env;
}
function sourceEpoch(root = ROOT) {
  const set = process.env.SOURCE_DATE_EPOCH;
  if (set !== undefined) {
    if (!/^\d{1,12}$/.test(set)) throw Error('SOURCE_DATE_EPOCH must be whole seconds.');
    return Number(set);
  }
  try { return Number(execFileSync('git', ['-C', root, 'log', '-1', '--format=%ct'], { env: cleanEnv(), encoding: 'utf8' }).trim()); }
  catch { throw Error('Set SOURCE_DATE_EPOCH or run from a git checkout, so the archive has a fixed time.'); }
}

function described(out) {
  return { archive: out, bytes: fs.statSync(out).size, sha256: crypto.createHash('sha256').update(fs.readFileSync(out)).digest('hex') };
}

// The Windows folder says what it is in its own checksum file. Every file is checked against that
// before any goes into the ZIP, so a folder that was changed after it was made is never archived.
function isWindowsFolder(dir) {
  const manifest = path.join(dir, MANIFEST);
  return fs.existsSync(manifest) && json(manifest).platform === 'win32';
}
function archiveZip(dir, epoch) {
  const out = dir + '.zip';
  if (fs.existsSync(out)) throw Error(`${path.basename(out)} already exists; nothing was overwritten.`);
  win.verifyPortable(dir);
  writeZip({ out, root: dir, folder: path.basename(dir), files: win.shared.files(dir), epoch });
  return described(out);
}

async function archive(folder, epoch) {
  if (!Number.isInteger(epoch) || epoch < 0) throw Error('The archive needs a fixed time.');
  const dir = fs.realpathSync(folder), out = dir + '.tar.gz';
  if (isWindowsFolder(dir)) return archiveZip(dir, epoch);
  if (process.platform !== 'linux') throw Error('The Linux release archive is made on Linux with GNU tar.');
  if (fs.existsSync(out)) throw Error(`${path.basename(out)} already exists; nothing was overwritten.`);
  const tar = spawn('tar', ['--sort=name', `--mtime=@${epoch}`, '--owner=0', '--group=0', '--numeric-owner', '--mode=u=rwX,go=rX',
    '--pax-option=exthdr.name=%d/PaxHeaders/%f,delete=atime,delete=ctime', '--format=pax',
    '-cf', '-', '-C', path.dirname(dir), path.basename(dir)], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...cleanEnv(), LC_ALL: 'C', TZ: 'UTC' } });
  let err = '';
  tar.stderr.on('data', d => { err += d; });
  const exited = new Promise((resolve) => tar.on('close', resolve));
  const tmp = out + '.part';
  try {
    await pipeline(tar.stdout, zlib.createGzip({ level: 9 }), fs.createWriteStream(tmp, { flags: 'wx', mode: 0o644 }));
    const code = await exited;
    if (code !== 0) throw Error('tar failed: ' + err.trim());
    fs.renameSync(tmp, out);
  } finally { fs.rmSync(tmp, { force: true }); }
  return described(out);
}

async function repro(root = ROOT) {
  const system = { linux: 'linux', win32: 'win' }[process.platform];
  if (!system) throw Error('The reproducibility check makes the Linux or the Windows package, so it runs on one of those.');
  const { assemblePortable } = system === 'win' ? win : require('./package-linux');
  const pkg = json(path.join(root, 'package.json'));
  const name = `LIMINAL-OS-Closing-Shift-${pkg.version}-${system}-${process.arch}`;
  const release = path.join(root, 'release');
  fs.mkdirSync(release, { recursive: true });
  const epoch = sourceEpoch(root);
  const runs = [path.join(release, `.repro-${process.pid}-1`), path.join(release, `.repro-${process.pid}-2`)];
  try {
    const built = [];
    for (const dir of runs) {
      fs.mkdirSync(dir);
      const out = assemblePortable({ projectRoot: root, arch: process.arch, electronDist: path.join(root, 'node_modules', 'electron', 'dist'), output: path.join(dir, name) });
      built.push({ manifest: json(path.join(out.output, MANIFEST)), notices: [...packageNotices(out.output), ...lineEnds(out.output)], archive: await archive(out.output, epoch) });
    }
    const problems = [...built[0].notices, ...compareManifests(built[0].manifest, built[1].manifest)];
    if (built[0].archive.sha256 !== built[1].archive.sha256) problems.push('The two archives differ although every file matched.');
    return { files: built[0].manifest.files.length, epoch, archiveSha256: built[0].archive.sha256, archiveBytes: built[0].archive.bytes, problems };
  } finally {
    for (const dir of runs) fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function cli(args) {
  const [cmd = 'all', ...rest] = args;
  if (cmd === 'versions') return versions();
  if (cmd === 'licenses') return licenses(ROOT, { write: rest.includes('--write') });
  if (cmd === 'repro') return repro();
  if (cmd === 'archive' && rest.length === 1) return { ...await archive(rest[0], sourceEpoch()), problems: lineEnds(rest[0]) };
  if (cmd !== 'all') throw Error('Usage: node scripts/release-check.js [versions | licenses [--write] | repro | archive <folder>]');
  const v = versions(), l = licenses(), r = await repro();
  return { version: v.version, packages: l.packages, licences: l.licences, files: r.files, archiveSha256: r.archiveSha256, problems: [...v.problems, ...l.problems, ...r.problems] };
}

if (require.main === module) {
  cli(process.argv.slice(2)).then((r) => {
    console.log(JSON.stringify(r, null, 2));
    if (r.problems?.length) process.exitCode = 1;
  }, (e) => { console.error(e.message); process.exitCode = 1; });
}
module.exports = { versions, auditLock, notice, licenses, packageNotices, lineEnds, compareManifests, sourceEpoch, archive, repro, ALLOWED };
