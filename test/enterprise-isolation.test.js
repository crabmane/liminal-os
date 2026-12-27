'use strict';
// Real profile isolation, not mocks. The scripted provider is explicitly not AI.
// Each organization uses the existing Mall / Harness SQLite stores, with its own
// workspace and runner; choosing the next organization never mutates open handles.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { OrganizationRegistry } = require('../src/core/organizations');
const { Mall } = require('../src/core/shift');
const { Multiverse } = require('../src/core/multiverse');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { previewShare, commitShare, listShares } = require('../src/core/world-share');

const script = (...steps) => ({kind: 'scripted', script: steps});
const fixture = t => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-enterprise-isolation-')));
  const live = new Set();
  const track = value => { live.add(value); return value; };
  const close = value => { value.close(); live.delete(value); };
  t.after(() => {
    for (const value of [...live].reverse()) close(value);
    fs.rmSync(base, {recursive: true, force: true});
  });
  const open = (registry, id) => {
    const worlds = track(new Multiverse(registry.profileFor(id)));
    const harness = track(new Harness(path.join(worlds.active.root, 'harness')));
    return {worlds, harness, close: () => {close(harness); close(worlds);}};
  };
  return {base, track, close, open};
};

test('real offline work, approvals, scoped memory, settings and legacy records remain isolated across organizations and restart', async t => {
  const f = fixture(t);
  // Construct a legacy profile before Enterprise District exists.
  const old = f.track(new Mall(f.base));
  const oldClaim = old.claim('single');
  const oldReceipt = old.run(oldClaim.id, true);
  f.close(old);
  const oldHarness = f.track(new Harness(path.join(f.base, 'harness')));
  const oldAgent = oldHarness.createAgent({name: 'Legacy analyst', provider: script({say: 'Legacy fixture'})});
  f.close(oldHarness);
  let registry = new OrganizationRegistry(f.base);
  assert.equal(registry.selectedId, 'legacy');
  assert.equal(registry.profileFor('legacy'), f.base);
  const a = registry.create({name: 'Alpha Foundry', mission: 'Alpha private mission'});
  const b = registry.create({name: 'Beta Foundry', mission: 'Beta private mission'});
  assert.equal(registry.selectedId, 'legacy', 'creating organizations does not activate them');
  assert.notEqual(registry.profileFor(a.id), registry.profileFor(b.id));
  assert.notEqual(registry.profileFor(a.id), f.base);
  assert.notEqual(registry.profileFor(b.id), f.base);
  registry.select(a.id);
  const alpha = f.open(registry, a.id);
  const h = alpha.harness;
  assert.deepEqual(h.agents(), []);
  const project = h.createProject({name: 'Same project name'});
  const aClaim = alpha.worlds.active.claim('single');
  const aReceipt = alpha.worlds.active.run(aClaim.id, true);
  const agent = h.createAgent({name: 'Same employee name', profession: 'Engineer', provider: script(
    {tool: {name: 'read_file', arguments: {path: 'source.txt'}}},
    {tool: {name: 'write_file', arguments: {path: 'approved.txt', content: 'alpha private work\n'}}},
    {say: 'Alpha private task report'})});
  assert.equal(agent.providerLabel, 'scripted (not AI)');
  const team = h.createDepartment({name: 'Alpha department'});
  h.assignDepartment(agent.id, team.id);
  const note = h.memory.create({scope: 'project', ownerId: project.id, title: 'Alpha confidential note', body: 'alphacoppernotebook'});
  const schedule = h.automation.create({name: 'Alpha private routine', projectId: project.id, steps: [
    {id: 'review', kind: 'agent', agentId: agent.id, goal: 'Review the document'}], schedule: {every: 60}, enabled: false});
  fs.writeFileSync(path.join(project.workspace, 'source.txt'), 'alpha source');
  const r = f.track(new Runner(h));
  assert.equal(r.start(), true);
  const task = h.createTask({projectId: project.id, agentId: agent.id, title: 'Alpha private task', goal: 'Write approved document'});
  await r.idle();
  assert.equal(h.task(task.id).status, 'approval');
  const [approval] = h.approvals();
  assert.equal(approval.taskId, task.id);
  assert.equal(fs.existsSync(path.join(project.workspace, 'approved.txt')), false);
  // Persist a different *next* start selection while the actual A runtime remains open.
  registry.select(b.id);
  assert.equal(registry.selectedId, b.id);
  const beta = f.open(registry, b.id), other = beta.harness;
  const bProject = other.createProject({name: project.name});
  const bAgent = other.createAgent({name: agent.name, provider: script({say: 'Beta fixture'})});
  assert.notEqual(bProject.id, project.id);
  assert.notEqual(bProject.workspace, project.workspace);
  assert.notEqual(bAgent.id, agent.id);
  assert.deepEqual(other.tasks(), []);
  assert.deepEqual(other.approvals(), []);
  assert.deepEqual(other.departments(), []);
  assert.deepEqual(other.automation.list(), []);
  assert.equal(other.memory.list({q: 'alphacoppernotebook'}).total, 0);
  assert.equal(other.events.list({taskId: task.id}).length, 0);
  assert.deepEqual(other.usage().agents, {});
  assert.throws(() => other.agent(agent.id), /No such agent/);
  assert.throws(() => other.project(project.id), /No such project/);
  assert.throws(() => other.task(task.id), /No such task/);
  assert.throws(() => other.memory.get(note.id), /No such memory/);
  assert.throws(() => other.assignDepartment(bAgent.id, team.id), /No such department/);
  assert.throws(() => other.decide(approval.id, 'approved'), /No such approval/);
  assert.throws(() => other.createTask({projectId: project.id, agentId: bAgent.id, title: 'Cross scope', goal: 'Refuse'}), /No such project/);
  assert.throws(() => other.createTask({projectId: bProject.id, agentId: agent.id, title: 'Cross scope', goal: 'Refuse'}), /No such agent/);
  assert.throws(() => beta.worlds.active.project(aClaim.id), /Unknown sample project/);
  assert.throws(() => beta.worlds.active.receipt(aReceipt.id), /Receipt not found/);
  assert.equal(h.task(task.id).status, 'approval', 'a rejected B operation did not alter the A approval');
  h.decide(approval.id, 'approved');
  await r.idle();
  const completed = h.task(task.id);
  assert.equal(completed.status, 'done');
  assert.equal(completed.usage.steps, 3);
  assert.equal(h.approval(approval.id).status, 'used');
  assert.equal(fs.readFileSync(path.join(project.workspace, 'approved.txt'), 'utf8'), 'alpha private work\n');
  assert.equal(fs.existsSync(path.join(bProject.workspace, 'approved.txt')), false);
  assert.ok(h.events.list({taskId: task.id}).some(e => e.type === 'memory.created'));
  assert.equal(h.automation.get(schedule.id).enabled, false);
  assert.ok(!JSON.stringify(other.state()).includes('Alpha private'));
  f.close(r);
  alpha.close();
  beta.close();

  // Restart with the saved selected organization. It still contains only B data.
  registry = new OrganizationRegistry(f.base);
  assert.equal(registry.selectedId, b.id);
  const betaAgain = f.open(registry, registry.selectedId);
  assert.deepEqual(betaAgain.harness.projects().map(p => p.id), [bProject.id]);
  assert.deepEqual(betaAgain.harness.agents().map(x => x.id), [bAgent.id]);
  assert.deepEqual(betaAgain.harness.tasks(), []);
  assert.equal(betaAgain.harness.memory.list({q: 'alphacoppernotebook'}).total, 0);
  betaAgain.close();
  registry.select(a.id);
  const alphaAgain = f.open(registry, new OrganizationRegistry(f.base).selectedId);
  assert.equal(alphaAgain.harness.task(task.id).status, 'done');
  assert.equal(alphaAgain.harness.approval(approval.id).status, 'used');
  assert.equal(alphaAgain.harness.memory.get(note.id).body, note.body);
  assert.equal(alphaAgain.harness.automation.get(schedule.id).enabled, false);
  assert.equal(alphaAgain.harness.agent(agent.id).departmentId, team.id);
  assert.equal(alphaAgain.worlds.active.receipt(aReceipt.id).project, aClaim.id);
  alphaAgain.close();
  registry.select('legacy');
  const legacyAgain = f.open(registry, new OrganizationRegistry(f.base).selectedId);
  assert.equal(legacyAgain.worlds.active.root, f.base, 'no legacy migration or relocation');
  assert.equal(legacyAgain.worlds.active.receipt(oldReceipt.id).project, oldClaim.id);
  assert.deepEqual(legacyAgain.harness.agents().map(x => x.id), [oldAgent.id]);
  legacyAgain.close();
});

test('cross-organization world IDs cannot authorize or import another organization receipt', t => {
  const f = fixture(t), reg = new OrganizationRegistry(f.base);
  const a = reg.create({name: 'First studio'}), b = reg.create({name: 'Second studio'});
  const aw = f.open(reg, a.id).worlds, bw = f.open(reg, b.id).worlds;
  const left = aw.create('Left wing').id, right = bw.create('Right wing').id;
  const source = aw.get(left), target = bw.get(right);
  const item = source.claim('single'), destination = target.claim('single');
  source.pause(false);
  const receipt = source.run(item.id, true);
  assert.equal(aw.activeId, 'default', 'opening a wing does not select it');
  aw.switch(left);
  assert.equal(aw.authorizeProject(left, item.id), true);
  assert.equal(bw.authorizeProject(left, item.id), false);
  assert.equal(aw.authorizeProject(left, destination.id), false);
  assert.throws(() => previewShare(bw, left, receipt.id, right, destination.id), /Unknown world/);
  assert.throws(() => previewShare(aw, left, receipt.id, right, destination.id), /Unknown world/);
  assert.throws(() => commitShare(bw, {sourceWorldId: left, receiptId: receipt.id, destinationId: right,
    projectId: destination.id, fingerprint: 'a'.repeat(64), sourceApproved: true, destinationApproved: true}), /Unknown world/);
  assert.deepEqual(listShares(bw, right, destination.id), []);
  for (const bad of ['../escape','default',left,right,'/absolute']) {
    assert.throws(() => reg.profileFor(bad));
    assert.throws(() => reg.select(bad));
  }
  assert.equal(reg.selectedId, 'legacy');
});
