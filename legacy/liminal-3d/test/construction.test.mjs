import test from 'node:test';
import assert from 'node:assert/strict';
import { stageFor, siteGoal } from '../src/renderer/construction.js';

const steps = (...statuses) => statuses.map((status, i) => ({ id: i + 1, purpose: 'step', status }));

test('construction stage follows verified step progress, not time', () => {
  assert.equal(stageFor({ status: 'draft', tasks: [] }).stage, 'planning');
  assert.equal(stageFor({ status: 'planning', tasks: [] }).stage, 'planning');
  assert.equal(stageFor({ status: 'active', tasks: steps('queued', 'blocked', 'blocked', 'blocked') }).stage, 'foundation');
  assert.equal(stageFor({ status: 'active', tasks: steps('done', 'running', 'blocked', 'blocked') }).stage, 'frame');
  const half = stageFor({ status: 'active', tasks: steps('done', 'done', 'running', 'blocked') });
  assert.equal(half.stage, 'walls');
  assert.equal(half.sub, '2/4 STEPS');
  assert.equal(stageFor({ status: 'verifying', tasks: steps('done') }).stage, 'inspection');
  assert.equal(stageFor({ status: 'done', tasks: steps('done') }).stage, 'finished');
  assert.equal(stageFor({ status: 'cancelled', tasks: [] }), null);
});

test('a blocked goal shows maintenance at the stage it really reached', () => {
  const s = stageFor({ status: 'blocked', tasks: steps('done', 'failed', 'cancelled', 'cancelled') });
  assert.equal(s.stage, 'frame');
  assert.equal(s.maintenance, true);
  // Verify-task rows (purpose 'verify') never count as progress.
  const v = stageFor({ status: 'active', tasks: [...steps('running'), { id: 9, purpose: 'verify', status: 'done' }] });
  assert.equal(v.stage, 'foundation');
});

test('siteGoal picks the latest non-cancelled goal of the project', () => {
  const goals = [
    { id: 1, project_id: 1, status: 'done', updated_at: 5 },
    { id: 2, project_id: 1, status: 'cancelled', updated_at: 9 },
    { id: 3, project_id: 2, status: 'active', updated_at: 7 },
    { id: 4, project_id: 1, status: 'blocked', updated_at: 6 },
  ];
  assert.equal(siteGoal(goals, 1).id, 4);
  assert.equal(siteGoal(goals, 3), null);
});
