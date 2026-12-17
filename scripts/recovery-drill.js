#!/usr/bin/env node
'use strict';
// Recovery drill (M12). Runs the harness in a child process with scripted agents (test fixtures,
// not AI) that read, write and remember, approves every write as a person would, and kills the
// child with SIGKILL after one real write and at seeded random moments until work is done. After each kill the
// database must pass PRAGMA integrity_check; at the end every task must have finished and no
// write may have run twice. Reads may run again after a kill; that is by design.
//
//   node scripts/recovery-drill.js [--seed=1] [--kills=40] [--tasks=30] [--json]
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

const LEDGER = 'executed.log';

function child(dir, checkpoint) {
  const { Harness } = require('../src/harness');
  const { Runner } = require('../src/harness/runner');
  const ledger = fs.openSync(path.join(dir, LEDGER), 'a');
  // The runner commits a call as running, then runs the tool in the same tick (Runner.execute is
  // synchronous). The drill writes each execution down at the moment the tool itself is entered,
  // flushed to disk, so a kill can never hide one and a planned call that never ran is not counted.
  const tools = require('../src/harness/tools');
  const { Memory } = require('../src/harness/memory');
  let current = null;
  const note = () => { if (current) { fs.writeSync(ledger, `${current.id} ${current.risk} ${current.tool}\n`); fs.fsyncSync(ledger); } };
  const execute = Runner.prototype.execute;
  Runner.prototype.execute = function (t, call) { current = call; try { return execute.call(this, t, call); } finally { current = null; } };
  const run = tools.run;
  tools.run = function (...args) {
    note();
    const output = run.apply(this, args);
    // Only in the first drill subprocess: the tool returned after writing the file,
    // but Runner has not committed its result. Hold that genuine crash window open.
    if (checkpoint && current?.risk === 'write' && current.tool === 'write_file') {
      fs.writeSync(1, `write-checkpoint ${current.id}\n`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 65000);
      throw Error('Recovery drill checkpoint was not interrupted by the parent.');
    }
    return output;
  };
  const memoryTool = Memory.prototype.tool;
  Memory.prototype.tool = function (...args) { note(); return memoryTool.apply(this, args); };
  const h = new Harness(path.join(dir, 'harness'));
  const approve = () => { for (const a of h.approvals()) { try { h.decide(a.id, 'approved'); } catch {} } };
  // Progress for the parent's stall guard, written as events happen. A timer cannot carry it: the
  // scripted work runs back to back in promise callbacks, so timers barely fire until it is over,
  // and the open task count barely moves either, because the tasks interleave and finish together.
  let events = 0, said = 0;
  h.events.on((e) => {
    events++;
    if (Date.now() - said >= 250) { said = Date.now(); process.stdout.write(`events ${events}\n`); }
    if (e.type === 'approval.requested') setImmediate(approve);
  });
  const r = new Runner(h, { concurrency: 3 });
  // A run that cannot take the world would only watch; say so instead of stalling.
  if (!r.start()) { process.stderr.write(`the world is held by process ${r.owner}\n`); process.exit(3); }
  approve();
  let last = -1;
  const timer = setInterval(() => {
    const open = h.get("SELECT COUNT(*) n FROM tasks WHERE status NOT IN ('done','failed','cancelled')").n;
    if (open !== last) { last = open; process.stdout.write(`open ${open}\n`); }
    if (!open) { clearInterval(timer); r.close(); h.close(); process.stdout.write('all done\n'); process.exit(0); }
  }, 25);
}

function seed(dir, tasks) {
  const { Harness } = require('../src/harness');
  const h = new Harness(path.join(dir, 'harness'));
  try {
    const project = h.createProject({ name: 'Drill' });
    const agents = [];
    for (let i = 0; i < 3; i++) {
      const script = [];
      for (let s = 0; s < 4; s++) {
        script.push({ say: 'writing', tool: { name: 'write_file', arguments: { path: `a${i}/f${s}.txt`, content: `agent ${i} step ${s}\n`.repeat(20) } } });
        script.push({ say: 'reading', tool: { name: 'read_file', arguments: { path: `a${i}/f${s}.txt` } } });
      }
      script.push({ say: 'remembering', tool: { name: 'remember', arguments: { title: `Drill note ${i}`, body: 'The drill wrote four files.' } } });
      script.push({ say: 'Done: four files written and read back.' });
      agents.push(h.createAgent({ name: `Drill ${i}`, provider: { kind: 'scripted', script } }));
    }
    for (let n = 0; n < tasks; n++) {
      h.createTask({ projectId: project.id, agentId: agents[n % agents.length].id, title: `Drill task ${n + 1}`, goal: 'Run the drill script.', budget: { maxSteps: 40 } });
    }
  } finally { h.close(); }
}

function rng(seedValue) {
  let a = seedValue >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function integrity(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try { return db.prepare('PRAGMA integrity_check').all().map(r => r.integrity_check).join('; '); } finally { db.close(); }
}

function once(dir, killAfter, checkpoint = false) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [__filename, '--child', dir, ...(checkpoint ? ['--write-checkpoint'] : [])], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '', killed = false, checkpointId = null;
    p.stdout.on('data', d => {
      out += d;
      if (!checkpoint || checkpointId) return;
      const match = out.match(/^write-checkpoint ([a-zA-Z0-9_-]+)$/m);
      if (match) {
        checkpointId = match[1];
        killed = p.kill('SIGKILL');
      }
    });
    p.stderr.on('data', d => { err += d; });
    const timer = killAfter == null ? null : setTimeout(() => { killed = true; p.kill('SIGKILL'); }, killAfter);
    // A run that stops making progress is stopped: the child reports new events as they happen, and
    // a minute without a report counts as a hang. (A fixed limit on the whole run failed on a slow
    // hosted Windows runner whose last run was still finishing tasks; so did a timer in the child.)
    const STALL_MS = 60000;
    let guard = setTimeout(() => { p.kill('SIGKILL'); }, STALL_MS);
    p.stdout.on('data', () => { clearTimeout(guard); guard = setTimeout(() => { p.kill('SIGKILL'); }, STALL_MS); });
    const began = Date.now();
    p.on('close', (code, signal) => { clearTimeout(timer); clearTimeout(guard); resolve({ code, signal, checkpointId, killed: killed && signal === 'SIGKILL', finished: /all done/.test(out), err, ms: Date.now() - began, said: out.trim().split('\n').at(-1) || '' }); });
  });
}

async function drill({ seed: seedValue = 1, kills = 40, tasks = 30, dir = null } = {}) {
  const own = !dir;
  dir = dir || fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-drill-'));
  const started = Date.now();
  try {
    seed(dir, tasks);
    const random = rng(seedValue);
    const db = path.join(dir, 'harness', 'harness.db');
    const result = { seed: seedValue, tasks, kills: 0, killedMidWork: 0, runs: 0, integrity: [], problems: [] };
    let finished = false, checkpointId = null;
    while (!finished) {
      const checkpoint = result.runs === 0 && kills > 0 && tasks > 0;
      const killAfter = !checkpoint && result.kills < kills ? Math.floor(30 + random() * 570) : null;
      const r = await once(dir, killAfter, checkpoint);
      if (checkpoint) {
        if (r.killed && r.checkpointId) checkpointId = r.checkpointId;
        else result.problems.push('The planned after-write crash checkpoint did not run.');
      }
      result.runs++;
      if (r.killed) result.kills++;
      else if (!r.finished) { result.problems.push(`run ${result.runs} ended without finishing (code ${r.code}) after ${r.ms} ms; last said "${r.said}": ${r.err.slice(-400)}`); break; }
      finished = r.finished;
      const check = integrity(db);
      if (check !== 'ok') result.problems.push(`after run ${result.runs}: integrity_check said ${check}`);
      result.integrity.push(check === 'ok');
    }
    const h = new DatabaseSync(db, { readOnly: true });
    try {
      const open = h.prepare("SELECT COUNT(*) n FROM tasks WHERE status NOT IN ('done','failed','cancelled')").get().n;
      if (open) result.problems.push(`${open} tasks did not finish`);
      result.statuses = Object.fromEntries(h.prepare('SELECT status, COUNT(*) n FROM tasks GROUP BY status').all().map(r => [r.status, r.n]));
      result.recoveries = h.prepare("SELECT COUNT(*) n FROM events WHERE type='harness.recovered'").get().n;
      result.interruptedWrites = h.prepare("SELECT COUNT(*) n FROM tool_calls WHERE output LIKE 'This action was interrupted by a restart%'").get().n;
      if (checkpointId) {
        const row = h.prepare('SELECT output FROM tool_calls WHERE id=?').get(checkpointId);
        result.checkpointRecovered = row?.output?.startsWith('This action was interrupted by a restart') === true;
        if (!result.checkpointRecovered) result.problems.push('The exact interrupted write was not recovered.');
      }
      result.unusedApprovals = h.prepare("SELECT COUNT(*) n FROM approvals WHERE status IN ('pending','approved')").get().n;
      if (result.unusedApprovals) result.problems.push(`${result.unusedApprovals} approvals were left pending or unused`);
    } finally { h.close(); }
    const lines = fs.existsSync(path.join(dir, LEDGER)) ? fs.readFileSync(path.join(dir, LEDGER), 'utf8').trim().split('\n').filter(Boolean) : [];
    const seen = new Map();
    for (const line of lines) { const [id, risk] = line.split(' '); seen.set(id, { risk, n: (seen.get(id)?.n || 0) + 1 }); }
    const twice = [...seen].filter(([, v]) => v.risk !== 'read' && v.n > 1);
    result.executions = lines.length;
    result.writesRunTwice = twice.length;
    result.readsRunAgain = [...seen.values()].filter(v => v.risk === 'read' && v.n > 1).length;
    if (twice.length) result.problems.push(`${twice.length} writes ran more than once: ${twice.slice(0, 3).map(([id]) => id).join(', ')}`);
    result.killedMidWork = result.recoveries;
    result.ms = Date.now() - started;
    result.ok = !result.problems.length;
    delete result.integrity;
    return result;
  } finally { if (own) fs.rmSync(dir, { recursive: true, force: true }); }
}

if (require.main === module) {
  if (process.argv[2] === '--child') child(process.argv[3], process.argv[4] === '--write-checkpoint');
  else {
    const opt = (name, def) => { const a = process.argv.find(x => x.startsWith(`--${name}=`)); return a ? Number(a.split('=')[1]) : def; };
    drill({ seed: opt('seed', 1), kills: opt('kills', 40), tasks: opt('tasks', 30) }).then((r) => {
      if (process.argv.includes('--json')) console.log(JSON.stringify(r));
      else {
        console.log(`Recovery drill, seed ${r.seed}: ${r.tasks} tasks, ${r.kills} kills (${r.killedMidWork} with work in flight), ${r.runs} runs, ${(r.ms / 1000).toFixed(1)} s.`);
        console.log(`Tasks: ${JSON.stringify(r.statuses)}. Tool runs: ${r.executions}. Writes run twice: ${r.writesRunTwice}. Interrupted writes not repeated: ${r.interruptedWrites}. Reads run again: ${r.readsRunAgain}.`);
        console.log(r.ok ? 'PASS: the database stayed intact after every kill and no write ran twice.' : 'FAIL:\n- ' + r.problems.join('\n- '));
      }
      process.exitCode = r.ok ? 0 : 1;
    }, (e) => { console.error(e.stack || e); process.exitCode = 1; });
  }
}
module.exports = { drill };
