const INVISIBLE_CODEPOINTS = new Set([
  0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069, 0x200b, 0x200c, 0x200d,
  0xfeff,
]);

export function scanInvisibleCharacters(text) {
  const findings = [];
  const lines = text.split('\n');
  for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
    const line = lines[lineIdx] ?? '';
    for (let i = 0; i < line.length; i += 1) {
      const code = line.codePointAt(i);
      if (code !== undefined && INVISIBLE_CODEPOINTS.has(code)) {
        findings.push({
          line: lineIdx + 1,
          column: i + 1,
          codePoint: `U+${code.toString(16).toUpperCase().padStart(4, '0')}`,
        });
      }
    }
  }
  return findings;
}

const SECRET_PATTERNS = [
  { name: 'private-key', regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
  { name: 'github-pat', regex: /\bgh[pousr]_[A-Za-z0-9_]{36,255}\b/ },
  { name: 'aws-access-key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'slack-token', regex: /\bxox[baprs]-[A-Za-z0-9-]{10,200}\b/ },
];

export function scanSecretsInText(text) {
  const findings = [];
  const lines = text.split('\n');
  for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
    const line = lines[lineIdx] ?? '';
    for (const pattern of SECRET_PATTERNS) {
      if (pattern.regex.test(line)) {
        findings.push({
          line: lineIdx + 1,
          pattern: pattern.name,
        });
      }
    }
  }
  return findings;
}

const SKIP_OR_ONLY_REGEX = /^\+.*\b(?:it|test|describe)\.(?:skip|only|todo)\s*\(/;

export function checkTestIntegrityDiff(diffText, labels = []) {
  if (labels.includes('allow-test-change')) {
    return { ok: true, reasons: [] };
  }
  const reasons = [];
  const sections = diffText.split(/^diff --git /m).slice(1);

  for (const section of sections) {
    const headerLine = section.split('\n')[0] ?? '';
    const match = headerLine.match(/^a\/(\S+)\s+b\/(\S+)/);
    const filePath = match ? match[1] : '';
    const isTestFile = /^tests\/.*\.test\.[jt]sx?$/.test(filePath);
    if (!isTestFile) {
      continue;
    }

    if (/^deleted file mode /m.test(section)) {
      reasons.push(`Deleted test file: ${filePath}`);
      continue;
    }

    let addedExpects = 0;
    let removedExpects = 0;
    for (const line of section.split('\n')) {
      if (line.startsWith('+++') || line.startsWith('---')) {
        continue;
      }
      if (SKIP_OR_ONLY_REGEX.test(line)) {
        reasons.push(`Added skip/only/todo in ${filePath}`);
      }
      if (line.startsWith('+')) {
        const count = (line.match(/\bexpect\s*\(/g) ?? []).length;
        addedExpects += count;
      } else if (line.startsWith('-')) {
        const count = (line.match(/\bexpect\s*\(/g) ?? []).length;
        removedExpects += count;
      }
    }

    if (removedExpects > addedExpects) {
      reasons.push(
        `Assertion count dropped in ${filePath} (removed ${removedExpects}, added ${addedExpects})`,
      );
    }
  }

  return { ok: reasons.length === 0, reasons };
}

const PROTECTED_MATCHERS = [
  (p) => p === 'AGENTS.md',
  (p) => p.startsWith('.cursor/rules/'),
  (p) => p.startsWith('.github/workflows/'),
  (p) => p === 'Dockerfile' || p.startsWith('docker-compose'),
  (p) => p === 'package.json' || p === 'package-lock.json',
  (p) => p === 'eslint.config.mjs' || p === '.prettierrc' || p === 'tsconfig.json',
  (p) => p.startsWith('.env') && p !== '.env.example',
  (p) => p.startsWith('db/migrations/'),
  (p) => p.startsWith('docs/'),
  (p) => p.startsWith('internal-files/'),
];

export function checkProtectedFilesList(changedFiles, labels = []) {
  if (labels.includes('allow-protected-files')) {
    return { ok: true, flagged: [] };
  }
  const flagged = changedFiles.filter((file) =>
    PROTECTED_MATCHERS.some((matcher) => matcher(file)),
  );
  return { ok: flagged.length === 0, flagged };
}

const CONVENTIONAL_COMMIT_REGEX =
  /^(?:feat|fix|docs|test|refactor|perf|build|ci|chore)(?:\([a-z0-9-]+\))?!?: \S.{0,70}$/;

export function validateConventionalCommitSubject(subject) {
  const trimmed = subject.trim();
  if (trimmed.startsWith('Merge ')) {
    return { ok: true };
  }
  if (trimmed.length > 72) {
    return { ok: false, reason: `Subject exceeds 72 characters (${trimmed.length})` };
  }
  if (!CONVENTIONAL_COMMIT_REGEX.test(trimmed)) {
    return { ok: false, reason: `Does not match Conventional Commits 1.0.0: "${trimmed}"` };
  }
  return { ok: true };
}
