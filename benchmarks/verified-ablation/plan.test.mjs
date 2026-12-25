import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { arms, tasks, schedule, matrix } from './plan.mjs';
import { compare } from './compare.mjs';

const ids = ['C-v1-1', 'F-v1-1'];
test('manifest, effective arms and exported table stay aligned', () => {
  assert.equal(new Set(tasks.map(t => t.instance_id)).size, 194);
  assert.equal(new Set(arms.map(a => [a.memory, a.inventory, a.dedup, a.feedback].join('/'))).size, 42);
  assert.equal(matrix(), readFileSync(new URL('matrix.csv', import.meta.url), 'utf8').replaceAll('\r\n', '\n'));
  for (const [stage, n] of [['pilot', 8], ['dev', 42], ['confirm', 144]]) {
    const rows = schedule(stage, ids);
    assert.equal(rows.length, n * 2);
    assert.equal(new Set(rows.map(r => r.cache_salt)).size, n * 2);
    assert.deepEqual(rows.slice(0, 4).map(r => r.arm), [ids[0], ids[1], ids[1], ids[0]]);
  }
  assert.throws(() => schedule('dev', ['C-v1-1', 'F-baseline-0']));
});

test('code changes require identical settings and pinned commits', () => {
  const revision = 'f'.repeat(40);
  const [a, b] = schedule('pilot', [ids[0], ids[0] + '@' + revision]);
  assert.deepEqual(a.env, b.env);
  assert.equal(b.tea_commit, revision);
  assert.throws(() => schedule('pilot', [ids[0], ids[1] + '@' + revision]));
  assert.throws(() => schedule('pilot', [ids[0], ids[0] + '@main']));
});

// Synthetic accounting fixtures only. No task solutions or model calls.
function fixture() {
  const subset = tasks.filter(t => t.stage === 'pilot');
  const submitted_ids = subset.map(t => t.instance_id);
  return ids.map((id, index) => ({
    id, official: { submitted_ids, resolved_ids: submitted_ids.slice(0, 1),
      unresolved_ids: submitted_ids.slice(1), error_ids: [], empty_patch_ids: [] },
    usage: subset.map(t => ({ ...t, arm: id, tea_commit: 'a0bd5718cf90d11f5f3c80f8ac10c9391fab171d',
      requests: 1, timeout: false, wall_ms: 10 - index, uncached: 5, output: 1 })),
  }));
}
test('keeps failures in the denominator and flags regressions', () => {
  const pair = fixture();
  const result = compare('pilot', pair);
  assert.equal(result.totals[0].ms_per_resolution, 80);
  assert.equal(result.review, 'review_candidate');
  const b = pair[1].official;
  b.unresolved_ids.push(b.resolved_ids.pop());
  b.resolved_ids.push(b.unresolved_ids.shift());
  assert.equal(compare('pilot', pair).review, 'no_clear_gain');
});
test('incomplete, unpaired and zero-solve data cannot support savings', () => {
  const pair = fixture();
  pair[0].usage[0].uncached = null;
  assert.equal(compare('pilot', pair).review, 'insufficient_evidence');
  pair[0].usage[0].uncached = 5;
  for (const { official: o } of pair) o.unresolved_ids.push(o.resolved_ids.pop());
  assert.equal(compare('pilot', pair).review, 'insufficient_evidence');
  pair[1].usage.pop();
  assert.throws(() => compare('pilot', pair));
  const bad = fixture();
  bad[0].official.resolved_ids.push('unexpected');
  assert.throws(() => compare('pilot', bad));
});
