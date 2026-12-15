#!/usr/bin/env node
'use strict';
// Harness benchmarks (M12). Measures the parts of the AI harness that do not depend on a model:
// opening a world, the task loop, the event log, memory recall, workflow ticks and plugin calls.
// Agents are scripted test fixtures (no AI), so the numbers are the harness's own overhead; a real
// model turn adds its own seconds on top. Every run prints the machine it ran on.
//
//   node scripts/bench.js [--quick] [--json]
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');

const quick = process.argv.includes('--quick');
const ms = (t0) => Number(process.hrtime.bigint() - t0) / 1e6;
const now = () => process.hrtime.bigint();
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const round = (x) => Math.round(x * 100) / 100;
const WORDS = 'garden water seed lamp tower relay archive harvest river stone signal ledger kiln forge loom orchard beacon cellar granary mill'.split(' ');
const words = (i, n) => Array.from({ length: n }, (_, k) => WORDS[(i * 7 + k * 13) % WORDS.length]).join(' ');

function world() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-bench-'));
  return { dir, h: new Harness(dir), done() { try { this.h.close(); } catch {} fs.rmSync(dir, { recursive: true, force: true }); } };
}
async function until(fn) { while (!fn()) await new Promise(r => setTimeout(r, 5)); }

async function taskLoop(n) {
  const w = world();
  try {
    const { h } = w;
    const project = h.createProject({ name: 'Bench' });
    fs.writeFileSync(path.join(project.workspace, 'notes.txt'), words(1, 200));
    const agent = h.createAgent({ name: 'Bench', provider: { kind: 'scripted', script: [
      { say: 'look', tool: { name: 'list_files', arguments: {} } },
      { say: 'read', tool: { name: 'read_file', arguments: { path: 'notes.txt' } } },
      { say: 'Done.' },
    ] } });
    const r = new Runner(h);
    const t0 = now();
    for (let i = 0; i < n; i++) h.createTask({ projectId: project.id, agentId: agent.id, title: `Bench ${i + 1}`, goal: 'Read the notes.' });
    const created = ms(t0);
    r.start();
    await until(() => h.get("SELECT COUNT(*) n FROM tasks WHERE status='done'").n === n);
    const total = ms(t0);
    r.close();
    return { tasks: n, toolCallsEach: 2, createMs: round(created), totalMs: round(total), tasksPerSecond: round(n / (total / 1000)), events: h.get('SELECT COUNT(*) n FROM events').n };
  } finally { w.done(); }
}

function eventLog(n) {
  const w = world();
  try {
    const t0 = now();
    for (let i = 0; i < n; i++) w.h.events.append('harness.recovered', { tasks: i });
    const single = ms(t0);
    const t1 = now();
    w.h.events.transaction(() => { for (let i = 0; i < n; i++) w.h.events.append('harness.recovered', { tasks: i }); });
    const batched = ms(t1);
    const t2 = now();
    for (let i = 0; i < 50; i++) w.h.events.list({ after: Math.floor(n * 1.5), limit: 200 });
    return { events: n, perSecondOneByOne: round(n / (single / 1000)), perSecondInOneTransaction: round(n / (batched / 1000)), listPage200Ms: round(ms(t2) / 50) };
  } finally { w.done(); }
}

function memory(n) {
  const w = world();
  try {
    const { h } = w;
    const project = h.createProject({ name: 'Bench' });
    const agent = h.createAgent({ name: 'Bench', provider: { kind: 'scripted', script: [{ say: 'hi' }] } });
    const t0 = now();
    h.events.transaction(() => {
      for (let i = 0; i < n; i++) h.memory.create({ scope: i % 2 ? 'project' : 'colony', ownerId: i % 2 ? project.id : null, title: `Note ${i} ${words(i, 3)}`, body: words(i, 60) }, { event: false });
    });
    const insert = ms(t0);
    const times = [];
    for (let i = 0; i < 200; i++) { const t = now(); h.memory.recall(agent.id, project.id, words(i, 2)); times.push(ms(t)); }
    return { memories: n, insertPerSecond: round(n / (insert / 1000)), recallMedianMs: round(pct(times, 0.5)), recallP95Ms: round(pct(times, 0.95)) };
  } finally { w.done(); }
}

function openWorld(tasks) {
  const w = world();
  try {
    const { h } = w;
    const project = h.createProject({ name: 'Bench' });
    const agent = h.createAgent({ name: 'Bench', provider: { kind: 'scripted', script: [{ say: 'hi' }] } });
    h.events.transaction(() => { for (let i = 0; i < tasks; i++) { const t = h.createTask({ projectId: project.id, agentId: agent.id, title: `Old ${i}`, goal: 'Done long ago.' }); h.run("UPDATE tasks SET status='done' WHERE id=?", t.id); } });
    h.close();
    const bytes = fs.statSync(path.join(w.dir, 'harness.db')).size;
    const times = [];
    for (let i = 0; i < 5; i++) { const t = now(); w.h = new Harness(w.dir); times.push(ms(t)); w.h.close(); }
    w.h = new Harness(w.dir);
    return { tasks, dbBytes: bytes, openMedianMs: round(pct(times, 0.5)) };
  } finally { w.done(); }
}

function workflows(n) {
  const w = world();
  try {
    const { h } = w;
    const project = h.createProject({ name: 'Bench' });
    const agent = h.createAgent({ name: 'Bench', provider: { kind: 'scripted', script: [{ say: 'hi' }] } });
    for (let i = 0; i < n; i++) {
      const wf = h.automation.fromTemplate({ templateId: 'daily-digest', projectId: project.id, agentId: agent.id, name: `Digest ${i}` });
      h.run('UPDATE workflows SET enabled=1, next_run_at=? WHERE id=?', Date.now() + 3600000, wf.id);
    }
    const times = [];
    for (let i = 0; i < 100; i++) { const t = now(); h.automation.tick(); times.push(ms(t)); }
    return { workflows: n, idleTickMedianMs: round(pct(times, 0.5)) };
  } finally { w.done(); }
}

async function plugin(n) {
  const w = world();
  try {
    const { h } = w;
    const tally = h.plugins.catalog().find(c => c.catalogId === 'text-tally');
    h.plugins.install(h.plugins.catalogPackage('text-tally'), { digest: tally.digest, source: 'catalog' });
    const times = [];
    for (let i = 0; i < n; i++) { const t = now(); await h.plugins.tryTool('text-tally', 'tally', words(i, 50)); times.push(ms(t)); }
    return { calls: n, isolatedProcessPerCall: true, medianMs: round(pct(times, 0.5)), p95Ms: round(pct(times, 0.95)) };
  } finally { w.done(); }
}

async function main() {
  const cpus = os.cpus();
  const result = {
    machine: { cpu: cpus[0]?.model?.trim() || 'unknown', cores: cpus.length, memoryGb: round(os.totalmem() / 2 ** 30), platform: `${process.platform}-${process.arch}`, node: process.version, quick },
    open: [await openWorld(100), await openWorld(quick ? 1000 : 10000)],
    taskLoop: await taskLoop(quick ? 40 : 200),
    events: eventLog(quick ? 2000 : 20000),
    memory: [memory(1000), memory(quick ? 2000 : 10000)],
    workflows: workflows(quick ? 10 : 50),
    plugin: await plugin(quick ? 5 : 20),
  };
  result.rssMb = round(process.memoryUsage().rss / 2 ** 20);
  if (process.argv.includes('--json')) { console.log(JSON.stringify(result, null, 2)); return; }
  const m = result.machine;
  console.log(`Harness benchmarks on ${m.cpu} (${m.cores} cores, ${m.memoryGb} GB), ${m.platform}, Node ${m.node}${quick ? ', quick run' : ''}.`);
  for (const o of result.open) console.log(`Open a world with ${o.tasks} finished tasks (${(o.dbBytes / 1024).toFixed(0)} KB): ${o.openMedianMs} ms (includes the damage check).`);
  const t = result.taskLoop;
  console.log(`Task loop: ${t.tasks} scripted tasks with ${t.toolCallsEach} tool calls each in ${t.totalMs} ms = ${t.tasksPerSecond} tasks/s (${t.events} events).`);
  const e = result.events;
  console.log(`Event log: ${e.perSecondOneByOne}/s one by one, ${e.perSecondInOneTransaction}/s in one transaction; a page of 200 in ${e.listPage200Ms} ms.`);
  for (const x of result.memory) console.log(`Memory recall over ${x.memories} memories: median ${x.recallMedianMs} ms, p95 ${x.recallP95Ms} ms (insert ${x.insertPerSecond}/s).`);
  console.log(`Workflow tick with ${result.workflows.workflows} scheduled workflows, none due: ${result.workflows.idleTickMedianMs} ms.`);
  console.log(`Plugin call (text-tally, a fresh isolated process each call): median ${result.plugin.medianMs} ms, p95 ${result.plugin.p95Ms} ms.`);
  console.log(`Resident memory of this process at the end: ${result.rssMb} MB.`);
}
main().catch((e) => { console.error(e.stack || e); process.exitCode = 1; });
