import { conflictError } from './errors';

export function assertVersion(currentVersion: number, expectedVersion: number): void {
  if (
    !Number.isInteger(expectedVersion) ||
    expectedVersion < 1 ||
    currentVersion !== expectedVersion
  ) {
    throw conflictError(
      'STALE_VERSION',
      'Record was updated by another request; refresh and try again',
    );
  }
}
