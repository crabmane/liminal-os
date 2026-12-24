// A stand-in for the Discord app's local connection, for discord_status_smoke.py. It is not Discord: it
// speaks the part of https://docs.discord.com/developers/topics/rpc that src/discord_status.gd uses, and
// writes one JSON line for everything it was sent. Usage: node discord_stand_in.mjs <socket or pipe> <mode>
import net from 'node:net';

const [place, mode] = process.argv.slice(2);
const say = (line) => console.log(JSON.stringify(line));
const pack = (op, body) => {
  const data = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)), head = Buffer.alloc(8);
  head.writeUInt32LE(op, 0); head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data]);
};
const READY = { cmd: 'DISPATCH', evt: 'READY', data: { v: 1, user: { id: '80351110224678912', username: 'stand-in-account' } } };
let greeted = 0;
net.createServer((socket) => {
  let held = Buffer.alloc(0);
  socket.on('error', () => {});
  socket.on('close', () => { if (held !== null) say({ gone: true }); });
  socket.on('data', (chunk) => {
    held = Buffer.concat([held, chunk]);
    while (held.length >= 8 && held.length >= 8 + held.readUInt32LE(4)) {
      const op = held.readUInt32LE(0), size = held.readUInt32LE(4), body = size ? JSON.parse(held.subarray(8, 8 + size)) : null;
      held = held.subarray(8 + size);
      say({ op, body });
      if (op === 0) {
        greeted += 1;
        if (mode === 'silent') continue;
        if (mode === 'closes') { socket.end(pack(2, { code: 4000, message: 'Invalid Client ID' })); continue; }
        if (mode === 'garbage') { socket.write(pack(1, '{"cmd":"DISPATCH","evt":"READY","data":SECRETWORD}')); continue; }
        if (mode === 'large') { const head = Buffer.alloc(8); head.writeUInt32LE(1, 0); head.writeUInt32LE(70000, 4); socket.write(head); continue; }
        if (mode.startsWith('stops reading')) {
          const [count, size] = mode.endsWith('small') ? [4000, 100] : [12, 60000];
          socket.pause(); socket.write(pack(1, READY));
          for (let i = 0; i < count; i += 1) socket.write(pack(3, { filler: 'x'.repeat(size) }));
          continue;
        }
        if (mode === 'odd checks') { socket.write(Buffer.concat([pack(1, READY), pack(3, ''), pack(3, [1])])); continue; }
        if (mode === 'slow greeting') { setTimeout(() => socket.write(pack(1, READY)), 3000); continue; }
        // In two pieces, with a check in front that has to be answered.
        const answer = Buffer.concat([pack(3, { are: 'you there' }), pack(1, READY)]);
        socket.write(answer.subarray(0, 30)); setTimeout(() => socket.write(answer.subarray(30)), 100);
      } else if (op === 3) {
        socket.write(pack(4, body));
      } else if (op === 1) {
        if (mode === 'refuses') { socket.write(pack(1, { cmd: body.cmd, evt: 'ERROR', nonce: body.nonce, data: { code: 4002, message: 'no' } })); continue; }
        if (mode === 'keeps quiet' && !body.args.activity) continue;
        if (mode === 'other name at the end' && !body.args.activity) {
          setTimeout(() => socket.write(pack(1, { cmd: body.cmd, evt: null, nonce: body.nonce, data: { name: 'Somebody else' } })), 300);
          continue;
        }
        const name = mode === 'other name' ? 'Somebody else' : 'LIMINAL OS';
        socket.write(pack(1, { cmd: body.cmd, evt: null, nonce: body.nonce, data: body.args.activity ? { ...body.args.activity, name, application_id: '1' } : null }));
        if (mode === 'goes away' && greeted === 1) setTimeout(() => socket.destroy(), 400);
      }
    }
  });
}).listen(place, () => say({ listening: true }));
