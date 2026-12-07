import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveCircle, zoneAt } from '../src/renderer/collision.js';

const wall = { minX: 0, maxX: 10, minZ: 0, maxZ: 1 };

test('circle touching a wall is pushed out to exactly its radius', () => {
  const p = resolveCircle({ x: 5, z: -0.1 }, 0.3, [wall]);
  assert.ok(Math.abs(p.z - -0.3) < 1e-9);
  assert.equal(p.x, 5);
});

test('circle clear of a wall is not moved', () => {
  const p = resolveCircle({ x: 5, z: -2 }, 0.3, [wall]);
  assert.deepEqual(p, { x: 5, z: -2 });
});

test('circle whose centre is inside a box leaves by the nearest side', () => {
  const p = resolveCircle({ x: 5, z: 0.9 }, 0.3, [wall]);
  assert.ok(p.z >= 1.3 - 1e-9);
});

test('corner push moves diagonally', () => {
  const p = resolveCircle({ x: -0.1, z: -0.1 }, 0.3, [wall]);
  assert.ok(Math.hypot(p.x, p.z) >= 0.3 - 1e-9);
  assert.ok(p.x < 0 && p.z < 0);
});

test('zones match the world layout', () => {
  assert.equal(zoneAt(0, -20), 'NITE MART — AISLES');
  assert.equal(zoneAt(0, -34), 'BACK ROOM');
  assert.equal(zoneAt(0, 20), 'PROJECT ROW');
  assert.equal(zoneAt(0, 5), 'FORECOURT');
});
