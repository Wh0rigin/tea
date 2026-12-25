import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { loadCliConfig } from '../../src/config.mjs';

const manifest = readFileSync(new URL('tasks.csv', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
assert.equal(createHash('sha256').update(manifest).digest('hex'),
  'af2c40df33f3d43c4cebaa21f228e4082fb6c05b979361ac05f4b31605fb3fe2');
export const tasks = manifest.trim().split('\n').slice(1).map(line => {
  const [stage, instance_id, repo, base_commit] = line.split(',');
  return { stage, instance_id, repo, base_commit };
});

const strategies = [
  ['baseline', 'plain', false], ['v1-dedup', 'plain', true],
  ['v1-inventory', 'ranked', false], ['v1-inventory-expanded', 'expanded', false],
  ['v1-expanded', 'expanded', true], ['v1-inventory-auto', 'auto', false], ['v1', 'auto', true],
];
export const arms = [];
for (const [code, memory] of Object.entries({ F: 'full-history', T: 'compact-tools', C: 'contextos' })) {
  for (const [strategy, inventory, dedup] of strategies) {
    for (const feedback of [0, 1]) {
      const id = code + '-' + strategy + '-' + feedback;
      const env = {
        ANTHROPIC_MODEL: 'Qwen3-4B-Instruct-2507', TEA_CONFIG_PROFILE: 'pi',
        TEA_CONTEXT_BUDGET_POLICY: 'reserved-output', TEA_CONTEXT_WINDOW_TOKENS: '24576',
        TEA_MAX_OUTPUT_TOKENS: '4096', TEA_CONTEXT_RESERVE_TOKENS: '2048',
        TEA_CONTEXTOS_TARGET_BYTES: '32000', TEA_CONTEXTOS_WORKING_SET_BYTES: '0',
        TEA_INTERNAL_NETWORK_RETRIES: '0', TEA_COMPACTION: 'auto', TEA_MEMORY_GC: 'auto',
        TEA_REQUEST_TIMEOUT_MS: '180000', TEA_CONTEXT_STRATEGY: strategy,
        TEA_MEMORY_POLICY: memory, TEA_CAPABILITY_FEEDBACK: String(feedback),
      };
      const c = loadCliConfig({}, env);
      assert.deepEqual([c.memoryPolicy, c.contextStrategy, c.capabilityFeedback, c.contextBudgetPolicy],
        [memory, strategy, Boolean(feedback), 'reserved-output']);
      arms.push({ id, memory, strategy, inventory, dedup, feedback, env });
    }
  }
}
assert.equal(new Set(arms.map(a => a.id)).size, 42);

export function schedule(stage, ids, run = randomUUID()) {
  const subset = tasks.filter(t => t.stage === stage);
  assert.ok(subset.length && ids.length === 2 && ids[0] !== ids[1], 'Expected a stage and two distinct arms');
  const pair = ids.map(id => {
    const [config, revision = 'a0bd5718cf90d11f5f3c80f8ac10c9391fab171d', ...extra] = id.split('@');
    const arm = arms.find(a => a.id === config);
    assert.ok(arm && !extra.length && /^[a-f0-9]{40}$/.test(revision), 'Expected arm or arm@full_commit');
    return { ...arm, id, revision };
  });
  const factors = ['memory', 'inventory', 'dedup', 'feedback', 'revision'];
  assert.equal(factors.filter(k => pair[0][k] !== pair[1][k]).length, 1, 'Vary exactly one factor');
  return subset.flatMap((task, i) => (i % 2 ? [...pair].reverse() : pair).map(a => ({
    ...task, arm: a.id, tea_commit: a.revision, env: a.env, run, cache_salt: [run, task.instance_id, a.id].join('/'),
    max_requests: 24, deadline_seconds: 180,
  })));
}

export function matrix() {
  return ['arm,memory,strategy,inventory,dedup,feedback,status,resolved,attempts,uncached,output,wall_ms',
    ...arms.map(a => [a.id, a.memory, a.strategy, a.inventory, Number(a.dedup), a.feedback,
      'not_run', '', '', '', '', ''].join(','))].join('\n') + '\n';
}
