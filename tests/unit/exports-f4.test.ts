import { describe, expect, it } from 'vitest';
import {
  ALLOWED_EXPORT_COLUMNS,
  buildApprovedTasksCsv,
  escapeCsvCell,
  type ApprovedExportRow,
} from '../../src/domain/exports/csv';
import { validateCreateExportInput } from '../../src/domain/exports/validators';

describe('F4 CSV formula escaping, RFC 4180 quoting, and column allow-list (ML-F4-P, ML-F4-F, ML-X-04)', () => {
  it('ML-X-04: neutralises every dangerous leading formula character (=, +, -, @, tab, CR) and quotes commas, quotes, and newlines per RFC 4180', () => {
    expect(escapeCsvCell('=SUM(A1:A5)', true)).toBe("'=SUM(A1:A5)");
    expect(escapeCsvCell("+cmd|' /C calc'!A0", true)).toBe("'+cmd|' /C calc'!A0");
    expect(escapeCsvCell('-10+20', true)).toBe("'-10+20");
    expect(escapeCsvCell('@IMPORTXML("https://evil.test")', true)).toBe(
      '\'"@IMPORTXML(""https://evil.test"")"'.replace(/^'"/, '"\''), // quoted because of embedded double quotes
    );
    expect(escapeCsvCell('\tleading-tab', true)).toBe("'\tleading-tab");
    expect(escapeCsvCell('\rleading-cr', true)).toBe('"\'\rleading-cr"');

    // Embedded comma, double quotes, and newline
    expect(escapeCsvCell('Acme, "North" Division\nLine 2', true)).toBe(
      '"Acme, ""North"" Division\nLine 2"',
    );
    expect(escapeCsvCell('Plain safe text', true)).toBe('Plain safe text');
  });

  it('ML-F4-P & ML-X-04: builds deterministic UTF-8 CSV with header row and only selected allow-listed columns', () => {
    const rows: ApprovedExportRow[] = [
      {
        taskId: 'tsk_01',
        callId: 'call_01',
        contactLabel: 'Acme, Inc.',
        taskTitle: '=HYPERLINK("http://bad.test","Click")',
        taskNotes: 'Line 1\nLine 2',
        ownerName: 'Kiran Owner',
        ownerEmail: 'kiran@example.test',
        dueAt: '2026-12-08T12:00:00.000Z',
        timeZone: 'Asia/Kolkata',
        status: 'approved_or_done',
        approvedAt: '2026-12-03T10:00:00.000Z',
      },
    ];

    const csv = buildApprovedTasksCsv(
      rows,
      ['taskId', 'contactLabel', 'taskTitle', 'taskNotes'],
      true,
    );
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('taskId,contactLabel,taskTitle,taskNotes');
    expect(lines[1]).toBe(
      'tsk_01,"Acme, Inc.","\'=HYPERLINK(""http://bad.test"",""Click"")","Line 1\nLine 2"',
    );
  });

  it('ML-F4-F & ML-X-04: rejects unknown columns, empty column list, missing idempotencyKey, and inverted date ranges', () => {
    expect(ALLOWED_EXPORT_COLUMNS).toHaveLength(11);

    expect(() =>
      validateCreateExportInput({
        idempotencyKey: 'exp_key_001',
        selectedColumns: ['taskId', 'passwordHash'],
      }),
    ).toThrow(/validation failed/i);

    expect(() =>
      validateCreateExportInput({
        idempotencyKey: 'exp_key_002',
        selectedColumns: [],
      }),
    ).toThrow(/validation failed/i);

    expect(() =>
      validateCreateExportInput({
        idempotencyKey: '',
      }),
    ).toThrow(/validation failed/i);

    expect(() =>
      validateCreateExportInput({
        idempotencyKey: 'exp_key_003',
        dueFrom: '2026-12-10T00:00:00Z',
        dueTo: '2026-12-01T00:00:00Z',
      }),
    ).toThrow(/dueFrom/i);
  });
});
