// The rehearsal without a window. The script runs here as it stands, with what it prints kept.
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), file = require.resolve('../../src/core/rehearse.js'), { Mall } = require('../../src/core/shift.js');
export default {
  open: (dir, now) => ({ dir, now }),
  call({ dir, now }, op, a) {
    if (op === 'claim') { const m = new Mall(dir, { now }); try { return m.claim(...a); } finally { m.close(); } }
    if (op !== 'rehearse') throw Error('No such call ' + op);
    const [argv, log, code] = [process.argv, console.log, process.exitCode], said = [];
    delete require.cache[file];
    process.argv = [argv[0], file, dir]; process.exitCode = 0; console.log = (x) => said.push(x);
    try { require(file); const r = JSON.parse(said.join('\n')); return [{ ...r, profile: path.basename(r.profile) === path.basename(dir) }, process.exitCode === 0]; } finally { process.argv = argv; process.exitCode = code; console.log = log; }
  },
  cases: [
    { name: 'a new profile, then the same one', steps: [['rehearse'], ['@clock', [1_767_000_100_000]], ['rehearse'], ['@db', ['mall.db']]] },
    { name: 'a sample that is there', steps: [['claim', ['two']], ['claim', ['single']], ['rehearse'], ['@db', ['mall.db']]] },
    { name: 'a receipt that is not ready', steps: [['rehearse'], ['@sql', ['mall.db', "UPDATE receipts SET payload=json_set(payload,'$.status','held')"]], ['rehearse']] },
  ],
};
