import { execFileSync } from 'node:child_process';
import { validateConventionalCommitSubject } from './guardrails-lib.mjs';

const baseRef = process.env.BASE_REF;
const prTitle = process.env.PR_TITLE;

const rangeArgs = baseRef ? [`${baseRef}..HEAD`] : ['-n', '20'];
const subjects = execFileSync('git', ['log', '--format=%s', ...rangeArgs], {
  encoding: 'utf8',
})
  .split('\n')
  .filter(Boolean);

let hasError = false;
for (const subject of subjects) {
  const res = validateConventionalCommitSubject(subject);
  if (!res.ok) {
    console.error(`Commit subject invalid: ${res.reason}`);
    hasError = true;
  }
}

if (prTitle) {
  const res = validateConventionalCommitSubject(prTitle);
  if (!res.ok) {
    console.error(`PR title invalid: ${res.reason}`);
    hasError = true;
  }
}

if (hasError) {
  process.exit(1);
}
console.log(`Checked ${subjects.length} commit subject(s): all follow Conventional Commits.`);
