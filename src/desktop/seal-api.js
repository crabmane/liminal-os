'use strict';
// Keeps the seal of each open world's activity record. The record is compared with its seal once each
// time the app runs, before anything new is sealed; after that, new events are sealed a few seconds
// after they are recorded and when the world is closed. A record that does not match is never sealed
// over: sealing stops until the owner starts a new seal, and the new one remembers the old difference.
const nodeFs = require('node:fs'), path = require('node:path');
const seals = require('../core/record-seal');

const FILE = 'seal.json', LIMIT = 16 * 1024 * 1024, WAIT = 5000;
const STOPPED = Symbol('stopped');

function sealApi({ world, alarm = () => {}, now = Date.now, fs = nodeFs, wait = WAIT }) {
  const desks = new Map(); // world id -> what this run of the app knows about its seal
  const file = (w) => path.join(w.root, FILE);
  const lastEvent = (w) => w.harness.get('SELECT COALESCE(MAX(id),0) AS id FROM events').id;
  const desk = (w) => {
    let d = desks.get(w.id);
    if (!d || d.harness !== w.harness) {
      if (d) clearTimeout(d.timer);
      d = { harness: w.harness, seal: null, damaged: false, trouble: null, broken: null, checkedAt: null, running: null, timer: null };
      try {
        const info = fs.lstatSync(file(w));
        if (!info.isFile() || info.size > LIMIT) throw Error('The seal file is damaged.');
        d.seal = seals.read(JSON.parse(fs.readFileSync(file(w), 'utf8')));
      } catch (error) { if (error.code !== 'ENOENT') d.damaged = true; }
      desks.set(w.id, d);
      if (d.damaged) alarm(w.id);
    }
    return d;
  };
  const save = (w, d, seal) => {
    const tmp = `${file(w)}.${process.pid}.tmp`;
    try { fs.writeFileSync(tmp, JSON.stringify(seal) + '\n', { mode: 0o600 }); fs.renameSync(tmp, file(w)); d.trouble = null; }
    catch { d.trouble = 'The seal could not be saved to disk.'; }
    finally { try { fs.rmSync(tmp, { force: true }); } catch { /* the next save uses the same name */ } }
    d.seal = seal;
  };
  // Steps through a long walk without holding the app, and stops when the world is closed meanwhile.
  const steps = async (w, d, walk) => {
    for (;;) {
      if (desks.get(w.id) !== d) throw STOPPED;
      const step = walk.next();
      if (step.done) return step.value;
      await new Promise((go) => setImmediate(go));
    }
  };
  const atOnce = (walk) => { for (;;) { const step = walk.next(); if (step.done) return step.value; } };
  const grow = (w, d, seal) => { if (seal !== d.seal) save(w, d, seal); };

  const compare = async (w, d) => {
    try {
      if (d.damaged) return;
      const seal = d.seal ?? seals.begin(now(), lastEvent(w)), before = d.broken;
      const bad = await steps(w, d, seals.verify(w.harness, seal));
      d.checkedAt = now();
      d.broken = bad && { ...bad, foundAt: before?.foundAt ?? d.checkedAt };
      if (!bad) grow(w, d, await steps(w, d, seals.extend(w.harness, seal, now())));
      else if (!before) alarm(w.id);
    } catch (error) {
      if (error === STOPPED) throw Error('That world was closed.');
      d.trouble = `The activity record could not be read to the end: ${error.message}`;
    }
  };
  // One comparison at a time. The mark is cleared after it was set, even when there was nothing to compare.
  const check = (w, d) => (d.running ??= compare(w, d).finally(() => { d.running = null; }));
  const tick = (w, d) => {
    d.timer = null;
    if (desks.get(w.id) !== d || d.damaged || d.broken) return;
    if (d.checkedAt === null || d.running) check(w, d).catch(() => { /* the world was closed meanwhile */ });
    else try { grow(w, d, atOnce(seals.extend(w.harness, d.seal, now()))); } catch (error) { d.trouble = `The activity record could not be read to the end: ${error.message}`; }
  };

  const view = (w, d) => ({
    damaged: d.damaged, trouble: d.trouble, checkedAt: d.checkedAt, broken: d.broken,
    begunAt: d.seal?.begunAt ?? null, begunWith: d.seal?.begunWith ?? null, sealedTo: d.seal?.head?.[0] ?? 0, sealedAt: d.seal?.sealedAt ?? null,
    waiting: w.harness.get('SELECT COUNT(*) AS n FROM events WHERE id>?', d.seal?.head?.[0] ?? 0).n,
    breaks: d.seal?.breaks ?? [], code: d.damaged || d.broken ? null : seals.code(d.seal?.head ?? null),
  });
  // The first look in a run of the app makes the comparison; later looks only seal what is new.
  const look = async (w) => {
    const d = desk(w);
    if (d.checkedAt === null) await check(w, d); else if (!d.running) tick(w, d);
    return view(w, d);
  };
  const actions = {
    sealState: () => look(world()),
    sealCheck: async () => { const w = world(), d = desk(w); await d.running; await check(w, d); return view(w, d); },
    sealCompare: async (text) => {
      const w = world(), d = desk(w), wanted = seals.parse(text);
      return { event: wanted[0], same: await steps(w, d, seals.matches(w.harness, wanted)) };
    },
    // Only after a difference or a damaged file. The old seal file is set aside, not deleted.
    sealRestart: async () => {
      const w = world(), d = desk(w);
      await d.running;
      if (!d.broken && !d.damaged) throw Error('The seal is whole, so there is nothing to start again.');
      const at = now(), found = { foundAt: d.broken?.foundAt ?? at, after: d.broken?.after ?? null, upTo: d.broken?.upTo ?? null };
      try { fs.renameSync(file(w), path.join(w.root, `seal-until-${at}.json`)); } catch (error) { if (error.code !== 'ENOENT') throw error; }
      const next = seals.begin(at, lastEvent(w), [...(d.damaged ? [] : d.seal.breaks), found]);
      d.damaged = false; d.broken = null;
      save(w, d, next);
      await check(w, d);
      return view(w, d);
    },
  };
  return {
    actions,
    // The same look at a world the caller holds, whichever one is on screen.
    look,
    // Called for every recorded event. The seal follows a few seconds later, so a busy crew is sealed in batches.
    hear(w) { const d = w && desk(w); if (d && !d.timer && !d.damaged && !d.broken) { d.timer = setTimeout(() => tick(w, d), wait); d.timer.unref?.(); } },
    // Before a world is closed: seal the last few events, but never start a long comparison then.
    forget(w) {
      const d = w && desks.get(w.id);
      if (!d) return;
      clearTimeout(d.timer);
      if (d.checkedAt !== null && !d.running) tick(w, d);
      desks.delete(w.id);
    },
  };
}
module.exports = { sealApi, FILE };
