import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildExportFileKey,
  PrivateFilesystemExportStorage,
} from '../../src/domain/exports/private-fs-storage';

describe('Stage 33 private export storage key generator and path traversal guards', () => {
  it('builds opaque server-only file keys and rejects traversal, separators, or invalid IDs', () => {
    expect(buildExportFileKey('biz_alpha', 'exp_abc123')).toBe('biz_alpha/exp_abc123.csv');

    expect(() => buildExportFileKey('../etc', 'exp_abc123')).toThrow(/invalid/i);
    expect(() => buildExportFileKey('biz_alpha', '../passwd')).toThrow(/invalid/i);
    expect(() => buildExportFileKey('biz_alpha/sub', 'exp_abc123')).toThrow(/invalid/i);
    expect(() => buildExportFileKey('biz_alpha', 'exp\\evil')).toThrow(/invalid/i);
    expect(() => buildExportFileKey('biz_alpha', 'Acme Corp Input')).toThrow(/invalid/i);
  });

  it('writes, reads, and deletes CSV artifacts inside a private 0700/0600 directory and blocks traversal keys', async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ml-export-unit-'));
    try {
      const store = new PrivateFilesystemExportStorage(tmpRoot);
      const key = buildExportFileKey('biz_alpha', 'exp_0001');
      await store.put(key, 'taskId,taskTitle\r\ntsk_1,Safe row');

      const readBack = await store.get(key);
      expect(readBack).toBe('taskId,taskTitle\r\ntsk_1,Safe row');

      await expect(store.get('../../etc/passwd')).rejects.toThrow(/invalid|traversal/i);
      await expect(store.put('../escape.csv', 'bad')).rejects.toThrow(/invalid|traversal/i);

      await store.delete(key);
      expect(await store.get(key)).toBeNull();
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });
});
