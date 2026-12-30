import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const { readChosen } = createRequire(import.meta.url)('../../src/core/chosen-file.js');
export default {
  open: (dir) => dir,
  call(dir, op, a) {
    const at = (n) => path.join(dir, n);
    if (op === 'link') return fs.symlinkSync(at(a[0]), at(a[1]));
    if (op === 'pipe') { execFileSync('mkfifo', [at(a[0])]); return null; }
    if (op === 'read') { const got = readChosen(at(a[0]), a[1]); return got && Buffer.from(got).toString('base64'); }
    throw Error('No such call ' + op);
  },
  cases: [{ name: 'files, and what is no file', steps: [['@write', ['small.txt', 'hello\u0000é']], ['@write', ['empty', '']], ['@write', ['dir/x', 'x']], ['read', ['small.txt', 1000]], ['read', ['small.txt', 8]], ['read', ['small.txt', 7]], ['read', ['small.txt', 0]], ['read', ['empty', 0]], ['read', ['dir', 1000]], ['read', ['gone', 1000]], ['link', ['small.txt', 'link']], ['read', ['link', 1000]], ['link', ['nowhere', 'broken']], ['read', ['broken', 1000]], ['pipe', ['pipe.glb']], ['read', ['pipe.glb', 1000]]] }],
};
