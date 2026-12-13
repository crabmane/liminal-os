// scripts/egress-sink.js is what the window test points Chromium at instead of the network.
// These tests talk to it over loopback only; the host names are made up and never looked up.
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const { createEgressSink, SILENT } = require('../scripts/egress-sink.js');

async function until(ok, ms = 2000) {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) return false;
    await new Promise((again) => setTimeout(again, 10));
  }
  return true;
}

// Starts a sink on a free loopback port and takes it down again when the test ends.
async function start(t) {
  const { server, egress } = createEgressSink();
  const sockets = [];
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  t.after(() => new Promise((done) => {
    for (const socket of sockets) socket.destroy();
    server.close(done);
  }));
  const connect = () => new Promise((resolve, reject) => {
    const socket = net.connect(server.address().port, '127.0.0.1', () => resolve(socket));
    socket.on('error', reject);
    sockets.push(socket);
  });
  return { egress, connect };
}

// Sends one proxy request and gives back everything the sink answered before it hung up.
async function ask(connect, request) {
  const socket = await connect();
  let answer = '';
  socket.setEncoding('latin1');
  socket.on('data', (chunk) => { answer += chunk; });
  const closed = new Promise((done) => socket.on('close', done));
  socket.write(request);
  await closed;
  return answer;
}

test('the sink writes down where each proxied request was going and refuses it', async (t) => {
  const { egress, connect } = await start(t);
  const tunnel = await ask(connect, 'CONNECT updates.example.test:443 HTTP/1.1\r\nHost: updates.example.test:443\r\n\r\n');
  const plain = await ask(connect, 'GET http://dictionary.example.test/en-us.bdic HTTP/1.1\r\nHost: dictionary.example.test\r\n\r\n');
  assert.match(tunnel, /^HTTP\/1\.1 403 /);
  assert.match(plain, /^HTTP\/1\.1 403 /);
  assert.deepEqual(egress, ['updates.example.test:443', 'dictionary.example.test']);
});

test('a connection that opens and never sends a request is still counted', async (t) => {
  const { egress, connect } = await start(t);
  await connect();
  assert.equal(await until(() => egress.length === 1), true, 'the sink did not count the silent connection');
  assert.deepEqual(egress, [SILENT]);
});
