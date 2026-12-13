// Stops a process and everything it started. On Windows Playwright starts Electron through a shell,
// so ending the shell alone would leave Electron, and any dialog it shows, on the screen.
const { spawnSync } = require('child_process');
const path = require('path');

function stopTree(pid) {
  const run = spawnSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'), ['/PID', String(pid), '/T', '/F'], { windowsHide: true, encoding: 'utf8' });
  return { stopped: run.status === 0, said: String(run.stderr || run.error || '').trim() };
}

module.exports = { stopTree };
