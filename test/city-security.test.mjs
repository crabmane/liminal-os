// M11 of the Infinite City: what comes from outside is hostile until checked. A layout file and a
// 3D model are the two files the city reads; ids arrive from the window. These tests throw damaged
// and hostile input at each of them and ask for the same three things every time: a plain refusal
// (never a crash or a stack trace), bounded time, and nothing changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import * as city from '../src/core/city/index.mjs';

const require = createRequire(import.meta.url);
const { CityStore } = require('../src/core/city-store.js');
const { readChosen } = require('../src/core/chosen-file.js');
const { DatabaseSync } = require('node:sqlite');
const { removeLater } = require('./tempdir.js');
const contract = JSON.parse(fs.readFileSync(new URL('./fixtures/city/contract.json', import.meta.url), 'utf8'));

// The same "random" damage on every run and every machine.
function dice(seed) { let s = seed >>> 0; return (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s % n; }; }
const plainRefusal = (e, what) => {
  assert.equal(e?.constructor, Error, `${what}: refused with a plain Error, not ${e?.constructor?.name}: ${e?.message}`);
  assert.ok(e.message.length > 0 && e.message.length < 300 && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(e.message), `${what}: a short reason a person can read`);
};
const HOSTILE = ['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', '../../etc/passwd', 'C:\\Windows\\System32', '<img src=x onerror=alert(1)>', "'; DROP TABLE city_state;--",
  '\u0000', '\u202egnp.exe', 'a'.repeat(5000), 1e308, -1e308, NaN, Infinity, -0, 2 ** 53, null, true, [], {}, [[[[[[]]]]]], { __proto__: null }];

test('a damaged or hostile layout file is refused with a plain reason, and what is accepted is exactly what the contract allows', () => {
  const good = contract.layouts.text, roll = dice(20261228);
  const before = Object.getOwnPropertyNames(Object.prototype).sort().join();
  let refused = 0, accepted = 0;
  const attempt = (text, what) => {
    let r;
    try { r = city.parseLayout(text); } catch (e) { plainRefusal(e, what); refused++; return; }
    accepted++;
    // Whatever got through is a layout of the contract and nothing else: it reads back as itself.
    assert.deepEqual(city.validLayout(JSON.parse(JSON.stringify(r))), r, what);
    assert.deepEqual(Object.keys(r), ['format', 'seed', 'name', 'edits']);
    assert.deepEqual(Object.keys(r.edits), Object.keys(city.emptyEdits()));
  };
  attempt(good, 'the sample layout itself');
  assert.equal(accepted, 1);
  // Characters cut out, doubled and swapped anywhere in the file.
  for (let i = 0; i < 1500; i++) {
    const at = roll(good.length), kind = roll(4);
    const text = kind === 0 ? good.slice(0, at) + good.slice(at + 1 + roll(20)) : kind === 1 ? good.slice(0, at) + good.slice(at, at + roll(40)) + good.slice(at)
      : kind === 2 ? good.slice(0, at) + String.fromCharCode(roll(128)) + good.slice(at + 1) : good.slice(0, at);
    attempt(text, 'damage ' + i);
  }
  // Every value of the file replaced, one at a time, by each hostile value; and every key by a hostile key.
  const paths = [];
  (function walk(v, at) { if (v && typeof v === 'object') for (const k of Object.keys(v)) { paths.push([...at, k]); walk(v[k], [...at, k]); } })(JSON.parse(good), []);
  const put = (root, at, change) => { let o = root; for (const k of at.slice(0, -1)) o = o[k]; change(o, at[at.length - 1]); return root; };
  for (const at of paths) {
    for (const value of HOSTILE) attempt(JSON.stringify(put(JSON.parse(good), at, (o, k) => { o[k] = value; })), `value at ${at.join('.')}`);
    for (const key of HOSTILE.filter((h) => typeof h === 'string')) {
      // A key written as text, so that "__proto__" arrives as a real key the way a file would carry it.
      const doc = put(JSON.parse(good), at, (o, k) => { if (!Array.isArray(o)) { o['@@KEY@@'] = o[k]; delete o[k]; } });
      attempt(JSON.stringify(doc).replace('"@@KEY@@"', JSON.stringify(key)), `key at ${at.join('.')}`);
    }
  }
  // Shapes meant to exhaust something.
  attempt('['.repeat(200000) + ']'.repeat(200000), 'nesting 200,000 deep');
  attempt('{"a":'.repeat(50000) + '1' + '}'.repeat(50000), 'objects 50,000 deep');
  attempt(JSON.stringify({ ...JSON.parse(good), edits: { ...JSON.parse(good).edits, props: Array.from({ length: 100000 }, () => ({})) } }), 'a hundred thousand parts');
  attempt('"' + 'x'.repeat(600000) + '"', 'more than the size limit');
  attempt('', 'an empty file');
  assert.ok(refused > 1500, `most damage is refused (${refused} refused, ${accepted} accepted)`);
  assert.equal(Object.getOwnPropertyNames(Object.prototype).sort().join(), before, 'nothing was added to every object in the program');
  assert.equal({}.polluted, undefined);
});

// A GLB with its JSON part rewritten.
function edited(good, change) {
  const dv = new DataView(good.buffer, good.byteOffset, good.byteLength), n = dv.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(good.subarray(20, 20 + n)));
  change(gltf);
  let text = JSON.stringify(gltf); while (text.length % 4) text += ' ';
  const head = new TextEncoder().encode(text), rest = good.subarray(20 + n), out = new Uint8Array(20 + head.length + rest.length), o = new DataView(out.buffer);
  out.set(good.subarray(0, 12)); o.setUint32(8, out.length, true); o.setUint32(12, head.length, true); o.setUint32(16, 0x4e4f534a, true); out.set(head, 20); out.set(rest, 20 + head.length);
  return out;
}
const LIMITS = { maxBytes: city.LIMITS.assetBytes, maxTriangles: city.LIMITS.assetTriangles, maxSide: city.LIMITS.assetSide };

test('a damaged or hostile 3D file is refused with a plain reason, in bounded time, and what is accepted is within the limits', () => {
  const good = city.partToGlb('car'), roll = dice(11);
  let refused = 0, accepted = 0;
  const attempt = (bytes, what) => {
    let m;
    try { m = city.modelFromGlb(bytes, LIMITS); } catch (e) { plainRefusal(e, what); assert.match(e.message, /^This 3D file cannot be used: /, what); refused++; return; }
    accepted++;
    assert.ok(m.triangles > 0 && m.triangles <= LIMITS.maxTriangles && m.positions.length === m.triangles * 9 && m.colors.length === m.positions.length, what);
    assert.ok(m.positions.every(Number.isFinite) && m.colors.every((c) => c >= 0 && c <= 1), what);
    assert.ok(Math.max(...m.size) <= LIMITS.maxSide, what);
  };
  attempt(good, 'the kit car');
  assert.equal(accepted, 1);
  // Bytes flipped anywhere: the header, the JSON, the numbers.
  for (let i = 0; i < 2500; i++) {
    const bytes = good.slice();
    for (let n = 1 + roll(3); n > 0; n--) bytes[i % 3 === 0 ? roll(28) : roll(bytes.length)] = roll(256);
    attempt(bytes, 'flip ' + i);
  }
  for (let i = 0; i < 200; i++) attempt(good.subarray(0, roll(good.length)), 'cut short ' + i);
  // The JSON says something the reader has to doubt: every field replaced by each hostile value.
  const n = new DataView(good.buffer, good.byteOffset, good.byteLength).getUint32(12, true), gltf = JSON.parse(new TextDecoder().decode(good.subarray(20, 20 + n)));
  const paths = [];
  (function walk(v, at) { if (v && typeof v === 'object') for (const k of Object.keys(v)) { paths.push([...at, k]); walk(v[k], [...at, k]); } })(gltf, []);
  for (const at of paths) for (const value of [...HOSTILE, -1, 0, 1, 4294967295, 0.5, 'abc', [0], [1, 2, 3], { a: 1 }]) {
    attempt(edited(good, (g) => { let o = g; for (const k of at.slice(0, -1)) o = o[k]; o[at[at.length - 1]] = value; }), `gltf.${at.join('.')} = ${String(JSON.stringify(value)).slice(0, 30)}`);
  }
  // A node that is its own child, a tree deeper than any model, and a file that points outside itself.
  attempt(edited(good, (g) => { g.nodes[0].children = [0]; }), 'a node that is its own child');
  attempt(edited(good, (g) => { for (let i = 0; i < 400; i++) g.nodes.push({ children: [g.nodes.length - 1] }); g.scenes = [{ nodes: [g.nodes.length - 1] }]; g.scene = 0; }), 'a tree 400 deep');
  attempt(edited(good, (g) => { delete g.scenes; delete g.scene; const kids = Array.from({ length: 900 }, () => 499); g.nodes = Array.from({ length: 500 }, (_, i) => (i === 499 ? { mesh: 0 } : { children: kids })); }), 'no scene, and every node lists one child 900 times');
  assert.throws(() => city.modelFromGlb(12345678, LIMITS), /not a file's bytes/, 'a number is not taken for a size to allocate');
  attempt(edited(good, (g) => { g.buffers[0].uri = 'file:///etc/passwd'; }), 'a buffer outside the file');
  attempt(edited(good, (g) => { g.images = [{ uri: 'https://example.invalid/x.png' }]; }), 'an image outside the file');
  attempt(edited(good, (g) => { g.extensionsRequired = ['KHR_draco_mesh_compression']; }), 'a required extension');
  // Work without end: one small mesh named by a great many primitives and nodes. Each read alone is
  // within the limits; together they would keep the main process busy for minutes.
  const started = Date.now();
  const endless = edited(good, (g) => {
    const p = g.meshes[0].primitives[0], empty = g.accessors.length;
    g.accessors.push({ ...g.accessors[p.indices ?? p.attributes.POSITION], type: 'SCALAR', componentType: 5123, count: 0 });
    g.meshes[0].primitives = Array.from({ length: 20000 }, () => ({ attributes: p.attributes, indices: empty }));
    g.nodes = Array.from({ length: 400 }, () => ({ mesh: 0 })); g.scenes = [{ nodes: g.nodes.map((_, i) => i) }]; g.scene = 0;
  });
  attempt(endless, 'eight million empty primitives');
  assert.ok(endless.length < LIMITS.maxBytes, 'the file itself is within the size limit, so only the work limit can refuse it');
  assert.ok(Date.now() - started < 3000, `refused quickly, not after working through it (${Date.now() - started} ms)`);
  assert.ok(refused > 2000 && accepted >= 1, `${refused} refused, ${accepted} accepted`);
});

function open(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-citysec-')); removeLater(dir);
  const db = new DatabaseSync(path.join(dir, 'housing.db'));
  t.after(() => db.close());
  return { store: new CityStore({ db }), db, dir };
}

test('no id, name or number from the window gets past the store, and a refused change saves nothing', (t) => {
  const { store } = open(t);
  const before = JSON.stringify(store.state()), log = store.log(50).length;
  const methods = {
    alter: (v) => store.alter(v, { name: 'X' }), alterWith: (v) => store.alter('central.city-hall', v), place: (v) => store.place(v), remove: (v) => store.remove(v), restore: (v) => store.restore(v),
    move: (v) => store.move(v, { x: 0, z: 0 }), moveTo: (v) => store.move('central.city-hall', v), assign: (v) => store.assign(v, 'central.city-hall'), assignTo: (v) => store.assign('agent-1', v),
    district: (v) => store.nameDistrict(v, { name: 'X' }), districtWith: (v) => store.nameDistrict('outer_4_0', v), block: (v) => store.landscape(v, 0, { pattern: 'park' }), blockWith: (v) => store.landscape(9, -4, v),
    theme: (v) => store.setTheme(v), prop: (v) => store.addProp(v), propRemove: (v) => store.removeProp(v), modelPlace: (v) => store.placeModel(v), modelUnplace: (v) => store.unplaceModel(v),
    modelMesh: (v) => store.modelMesh(v), modelRemove: (v) => store.removeModel(v), found: (v) => store.found(v), seed: (v) => store.setSeed(v), importText: (v) => store.import(v),
  };
  let tried = 0;
  for (const [name, run] of Object.entries(methods)) for (const value of HOSTILE) {
    tried++;
    try { run(value); } catch (e) {
      // SQLite and the contract both answer with an Error; a TypeError would mean a value was used before it was checked.
      assert.ok(e instanceof Error && !(e instanceof TypeError) && !(e instanceof RangeError), `${name}(${String(JSON.stringify(value)).slice(0, 40)}) was used before it was checked: ${e.constructor.name} ${e.message}`);
      continue;
    }
    // A few of these are ordinary values (a block number of 0, a seed that is plain text): whatever was accepted is undone before the next.
    store.reset();
  }
  assert.ok(tried > 400);
  store.reset();
  assert.deepEqual(JSON.parse(JSON.stringify(store.state())).edits, JSON.parse(before).edits, 'the city is as it was generated');
  assert.equal({}.polluted, undefined);
  assert.ok(store.log(50).length >= log);
});

test('a chosen file is read through one opened handle, never past its limit, and only if it is a file', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-chosen-')); removeLater(dir);
  const small = path.join(dir, 'small.json'), exact = path.join(dir, 'exact.bin'), over = path.join(dir, 'over.bin');
  fs.writeFileSync(small, 'hello'); fs.writeFileSync(exact, Buffer.alloc(1000, 7)); fs.writeFileSync(over, Buffer.alloc(1001, 7));
  assert.equal(Buffer.from(readChosen(small, 1000)).toString(), 'hello');
  assert.equal(readChosen(exact, 1000).length, 1000);
  assert.equal(readChosen(over, 1000), null, 'one byte too many is refused');
  assert.equal(readChosen(dir, 1000), null, 'a folder is not a file');
  assert.equal(readChosen(path.join(dir, 'missing'), 1000), null, 'a file that is gone is refused, not thrown');
  // A named pipe with nobody writing to it: opening one the plain way waits for ever, and this is the
  // main process. It is refused like any other thing that is not a file, at once.
  if (process.platform !== 'win32') {
    const pipe = path.join(dir, 'pipe.glb');
    execFileSync('mkfifo', [pipe]);
    const started = Date.now();
    assert.equal(readChosen(pipe, 1000), null);
    assert.ok(Date.now() - started < 1000, 'without waiting');
  }
  // A file that grows after it was opened is still read no further than the limit allows.
  const growing = path.join(dir, 'growing.bin');
  fs.writeFileSync(growing, Buffer.alloc(900, 1));
  const read = readChosen(growing, 1000, { afterOpen: () => fs.appendFileSync(growing, Buffer.alloc(5000, 2)) });
  assert.ok(read === null || read.length <= 1000, 'never more than the limit, whatever happened to the file meanwhile');
});

const source = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const filesOf = (dir, ext) => fs.readdirSync(new URL(dir, import.meta.url)).filter((f) => f.endsWith(ext)).map((f) => dir + f);

test('the city in the window has no way out of the window: no network, no script from text, no storage of its own', () => {
  const banned = [/\bfetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /EventSource/, /sendBeacon/, /\beval\s*\(/, /new\s+Function\b/, /\bimport\s*\(/, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/,
    /localStorage|sessionStorage|indexedDB|document\.cookie/, /\brequire\s*\(/, /process\.(env|binding)|child_process|node:fs/, /window\.open|location\.(href|assign|replace)/];
  const files = [...filesOf('../src/ui/city/', '.mjs'), ...filesOf('../src/core/city/', '.mjs')];
  assert.ok(files.length >= 30, 'the city sources were found');
  for (const file of files) for (const rule of banned) assert.equal(rule.test(source(file)), false, `${file} must not use ${rule}`);
});

test('only the owner changes a city: every city operation needs the active world, and no agent tool reaches the city store', () => {
  const main = source('../src/desktop/main.js');
  const ops = [...main.matchAll(/^\s{2}(city[A-Z]\w*):/gm)].map((m) => m[1]);
  assert.equal(ops.length, 36, 'the city operations of the main process');
  const root = /const rootActions=\[([^\]]*)\]/.exec(main)[1].split(',').map((s) => s.replaceAll("'", '').trim());
  // The view's own settings belong to this computer, not to a world. Everything else is a world's.
  assert.deepEqual(ops.filter((op) => root.includes(op)).sort(), ['cityPrefsGet', 'cityPrefsSet']);
  assert.match(main, /if \(event\.sender !== win\.webContents \|\| event\.senderFrame !== win\.webContents\.mainFrame\) return \{ error: 'Invalid sender\.' \};/);
  assert.match(main, /nodeIntegration: false, contextIsolation: true, sandbox: true/);
  // What the window is told when something fails: the system's errors by their code only (their text
  // may name a path), the city's own "damaged" message in full, because it is how the owner recovers.
  assert.match(main, /catch \(err\) \{ return \{ error: errorWords\(err\) \}; \}/);
  const { errorWords } = createRequire(import.meta.url)('../src/desktop/error-words.js');
  assert.equal(errorWords(Object.assign(Error('Reset it in City Hall.'), { code: 'CITY_DAMAGED' })), 'Reset it in City Hall.');
  assert.equal(errorWords(Object.assign(Error("open '/a/b'"), { code: 'EACCES' })), 'Local operation could not finish (EACCES).');
  // The three files the city reads are chosen in a system dialog and read through one bounded handle.
  for (const [op, args] of [['cityImport', ''], ['cityModelImport', ''], ['cityBuildingImport', 'at']]) {
    const head = `  ${op}:async(${args})=>{`;
    assert.ok(main.includes(head), op + ' is where this test looks for it');
    const body = main.slice(main.indexOf(head), main.indexOf('\n  },', main.indexOf(head)));
    assert.match(body, /dialog\.showOpenDialog/, op + ' asks the owner for the file');
    assert.match(body, /readChosen\(/, op + ' reads it bounded');
    assert.doesNotMatch(body, /readFileSync|statSync/, op + ' reads it no other way');
  }
  // No tool an agent can call, and nothing else in the harness, opens the city's saved state.
  const walk = (dir) => fs.readdirSync(new URL(dir, import.meta.url), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(dir + e.name + '/') : [dir + e.name]));
  for (const file of walk('../src/harness/').filter((f) => /\.(js|mjs)$/.test(f))) assert.doesNotMatch(source(file), /city-store|CityStore/, file + ' must not reach the city store');
});

test('one world\'s city is its own: a change in one world is not in another, and a layout file carries no more than the contract names', (t) => {
  const a = open(t).store, b = open(t).store;
  a.alter('central.city-hall', { name: 'Town Hall' });
  a.setTheme('noir');
  assert.equal(a.state().edits.overrides['central.city-hall'].name, 'Town Hall');
  assert.deepEqual(b.state().edits, city.emptyEdits(), 'the other world\'s city is untouched');
  // What leaves in an exported file: the format, the seed, a name and the edits. No path, no agent
  // name, no task, nothing of the harness.
  const file = JSON.parse(a.export());
  assert.deepEqual(Object.keys(file).sort(), ['edits', 'format', 'name', 'seed']);
  assert.doesNotMatch(a.export(), /[A-Za-z]:\\|\/home\/|\/Users\/|password|token|secret|api[_-]?key/i);
});
