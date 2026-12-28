'use strict';
// A seal over a world's activity record. Every recorded event is hashed together with the hash of the
// one before it, so changing, removing or slipping in one event changes every hash after it. The seal
// file keeps the hash at every hundredth event and at the last one. It is not a secret: a person who
// can rewrite both the record and the seal file can make them agree again. What catches that is a code
// the owner copied out earlier, because the same record always gives the same code.
const { createHash } = require('node:crypto');

const START = createHash('sha256').update('liminal activity record seal, version 1').digest('hex');
const STEP = 100, PAGE = 500, BREAKS = 20;
const HASH = /^[0-9a-f]{64}$/, CODE = /^(\d{1,15})\.([0-9a-f]{64})$/;
const whole = (v) => Number.isSafeInteger(v) && v >= 0;
const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

const link = (before, e) => createHash('sha256').update(before).update(JSON.stringify([e.id, e.at, e.type, e.agent_id, e.task_id, e.data])).digest('hex');

// Walks the record in order, one page at a time, and yields after each page so a long record never holds
// the app. each(id, hash) sees every event; it returns true to stop early. Returns the last [id, hash].
function* walk(h, from, upTo, each) {
  let id = from?.[0] ?? Number.MIN_SAFE_INTEGER, hash = from?.[1] ?? START, seen = from;
  for (;;) {
    const rows = h.all('SELECT id, at, type, agent_id, task_id, data FROM events WHERE id>? AND id<=? ORDER BY id LIMIT ?', id, upTo, PAGE);
    for (const row of rows) {
      hash = link(hash, row); id = row.id; seen = [id, hash];
      if (each?.(id, hash)) return seen;
    }
    if (rows.length < PAGE) return seen;
    yield;
  }
}

// Compares the record with the seal. Returns null when every kept hash still matches, or the stretch of
// events that holds the first difference: after the last hash that matched, up to the first that did not.
function* verify(h, seal) {
  if (!seal.head) return null;
  const marks = [...seal.points, seal.head];
  let next = 0, good = 0, bad = null;
  yield* walk(h, null, seal.head[0], (id, hash) => {
    if (next < marks.length && marks[next][0] === id && marks[next][1] === hash) {
      while (next < marks.length && marks[next][0] === id) next++;
      good = id; return false;
    }
    if (next < marks.length && marks[next][0] > id) return false;
    bad = { after: good, upTo: marks[next][0] };
    return true;
  });
  return bad ?? (next < marks.length ? { after: good, upTo: marks[next][0] } : null);
}

// Seals what was recorded after the last sealed event. Returns the same seal when nothing is new.
function* extend(h, seal, at) {
  const points = [];
  let last = seal.points.at(-1)?.[0] ?? 0;
  const head = yield* walk(h, seal.head, Number.MAX_SAFE_INTEGER, (id, hash) => {
    if (id - last >= STEP) { points.push([id, hash]); last = id; }
    return false;
  });
  return head === seal.head ? seal : { ...seal, points: [...seal.points, ...points], head, sealedAt: at };
}

const begin = (at, lastId, breaks = []) => ({ version: 1, begunAt: at, begunWith: lastId, points: [], head: null, sealedAt: null, breaks: breaks.slice(-BREAKS) });

function read(seal) {
  const mark = (m) => Array.isArray(m) && m.length === 2 && whole(m[0]) && typeof m[1] === 'string' && HASH.test(m[1]);
  const found = (b) => plain(b) && whole(b.foundAt) && (b.after === null ? b.upTo === null : whole(b.after) && whole(b.upTo));
  if (!plain(seal) || seal.version !== 1 || !whole(seal.begunAt) || !whole(seal.begunWith) || !Array.isArray(seal.points) || !seal.points.every(mark)
    || seal.points.some((m, i) => i > 0 && m[0] <= seal.points[i - 1][0]) || !(seal.head === null ? !seal.points.length && seal.sealedAt === null : mark(seal.head) && whole(seal.sealedAt))
    || (seal.points.length > 0 && (seal.points.at(-1)[0] > seal.head[0] || (seal.points.at(-1)[0] === seal.head[0] && seal.points.at(-1)[1] !== seal.head[1]))) || !Array.isArray(seal.breaks) || seal.breaks.length > BREAKS || !seal.breaks.every(found)) throw Error('The seal file is damaged.');
  return { version: 1, begunAt: seal.begunAt, begunWith: seal.begunWith, points: seal.points, head: seal.head, sealedAt: seal.sealedAt, breaks: seal.breaks };
}

const code = (head) => (head ? `${head[0]}.${head[1]}` : null);
function parse(text) {
  const match = CODE.exec(typeof text === 'string' ? text.replace(/\s+/g, '') : '');
  if (!match) throw Error('That is not a seal code. It is an event number, a dot and 64 letters and digits.');
  return [Number(match[1]), match[2]];
}
// Whether the record still gives the code that was copied out earlier.
function* matches(h, [id, hash]) {
  const at = yield* walk(h, null, id);
  return !!at && at[0] === id && at[1] === hash;
}

module.exports = { STEP, begin, read, verify, extend, code, parse, matches };
