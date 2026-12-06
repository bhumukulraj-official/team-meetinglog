import { execFileSync } from 'node:child_process';
import { checkTestIntegrityDiff } from './guardrails-lib.mjs';

const baseRef = process.env.BASE_REF ?? 'HEAD~1';
const labels = (process.env.PR_LABELS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

let diffText = '';
try {
  diffText = execFileSync('git', ['diff', `${baseRef}...HEAD`], { encoding: 'utf8' });
} catch {
  diffText = '';
}

const result = checkTestIntegrityDiff(diffText, labels);
if (!result.ok) {
  for (const reason of result.reasons) {
    console.error(`Test integrity violation: ${reason}`);
  }
  process.exit(1);
}
console.log('Test integrity check passed.');
