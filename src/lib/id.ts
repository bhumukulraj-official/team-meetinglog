import crypto from 'node:crypto';

export type IdGenerator = (prefix?: string) => string;

export const defaultIdGenerator: IdGenerator = (prefix = 'id') => {
  const random = crypto.randomBytes(12).toString('base64url');
  return `${prefix}_${random}`;
};

let activeIdGenerator: IdGenerator = defaultIdGenerator;

export function newId(prefix = 'id'): string {
  return activeIdGenerator(prefix);
}

export function setIdGeneratorForTests(gen: IdGenerator | null): void {
  activeIdGenerator = gen ?? defaultIdGenerator;
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}
