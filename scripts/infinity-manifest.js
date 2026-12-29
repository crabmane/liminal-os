#!/usr/bin/env node
'use strict';
// Project Infinity's progress manifest: checks docs/infinity/MANIFEST.json and writes the pages made
// from it. It measures nothing itself. A feature's percentage is the share of its weighted acceptance
// criteria that are met, and a criterion counts as met only when it names a proof that exists.
//
//   node scripts/infinity-manifest.js            writes the percentages and docs/infinity/PROGRESS.md
//   node scripts/infinity-manifest.js --check    changes nothing; fails when either is out of date or a claim has no proof
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const HOME = 'docs/infinity', MANIFEST = `${HOME}/MANIFEST.json`, PAGE = `${HOME}/PROGRESS.md`;
const STATES = ['implemented', 'partial', 'missing', 'experimental', 'blocked', 'deprecated'];
const NEEDS = ['nothing', 'fake-server', 'device', 'account', 'decision'];
// How far a proof goes. A source test is not a window, and a window on a hosted machine is not a person's computer.
const LEVELS = ['source', 'window', 'package', 'device'];
const FIELDS = ['id', 'area', 'phase', 'name', 'state', 'percent', 'optional', 'value', 'effort', 'needs', 'owner', 'exists', 'remaining', 'evidence', 'criteria', 'dependencies', 'limits', 'pullRequests', 'commits'];
const text = (v) => typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= 600;
const whole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

// A proof reads "level: what": a file for source and window proofs, a run or a dated note for the others.
function proofOf(value) {
  const m = /^(source|window|package|device): (\S.*)$/.exec(value ?? '');
  return m && { level: m[1], what: m[2] };
}
// Every repository path a reference names, without its line, its section or what is said about it in brackets.
const filesOf = (reference) => reference.replace(/\([^)]*\)/g, ' ').split(/[;,\s]+/).map((w) => w.split(/[:#]/)[0]).filter((w) => /^(\.?[\w@-][\w.@-]*\/)*[\w@.-]+\.\w+$/.test(w));
const gone = (reference, here) => { const files = filesOf(reference); return !files.length || !files.every(here); };

const percentOf = (feature) => {
  const all = feature.criteria.reduce((n, c) => n + c.weight, 0);
  return Math.floor(100 * feature.criteria.reduce((n, c) => n + (c.met ? c.weight : 0), 0) / all);
};
// Overall: each feature counts by its value (1 to 5), each criterion by its weight inside the feature.
function total(features) {
  const all = features.reduce((n, f) => n + f.value, 0);
  return all ? features.reduce((n, f) => n + f.value * percentOf(f), 0) / all : 0;
}
const reach = (feature) => LEVELS.findLast((l) => feature.criteria.some((c) => c.met && proofOf(c.proof)?.level === l)) ?? null;

function problems(manifest, root = ROOT) {
  const out = [], seen = new Set();
  const here = (file) => { try { return fs.statSync(path.join(root, file)).isFile(); } catch { return false; } };
  if (manifest.schema !== 'liminal-infinity/1') return ['The manifest does not say schema liminal-infinity/1.'];
  const areas = new Set(manifest.areas.map((a) => a.id)), phases = new Set(manifest.phases.map((p) => p.id));
  for (const f of manifest.features) {
    const say = (why) => out.push(`${f.id}: ${why}`);
    for (const key of Object.keys(f)) if (!FIELDS.includes(key)) say(`unknown field ${key}`);
    if (!/^\d{1,2}-[a-z0-9]+(-[a-z0-9]+)*$/.test(f.id ?? '') || !String(f.id).startsWith(f.area + '-')) say('the id is the area number, a dash and lower-case words');
    if (seen.has(f.id)) say('the id is used twice'); seen.add(f.id);
    if (!areas.has(f.area)) say(`no area ${f.area}`);
    if (!phases.has(f.phase)) say(`no phase ${f.phase}`);
    if (!STATES.includes(f.state)) say(`no state ${f.state}`);
    if (!NEEDS.includes(f.needs)) say(`needs ${f.needs} is not one of ${NEEDS.join(', ')}`);
    if (!text(f.name) || !text(f.exists)) say('needs a name and what exists');
    if (!whole(f.value, 1, 5) || !['S', 'M', 'L'].includes(f.effort)) say('needs a value from 1 to 5 and an effort of S, M or L');
    if (!Array.isArray(f.criteria) || f.criteria.length < 2) { say('needs at least two acceptance criteria'); continue; }
    for (const c of f.criteria) {
      if (!text(c.text) || !whole(c.weight, 1, 5) || typeof c.met !== 'boolean') { say('a criterion needs a text, a weight from 1 to 5 and met'); continue; }
      const proof = proofOf(c.proof);
      if (c.met && !proof) say(`“${c.text}” is met without a proof`);
      if (!c.met && c.proof) say(`“${c.text}” names a proof and is not met`);
      if (proof && ['source', 'window'].includes(proof.level) && gone(proof.what, here)) say(`the proof ${proof.what} does not exist`);
    }
    for (const e of f.evidence ?? []) if (gone(e, here)) say(`the evidence ${e} does not exist`);
    const percent = percentOf(f);
    if (f.state === 'implemented' && percent !== 100) say(`is called implemented at ${percent}%`);
    if (f.state === 'missing' && percent !== 0) say(`is called missing at ${percent}%`);
    if (['partial', 'missing', 'blocked'].includes(f.state) && percent === 100) say(`has every criterion met and is called ${f.state}`);
    if (percent < 100 && !text(f.remaining)) say('is not finished and does not say what remains');
    if (!['missing', 'blocked'].includes(f.state) && !f.evidence?.length) say('names no file that shows it');
    for (const d of f.dependencies ?? []) if (/^\d+-/.test(d) && !manifest.features.some((x) => x.id === d)) say(`depends on ${d}, which is not in the manifest`);
    if ((f.pullRequests ?? []).some((n) => !whole(n, 1, 1e6)) || (f.commits ?? []).some((h) => !/^[0-9a-f]{7,40}$/.test(h))) say('a pull request is a number and a commit is a hash');
  }
  return out;
}

const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ');
const LEVEL_WORDS = { source: 'source tests', window: 'real window', package: 'packaged app', device: "a person's device" };
function page(manifest) {
  const { features } = manifest, must = features.filter((f) => !f.optional);
  const count = (list, state) => list.filter((f) => f.state === state).length;
  const line = (cells) => `| ${cells.map(cell).join(' | ')} |`;
  const out = ['# Project Infinity: progress', '',
    '<!-- Made by scripts/infinity-manifest.js from MANIFEST.json. Do not edit by hand. -->', '',
    `Updated ${manifest.updated}. **${total(must).toFixed(1)}%** of the ${must.length} features the directive asks for, and ${total(features).toFixed(1)}% with the ${features.length - must.length} optional experiments counted.`, '',
    'A feature counts by its value, and inside it each acceptance criterion counts by its weight. A criterion is met only with a named proof. The number does not count pull requests or lines.', '',
    'How far a proof goes: **source tests** ran the code without a window; **real window** drove the Electron window on a hosted or container machine; **packaged app** did the same to the built package; **a person\'s device** was seen on real hardware. A build that succeeded is none of these.', '',
    '## By area', '', line(['Area', 'Done', ...STATES]), line(['---', '---:', ...STATES.map(() => '---:')])];
  for (const a of manifest.areas) {
    const list = features.filter((f) => f.area === a.id);
    out.push(line([`${a.id}. ${a.name}`, `${total(list).toFixed(0)}%`, ...STATES.map((s) => count(list, s) || '')]));
  }
  out.push('', '## By phase', '', line(['Phase', 'Features', 'Done']), line(['---', '---:', '---:']));
  for (const p of manifest.phases) { const list = features.filter((f) => f.phase === p.id); if (list.length) out.push(line([`${p.id}. ${p.name}`, list.length, `${total(list).toFixed(0)}%`])); }
  out.push('', '## Hosted checks behind these proofs', '', line(['Machine', `Main at ${manifest.baseline.commit}`]), line(['---', '---']));
  for (const [name, result] of Object.entries(manifest.baseline.hosted)) out.push(line([name, result]));
  for (const a of manifest.areas) {
    out.push('', `## ${a.id}. ${a.name}`, '', line(['Feature', 'State', 'Done', 'Proved in', 'What works', 'What remains', 'Pull requests']), line(['---', '---', '---:', '---', '---', '---', '---']));
    for (const f of features.filter((x) => x.area === a.id)) {
      const level = reach(f);
      out.push(line([f.name + (f.optional ? ' (optional)' : ''), f.state, `${percentOf(f)}%`, level ? LEVEL_WORDS[level] : 'nothing yet', f.exists, f.remaining || 'nothing', (f.pullRequests ?? []).map((n) => `#${n}`).join(', ')]));
    }
  }
  return out.join('\n') + '\n';
}
const print = (manifest) => {
  const { features, ...head } = manifest;
  const row = (f) => { const { criteria, ...rest } = f; return `    ${JSON.stringify(rest).slice(0, -1)},"criteria":[\n${criteria.map((c) => '      ' + JSON.stringify(c)).join(',\n')}]}`; };
  return `${JSON.stringify(head, null, 2).slice(0, -2)},\n  "features": [\n${features.map(row).join(',\n')}\n  ]\n}\n`;
};
const withPercents = (manifest) => ({ ...manifest, features: manifest.features.map((f) => ({ ...f, percent: percentOf(f) })) });

function main(args, root = ROOT) {
  const at = (f) => path.join(root, f), check = args.includes('--check');
  const raw = fs.readFileSync(at(MANIFEST), 'utf8'), manifest = JSON.parse(raw);
  const wrong = problems(manifest, root);
  if (!wrong.length) {
    const made = { [MANIFEST]: print(withPercents(manifest)), [PAGE]: page(manifest) };
    for (const [file, wanted] of Object.entries(made)) {
      let now = null; try { now = fs.readFileSync(at(file), 'utf8').replace(/\r\n/g, '\n'); } catch { /* not made yet */ }
      if (now === wanted) continue;
      if (check) wrong.push(`${file} is out of date. Run: node scripts/infinity-manifest.js`);
      else fs.writeFileSync(at(file), wanted);
    }
  }
  return { wrong, manifest };
}
if (require.main === module) {
  const { wrong, manifest } = main(process.argv.slice(2));
  if (wrong.length) { console.error(wrong.join('\n')); process.exitCode = 1; }
  else console.log(`${manifest.features.length} features, ${total(manifest.features.filter((f) => !f.optional)).toFixed(1)}% of what is asked for.`);
}
module.exports = { problems, percentOf, total, page, print, proofOf, reach, main };
