import assert from 'node:assert/strict';
import { schedule } from './plan.mjs';

export function compare(stage, pair) {
  const plan = schedule(stage, pair.map(a => a.id), 'check');
  const ids = [...new Set(plan.map(t => t.instance_id))];
  const expected = new Map(plan.map(t => [t.instance_id, t.base_commit]));
  const totals = pair.map(({ id, official, usage }) => {
    const revision = plan.find(t => t.arm === id).tea_commit;
    // The harness can include incomplete_ids for unrelated tasks outside this subset.
    const states = ['resolved_ids', 'unresolved_ids', 'error_ids', 'empty_patch_ids'];
    for (const k of [...states, 'submitted_ids']) assert.ok(Array.isArray(official[k]), k);
    assert.deepEqual([...official.submitted_ids].sort(), [...ids].sort(), 'Submit every task, including empty patches');
    assert.deepEqual(states.flatMap(k => official[k]).sort(), [...ids].sort(), 'Missing or duplicate official outcome');
    assert.deepEqual(usage.map(r => r.instance_id).sort(), [...ids].sort(), 'Missing or duplicate telemetry');
    for (const r of usage) {
      assert.equal(r.base_commit, expected.get(r.instance_id));
      assert.equal(r.arm, id);
      assert.equal(r.tea_commit, revision);
      assert.equal(typeof r.timeout, 'boolean');
      for (const field of ['wall_ms', 'uncached', 'output', 'requests']) {
        assert.ok(r[field] === null || (Number.isSafeInteger(r[field]) && r[field] >= 0), field);
      }
      assert.ok(r.requests === null || r.requests <= 24);
    }
    const sum = k => usage.some(r => r[k] === null) ? null : usage.reduce((n, r) => n + r[k], 0);
    const resolved = official.resolved_ids.length;
    const wall = sum('wall_ms');
    return {
      id, attempts: ids.length, resolved, errors: official.error_ids.length,
      infra: (official.infra_failure_ids ?? []).filter(x => expected.has(x)).length,
      ambiguous: (official.ambiguous_failure_ids ?? []).filter(x => expected.has(x)).length,
      empty: official.empty_patch_ids.length, timeouts: usage.filter(r => r.timeout).length,
      wall_ms: wall, ms_per_resolution: resolved && wall !== null ? wall / resolved : null,
      uncached: sum('uncached'), output: sum('output'), requests: sum('requests'),
    };
  });
  const [before, after] = pair.map(a => new Set(a.official.resolved_ids));
  const wins = ids.filter(x => !before.has(x) && after.has(x));
  const losses = ids.filter(x => before.has(x) && !after.has(x));
  const shared = ids.filter(x => before.has(x) && after.has(x));
  const blocked = totals.some(t => t.errors || t.infra || t.ambiguous || Object.values(t).includes(null));
  const [base, candidate] = totals;
  const faster = candidate.wall_ms < base.wall_ms;
  const signal = !blocked && !losses.length && (wins.length > 0 || faster);
  return { stage, totals, wins, losses, both_resolved: shared.length,
    review: blocked ? 'insufficient_evidence' : signal ? 'review_candidate' : 'no_clear_gain' };
}
