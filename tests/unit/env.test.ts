import { describe, expect, it } from 'vitest';
import { parseEnv } from '@/lib/env';

describe('env schema validation', () => {
  const validEnv = {
    APP_ORIGIN: 'http://localhost:3000',
    DATABASE_URL: 'postgresql://demo:demo@localhost:5432/meetinglog_test',
    SESSION_SECRET: 'synthetic-session-secret-minimum-32-chars-0001',
    CALL_TIME_ZONE: 'Asia/Kolkata',
    CALL_RETENTION_DAYS: '365',
    CSV_FORMULA_ESCAPE: 'true',
    EXPORT_STORAGE_DIR: './exports-data',
    EXPORT_ENV_PREFIX: 'test',
    EXPORT_RETENTION_DAYS: '30',
    BACKUP_RETENTION_DAYS: '7',
    LOG_LEVEL: 'info',
  };

  it('rejects missing DATABASE_URL with a readable error message', () => {
    const { DATABASE_URL: _missing, ...incomplete } = validEnv;
    expect(() => parseEnv(incomplete)).toThrow(/DATABASE_URL/i);
  });

  it('rejects a short SESSION_SECRET with a readable error message', () => {
    expect(() => parseEnv({ ...validEnv, SESSION_SECRET: 'too-short' })).toThrow(/SESSION_SECRET/i);
  });

  it('rejects an unsupported DATABASE_URL protocol', () => {
    expect(() => parseEnv({ ...validEnv, DATABASE_URL: 'mysql://localhost/db' })).toThrow(
      /DATABASE_URL/i,
    );
  });

  it('parses valid environment configuration with typed numbers and booleans', () => {
    const parsed = parseEnv(validEnv);
    expect(parsed.DATABASE_URL).toBe(validEnv.DATABASE_URL);
    expect(parsed.CALL_RETENTION_DAYS).toBe(365);
    expect(parsed.EXPORT_RETENTION_DAYS).toBe(30);
    expect(parsed.BACKUP_RETENTION_DAYS).toBe(7);
    expect(parsed.CSV_FORMULA_ESCAPE).toBe(true);
    expect(parsed.CSP_FRAME_ANCESTORS).toBe("'none'");
  });
});
