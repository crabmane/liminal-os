'use strict';
// A stand-in for the Discord app's local connection, for tests. It is not Discord: it speaks the part of
// https://docs.discord.com/developers/topics/rpc that src/core/presence.js uses, and writes down what it was sent.
const net = require('node:net');

const pack = (op, body) => {
  const data = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)), head = Buffer.alloc(8);
  head.writeUInt32LE(op, 0); head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data]);
};

// `on(op, body, socket, answer)` may take a message over by returning true. `name` is the name the application was
// registered under. `seen` holds every message, and { gone: true } when a connection ends.
function standInDiscord({ name = 'LIMINAL OS', on = () => false } = {}) {
  const seen = [], sockets = new Set();
  const server = net.createServer((socket) => {
    let held = Buffer.alloc(0);
    sockets.add(socket);
    socket.on('error', () => {});
    socket.on('close', () => { sockets.delete(socket); seen.push({ gone: true }); });
    socket.on('data', (chunk) => {
      held = Buffer.concat([held, chunk]);
      while (held.length >= 8 && held.length >= 8 + held.readUInt32LE(4)) {
        const op = held.readUInt32LE(0), size = held.readUInt32LE(4), body = JSON.parse(held.subarray(8, 8 + size));
        held = held.subarray(8 + size);
        seen.push({ op, body });
        const answer = (code, reply) => socket.write(pack(code, reply));
        if (on(op, body, socket, answer)) continue;
        if (op === 0) answer(1, { cmd: 'DISPATCH', evt: 'READY', data: { v: 1, user: { id: '80351110224678912', username: 'stand-in-account' } } });
        else if (op === 1) answer(1, { cmd: body.cmd, evt: null, nonce: body.nonce, data: body.args.activity ? { ...body.args.activity, name, application_id: '1' } : null });
      }
    });
  });
  return {
    server, seen,
    activities: () => seen.filter((m) => m.op === 1).map((m) => m.body.args.activity ?? null),
    listen: (place) => new Promise((ok, no) => server.once('error', no).listen(place, ok)),
    drop: () => { for (const socket of sockets) socket.destroy(); },
    close: () => new Promise((ok) => { for (const socket of sockets) socket.destroy(); server.close(ok); }),
  };
}

module.exports = { standInDiscord, pack };
