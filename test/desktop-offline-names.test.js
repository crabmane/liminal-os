'use strict';
// The app asks no resolver for a name. A page line such as <link rel="dns-prefetch" href="//name.example">
// made the hidden preview window ask the computer's resolver for a name the page chose; no request
// filter and no content policy sees a name lookup. One switch in src/desktop/main.js stops every
// lookup inside Chromium, and it only counts if it is set before the app is ready.
//
// main.js cannot be loaded under plain node, so this test reads it as text and holds the switch
// in its place. The behaviour itself was shown in real Electron 45.6.1 on Linux, outside this
// suite: pages with dns-prefetch and preconnect lines were drawn through createPreviewer with and
// without the switch, with a DNS-over-HTTPS listener on 127.0.0.1 as the app's only resolver and
// the app's net log kept. Without the switch the listener was asked for the page's names and the
// log held HOST_RESOLVER_MANAGER_REQUEST and DNS_TRANSACTION events for them. With it the pages
// were still drawn and the log held no event for any of the names. Windows and macOS are untried.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const MAIN = path.join(__dirname, '..', 'src', 'desktop', 'main.js');
const CALL = "app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');";

test('main.js turns name lookups off before the app is ready and before any window is made', () => {
  // Lines of code only: a call inside a comment sets nothing.
  const code = fs.readFileSync(MAIN, 'utf8').split(/\r?\n/).map((line) => (/^\s*\/\//.test(line) ? '' : line));
  const lineOf = (text) => code.findIndex((line) => line.includes(text));
  const at = code.indexOf(CALL);
  assert.notEqual(at, -1, `main.js has to hold this line, on its own and not inside a block: ${CALL}`);
  assert.equal(code.filter((line) => line.includes('host-resolver-rules')).length, 1, 'the rule is set once and nowhere changed');
  assert.equal(code.some((line) => line.includes('removeSwitch')), false, 'no switch is taken away again');
  const ready = lineOf('app.whenReady('), made = lineOf('new BrowserWindow(');
  assert.ok(ready > -1 && made > -1, 'main.js waits for the app to be ready and makes a window');
  assert.ok(at < ready, 'the switch stands before the first app.whenReady(');
  assert.ok(at < made, 'the switch stands before the first window is made');
});
