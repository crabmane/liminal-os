import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

// A finished check is a persisted receipt, not a guess based on process start time.
// The timeout bounds fixture failure without changing the production four-check cap.
export async function awaitPassedCheck(api, id, timeoutMs = 60000) {
  const deadline = performance.now() + timeoutMs;
  let receipt = api.harnessCheckRunDetail(id);
  while (receipt.status === 'running' && performance.now() < deadline) {
    await delay(10);
    receipt = api.harnessCheckRunDetail(id);
  }
  assert.equal(receipt.status, 'passed', 'The fixture check must finish successfully before starting another: ' + id);
  assert.equal(receipt.exitCode, 0);
  assert.ok(receipt.finishedAt != null, 'finished receipt is recorded');
  return receipt;
}
