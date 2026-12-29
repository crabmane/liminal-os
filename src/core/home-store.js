'use strict';
// The owner's own room for one world: the room, its pictures and notes, the PC's settings and which
// tasks were asked for from its chat. It shares the world's housing.db with the layout and the city, so
// the world backup covers it. Every change is one transaction, checked by the contract in
// src/core/home/room.mjs, with a bounded history to step back and forth in. A saved room this code
// cannot read is refused and left as it is. Nothing here starts work or reaches a model.
const contract = require('./home/room.mjs');
const { starterRoom, IDEAS } = require('./home/ideas.mjs');

const STEPS = 80;
const TALKS = 400;
const TASK = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

class HomeStore {
  constructor(layout, { now = () => new Date().toISOString() } = {}) {
    this.db = layout.db;
    this.now = now;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS home_steps (id INTEGER PRIMARY KEY, room TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS home_state (singleton INTEGER PRIMARY KEY CHECK(singleton=1), step INTEGER NOT NULL, desk TEXT NOT NULL, revision INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS home_pictures (id INTEGER PRIMARY KEY, name TEXT NOT NULL, side INTEGER NOT NULL, dots TEXT NOT NULL, changed_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS home_notes (id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, changed_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS home_talks (task_id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, message TEXT NOT NULL, sent_at TEXT NOT NULL) WITHOUT ROWID;
    `);
    if (!this.db.prepare('SELECT 1 FROM home_state').get() && !this.db.prepare('SELECT 1 FROM home_steps').get()) this.tx(() => {
      this.db.prepare('INSERT INTO home_steps(id,room) VALUES (1,?)').run(JSON.stringify(contract.validRoom(starterRoom())));
      this.db.prepare('INSERT INTO home_state(singleton,step,desk,revision) VALUES (1,1,?,0)').run(JSON.stringify(contract.DEFAULT_DESK));
    });
  }
  tx(action) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const out = action(); this.db.exec('COMMIT'); return out; }
    catch (e) { try { this.db.exec('ROLLBACK'); } catch {} throw e; }
  }
  row() { return this.db.prepare('SELECT step,desk,revision FROM home_state WHERE singleton=1').get(); }
  // The saved room, checked. Whatever is wrong with it is answered the same way: nothing is changed,
  // and emptying the room is the way back.
  read() {
    try {
      const s = this.row(), saved = s && this.db.prepare('SELECT room FROM home_steps WHERE id=?').get(s.step);
      if (!saved) throw Error('its record is missing');
      return { step: s.step, revision: s.revision, room: contract.validRoom(JSON.parse(saved.room)) };
    } catch (e) {
      throw Error('Your saved room could not be read (' + String(e.message).slice(0, 120).replace(/[^\x20-\x7e]/g, '?') + '). It was left unchanged. "Start over" makes a new room; the unreadable one stays in the history.');
    }
  }
  desk() { try { return contract.validDesk(JSON.parse(this.row().desk)); } catch { return { ...contract.DEFAULT_DESK, icons: {} }; } }
  state() {
    const { room, revision, step } = this.read();
    return { format: contract.FORMAT, room, revision, desk: this.desk(), pictures: this.pictures(), notes: this.notes(),
      canUndo: !!this.db.prepare('SELECT 1 FROM home_steps WHERE id<? LIMIT 1').get(step), canRedo: !!this.db.prepare('SELECT 1 FROM home_steps WHERE id>? LIMIT 1').get(step) };
  }
  // What the window needs after a change of the room: not the notes and pictures again.
  brief() { const { pictures, notes, ...rest } = this.state(); return rest; }
  keep(step, room, quiet) {
    const body = JSON.stringify(room);
    if (quiet) { this.db.prepare('UPDATE home_steps SET room=? WHERE id=?').run(body, step); this.db.prepare('UPDATE home_state SET revision=revision+1 WHERE singleton=1').run(); return; }
    this.db.prepare('DELETE FROM home_steps WHERE id>?').run(step);
    const id = Number(this.db.prepare('INSERT INTO home_steps(id,room) VALUES (?,?)').run(step + 1, body).lastInsertRowid);
    this.db.prepare('DELETE FROM home_steps WHERE id<=?').run(id - STEPS);
    this.db.prepare('UPDATE home_state SET step=?, revision=revision+1 WHERE singleton=1').run(id);
  }
  // One change of the room (CHANGES in the contract), or a list of them that belong together and are
  // undone together.
  change(ops) {
    const list = Array.isArray(ops) ? ops : [ops];
    if (!list.length || list.length > 60) throw Error('Your room takes 1 to 60 changes at a time.');
    this.tx(() => {
      const { step, room } = this.read(), pictures = new Set(this.db.prepare('SELECT id FROM home_pictures').all().map((p) => 'p' + p.id));
      const next = list.reduce((r, op) => { if (op?.pic && !pictures.has(op.pic)) throw Error('That picture is not in your room\'s album any more.'); return contract.change(r, op); }, room);
      if (JSON.stringify(next) === JSON.stringify(room)) return;
      const quiet = list.every(contract.isQuiet);
      this.keep(step, next, quiet);
      // A switch is no step, so undo and redo never flip it back: every other step that has the same thing gets it too.
      if (quiet) {
        const what = new Map(next.things.map((t) => [t.id, t.part]));
        this.others(step, (r) => list.filter((op) => r.things.some((t) => t.id === op.id && t.part === what.get(op.id))).reduce(contract.change, r));
      }
    });
    return this.brief();
  }
  // Changes every kept step but this one, where the change means something there. A step that cannot be read is left as it is.
  others(step, change) {
    const write = this.db.prepare('UPDATE home_steps SET room=? WHERE id=?');
    for (const s of this.db.prepare('SELECT id,room FROM home_steps WHERE id<>?').all(step)) {
      let body; try { body = JSON.stringify(change(contract.validRoom(JSON.parse(s.room)))); } catch { continue; }
      if (body !== s.room) write.run(body, s.id);
    }
  }
  // Steps that have become the same as the one before them are one step: an undo always shows something.
  tidy() {
    const { step } = this.row(), drop = this.db.prepare('DELETE FROM home_steps WHERE id=?'); let last = null;
    for (const s of this.db.prepare('SELECT id,room FROM home_steps ORDER BY id').all()) {
      if (last?.room !== s.room) { last = s; continue; }
      if (s.id === step) { drop.run(last.id); last = s; } else drop.run(s.id);
    }
  }
  // A furnished room to start from. It replaces what is there, as one step that can be undone.
  idea(id) {
    const made = IDEAS.find((i) => i.id === id);
    if (!made) throw Error('Choose a listed room idea.');
    this.tx(() => { const { step, room } = this.read(); this.keep(step, contract.validRoom({ ...made.room(), name: room.name, me: room.me }), false); });
    return this.brief();
  }
  step(back) {
    this.tx(() => {
      const { step } = this.row() ?? {}, ways = this.db.prepare(back ? 'SELECT id,room FROM home_steps WHERE id<? ORDER BY id DESC' : 'SELECT id,room FROM home_steps WHERE id>? ORDER BY id').all(step ?? 0);
      if (!ways.length) throw Error(back ? 'There is nothing to undo.' : 'There is nothing to redo.');
      // A step that cannot be read (a room that was damaged and started over) is passed by.
      const to = ways.find((s) => { try { contract.validRoom(JSON.parse(s.room)); return true; } catch { return false; } });
      if (!to) throw Error(back ? 'No earlier room can be read.' : 'No later room can be read.');
      this.db.prepare('UPDATE home_state SET step=?, revision=revision+1 WHERE singleton=1').run(to.id);
    });
    return this.brief();
  }
  undo() { return this.step(true); }
  redo() { return this.step(false); }
  // A new room in place of what is there, also when what is there cannot be read. Undo brings the old one back.
  startOver() {
    this.tx(() => {
      const now = this.row()?.step, room = JSON.stringify(contract.validRoom(contract.emptyRoom()));
      if (now) this.db.prepare('DELETE FROM home_steps WHERE id>?').run(now); // steps that were taken back are given up, as with any change
      const last = this.db.prepare('SELECT MAX(id) id FROM home_steps').get().id ?? 0;
      this.db.prepare('INSERT INTO home_steps(id,room) VALUES (?,?)').run(last + 1, room);
      this.db.prepare('DELETE FROM home_steps WHERE id<=?').run(last + 1 - STEPS);
      this.db.prepare('INSERT INTO home_state(singleton,step,desk,revision) VALUES (1,?,?,1) ON CONFLICT(singleton) DO UPDATE SET step=excluded.step, revision=revision+1').run(last + 1, JSON.stringify(contract.DEFAULT_DESK));
    });
    return this.state();
  }
  setDesk(change) {
    if (!change || typeof change !== 'object' || Array.isArray(change)) throw Error('Those are not the PC\'s settings.');
    const next = contract.validDesk({ ...this.desk(), ...change });
    if (next.picture && !this.db.prepare('SELECT 1 FROM home_pictures WHERE id=?').get(Number(next.picture.slice(1)))) throw Error('That picture is not in your room\'s album any more.');
    this.db.prepare('UPDATE home_state SET desk=? WHERE singleton=1').run(JSON.stringify(next));
    return next;
  }
  // ---- pictures and notes ---------------------------------------------------------------------------
  pictures() { return this.db.prepare('SELECT id,name,side,dots,changed_at FROM home_pictures ORDER BY id').all().map((p) => ({ id: 'p' + p.id, name: p.name, side: p.side, dots: p.dots, changedAt: p.changed_at })); }
  notes() { return this.db.prepare('SELECT id,title,body,changed_at FROM home_notes ORDER BY id').all().map((n) => ({ id: 'n' + n.id, title: n.title, text: n.body, changedAt: n.changed_at })); }
  number(id, letter, what) { const m = typeof id === 'string' && /^([a-z])([1-9]\d{0,5})$/.exec(id); if (!m || m[1] !== letter) throw Error(`That ${what} is not here any more.`); return Number(m[2]); }
  savePicture(input) {
    const p = contract.validPicture(input), at = this.now();
    this.tx(() => {
      if (input.id != null) { if (!this.db.prepare('UPDATE home_pictures SET name=?, side=?, dots=?, changed_at=? WHERE id=?').run(p.name, p.side, p.dots, at, this.number(input.id, 'p', 'picture')).changes) throw Error('That picture is not here any more.'); return; }
      if (this.db.prepare('SELECT COUNT(*) n FROM home_pictures').get().n >= contract.LIMITS.pictures) throw Error(`Your album holds ${contract.LIMITS.pictures} pictures. Remove one first.`);
      this.db.prepare('INSERT INTO home_pictures(name,side,dots,changed_at) VALUES (?,?,?,?)').run(p.name, p.side, p.dots, at);
    });
    const list = this.pictures();
    return { pictures: list, id: input.id ?? list.at(-1).id };
  }
  // A picture that is gone is gone from its frames, in every kept step, and from the desktop too: an empty
  // frame stays, and never shows a later picture that was given the same number.
  removePicture(id) {
    const n = this.number(id, 'p', 'picture');
    this.tx(() => {
      if (!this.db.prepare('DELETE FROM home_pictures WHERE id=?').run(n).changes) throw Error('That picture is not here any more.');
      this.others(-1, (r) => ({ ...r, things: r.things.map((t) => { if (t.pic !== id) return t; const { pic, ...rest } = t; return rest; }) }));
      this.tidy();
      const desk = this.desk();
      if (desk.picture === id) this.db.prepare('UPDATE home_state SET desk=? WHERE singleton=1').run(JSON.stringify({ ...desk, picture: null }));
    });
    return this.state();
  }
  saveNote(input) {
    const n = contract.validNote(input), at = this.now();
    this.tx(() => {
      if (input.id != null) { if (!this.db.prepare('UPDATE home_notes SET title=?, body=?, changed_at=? WHERE id=?').run(n.title, n.text, at, this.number(input.id, 'n', 'note')).changes) throw Error('That note is not here any more.'); return; }
      if (this.db.prepare('SELECT COUNT(*) n FROM home_notes').get().n >= contract.LIMITS.notes) throw Error(`The PC keeps ${contract.LIMITS.notes} notes. Remove one first.`);
      this.db.prepare('INSERT INTO home_notes(title,body,changed_at) VALUES (?,?,?)').run(n.title, n.text, at);
    });
    const list = this.notes();
    return { notes: list, id: input.id ?? list.at(-1).id };
  }
  removeNote(id) { if (!this.db.prepare('DELETE FROM home_notes WHERE id=?').run(this.number(id, 'n', 'note')).changes) throw Error('That note is not here any more.'); return { notes: this.notes() }; }
  // ---- the chat with the owner's agents ---------------------------------------------------------------
  // A message to an agent is a task in Command Mode, made there and answered there. What is kept here is
  // only the owner's own words and which task they became; the answer is always read from the task.
  keepTalk(taskId, agentId, message) {
    if (typeof taskId !== 'string' || !TASK.test(taskId) || typeof agentId !== 'string' || !TASK.test(agentId)) throw Error('That is not a task of an agent.');
    if (typeof message !== 'string' || !message.trim() || message.length > contract.LIMITS.message) throw Error(`A message has 1 to ${contract.LIMITS.message} characters.`);
    this.tx(() => {
      this.db.prepare('INSERT INTO home_talks(task_id,agent_id,message,sent_at) VALUES (?,?,?,?)').run(taskId, agentId, message, this.now());
      this.db.prepare('DELETE FROM home_talks WHERE task_id NOT IN (SELECT task_id FROM home_talks ORDER BY sent_at DESC LIMIT ?)').run(TALKS);
    });
    return this.talks(agentId);
  }
  talks(agentId) {
    if (typeof agentId !== 'string' || !TASK.test(agentId)) throw Error('Choose one of your agents.');
    return this.db.prepare('SELECT task_id,message,sent_at FROM home_talks WHERE agent_id=? ORDER BY sent_at DESC, task_id LIMIT 30').all(agentId).reverse().map((t) => ({ taskId: t.task_id, message: t.message, sentAt: t.sent_at }));
  }
  // Empties one conversation here. The tasks themselves stay in Command Mode's record.
  forgetTalks(agentId) { this.talks(agentId); this.db.prepare('DELETE FROM home_talks WHERE agent_id=?').run(agentId); return []; }
}
module.exports = { HomeStore, STEPS };
