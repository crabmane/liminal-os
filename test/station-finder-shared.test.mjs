import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { directory, matches } from '../src/ui/station-finder.mjs';

// The Godot edition reads the same file in editions/godot/tests/station_finder_smoke.gd.
const shared = JSON.parse(fs.readFileSync(new URL('../editions/godot/tests/fixtures/station-finder.json', import.meta.url), 'utf8'));

test('both editions find the same rows in the same order', () => {
  for (const { typed, found } of shared.questions)
    assert.deepEqual(matches(shared.rows, typed).map(row => row.key), found, JSON.stringify(typed));
});

test('both editions fold a name the same way', () => {
  const rows = shared.rows.filter(row => row.kind === 'Crew');
  const crew = rows.map(row => ({ id: row.key, label: row.label, role: row.words }));
  const made = directory({ from: 'nexus', crew }).filter(row => row.kind === 'Crew');
  assert.deepEqual(made.map(row => row.search.label), rows.map(row => row.search.label));
  made.forEach((row, i) => assert.ok(row.search.terms.startsWith(rows[i].search.terms), row.search.terms));
});
