import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getEnv } from '@/lib/env';
import {
  registerDefaultExportStorageFactory,
  type ExportStorageAdapter,
} from './storage-interface';

const SAFE_OPAQUE_ID = /^[A-Za-z0-9_-]{3,100}$/;
const VALID_FILE_KEY = /^[A-Za-z0-9_-]{3,100}\/[A-Za-z0-9_-]{3,100}\.csv$/;
const STORAGE_IO_TIMEOUT_MS = 5000;

// 02-STANDARDS §S1: server-generated keys only; never incorporate user-controlled text or separators.
export function buildExportFileKey(businessId: string, batchId: string): string {
  if (!SAFE_OPAQUE_ID.test(businessId) || !SAFE_OPAQUE_ID.test(batchId)) {
    throw new Error('Invalid opaque identifier for export file key');
  }
  return `${businessId}/${batchId}.csv`;
}

async function withTimeout<T>(operation: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Export storage operation timed out')),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

export class PrivateFilesystemExportStorage implements ExportStorageAdapter {
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(/*turbopackIgnore: true*/ rootDir);
  }

  private resolveSafePath(fileKey: string): string {
    if (!VALID_FILE_KEY.test(fileKey) || fileKey.includes('..')) {
      throw new Error('Invalid or path-traversal export file key rejected');
    }
    const target = path.resolve(/*turbopackIgnore: true*/ this.rootDir, fileKey);
    const rootPrefix = this.rootDir.endsWith(path.sep)
      ? this.rootDir
      : `${this.rootDir}${path.sep}`;
    if (!target.startsWith(rootPrefix)) {
      throw new Error('Path traversal outside private export root rejected');
    }
    return target;
  }

  async put(fileKey: string, utf8Content: string): Promise<void> {
    const fullPath = this.resolveSafePath(fileKey);
    const dir = path.dirname(fullPath);
    const tmpPath = `${fullPath}.tmp.${crypto.randomBytes(6).toString('hex')}`;

    await withTimeout(
      (async () => {
        await fs.mkdir(dir, { recursive: true, mode: 0o700 });
        await fs.writeFile(tmpPath, utf8Content, { encoding: 'utf8', mode: 0o600 });
        await fs.rename(tmpPath, fullPath);
      })(),
      STORAGE_IO_TIMEOUT_MS,
    );
  }

  async get(fileKey: string): Promise<string | null> {
    const fullPath = this.resolveSafePath(fileKey);
    return withTimeout(
      (async () => {
        try {
          return await fs.readFile(fullPath, 'utf8');
        } catch (err: unknown) {
          if (
            typeof err === 'object' &&
            err !== null &&
            'code' in err &&
            (err as { code?: string }).code === 'ENOENT'
          ) {
            return null;
          }
          throw err;
        }
      })(),
      STORAGE_IO_TIMEOUT_MS,
    );
  }

  async delete(fileKey: string): Promise<void> {
    const fullPath = this.resolveSafePath(fileKey);
    await withTimeout(
      (async () => {
        try {
          await fs.unlink(fullPath);
        } catch (err: unknown) {
          if (
            typeof err === 'object' &&
            err !== null &&
            'code' in err &&
            (err as { code?: string }).code === 'ENOENT'
          ) {
            return;
          }
          throw err;
        }
      })(),
      STORAGE_IO_TIMEOUT_MS,
    );
  }
}

let cachedDir: string | null = null;
let cachedAdapter: PrivateFilesystemExportStorage | null = null;

registerDefaultExportStorageFactory(() => {
  const configuredDir = getEnv().EXPORT_STORAGE_DIR;
  if (!cachedAdapter || cachedDir !== configuredDir) {
    cachedDir = configuredDir;
    cachedAdapter = new PrivateFilesystemExportStorage(configuredDir);
  }
  return cachedAdapter;
});
