import { describe, expect, it } from 'vitest';
import {
  scanInvisibleCharacters,
  scanSecretsInText,
  checkTestIntegrityDiff,
  checkProtectedFilesList,
  validateConventionalCommitSubject,
} from '../../scripts/guardrails-lib.mjs';

describe('CI repository guardrails', () => {
  it('detects bidirectional and zero-width invisible characters', () => {
    const clean = '+const note = "normal ASCII text";\n';
    expect(scanInvisibleCharacters(clean)).toEqual([]);

    const withBidi = `+const x = "safe\u202Eevil";\n`;
    const findings = scanInvisibleCharacters(withBidi);
    expect(findings.length).toBe(1);
    expect(findings[0]?.codePoint).toBe('U+202E');

    const withZeroWidth = `+const y = "a\u200Bb";\n`;
    expect(scanInvisibleCharacters(withZeroWidth).length).toBe(1);
  });

  it('detects private keys and high-confidence secret tokens', () => {
    expect(scanSecretsInText('APP_ORIGIN=http://localhost:3000\n')).toEqual([]);
    const pemHeader = ['-----BEGIN', 'RSA PRIVATE KEY-----'].join(' ');
    expect(scanSecretsInText(pemHeader).length).toBeGreaterThan(0);
    const ghPat = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
    expect(scanSecretsInText(`TOKEN=${ghPat}`).length).toBeGreaterThan(0);
  });

  it('rejects test file deletion, skip/only additions, and assertion drops unless overridden', () => {
    const deletedTestDiff = [
      'diff --git a/tests/unit/sample.test.ts b/tests/unit/sample.test.ts',
      'deleted file mode 100644',
      '--- a/tests/unit/sample.test.ts',
      '+++ /dev/null',
    ].join('\n');
    expect(checkTestIntegrityDiff(deletedTestDiff, []).ok).toBe(false);
    expect(checkTestIntegrityDiff(deletedTestDiff, ['allow-test-change']).ok).toBe(true);

    const addedSkipDiff = [
      'diff --git a/tests/unit/sample.test.ts b/tests/unit/sample.test.ts',
      '--- a/tests/unit/sample.test.ts',
      '+++ b/tests/unit/sample.test.ts',
      '+  it.skip("disabled check", () => {});',
    ].join('\n');
    expect(checkTestIntegrityDiff(addedSkipDiff, []).ok).toBe(false);

    const reducedAssertionsDiff = [
      'diff --git a/tests/unit/sample.test.ts b/tests/unit/sample.test.ts',
      '--- a/tests/unit/sample.test.ts',
      '+++ b/tests/unit/sample.test.ts',
      '-  expect(a).toBe(1);',
      '-  expect(b).toBe(2);',
      '+  expect(a).toBe(1);',
    ].join('\n');
    expect(checkTestIntegrityDiff(reducedAssertionsDiff, []).ok).toBe(false);

    const addedTestDiff = [
      'diff --git a/tests/unit/sample.test.ts b/tests/unit/sample.test.ts',
      '--- a/tests/unit/sample.test.ts',
      '+++ b/tests/unit/sample.test.ts',
      '+  expect(a).toBe(1);',
    ].join('\n');
    expect(checkTestIntegrityDiff(addedTestDiff, []).ok).toBe(true);
  });

  it('flags protected file modifications without override label', () => {
    expect(checkProtectedFilesList(['src/domain/calls/service.ts'], []).ok).toBe(true);
    expect(checkProtectedFilesList(['.github/workflows/ci.yml'], []).ok).toBe(false);
    expect(checkProtectedFilesList(['docs/product/SCOPE.md'], []).ok).toBe(false);
    expect(
      checkProtectedFilesList(['.github/workflows/ci.yml'], ['allow-protected-files']).ok,
    ).toBe(true);
  });

  it('validates Conventional Commits 1.0.0 subjects', () => {
    expect(validateConventionalCommitSubject('feat(calls): add typed call records').ok).toBe(true);
    expect(validateConventionalCommitSubject('ci: add pipeline and guardrails').ok).toBe(true);
    expect(validateConventionalCommitSubject('updated stuff').ok).toBe(false);
    expect(validateConventionalCommitSubject('feat: ' + 'x'.repeat(90)).ok).toBe(false);
  });
});
