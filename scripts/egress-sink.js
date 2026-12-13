// The window test's stand-in for the network. Chromium is started with --proxy-server pointing at
// this loopback listener, so every http and https request it makes, from the page or from the
// browser itself, arrives here as a proxy request. Each one is written down and refused.
// A connection is counted when it opens, before any request line arrives, so one that connects
// and sends nothing still shows in the list. The request line can arrive in pieces, so it is read
// up to its line end before the destination is taken from it. Until then the entry says that the
// line is not finished, and it keeps saying so if the line never is.
const net = require('net');

const SILENT = '(a connection that sent no request)';
const UNFINISHED = ' (a request line that was not finished)';
// No real request line is this long. A sender that never ends its line is answered here.
const LINE_LIMIT = 8192;

function createEgressSink() {
  const egress = [];
  const server = net.createServer((socket) => {
    const at = egress.push(SILENT) - 1;
    let head = '';
    let answered = false;
    socket.on('error', () => {});
    socket.on('data', (piece) => {
      if (answered) return;
      head += piece.toString('latin1');
      const whole = head.includes('\r\n');
      const line = head.split('\r\n')[0];
      const [verb, target] = line.split(' ');
      let host = target || line;
      if (whole && verb !== 'CONNECT') { try { host = new URL(target).host; } catch { /* keep the raw target */ } }
      egress[at] = whole ? host : host + UNFINISHED;
      if (!whole && head.length < LINE_LIMIT) return;
      answered = true;
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    });
  });
  return { server, egress };
}

module.exports = { createEgressSink, SILENT, UNFINISHED };
