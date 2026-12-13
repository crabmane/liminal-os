import test from 'node:test';
import assert from 'node:assert/strict';
import { ROOMS, HALL, roomAt, roomContents, atDoor, atExit, colorFor } from '../src/renderer/interior.js';

const empty = {
  project: { name: 'demo', path: 'C:/p/demo', active: false, missing: false, last_inspected_at: null },
  goals: [], tasks: [], agents: [], history: [], research: [], tests: { lastRun: null },
  files: { entries: [], total: 0 }, docs: [], git: { isRepo: false },
};

test('the building has the eight rooms of §22, none overlapping, all reachable from the hall', () => {
  assert.deepEqual(ROOMS.map((r) => r.name), ['LOBBY', 'DEVELOPMENT FLOOR', 'ARCHITECTURE ROOM', 'RESEARCH ROOM',
    'TESTING LABORATORY', 'MEETING AREA', 'DOCUMENTATION OFFICE', 'RELEASE ROOM']);
  for (const a of ROOMS) for (const b of ROOMS) {
    if (a === b) continue;
    assert.ok(a.x1 <= b.x0 || b.x1 <= a.x0 || a.z1 <= b.z0 || b.z1 <= a.z0, `${a.name} overlaps ${b.name}`);
  }
  for (const r of ROOMS.slice(1)) {
    assert.ok(r.z0 === HALL.z1 || r.z1 === HALL.z0, `${r.name} opens onto the hall`);
    assert.equal(roomAt((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2).key, r.key);
  }
  assert.equal(roomAt(11, 0).name, 'HALLWAY');
  assert.equal(roomAt(-3, 0).key, 'lobby');
  assert.equal(roomAt(100, 100), null);
});

test('an empty project shows honest empty states, not invented data', () => {
  const c = roomContents(empty, 1000);
  assert.equal(c.lab.state, 'none');
  assert.match(c.lab.line, /No test run recorded/);
  assert.deepEqual(c.dev.agents, []);
  assert.equal(c.dev.empty, 'No tasks yet');
  assert.equal(c.arch.empty, 'Empty folder');
  assert.equal(c.research.empty, 'Nothing read or searched by an agent yet');
  assert.equal(c.meeting.empty, 'No goals for this project');
  assert.equal(c.docs.empty, 'No README or docs found');
  assert.deepEqual(c.release, { isRepo: false, empty: 'Not a git repository' });
  assert.deepEqual(c.lobby.lines, ['C:/p/demo', 'Quiet', 'Last inspected never']);
  assert.equal(roomContents({ ...empty, project: { ...empty.project, missing: true } }).arch.empty, 'Folder missing');
});

test('rooms reflect the real records: test outcome, goals, tasks, files, git, research', () => {
  const now = 10 * 3600e3;
  const w = {
    ...empty,
    project: { ...empty.project, active: true, last_inspected_at: now - 5 * 60e3 },
    tests: { lastRun: { detail: 'failed · npm test · exit 1' } },
    goals: [{ title: 'Make tests pass', status: 'blocked' }],
    tasks: [{ id: 7, title: 'Run the tests', status: 'failed' }],
    agents: [{ name: 'Claude', status: 'running', title: 'Run the tests' }],
    files: { entries: [{ name: 'src', type: 'dir', size: null }, { name: 'package.json', type: 'file', size: 120 }], total: 30 },
    docs: [{ path: 'README.md', firstLine: 'Demo app' }],
    git: { isRepo: true, branch: 'main', changed: 1, commits: [{ hash: 'abc1234', subject: 'first commit' }] },
    research: [{ at: now - 120e3, tool: 'fs.read', what: 'README.md' }],
  };
  const c = roomContents(w, now);
  assert.equal(c.lab.state, 'failed');
  assert.equal(roomContents({ ...w, tests: { lastRun: { detail: 'passed · npm test · exit 0' } } }, now).lab.state, 'passed');
  assert.equal(roomContents({ ...w, tests: { lastRun: { detail: 'timed out · npm test · exit null' } } }, now).lab.state, 'failed', 'a timeout is not a pass');
  assert.deepEqual(c.meeting.goals, [{ text: 'Make tests pass', status: 'blocked', color: colorFor('blocked') }]);
  assert.equal(c.dev.tasks[0].text, '#7 Run the tests');
  assert.equal(c.dev.agents[0].name, 'Claude');
  assert.equal(c.arch.more, 28);
  assert.equal(c.docs.lines[0], 'README.md — Demo app');
  assert.deepEqual([c.release.branch, c.release.changed, c.release.commits[0]], ['main', 1, 'abc1234 first commit']);
  assert.equal(c.research.lines[0], '2 min ago · fs.read README.md');
  assert.equal(c.lobby.lines[2], 'Last inspected 5 min ago');
});

test('walking into a storefront door enters; walking into the lobby exit leaves', () => {
  const front = { x: 0, z: 16 };
  assert.ok(atDoor({ x: 2.3, z: 15.7 }, front), 'pressed against the door');
  assert.ok(!atDoor({ x: 2.3, z: 14.7 }, front), 'standing back on the pavement (where leaving puts you)');
  assert.ok(!atDoor({ x: 0, z: 15.7 }, front), 'at the window, not the door');
  assert.ok(atExit(-5.7, 0));
  assert.ok(!atExit(-4.8, 0), 'where entering puts you');
  assert.ok(!atExit(-5.7, 2), 'beside the exit door');
});

test('each working agent stands in the room its last tool belongs to', async () => {
  const { roomForAgent } = await import('../src/renderer/interior.js');
  const at = (tool, status = 'running') => { const r = roomForAgent({ tool, status }); return `${r.room}:${r.doing}`; };
  assert.equal(at('tests.run'), 'lab:RUNNING TESTS');
  assert.equal(at('fs.search'), 'research:SEARCHING');
  assert.equal(at('git.diff'), 'release:REVIEWING CHANGES');
  assert.equal(at('fs.write'), 'dev:WRITING');
  assert.equal(at(null), 'dev:WORKING', 'no tool call yet: at a desk');
  assert.equal(at('tests.run', 'waiting_approval'), 'meeting:WAITING FOR YOU');
  assert.equal(at('fs.read', 'verifying'), 'research:CHECKING THE GOAL');
  const c = roomContents({ ...empty, agents: [{ name: 'Claude', status: 'running', title: 't', tool: 'tests.run' }] });
  assert.deepEqual([c.dev.agents[0].room, c.dev.agents[0].doing], ['lab', 'RUNNING TESTS']);
});
