import { ALLOWED_EXPORT_COLUMNS, type ApprovedExportRow, type ExportColumn } from './types';

export { ALLOWED_EXPORT_COLUMNS, type ApprovedExportRow, type ExportColumn };

const DANGEROUS_FORMULA_PREFIX = /^[=+\-@\t\r]/;
const RFC4180_NEEDS_QUOTES = /[,"\r\n]/;

// ML-04 & 02-STANDARDS §S1: neutralise leading spreadsheet formula triggers (=, +, -, @, tab, CR)
// and quote embedded commas, double quotes, CR, and LF per RFC 4180.
export function escapeCsvCell(rawValue: string | null | undefined, formulaEscape = true): string {
  const value = rawValue ?? '';
  const neutralised =
    formulaEscape && value.length > 0 && DANGEROUS_FORMULA_PREFIX.test(value) ? `'${value}` : value;

  if (RFC4180_NEEDS_QUOTES.test(neutralised)) {
    return `"${neutralised.replace(/"/g, '""')}"`;
  }
  return neutralised;
}

export function buildApprovedTasksCsv(
  rows: readonly ApprovedExportRow[],
  columns: readonly ExportColumn[],
  formulaEscape = true,
): string {
  const headerLine = columns.map((col) => escapeCsvCell(col, false)).join(',');
  const dataLines = rows.map((row) =>
    columns.map((col) => escapeCsvCell(row[col], formulaEscape)).join(','),
  );
  return [headerLine, ...dataLines].join('\r\n');
}
