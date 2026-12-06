export interface InvisibleCharFinding {
  line: number;
  column: number;
  codePoint: string;
}

export interface SecretFinding {
  line: number;
  pattern: string;
}

export function scanInvisibleCharacters(text: string): InvisibleCharFinding[];
export function scanSecretsInText(text: string): SecretFinding[];
export function checkTestIntegrityDiff(
  diffText: string,
  labels?: string[],
): { ok: boolean; reasons: string[] };
export function checkProtectedFilesList(
  changedFiles: string[],
  labels?: string[],
): { ok: boolean; flagged: string[] };
export function validateConventionalCommitSubject(subject: string): {
  ok: boolean;
  reason?: string;
};
