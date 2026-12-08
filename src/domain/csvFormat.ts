import type { UsageRow } from '../db';
import { displayAppName } from './appNames';
import { resolveIncluded } from './filters';
import { formatClockTime } from './time';

const CSV_HEADERS = [
  'date',
  'app_name',
  'package_name',
  'category',
  'included_in_totals',
  'duration_minutes',
  'duration_ms',
  'open_count',
  'last_used',
  'preference',
];

export const CSV_HEADER_LINE = CSV_HEADERS.join(',');

export function formatCsvRow(row: UsageRow): string {
  return [
    row.date,
    displayAppName(row.appName, row.packageName),
    row.packageName,
    row.category,
    resolveIncluded(row.packageName, row.preferenceIncluded, {
      isSystemApp: row.isSystemApp,
      isLaunchable: row.isLaunchable,
    })
      ? 'yes'
      : 'no',
    Math.round(row.durationMs / 60000),
    row.durationMs,
    row.openCount,
    row.lastUsedAt ? formatClockTime(row.lastUsedAt) : '',
    row.preferenceIncluded == null ? 'default' : row.preferenceIncluded ? 'included' : 'excluded',
  ]
    .map(csvCell)
    .join(',');
}

export function toCsv(rows: UsageRow[]): string {
  return [CSV_HEADER_LINE, ...rows.map(formatCsvRow)].join('\n');
}

export function csvCell(value: string | number): string {
  // Spreadsheet apps can interpret formula-like app labels even in quoted CSV cells.
  const formulaLike = typeof value === 'string' && /^(?:[\t\r\n]|\s*[=+@＝＋－＠-])/u.test(value);
  const text = formulaLike ? `'${value}` : String(value);
  if (!/[",\r\n]/.test(text)) {
    return text;
  }
  return `"${text.replace(/"/g, '""')}"`;
}
