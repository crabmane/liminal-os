// Project interiors (spec §22): walking into a storefront's door enters that project's building.
// Layout and contents are pure so they can be tested; world.js turns them into meshes.
// Every room shows only what the project workspace (kernel records, folder, git) actually holds,
// with an honest empty state otherwise: no invented files, commits, test results or agents.

// Local coordinates; world.js offsets the whole building far off the map (fog hides the outside).
export const ORIGIN = { x: 0, z: -140 };
export const HALL = { x0: 0, x1: 22, z0: -1.25, z1: 1.25 };
const W = 5.5; // room width along the hall
const room = (key, name, i, side) => ({ key, name, x0: i * W, x1: (i + 1) * W, z0: side > 0 ? HALL.z1 : HALL.z0 - 5, z1: side > 0 ? HALL.z1 + 5 : HALL.z0, side });
export const ROOMS = [
  { key: 'lobby', name: 'LOBBY', x0: -6, x1: 0, z0: -3, z1: 3, side: 0 },
  room('dev', 'DEVELOPMENT FLOOR', 0, 1),
  room('arch', 'ARCHITECTURE ROOM', 1, 1),
  room('research', 'RESEARCH ROOM', 2, 1),
  room('lab', 'TESTING LABORATORY', 3, 1),
  room('meeting', 'MEETING AREA', 0, -1),
  room('docs', 'DOCUMENTATION OFFICE', 1, -1),
  room('release', 'RELEASE ROOM', 2, -1),
];
export const EXIT = { x: -6, z: 0, width: 1.6 }; // lobby's west wall: walk into it to leave

// Which room a local point is in (null outside the building).
export function roomAt(x, z) {
  for (const r of ROOMS) if (x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1) return r;
  if (x >= HALL.x0 && x < HALL.x1 && z >= HALL.z0 && z < HALL.z1) return { key: 'hall', name: 'HALLWAY' };
  return null;
}

const STATUS_COLOR = { done: 0x6fa860, running: 0x5fb3a6, verifying: 0x5fb3a6, queued: 0x8a8a80, blocked: 0xe0b27a,
  waiting_approval: 0xffb35c, failed: 0xc0504a, interrupted: 0xc0504a, cancelled: 0x5a5a55, skipped: 0x6a6a64,
  draft: 0x8a8a80, planning: 0x5fb3a6, active: 0x5fb3a6 };
export const colorFor = (status) => STATUS_COLOR[status] ?? 0x8a8a80;
const cut = (s, n) => { const t = String(s ?? ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const ago = (t, now) => {
  if (!t) return 'never';
  const m = Math.round((now - t) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

// Where an agent working on this project stands, and what its label says: from its task's status and the
// last tool it called (the kernel's audit), never guessed. Waiting for approval: by the goal board.
const TOOL_ROOM = {
  'tests.run': ['lab', 'RUNNING TESTS'], 'fs.read': ['research', 'READING'], 'fs.search': ['research', 'SEARCHING'],
  'fs.list': ['arch', 'LOOKING AROUND'], 'git.status': ['release', 'CHECKING GIT'], 'git.diff': ['release', 'REVIEWING CHANGES'],
  'fs.write': ['dev', 'WRITING'], 'model.call': ['dev', 'THINKING'],
};
export function roomForAgent(a) {
  if (a.status === 'waiting_approval') return { room: 'meeting', doing: 'WAITING FOR YOU' };
  const [room, doing] = TOOL_ROOM[a.tool] ?? ['dev', 'WORKING'];
  return { room, doing: a.status === 'verifying' ? 'CHECKING THE GOAL' : doing };
}

// workspace: the result of the kernel's projectWorkspace(). Returns what each room displays.
export function roomContents(w, now = Date.now()) {
  const p = w.project;
  const testDetail = w.tests?.lastRun?.detail ?? '';
  const lab = !w.tests?.lastRun ? { state: 'none', color: 0x3a3c3f, line: 'No test run recorded yet' }
    : /^passed/.test(testDetail) ? { state: 'passed', color: 0x6fa860, line: cut(testDetail, 60) }
      : { state: 'failed', color: 0xc0504a, line: cut(testDetail, 60) };
  return {
    lobby: { title: cut(p.name, 28).toUpperCase(), lines: [cut(p.path, 60), p.missing ? 'FOLDER MISSING' : p.active ? 'Active this week' : 'Quiet', `Last inspected ${ago(p.last_inspected_at, now)}`] },
    dev: {
      agents: w.agents.map((a) => ({ name: a.name, status: a.status, task: cut(a.title, 40), ...roomForAgent(a) })),
      tasks: w.tasks.slice(0, 8).map((t) => ({ text: cut(`#${t.id} ${t.title}`, 48), status: t.status, color: colorFor(t.status) })),
      empty: w.tasks.length ? null : 'No tasks yet',
    },
    arch: {
      entries: w.files.entries.slice(0, 24).map((f) => ({ name: cut(f.name, 18), type: f.type, size: f.size })),
      more: Math.max(0, w.files.total - Math.min(24, w.files.entries.length)),
      empty: w.files.entries.length ? null : (p.missing ? 'Folder missing' : 'Empty folder'),
    },
    research: {
      lines: (w.research ?? []).slice(0, 10).map((r) => cut(`${ago(r.at, now)} · ${r.tool} ${r.what}`, 52)),
      empty: (w.research ?? []).length ? null : 'Nothing read or searched by an agent yet',
    },
    lab,
    meeting: {
      goals: w.goals.slice(0, 6).map((g) => ({ text: cut(g.title, 40), status: g.status, color: colorFor(g.status) })),
      empty: w.goals.length ? null : 'No goals for this project',
    },
    docs: {
      lines: w.docs.slice(0, 8).map((d) => cut(`${d.path}${d.firstLine ? ' — ' + d.firstLine : ''}`, 52)),
      empty: w.docs.length ? null : 'No README or docs found',
    },
    release: !w.git?.isRepo ? { isRepo: false, empty: 'Not a git repository' } : {
      isRepo: true, branch: cut(w.git.branch || '(unknown)', 24), changed: w.git.changed,
      commits: w.git.commits.slice(0, 6).map((c) => cut(`${c.hash} ${c.subject}`, 48)),
      empty: w.git.commits.length ? null : 'No commits yet',
    },
  };
}

// Where a storefront's door is (world coordinates), matching buildProjectRow in world.js.
export const doorOf = (front) => ({ x: front.x + 2.3, z: front.z });
// Walking into the door: close to it, right up against the facade.
export const atDoor = (player, front) => Math.abs(player.x - (front.x + 2.3)) < 0.55 && player.z > front.z - 0.55 && player.z < front.z;
// Walking into the lobby's exit (local coordinates).
export const atExit = (lx, lz) => lx < EXIT.x + 0.5 && Math.abs(lz - EXIT.z) < EXIT.width / 2;
