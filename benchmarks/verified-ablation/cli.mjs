import { readFileSync, writeFileSync } from 'node:fs';
import { matrix, schedule } from './plan.mjs';

const [action, stage, base, candidate, directory] = process.argv.slice(2);
if (action === 'matrix') {
  writeFileSync(new URL('matrix.csv', import.meta.url), matrix());
} else if (action === 'plan') {
  for (const row of schedule(stage, [base, candidate])) console.log(JSON.stringify(row));
} else if (action === 'compare') {
  schedule(stage, [base, candidate], 'check');
  const { compare } = await import('./compare.mjs');
  const read = path => JSON.parse(readFileSync(directory + '/' + path + '.json', 'utf8'));
  const pair = [base, candidate].map(id => ({ id, official: read(id + '.official'), usage: read(id + '.usage') }));
  console.log(JSON.stringify(compare(stage, pair), null, 2));
} else {
  throw new Error('Expected matrix, plan STAGE BASE CANDIDATE or compare STAGE BASE CANDIDATE DIR');
}
