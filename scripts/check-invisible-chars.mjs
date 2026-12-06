import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { scanInvisibleCharacters } from './guardrails-lib.mjs';

const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean);

let hasError = false;
for (const file of files) {
  if (file.endsWith('.png') || file.endsWith('.jpg') || file.endsWith('.wasm')) {
    continue;
  }
  const content = fs.readFileSync(file, 'utf8');
  const findings = scanInvisibleCharacters(content);
  for (const finding of findings) {
    console.error(`${file}:${finding.line}:${finding.column} invisible char ${finding.codePoint}`);
    hasError = true;
  }
}

if (hasError) {
  process.exit(1);
}
console.log(`Scanned ${files.length} tracked files: zero invisible characters.`);
