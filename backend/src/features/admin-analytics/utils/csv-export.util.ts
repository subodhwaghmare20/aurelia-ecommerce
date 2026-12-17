import type { ReportColumnDefinitionDto, ReportRowRecord } from '../types/analytics.types';

const FORMULA_INJECTION_PREFIX_REGEX = /^[=+\-@\t\r]/;
const CONTROL_WHITESPACE_REGEX = /[\r\n]+/g;

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel/Sheets DDE & macro payloads)
 * and safely formats RFC-4180 CSV cells.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }

  let text: string;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    text = String(value);
  } else {
    text = JSON.stringify(value);
  }
  text = text.replace(CONTROL_WHITESPACE_REGEX, ' ');
  const trimmedStart = text.trimStart();

  if (
    FORMULA_INJECTION_PREFIX_REGEX.test(text) ||
    FORMULA_INJECTION_PREFIX_REGEX.test(trimmedStart)
  ) {
    text = `'${text}`;
  }

  if (text.includes('"') || text.includes(',') || text.includes('\n') || text.includes('\r')) {
    return `"${text.replaceAll('"', '""')}"`;
  }

  return text;
}

export function formatCsvHeaderRow(columns: readonly ReportColumnDefinitionDto[]): string {
  return `${columns.map((col) => sanitizeCsvCell(col.label)).join(',')}\r\n`;
}

export function formatCsvDataRow(
  columns: readonly ReportColumnDefinitionDto[],
  row: ReportRowRecord,
): string {
  return `${columns.map((col) => sanitizeCsvCell(row[col.key] ?? '')).join(',')}\r\n`;
}

export function buildCsvDocument(
  columns: readonly ReportColumnDefinitionDto[],
  rows: readonly ReportRowRecord[],
): string {
  const lines = [formatCsvHeaderRow(columns)];
  for (const row of rows) {
    lines.push(formatCsvDataRow(columns, row));
  }
  return lines.join('');
}
