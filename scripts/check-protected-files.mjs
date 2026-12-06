import { execFileSync } from 'node:child_process';
import { checkProtectedFilesList } from './guardrails-lib.mjs';

if (process.env.GITHUB_EVENT_NAME === 'push') {
  console.log('Protected-file check skipped on post-merge push (enforced on pull_request).');
  process.exit(0);
}

const baseRef = process.env.BASE_REF ?? 'HEAD~1';
const labels = (process.env.PR_LABELS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

let changedFiles = [];
try {
  changedFiles = execFileSync('git', ['diff', '--name-only', `${baseRef}...HEAD`], {
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean);
} catch {
  changedFiles = [];
}

const result = checkProtectedFilesList(changedFiles, labels);
if (!result.ok) {
  for (const file of result.flagged) {
    console.error(`Protected file modified without 'allow-protected-files' label: ${file}`);
  }
  process.exit(1);
}
console.log('Protected-file check passed.');
