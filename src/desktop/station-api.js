'use strict';
// The Station Board's actions. What a person writes here (quests, focus sessions, which notices they
// want) is one small file in the world's own folder; everything else is read from the world's record
// each time. The post office is local: a notice is handed to this computer, and its receipt says
// what the computer answered. Nothing leaves the machine and nothing here can start work.
const nodeFs = require('node:fs'), path = require('node:path');
const { createPostOffice } = require('../core/post-office');
const board = require('../core/station-board');

const FILE = 'station.json', LIMIT = 256 * 1024, QUESTS = 30, SESSIONS = 40, GAP = 10000, ME = 'This computer';
const EMPTY = () => ({ version: 1, quests: [], focus: [], topics: [] });
const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const whole = (v) => Number.isSafeInteger(v) && v >= 0;
const text = (v, what, max) => {
  if (typeof v !== 'string' || !v.trim() || v.trim().length > max || /[\u0000-\u001f\u007f]/.test(v)) throw Error(`${what} needs 1 to ${max} characters on one line.`);
  return v.trim();
};
const orNull = (v, ok) => v === null || ok(v);
const line = (max) => (v) => typeof v === 'string' && v.length > 0 && v.length <= max;

function read(state) {
  const quest = (q) => plain(q) && whole(q.id) && line(120)(q.title) && Object.hasOwn(board.KINDS, q.kind) && orNull(q.subject, line(200)) && whole(q.after)
    && orNull(q.done, (d) => plain(d) && orNull(d.subject, line(200)) && whole(d.at) && line(60)(d.ref));
  const session = (s) => plain(s) && line(120)(s.goal) && whole(s.startedAt) && whole(s.after) && orNull(s.upTo, whole)
    && orNull(s.endedAt, (v) => whole(v) && v >= s.startedAt) && orNull(s.goalMet, (v) => typeof v === 'boolean');
  if (!plain(state) || state.version !== 1 || ![state.quests, state.focus, state.topics].every(Array.isArray)
    || state.quests.length > QUESTS || state.focus.length > SESSIONS || !state.quests.every(quest) || new Set(state.quests.map((q) => q.id)).size !== state.quests.length || !state.focus.every(session)
    || !state.topics.every((t) => Object.hasOwn(board.TOPICS, t))) throw Error('The Station Board file is damaged.');
  return { version: 1, quests: state.quests, focus: state.focus, topics: [...new Set(state.topics)],
    ...(Number.isSafeInteger(state.next) && state.next > 0 ? { next: state.next } : {}) };
}

// world() is the world on screen: { id, root, harness, runner }. notify(notice, done) shows one notice on
// this computer and calls done(true) or done(false, why) if the computer answers.
function stationApi({ world, notify, away = () => true, now = Date.now, fs = nodeFs }) {
  const desks = new Map(); // world id -> what this run of the app holds for it
  const desk = (w) => {
    if (!desks.has(w.id)) {
      const d = { state: EMPTY(), problem: null, office: createPostOffice(), last: new Map(), held: 0, why: null };
      try {
        const file = path.join(w.root, FILE), info = fs.lstatSync(file);
        if (!info.isFile() || info.size > LIMIT) throw Error('The Station Board file is damaged.');
        d.state = read(JSON.parse(fs.readFileSync(file, 'utf8')));
      } catch (error) { if (error.code !== 'ENOENT') d.problem = 'The saved Station Board could not be read, so nothing is changed until it is moved or repaired.'; }
      for (const t of d.state.topics) d.office.subscribe(t, ME);
      desks.set(w.id, d);
    }
    return desks.get(w.id);
  };
  const save = (w, d, state) => {
    if (d.problem) throw Error(d.problem);
    const file = path.join(w.root, FILE), tmp = `${file}.${process.pid}.tmp`;
    try { fs.writeFileSync(tmp, JSON.stringify(read(state)) + '\n', { mode: 0o600 }); fs.renameSync(tmp, file); }
    finally { fs.rmSync(tmp, { force: true }); }
    d.state = state;
  };
  const lastEvent = (h) => h.get('SELECT COALESCE(MAX(id),0) AS id FROM events').id;
  const post = (d, topic, body) => {
    const m = d.office.publish(topic, { body, at: now() });
    if (!m.receipts.length) return;
    const done = (ok, why = null) => { d.office.confirm(topic, m.id, ME, ok === true); d.why = ok === true ? null : why; };
    try { notify({ title: 'Liminal OS', body }, done); } catch { done(false, 'This computer could not show it.'); }
  };
  const view = (query) => {
    const w = world(), d = desk(w), h = w.harness, at = now(), run = w.runner.status();
    const q = board.questBoard(h, d.state.quests);
    d.state = { ...d.state, quests: q.quests };
    const messages = Object.keys(board.TOPICS).flatMap((t) => d.office.inbox(t)).sort((a, b) => b.at - a.at).slice(0, 12)
      .map((m) => ({ topic: m.topic, body: m.body, at: m.at, status: m.receipts[0]?.status ?? null }));
    const names = (sql) => h.all(sql).map((r) => r.name);
    return {
      problem: d.problem, kinds: board.KINDS, quests: q.view, boss: q.boss,
      subjects: { check: names('SELECT DISTINCT name FROM checks ORDER BY name LIMIT 100'), commit: names('SELECT name FROM projects ORDER BY name LIMIT 100'), task: names('SELECT name FROM agents ORDER BY name LIMIT 100') },
      focus: board.focusCave(h, d.state.focus), box: board.blackBox(h, query), heat: board.heatmap(h, at),
      hours: board.hours(h, at, { running: run.active ? !run.paused : null, workers: h.workers.list() }),
      post: { topics: Object.entries(board.TOPICS).map(([id, label]) => ({ id, label, on: d.state.topics.includes(id) })), messages, held: d.held, why: d.why },
    };
  };
  const change = (fn) => { const w = world(), d = desk(w); if (d.problem) throw Error(d.problem); view(); save(w, d, fn(d.state, w, d)); return true; };
  const actions = {
    stationState: (query = null) => view(query === null ? null : text(query, 'A search', 100)),
    stationQuestAdd: (input) => {
      if (!plain(input) || !Object.hasOwn(board.KINDS, input.kind)) throw Error('Choose what finishes the quest.');
      const title = text(input.title, 'A quest', 120), subject = input.subject == null ? null : text(input.subject, 'The name', 200);
      return change((s, w) => {
        if (s.quests.length >= QUESTS) throw Error(`The board holds ${QUESTS} quests. Take one down first.`);
        // Never a number a quest had before: the name it is heard by goes with it.
        const id = Math.max(s.next ?? 1, ...s.quests.map((q) => q.id + 1));
        return { ...s, next: id + 1, quests: [...s.quests, { id, title, kind: input.kind, subject, after: lastEvent(w.harness), done: null }] };
      });
    },
    // The title must match too, so a screen drawn before a change cannot take down another quest.
    stationQuestRemove: (id, title) => change((s) => {
      const quest = s.quests.find((q) => q.id === id && q.title === title);
      if (!quest) throw Error('That quest is no longer on the board.');
      return { ...s, quests: s.quests.filter((q) => q !== quest) };
    }),
    stationFocusStart: (goal) => {
      const name = text(goal, 'A goal', 120);
      return change((s, w) => {
        if (s.focus.some((f) => f.endedAt === null)) throw Error('A focus session is already running.');
        return { ...s, focus: [...s.focus.slice(-(SESSIONS - 1)), { goal: name, startedAt: now(), after: lastEvent(w.harness), endedAt: null, upTo: null, goalMet: null }] };
      });
    },
    stationFocusEnd: (met) => {
      if (met !== true && met !== false && met !== null) throw Error('Say whether you met the goal, or that you do not know.');
      return change((s, w) => {
        const running = s.focus.find((f) => f.endedAt === null);
        if (!running) throw Error('No focus session is running.');
        return { ...s, focus: s.focus.map((f) => (f === running ? { ...f, endedAt: Math.max(now(), f.startedAt), upTo: lastEvent(w.harness), goalMet: met } : f)) };
      });
    },
    stationNotices: (topic, on) => {
      if (!Object.hasOwn(board.TOPICS, topic) || typeof on !== 'boolean') throw Error('Choose a kind of notice.');
      return change((s, w, d) => {
        d.office[on ? 'subscribe' : 'unsubscribe'](topic, ME);
        return { ...s, topics: on ? [...new Set([...s.topics, topic])] : s.topics.filter((t) => t !== topic) };
      });
    },
    stationNoticeTest: () => {
      const d = desk(world()), topic = d.state.topics[0];
      if (!topic) throw Error('Turn a kind of notice on first.');
      post(d, topic, 'This is a test notice you asked for.');
      return true;
    },
  };
  return {
    actions,
    // Every recorded event of every open world passes here once. Only a chosen kind becomes a notice, only
    // while the window is not in front, and at most one of each kind in ten seconds.
    hear(w, event) {
      try {
        const d = desk(w), letter = board.letter(event, (id) => (id ? w.harness.get('SELECT name FROM agents WHERE id=?', id)?.name : null));
        if (!letter || !d.state.topics.includes(letter.topic) || !away()) return;
        const at = now();
        if (at - (d.last.get(letter.topic) ?? -Infinity) < GAP) { d.held++; return; }
        d.last.set(letter.topic, at);
        post(d, letter.topic, letter.body);
      } catch { /* a notice never gets in the way of the work it is about */ }
    },
    // A Security Center alert, as a notice only if the owner chose that kind.
    raise(w, body) { try { const d = desk(w); if (d.state.topics.includes('security') && away()) post(d, 'security', body); } catch { /* as above */ } },
    forget(id) { desks.delete(id); },
  };
}
module.exports = { stationApi, FILE };
