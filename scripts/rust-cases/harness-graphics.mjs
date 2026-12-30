// Graphics cards: what the drivers' files and NVIDIA's own program say. Both are stand-ins; nothing of this computer is read.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const g = createRequire(import.meta.url)('../../src/core/graphics.js');
const GB = 1073741824, card = (n, file, text) => ['@write', [`drm/${n}/device/${file}`, text]], full = (n, total, used, busy) => [card(n, 'mem_info_vram_total', total), ...(used == null ? [] : [card(n, 'mem_info_vram_used', used)]), ...(busy == null ? [] : [card(n, 'gpu_busy_percent', busy)])];
const here = (dir) => { const at = (p) => p.replace('/sys/class/drm', path.join(dir, 'drm')); return { readdirSync: (p) => fs.readdirSync(at(p)), readFileSync: (p, e) => fs.readFileSync(at(p), e), existsSync: () => true }; };
export default {
  open: (dir) => dir,
  call(dir, op, a) {
    if (op === 'amd') return g.amdCards(here(dir));
    if (op === 'smi') return g.readSmi(a[0]);
    if (op === 'path') return g.smiPath(a[0], a[1] == null ? {} : { SystemRoot: a[1] });
    if (op === 'args') return g.SMI_ARGS;
    if (op === 'cards') return g.graphicsCards({ fs: here(dir), platform: 'linux', env: {}, execFile: (_f, _a, _o, done) => done(a[0] === null ? Error('no') : null, a[0]), gpuInfo: async () => ({ gpuDevice: a[1].map((vendorId) => ({ vendorId })) }) });
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'the files of a driver', steps: [['amd'], ...full('card1', 16 * GB + '\n', 2 * GB + '\n', '7\n'), ...full('card10', '1048576', '524288', '0'), ...full('card2', '1572864', 'x', '-1'), ...full('card3', '0'), ...full('card4', 'x', '5'), ...full('card5', '1'.repeat(16)), ...full('card6', '1'.repeat(15), '', '12.5'), ...full('card1-DP-1', '1048576'), ...full('card1234', '1048576'), ...full('renderD128', '1048576'), ['amd'], ['cards', [null, []]], ['cards', ['A, 5, 1, 2', [0x10de, 0x1002, 0x8086, 0x8086, 0xffff, 0x106b, 0x5143, 0x14e4, 0x1022]]]] },
    { name: 'what the program says', steps: [['args'], ...['', 'NVIDIA GeForce RTX 4070, 12282, 1024, 3\r\nNVIDIA Old, [N/A], [N/A], [N/A]\r\n', 'x', ',1,2,3', ' é ,1,2,3', 'a\u0001b\u007fc, 01 ,\t2,3 ,4', '\n\n a, 1, 2, 3\n', 'x'.repeat(70) + ',1', 'a,1234567890123456,1.5,-2', 'n,1,1,1\n'.repeat(20), 'a\rb,1,2,3'].map((t) => ['smi', [t]]), ['cards', ['A, 5, 1, 2', [0x10de, 0x8086]]], ['cards', [null, [0x10de]]], ['cards', ['', []]]] },
    { name: 'where the program is', steps: [['linux'], ['darwin', 'C:\\Windows'], ['win32'], ['win32', 'C:\\Windows'], ['win32', 'd:\\Win_1\\x'], ['win32', '\\\\share\\x'], ['win32', 'C:\\Win dows'], ['win32', 'C:/Windows'], ['win32', 'C:\\'], ['win32', 'C:\\' + 'x'.repeat(60)], ['win32', 'C:\\' + 'x'.repeat(61)], ['win32', 'C:\\..\\x']].map((a) => ['path', a]) },
  ],
};
