// The last-resort stop in scripts/accept-native.js. Playwright starts Electron through a shell on
// Windows, so the process it hands back is that shell. This shows that ending the shell alone leaves
// the program it started running, and that stopTree ends both.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { stopTree } = require('../scripts/stop-tree.js');

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// Starts a long-running program through a shell, the way Playwright starts Electron on Windows, and
// returns the shell and the program's own pid.
function startTree(t) {
  const shell = spawn(`"${process.execPath}" -e "console.log(process.pid);setInterval(()=>{},1000)"`, [], { shell: true, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  const inner = new Promise((done, fail) => {
    let text = '';
    shell.stdout.on('data', (chunk) => { text += chunk; if (text.includes('\n')) done(Number(text.trim().split(/\s+/)[0])); });
    shell.on('error', fail);
  });
  t.after(async () => { const pid = await inner; try { process.kill(pid); } catch {} try { shell.kill(); } catch {} });
  return { shell, inner };
}

test('stopping only the shell leaves the program it started, and stopTree ends the whole tree',
  { skip: process.platform === 'win32' ? false : 'only Windows starts Electron through a shell' }, async (t) => {
    const first = startTree(t);
    const leftBehind = await first.inner;
    first.shell.kill();
    await sleep(1500);
    assert.equal(alive(leftBehind), true, 'ending the shell alone also ended the program, so the shell is not in the way here');

    const second = startTree(t);
    const program = await second.inner;
    const stop = stopTree(second.shell.pid);
    assert.equal(stop.stopped, true, stop.said);
    for (let i = 0; i < 20 && alive(program); i++) await sleep(250);
    assert.equal(alive(program), false, 'the program the shell started is still running');
  });
