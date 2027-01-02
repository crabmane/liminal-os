import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const { scan, scanText } = createRequire(import.meta.url)('../../src/core/secret-scan.js');
const w = (name, text) => ['@write', [name, text]];
export default {
  open: (dir) => dir,
  call(dir, op, a) {
    if (op === 'text') return scanText(a[0]);
    if (op === 'scan') return scan(path.join(dir, a[0]), a[1] ?? undefined);
    if (op === 'count') { const { found, ...rest } = scan(path.join(dir, a[0])); return { ...rest, found: found.length, last: found.at(-1) }; }
    if (op === 'link') return fs.symlinkSync(path.join(dir, a[0]), path.join(dir, a[1]));
    if (op === 'large') return fs.writeFileSync(path.join(dir, a[0]), a[1].repeat(a[2]) + a[3]);
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'lines of text', steps: ['', 'nothing here', 'PASSWORD=hunter2hunter', 'password: "ab"', 'password: "abcdef"\r\nAPI_KEY=Xk29dLqPz81a\n\n  secret_token = \'q1w2e3r4t5y6\'', 'SECRET=1234', 'TOKEN=changeme', 'key AKIA0123456789ABCDEF and AKIA9876543210ABCDEF PASSWORD=hunter2hunter', 'xoxb-0123456789', '-----BEGIN PRIVATE KEY-----', 'PASSWORD="é🌃x1y2z3a4b5"', 'PASSWORD="🌃🌃🌃"', '{"client_secret": "a1b2c3d4e5f6", "password": "zz9"}', '\u2028PASSWORD=hunter2hunter', 'a\u0000b', ' '.repeat(19990) + 'PASSWORD=hunter2hunter', ' '.repeat(20000) + 'PASSWORD=hunter2hunter'].map((t) => ['text', [t]]) },
    { name: 'a workspace', steps: [w('p/readme.md', 'nothing'), w('p/b/.env', 'A=1\nDB_PASSWORD=hunter2hunter'), w('p/b/.env.example', 'DB_PASSWORD=hunter2hunter'), w('p/b/.env.local', ''), w('p/.git/config', 'PASSWORD=hunter2hunter'), w('p/sub/.git/x', 'PASSWORD=hunter2hunter'), w('p/a/server.PEM', 'x'), w('p/a/.pem', 'x'), w('p/ID_RSA', ''), w('p/id_rsa.pub', ''), w('p/Credentials.json', '{}'), w('p/Z.txt', 'TOKEN=a1b2c3d4e5f6'), w('p/z-lower.txt', 'TOKEN=a1b2c3d4e5f6'), w('p/_first', 'TOKEN=a1b2c3d4e5f6'), w('p/binary', 'TOKEN=a1b2c3d4e5f6\u0000'), w('out.txt', 'TOKEN=a1b2c3d4e5f6'), ['link', ['out.txt', 'p/link.txt']], ['link', ['.', 'p/loop']], ['scan', ['p']], ['scan', ['p', { limitFiles: 3 }]], ['scan', ['p', { limitFiles: 0 }]], ['scan', ['p', { limitBytes: 20 }]], ['scan', ['p', { limitBytes: 0 }]], ['scan', ['p/readme.md']]] },
    { name: 'large files and many findings', steps: [w('q/a.txt', ''), ['large', ['q/a.txt', 'x\n', 524288, 'TOKEN=a1b2c3d4e5f6']], ['scan', ['q']], ['large', ['q/b.txt', 'TOKEN=a1b2c3d4e5f6\n', 198, 'end']], ['large', ['q/c.txt', 'TOKEN=a1b2c3d4e5f6\n', 5, 'end']], w('q/d.txt', 'never read'), ['count', ['q']]] },
  ],
};
