#!/usr/bin/env node
'use strict';
// LIMINAL worker: lend this machine's models to a colony.
//   join <code> [--name NAME]     enroll with a colony (code from its Relay Tower)
//   run [--concurrency N]         connect and run jobs until stopped (Ctrl+C)
//   status                        what this machine offers and which colony it belongs to
//   forget                        delete this machine's worker key
// Options: --state DIR (default ~/.liminal-worker)
const { parseArgs } = require('node:util');
const os = require('node:os');
const path = require('node:path');
const { WorkerNode, join, forget, readState, discover, defaultDir, STATE_FILE } = require('./worker');

const USAGE = `LIMINAL worker: run model calls for a LIMINAL colony on this machine.

  liminal-worker join <code> [--name NAME]   enroll with a colony (make the code in its Relay Tower)
  liminal-worker run [--concurrency N]       connect and run jobs until stopped (Ctrl+C)
  liminal-worker status                      what this machine offers, and which colony it belongs to
  liminal-worker forget                      delete this machine's worker key

Options: --state DIR   where the worker key is kept (default ${path.join('~', '.liminal-worker')})

A worker runs only models on this machine: Ollama at 127.0.0.1:11434, the Claude Code CLI with
its own sign-in, or the scripted demo. It never runs commands or touches files for the colony.`;

async function main(argv) {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, strict: true, options: {
    state: { type: 'string' }, name: { type: 'string' }, concurrency: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  const dir = values.state ? path.resolve(values.state) : defaultDir();
  const [cmd, ...rest] = positionals;
  if (values.help || !cmd) { console.log(USAGE); return 0; }
  if (cmd === 'join') {
    if (rest.length !== 1) throw Error('Give the join code: liminal-worker join LW1.…');
    const r = await join(rest[0], { dir, name: values.name || os.hostname() });
    console.log(`Enrolled as "${r.name}" with the colony at ${r.host}:${r.port}.\nKey saved to ${r.file} (only you can read it).\nNext: liminal-worker run`);
    return 0;
  }
  if (cmd === 'status') {
    const s = readState(path.join(dir, STATE_FILE));
    const caps = await discover();
    console.log(s ? `Worker "${s.name}" (${s.workerId.slice(0, 8)}) of the colony at ${s.host}:${s.port}.` : 'Not a worker yet. Run: liminal-worker join <code>');
    console.log(`Offers: ${caps.needs.map(n => n.slice(6)).join(', ')}${caps.models.length ? `\nOllama models: ${caps.models.join(', ')}` : ''}`);
    return 0;
  }
  if (cmd === 'forget') {
    console.log(forget(dir) ? 'Worker key deleted. Revoke this worker in the colony\'s Relay Tower too.' : 'This machine had no worker key.');
    return 0;
  }
  if (cmd === 'run') {
    const concurrency = values.concurrency === undefined ? 1 : Number(values.concurrency);
    const node = new WorkerNode({ dir, concurrency, log: (m) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`) });
    console.log(`Worker "${node.state.name}" connecting to ${node.where}. Ctrl+C stops it.`);
    return await new Promise((resolve) => {
      const stop = () => { node.stop(); resolve(0); };
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
      node.onFatal = () => resolve(2);
      node.start();
    });
  }
  throw Error(`Unknown command "${cmd}". Run liminal-worker --help.`);
}

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (e) => { console.error(String(e.message || e)); process.exit(1); });
}
module.exports = { main, USAGE };
