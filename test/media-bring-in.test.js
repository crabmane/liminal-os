'use strict';
// What the main process does with a file that is brought in. Its own text is read from there and run:
// the action over a real harness with a stand-in for the system's dialog, and what happens when the
// app quits with a stand-in for everything but the files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Harness } = require('../src/harness');
const { FILE, STALE } = require('../src/harness/media');
const mediaFiles = require('../src/harness/media-files');
const { tempDir } = require('./tempdir');

const main = fs.readFileSync(path.join(__dirname, '../src/desktop/main.js'), 'utf8').replace(/\r\n/g, '\n');
const between = (from, to) => { const at = main.indexOf(from), end = main.indexOf(to, at); assert.ok(at > 0 && end > at, from); return main.slice(at + from.length, end + to.length); };
const run = (source, scope) => Function(...Object.keys(scope), `return (${source})`)(...Object.values(scope));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const png = (more = '') => Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d', 'hex'), Buffer.from('IHDR'), Buffer.from('000000010000000108060000001f15c489', 'hex'), Buffer.from(more)]);

function studio(t) {
  const root = tempDir('media-bring-in-'), outside = tempDir('media-bring-in-from-'), h = new Harness(root);
  t.after(() => h.close());
  const picked = path.join(outside, 'My poster.png');
  fs.writeFileSync(picked, png());
  const source = between('  harnessMediaBringIn:', '\n  },\n').replace(/,\n$/, '');
  const bringIn = run(source, {
    worlds: { activeId: 'w' }, hub: { open: () => ({ harness: h }) }, mall: () => ({ root, isPaused: () => true }), win: {},
    dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [picked] }) }, MEDIA_FILE: FILE, MEDIA_STALE: STALE, mediaFiles,
  });
  const project = h.createProject({ name: 'Launch' }), x = h.media.create({ projectId: project.id, kind: 'image', name: 'Poster' });
  const copied = () => { try { return fs.readdirSync(path.join(project.workspace, 'media')); } catch { return []; } };
  return { h, bringIn, project, x, picked, copied };
}

test('contents that are registered already are not copied a second time', async (t) => {
  const { h, bringIn, project, x, copied } = studio(t), asked = [];
  fs.mkdirSync(path.join(project.workspace, 'art'));
  fs.writeFileSync(path.join(project.workspace, 'art', 'logo.png'), png());
  const y = await h.media.register(x.id, { path: 'art/logo.png' }, x.revision);
  h.media.standing = async (id, hash) => { asked.push([id, hash]); return { assetId: y.registered.assetId, version: 1, path: 'art/logo.png' }; };
  const z = await bringIn(x.id, y.revision);
  assert.deepEqual(asked, [[x.id, sha(png())]]);
  assert.deepEqual([z.registered.result, z.registered.version, z.assets.length, z.assets[0].path], ['already', 1, 1, 'art/logo.png']);
  assert.deepEqual(copied(), []);
  // The file went away between the question and the registering: there is no copy to speak of.
  h.media.standing = async () => { fs.rmSync(path.join(project.workspace, 'art', 'logo.png')); return { path: 'art/logo.png' }; };
  await assert.rejects(bringIn(x.id, z.revision), { message: 'art/logo.png cannot be found.' });
  assert.deepEqual(copied(), []);
});

test('contents that are new here are copied, also by a harness that cannot be asked', async (t) => {
  const { h, bringIn, x, copied } = studio(t);
  h.media.standing = async () => null;
  const y = await bringIn(x.id, x.revision);
  assert.deepEqual([y.registered.result, y.assets[0].path], ['registered', 'media/My-poster.png']);
  h.media.standing = undefined;
  await bringIn(x.id, y.revision);
  assert.deepEqual(copied(), ['My-poster-2.png', 'My-poster.png']);
});

test('the app does not leave half a copy behind when it quits', async (t) => {
  const { project, picked, copied } = studio(t);
  fs.writeFileSync(picked, Buffer.concat([png(), Buffer.alloc(900 * 1024)]));
  const order = [], nothing = () => {}, closes = { close: nothing };
  const quit = run(between("app.on('will-quit', ", '\n});').replace(/\);$/, ''), {
    departure: { leaving: nothing }, presence: closes, startTimer: undefined, checkTimer: undefined, sampleTimer: undefined, crashed: false, marks: null, app: { quit: nothing }, nightTimer: undefined, chatAbort: null, localAi: { stop: nothing }, worker: null,
    sealedReceipts: new Map(), scout: { clear: nothing }, seal: { forget: nothing }, stationWorld: nothing, sitePreviewer: null, modules: new Map(), worlds: closes,
    mediaFiles, hub: { worlds: new Map(), closeAll: () => order.push(['closed', copied()]) },
  });
  const open = fs.promises.open;
  t.mock.method(fs.promises, 'open', async (file, how, ...rest) => {
    const handle = await open.call(fs.promises, file, how, ...rest);
    if (how === 'wx') { const add = handle.appendFile.bind(handle); handle.appendFile = async (...args) => { await add(...args); if (order.length) return; order.push(['running', copied().length]); quit({ preventDefault: nothing }); }; }
    return handle;
  });
  await assert.rejects(mediaFiles.bringIn(picked, project.workspace, { kind: 'image' }), { message: 'Reading My poster.png was stopped.' });
  assert.deepEqual(order, [['running', 1], ['closed', []]], 'the half copy is gone before the harness closes, and nothing is waited for');
  assert.deepEqual(copied(), []);
});
