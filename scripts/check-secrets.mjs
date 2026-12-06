import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { scanSecretsInText } from './guardrails-lib.mjs';

const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean);

let hasError = false;
for (const file of files) {
  if (file.startsWith('.env') && file !== '.env.example') {
    console.error(`Tracked secret env file forbidden: ${file}`);
    hasError = true;
    continue;
  }
  const content = fs.readFileSync(file, 'utf8');
  const findings = scanSecretsInText(content);
  for (const finding of findings) {
    console.error(`${file}:${finding.line} matched secret pattern (${finding.pattern})`);
    hasError = true;
  }
}

if (hasError) {
  process.exit(1);
}
console.log(`Scanned ${files.length} tracked files: zero secret patterns found.`);
