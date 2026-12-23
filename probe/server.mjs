import net from 'node:net';
const log = (...a) => console.log('SERVER', ...a);
let n = 0;
net.createServer((s) => { const id = ++n; log('connect', id); s.on('error', (e) => log('error', id, e.code)); s.on('close', () => log('close', id));
  s.on('data', (d) => { log('data', id, d.length, d.subarray(8).toString()); const b = Buffer.from('{"evt":"READY","n":' + id + '}'); const h = Buffer.alloc(8); h.writeUInt32LE(1, 0); h.writeUInt32LE(b.length, 4);
    if (d.subarray(8).toString().includes('bye')) return s.destroy(); setTimeout(() => s.write(Buffer.concat([h, b])), 300); }); }).listen('\\\\?\\pipe\\discord-ipc-0', () => log('listening'));
