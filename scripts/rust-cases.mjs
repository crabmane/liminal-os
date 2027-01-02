// Records what the original JavaScript stores answer, for the native edition to be held to.
//   node scripts/rust-cases.mjs            writes editions/rust/cases/*.json
//   node scripts/rust-cases.mjs --check    fails when a file is out of date
// Every case runs the real class from src/ in a fresh temporary folder with a fixed clock and
// counted ids and random bytes. A step keeps the answer, or the exact words of the refusal. Steps that begin with
// "@" are not calls: they move the clock, reopen the store, change a file, or list what is on disk.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { colonyNameRanges } from './rust-cases/lib/colony-name-ranges.mjs';

process.env.TZ = 'America/Chicago'; // a zone with clock changes; the replay sets the same one
let now = 0, ids = 0, drawn = 0;
Date.now = () => now;
performance.now = () => 0;
crypto.randomUUID = () => '00000000-0000-4000-8000-' + (++ids).toString(16).padStart(12, '0');
crypto.randomBytes = (n) => Buffer.from((++drawn).toString(16).padStart(2 * n, '0'), 'hex');
syncBuiltinESMExports();
export const require = createRequire(import.meta.url);

const root = fileURLToPath(new URL('..', import.meta.url));
const out = path.join(root, 'editions/rust/cases');

function listing(dir, base = dir, found = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name), name = path.relative(base, p).split(path.sep).join('/');
    if (name.includes('.db')) continue;
    if (e.isDirectory()) { found.push([name + '/', null]); listing(p, base, found); } else found.push([name, fs.readFileSync(p, 'utf8')]);
  }
  return found;
}
function dump(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return Object.fromEntries(db.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()
      .map(({ name, sql }) => [name, { sql, rows: db.prepare(`SELECT * FROM "${name}"${/WITHOUT ROWID$/.test(sql) ? '' : ' ORDER BY rowid'}`).all() }]));
  } finally { db.close(); }
}
const fill = (v, saved) => {
  if (Array.isArray(v)) return v.map((x) => fill(x, saved));
  if (!v || typeof v !== 'object') return v;
  if (Object.keys(v).length === 1 && '$' in v) return v.$.split('.').reduce((at, k) => at?.[k], saved) ?? null;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x, saved)]));
};
const sorted = (list) => Object.fromEntries(list.sort((a, b) => (a[0] < b[0] ? -1 : 1)));

async function record({ open, call, cases }) {
  const made = [];
  for (const c of cases) {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-record-'))), saved = {}, steps = [];
    now = c.now ?? 1_767_000_000_000; ids = 0; drawn = 0;
    let subject = await open(dir, () => now);
    const file = (rel) => path.join(dir, ...rel.split('/'));
    for (const [op, args = [], save] of c.steps) {
      const a = fill(args, saved), step = { op };
      if (args.length) step.args = args;
      if (save) step.save = save;
      try {
        let got = null;
        if (op === '@clock') now = a[0];
        else if (op === '@reopen') { subject.close?.(); subject = null; subject = await open(dir, () => now); }
        else if (op === '@files') got = sorted(listing(dir));
        else if (op === '@db') got = dump(file(a[0]));
        else if (op === '@sql') { const db = new DatabaseSync(file(a[0])); try { db.exec(a[1]); } finally { db.close(); } }
        else if (op === '@write') { fs.mkdirSync(path.dirname(file(a[0])), { recursive: true }); fs.writeFileSync(file(a[0]), a[1]); }
        else if (op === '@remove') fs.rmSync(file(a[0]), { recursive: true });
        else if (op === '@move') fs.renameSync(file(a[0]), file(a[1]));
        else got = (await call(subject, op, a)) ?? null;
        const text = JSON.stringify(got).replaceAll(JSON.stringify(dir).slice(1, -1), '<profile>');
        step.want = JSON.parse(text);
        if (save) saved[save] = step.want;
      } catch (err) { step.error = err.message; }
      steps.push(step);
    }
    subject?.close?.();
    fs.rmSync(dir, { recursive: true, force: true });
    made.push({ name: c.name, ...(c.only ? { only: c.only } : {}), now: c.now ?? 1_767_000_000_000, steps });
  }
  return made;
}

// A folder lists its files in an order of the disk's own. Here it is always the order of their names.
const openFolder = fs.opendirSync;
fs.opendirSync = (at, how) => {
  const d = openFolder(at, how), all = [];
  for (let e; (e = d.readSync());) all.push(e);
  all.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return { readSync: () => all.shift() ?? null, closeSync: () => d.closeSync() };
};
syncBuiltinESMExports();

const names = fs.readdirSync(new URL('./rust-cases/', import.meta.url)).filter((n) => n.endsWith('.mjs')).sort();
const only = process.argv.slice(2).filter((a) => !a.startsWith('-'));
let stale = 0;
for (const name of names) {
  const suite = name.slice(0, -4);
  if (only.length && !only.includes(suite)) continue;
  const text = JSON.stringify({ source: 'scripts/rust-cases/' + name, cases: await record((await import('./rust-cases/' + name)).default) }, null, 1) + '\n';
  const file = path.join(out, suite + '.json');
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n') !== text) { stale++; console.error('Out of date: editions/rust/cases/' + suite + '.json'); }
  } else { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(file, text); }
  console.log(suite + ': ' + JSON.parse(text).cases.length + ' cases, ' + JSON.parse(text).cases.reduce((n, c) => n + c.steps.length, 0) + ' steps');
}
// Also record the exact Unicode predicate as a compact native table, without adding a runtime dependency.
if (!only.length || only.includes('colony-gates')) {
  const file = path.join(root, 'editions/rust/crates/core/src/colony_name_other.rs');
  const text = colonyNameRanges();
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n') !== text) {
      stale++; console.error('Out of date: editions/rust/crates/core/src/colony_name_other.rs');
    }
  } else { fs.writeFileSync(file, text); }
}
if (stale) process.exit(1);
