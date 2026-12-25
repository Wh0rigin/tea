// Offline arithmetic checks. These exports contain no commas or quotes inside fields.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function read(name) {
  const [header, ...lines] = readFileSync(new URL(name + '.csv', import.meta.url), 'utf8').trim().split(/\r?\n/);
  const keys = header.split(',');
  return lines.map(line => {
    const values = line.split(',');
    assert.equal(values.length, keys.length);
    return Object.fromEntries(keys.map((k, i) => [k, /^\d+$/.test(values[i]) ? Number(values[i]) : values[i]]));
  });
}
const sum = (rows, field) => rows.reduce((n, row) => n + row[field], 0);
const requests = read('requests');
const attempts = read('attempts');
const key = r => [r.series, r.task, r.arm].join('/');
assert.equal(new Set(attempts.map(key)).size, 8);
assert.equal(requests.length, 88);
assert.equal(sum(attempts, 'requests'), requests.length);
assert.deepEqual(requests.filter(r => r.source !== 'relay').map(r => [key(r), r.call, r.source]),
  [['tail/mnamer/baseline', 11, 'server']]);
for (const a of attempts) {
  const rows = requests.filter(r => key(r) === key(a));
  assert.deepEqual(rows.map(r => r.call), Array.from({ length: a.requests }, (_, i) => i + 1));
  assert.equal(rows[0].cached, 0);
  assert.equal(sum(rows, 'cached'), a.cache);
  assert.equal(sum(rows, 'uncached'), a.uncached);
  assert.equal(sum(rows, 'output'), a.output);
  assert.equal(a.input, a.cache + a.uncached);
  assert.equal(a.reward, Number(a.f2p === a.f2p_total && a.p2p === a.p2p_total));
}

function report(label, rows) {
  const hit = sum(rows, 'cached'), miss = sum(rows, 'uncached');
  console.log(label, { requests: rows.length, hit, miss, output: sum(rows, 'output'),
    hitPct: (100 * hit / (hit + miss)).toFixed(2) });
}
for (const arm of ['tea', 'pi', 'baseline', 'v1']) report(arm, requests.filter(r => r.arm === arm));
const prefix = read('prefix');
assert.equal(prefix.length, 6);
for (const p of prefix) {
  const r = requests.find(r => r.arm === 'tea' && r.task === p.task && r.call === p.call);
  assert.equal(Math.floor(p.common_prefix / 16) * 16, p.block_aligned);
  assert.equal(p.block_aligned, p.observed);
  assert.equal(r.cached, p.observed);
  assert.equal(r.uncached, p.uncached);
}
console.log('Six prefix changes, uncached tokens', sum(prefix, 'uncached'));
const replay = read('replay');
assert.equal(replay.length, 12);
for (const archive of ['False', 'True']) {
  const groups = ['baseline', 'v1'].map(arm => replay.filter(r => r.archive === archive && r.arm === arm));
  for (const rows of groups) {
    assert.deepEqual(rows.map(r => r.after), ['list_files', 'write_file', 'run_tests']);
    assert.equal(rows[0].cached, 0);
    assert.ok(rows.every(r => r.output === 1 && r.input === r.uncached + r.cached));
    report('archive=' + archive + ' ' + rows[0].arm, rows);
  }
  const [base, tail] = groups.map(rows => sum(rows, 'uncached'));
  console.log('Uncached reduction %', (100 * (1 - tail / base)).toFixed(2));
}
