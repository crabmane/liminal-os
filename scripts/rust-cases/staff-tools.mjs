// The search for command line tools, with programs that are only a few bytes and never started. The
// recording depends on Unix file modes and links, so it is replayed on Linux only.
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { StaffDesk, findExecutable } = require('../../src/core/staff.js');
const { importSessionTranscript } = require('../../src/core/session-import.js');
const ELF = '7f454c4600', dirs = (...names) => names.join(':');
// A stand-in for the started program: it writes this output and ends with this code.
const child = (output, errors, code) => () => {
  const c = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), kill() {} });
  queueMicrotask(() => { if (output) c.stdout.emit('data', Buffer.from(output)); if (errors) c.stderr.emit('data', Buffer.alloc(errors)); c.emit('close', code); });
  return c;
};
const platforms = (PATH, name) => ['linux', 'darwin', 'win32'].map((p) => ['find', [PATH, p, name, true]]);
export default {
  open: (dir) => dir,
  async call(dir, op, a) {
    const env = { PATH: typeof a[0] === 'string' ? a[0].replaceAll('~', dir) : undefined };
    if (op === 'file') { const f = path.join(dir, a[0]); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(a[1], 'hex')); fs.chmodSync(f, a[2]); return; }
    if (op === 'symlink') return void fs.symlinkSync(path.join(dir, a[0]), path.join(dir, a[1]));
    if (op === 'link') return void fs.linkSync(path.join(dir, a[0]), path.join(dir, a[1]));
    if (op === 'import') return importSessionTranscript(path.join(dir, a[0]), true, 'codex');
    if (op === 'find') return findExecutable(a[2], a[3], { env, platform: a[1] });
    const desk = new StaffDesk(path.join(dir, 'desk'), { env, platform: a[1], launch: child(a[4], a[5], a[6]) });
    try { return op === 'discover' ? desk.discover() : await desk.diagnose(a[2], a[3]); } finally { desk.close(); }
  },
  cases: [
    { name: 'scripts are found, only native programs could be asked', steps: [['discover', ['~/bin', 'linux']], ['file', ['bin/claude', Buffer.from('#!/bin/sh\n').toString('hex'), 0o755]], ['file', ['bin/codex', ELF, 0o644]], ['discover', ['~/bin', 'linux']], ['file', ['bin/codex', ELF, 0o755]], ['discover', ['~/bin', 'linux']], ['discover', [null, 'linux']], ['discover', ['', 'linux']], ['discover', ['bin', 'linux']], ['discover', ['/~/bin', 'linux']], ['discover', ['"~/bin"', 'linux']], ['discover', ['~/bin"', 'linux']]] },
    { name: 'the first that fits, through links', steps: [['file', ['one/codex', '7f45', 0o755]], ['file', ['two/codex/x', '', 0o644]], ['file', ['real/tool', ELF, 0o755]], ['file', ['four/codex', ELF, 0o755]], ['file', ['one/x', '', 0o644]], ['symlink', ['one/gone', 'one/claude']], ['file', ['three/x', '', 0o644]], ['symlink', ['real/tool', 'three/codex']], ['symlink', ['two/codex', 'three/claude']],
      ['find', [dirs('~/one', '~/two', '~/three', '~/four'), 'linux', 'codex', false]], ['find', [dirs('~/one', '~/two', '~/three', '~/four'), 'linux', 'codex', true]], ['find', [dirs('~/two', '~/four'), 'linux', 'codex', true]], ['find', ['~/one', 'linux', 'codex', true]], ['find', [dirs('~/one', '~/three'), 'linux', 'claude', false]], ['find', [dirs('~/one', '~/three'), 'linux', 'claude', true]],
      ['find', [dirs(...Array(127).fill('~/none'), '~/four'), 'linux', 'codex', true]], ['find', [dirs(...Array(128).fill('~/none'), '~/four'), 'linux', 'codex', true]]] },
    { name: 'what a native program begins with', steps: [ELF, 'feedfacf', 'cffaedfe', 'cafebabe', 'bebafeca', 'cafebabf', 'bfbafeca', '4d5a0000', 'feedface', '7f454c'].flatMap((hex) => [['file', ['bin/codex', hex, 0o755]], ['file', ['bin/codex.exe', hex, 0o644]], ...platforms('~/bin', 'codex')]) },
    { name: 'a transcript that is a link', steps: [['@write', ['a.jsonl', '{"type":"error"}']], ['import', ['a.jsonl']], ['symlink', ['a.jsonl', 'b.jsonl']], ['import', ['b.jsonl']], ['link', ['a.jsonl', 'c.jsonl']], ['import', ['a.jsonl']], ['import', ['c.jsonl']], ['@remove', ['c.jsonl']], ['import', ['a.jsonl']]] },
    { name: 'Windows names', steps: [['file', ['bin/claude.cmd', '00', 0o644]], ['file', ['bin/codex.bat', '00', 0o644]], ['file', ['bin/codex', '4d5a0000', 0o755]], ['discover', ['~/bin', 'win32']], ['file', ['bin/claude.exe', '4d5a9000', 0o644]], ['find', ['~/bin', 'win32', 'claude', false]], ['discover', ['~/bin', 'win32']]] },
    { name: 'asking for a version', steps: [['file', ['bin/codex', ELF, 0o755]], ['file', ['bin/claude', '2321', 0o755]], ...[['./codex', true], ['codex', false], ['claude', true], ['bash', false]].map((a) => ['diagnose', ['~/bin', 'linux', ...a, '', 0, 0]]),
      ...['codex-cli 1.2.3\n', '1.2.3', 'CODEX 1.2.3-beta.1', 'claude 2.0.1 (Claude Code)', '2.0.1 (claude code)', 'claude-code 1.2.3+x-y.z', '12345.1.1', '1.2', '1.2.3.4', '1.2.3-', '1.2.3-' + 'x'.repeat(32), '1.2.3-' + 'x'.repeat(33), '1.2.3_1', 'v1.2.3', 'node 1.2.3', 'codex  1.2.3', 'codex', '1.2.3\n1.2.3', ' \n1.2.3 \t', '1.2.é', '1.2.3-a+b', '1.2.3 (Claude Code) ', '', '1.2.3' + ' '.repeat(2043), '1.2.3' + ' '.repeat(2044)].map((out) => ['diagnose', ['~/bin', 'linux', 'codex', true, out, 0, 0]]),
      ['diagnose', ['~/bin', 'linux', 'codex', true, '1.2.3', 0, 1]], ['diagnose', ['~/bin', 'linux', 'codex', true, '1.2.3', 0, null]], ['diagnose', ['~/bin', 'linux', 'codex', true, '1.2.3', 2043, 0]], ['diagnose', ['~/bin', 'linux', 'codex', true, '1.2.3', 2044, 0]]] },
  ],
};
