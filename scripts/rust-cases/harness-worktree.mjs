// The proof of a README repair on a throwaway copy, made with the real git below the case's own folder.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const { stageFixtureWorktree } = createRequire(import.meta.url)('../../src/core/worktree.js');
const old = 'Read [the orientation](docs/old.md) first.', next = 'Read [the orientation](docs/orientation.md) first.', bytes = (link) => ['# Sample', link, 'Footer.', ''].join('\n');
const docs = { 'docs/orientation.md': '# Getting Started\nHello.\n', 'docs/help.md': '# Support\nUnknown.\n' };
const diff = (was, now, before = ' # Sample', after = ' Footer.', span = '1,3') => ['diff --git a/README.md b/README.md', '--- a/README.md', '+++ b/README.md', `@@ -${span} +${span} @@`, ...(before ? [before] : []), '-' + was, '+' + now, ...(after ? [after] : []), ''].join('\n');
const sample = { readme: bytes(old), docs, proposed: bytes(next), patch: diff(old, next), approved: true }, stage = (more = {}) => ['stage', [{ ...sample, ...more }]];
const line = (was, now) => stage({ readme: bytes(was), proposed: bytes(now), patch: diff(was, now) }), extra = (k, v = '# Getting Started') => stage({ docs: { ...docs, [k]: v } });
export default {
  open: (dir) => { fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true }); return dir; },
  call(dir, op, a) {
    const kept = {}, set = { TMPDIR: path.join(dir, 'tmp'), GIT_DIR: '/wrong', GIT_CONFIG_GLOBAL: '/wrong', ...(op === 'without' ? { PATH: path.join(dir, 'tmp') } : {}) };
    for (const k of Object.keys(set)) { kept[k] = process.env[k]; process.env[k] = set[k]; }
    try { return [stageFixtureWorktree(a[0]), fs.readdirSync(set.TMPDIR)]; } finally { for (const [k, v] of Object.entries(kept)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  },
  cases: [
    { name: 'a repair that applies', steps: [stage(), line('![x](docs/none.md) [a [b](docs/old.md) é', '![x](docs/none.md) [a [b](docs/orientation.md) é'), line('[x](docs/orientation.md) [y](docs/old.md)', '[x](docs/orientation.md) [y](docs/orientation.md)'),
      stage({ readme: old + '\n', proposed: next + '\n', patch: diff(old, next, '', '', '1,1') }), stage({ readme: old + '\nEnd.\n', proposed: next + '\nEnd.\n', patch: diff(old, next, '', ' End.', '1,2') }), stage({ readme: '# A\n' + old + '\n', proposed: '# A\n' + next + '\n', patch: diff(old, next, ' # A', '', '1,2') }),
      stage({ docs: { 'docs/orientation.md': '# Quick Start  \t' } }), ['without', [sample]], ['@files']] },
    { name: 'what is refused before anything runs', steps: [...[false, null, 'true', 1, undefined].map((approved) => stage({ approved })), ['stage', [{}]], stage({ patch: sample.patch.replaceAll('README.md', 'docs/orientation.md') }), stage({ patch: sample.patch + sample.patch }), stage({ patch: '' }), stage({ proposed: sample.proposed.replace('Footer.', 'Injected.') }), stage({ proposed: sample.proposed.replace('docs/orientation.md', 'docs/help.md') }), stage({ proposed: sample.proposed + 'x\n' }), stage({ proposed: sample.readme }),
      ...['docs/../other.md', 'Docs/orientation.md', 'docs/a\\b.md', 'docs/aux.md', 'docs/com1.md', 'docs/lpt9.md', 'README.md', '.git/config', 'docs/1.md', 'docs/' + 'a'.repeat(62) + '.md', 'docs/a.md.md'].map((k) => extra(k)), ...['docs/com0.md', 'docs/' + 'a'.repeat(61) + '.md'].map((k) => extra(k, 'x')), extra('docs/x.md', 5), extra('docs/x.md', 'x'.repeat(16385)), extra('docs/x.md', 'a\rb'),
      stage({ docs: {} }), stage({ docs: null }), stage({ docs: [] }), stage({ docs: Object.fromEntries(Array.from({ length: 17 }, (_, i) => ['docs/a' + i + '.md', 'x'])) }), stage({ docs: { 'docs/orientation.md': '# Getting Started now' } }), stage({ docs: { 'docs/orientation.md': '\n# Getting Started' } }),
      stage({ readme: sample.readme.replaceAll('\n', '\r\n') }), stage({ readme: sample.readme.trim() }), stage({ readme: 5 }), stage({ readme: '\u0000\n' }), stage({ readme: 'x'.repeat(16384) + '\n' }), stage({ proposed: null }), stage({ patch: 'x'.repeat(65537) }), stage({ readme: bytes(old + ' ' + old) }), stage({ readme: bytes('![x](docs/old.md)') }), stage({ readme: bytes('[](docs/old.md)') }), stage({ readme: bytes('[x] (docs/old.md)') }), stage({ readme: bytes('[x](docs/orientation.md)') }), ['@files']] },
  ],
};
