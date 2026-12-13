// The two acceptance workflows cancel an older run when a newer one starts in the same group. What
// the group is named after decides which runs can cancel each other, and nothing shows a mistake
// there until a run is lost, so the rule is pinned here.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const folder = path.join(__dirname, '..', '.github', 'workflows');

test('each acceptance workflow groups its runs by pull request number, or by run on main', () => {
  for (const name of ['linux.yml', 'windows.yml']) {
    // A Windows checkout has \r\n line ends.
    const lines = fs.readFileSync(path.join(folder, name), 'utf8').split(/\r?\n/);
    const groups = lines.filter((line) => /^\s*group:/.test(line)).map((line) => line.trim());
    // A pull request's number is its own. A branch name is not: pull requests from two forks can
    // carry the same one, and all pushes to main share one ref.
    assert.deepEqual(groups, [`group: ${path.parse(name).name}-\${{ github.event.pull_request.number || github.run_id }}`], name);
    assert.equal(lines.filter((line) => /^\s*cancel-in-progress:\s*true\s*$/.test(line)).length, 1, name + ' no longer cancels the older run of a group');
  }
});
