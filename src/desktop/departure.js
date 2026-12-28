'use strict';
// "End shift and quit": the one way of closing the app that may show a scene first. The scene belongs to
// the window; the decision to leave, the deadline and what is counted stay here, in the main process.
// Closing the window, the system's own quit and a shutdown never come through this file.

const DEADLINE_MS = 5000;

// Each count is read on its own. One that cannot be read is left out, never shown as zero.
function counts(readers) {
  const found = {};
  for (const [name, read] of Object.entries(readers)) {
    let value = null;
    try { value = read(); } catch { /* left out */ }
    if (Number.isSafeInteger(value) && value >= 0) found[name] = value;
  }
  return found;
}

const LINES = Object.freeze({
  running: (n) => `Tasks running in this app: ${n}.${n ? ' They stop when it closes.' : ''}`,
  approvals: (n) => `Approvals waiting in this world: ${n}.`,
  night: (n) => `Night shifts queued: ${n}.${n ? ' They run only while LIMINAL OS is open.' : ''}`,
});

class Departure {
  #timer = null;
  #pending = null;
  // quit asks the app to close; force removes the window first, for a page that no longer answers.
  constructor({ enabled, read, quit, force, setTimer = setTimeout, clearTimer = clearTimeout }) {
    Object.assign(this, { enabled, read, quit, force, setTimer, clearTimer });
  }

  get pending() { return this.#pending !== null; }

  summary() {
    const found = counts(this.read);
    return { lines: Object.keys(LINES).filter((name) => name in found).map((name) => LINES[name](found[name])) };
  }

  start() {
    if (this.#pending) return this.#pending;
    if (!this.enabled()) { this.quit(); return { playing: false, lines: [] }; }
    // The deadline is set before anything is counted, so nothing below can postpone it.
    this.#timer = this.setTimer(() => { this.#timer = null; this.force(); }, DEADLINE_MS);
    this.#pending = { playing: true, lines: [] };
    this.#pending = { playing: true, ...this.summary() };
    return this.#pending;
  }

  // Only a departure that was really started can end the app, so a replay never can. The deadline stays
  // set until the app is on its way out.
  now() {
    if (!this.#pending) throw Error('No departure is under way.');
    this.quit();
    return { quitting: true };
  }

  leaving() {
    if (this.#timer !== null) this.clearTimer(this.#timer);
    this.#timer = null;
    this.#pending = null;
  }
}

module.exports = { Departure, DEADLINE_MS };
