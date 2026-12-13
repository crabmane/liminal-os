// The window test's stand-in for the network. Chromium is started with --proxy-server pointing at
// this loopback listener, so every http and https request it makes, from the page or from the
// browser itself, arrives here as a proxy request. Each one is written down and refused.
// A connection is counted when it opens, before any request line arrives, so one that connects
// and sends nothing still shows in the list.
const net = require('net');

const SILENT = '(a connection that sent no request)';

function createEgressSink() {
  const egress = [];
  const server = net.createServer((socket) => {
    const at = egress.push(SILENT) - 1;
    socket.on('error', () => {});
    socket.once('data', (first) => {
      const [verb, target] = first.toString('latin1').split('\r\n')[0].split(' ');
      let host = target || '';
      if (verb !== 'CONNECT') { try { host = new URL(target).host; } catch { /* keep the raw target */ } }
      egress[at] = host;
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    });
  });
  return { server, egress };
}

module.exports = { createEgressSink, SILENT };
