import { isValidDateKey } from './time';
import { ALL_CATEGORIES } from './types';

export type BackupRow = Record<string, string | number | null>;

export type BackupPayload = {
  version: number;
  exportedAt: number;
  apps: BackupRow[];
  daily_usage: BackupRow[];
  hourly_usage: BackupRow[];
  daily_device_usage: BackupRow[];
  app_preferences: BackupRow[];
  daily_coverage: BackupRow[];
  metadata: BackupRow[];
};

export const MAX_BACKUP_BYTES = 32 * 1024 * 1024;
export const PORTABLE_SETTINGS = ['theme_mode', 'daily_goal_minutes'] as const;

const MAX_DAY_DURATION_MS = 48 * 3_600_000;
const MAX_HOUR_DURATION_MS = 2 * 3_600_000;
const MAX_DAILY_MINUTES = 1440;

export type BackupDateRange = { startDate: string; endDate: string };

export function backupDateRange(start: string, end: string): BackupDateRange {
  const startDate = start.trim();
  const endDate = end.trim();
  if (!isValidDateKey(startDate) || !isValidDateKey(endDate) || startDate > endDate) {
    throw new Error('Enter a start and end date in YYYY-MM-DD order.');
  }
  return { startDate, endDate };
}

type BackupField =
  | 'date'
  | 'package'
  | 'text'
  | 'category'
  | 'dailyLimit'
  | 'dayDuration'
  | 'hourDuration'
  | 'number'
  | 'flag'
  | 'hour'
  | 'status'
  | 'source';

const DAILY_METRICS = {
  duration_ms: 'dayDuration',
  open_count: 'number',
  longest_session_ms: 'dayDuration',
  quick_sessions: 'number',
  short_sessions: 'number',
  medium_sessions: 'number',
  deep_sessions: 'number',
  gateway_opens: 'number',
  morning_ms: 'dayDuration',
  bg_service_ms: 'dayDuration',
  notif_count: 'number',
  notif_pull_count: 'number',
  last_used_at: 'number',
} as const;

const NULLABLE_COLUMNS = new Set([
  'last_used_at', 'first_active_at', 'last_active_at', 'included', 'custom_category',
  'daily_limit_minutes', 'refreshed_at', 'error_message',
]);

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid Metron backup file.');
  }
  return value as Record<string, unknown>;
}

function nonnegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function valid(field: BackupField, value: unknown): value is string | number {
  switch (field) {
    case 'package': return typeof value === 'string' && /^[a-zA-Z0-9._-]{1,255}$/.test(value);
    case 'date': return typeof value === 'string' && isValidDateKey(value);
    case 'text': return typeof value === 'string' && value.length <= 2_048 && !value.includes('\0');
    case 'category': return typeof value === 'string' && (ALL_CATEGORIES as readonly string[]).includes(value);
    case 'dailyLimit': return nonnegativeInteger(value) && value >= 1 && value <= MAX_DAILY_MINUTES;
    case 'dayDuration': return nonnegativeInteger(value) && value <= MAX_DAY_DURATION_MS;
    case 'hourDuration': return nonnegativeInteger(value) && value <= MAX_HOUR_DURATION_MS;
    case 'number': return nonnegativeInteger(value);
    case 'flag': return value === 0 || value === 1;
    case 'hour': return nonnegativeInteger(value) && value <= 23;
    case 'status': return typeof value === 'string' && ['captured', 'stored', 'missing', 'partial'].includes(value);
    case 'source': return typeof value === 'string' && ['android_usage_events', 'android_usage_stats', 'sqlite_history', 'none'].includes(value);
  }
}

function readRows(
  entries: unknown,
  table: string,
  required: Record<string, BackupField>,
  optional: Record<string, BackupField>
): BackupRow[] {
  if (!Array.isArray(entries)) throw new Error(`Invalid ${table} in Metron backup.`);
  const fields = Object.entries({ ...required, ...optional });
  const keys = Object.keys(required);
  const seen = new Set<string>();
  return entries.map((entry) => {
    const input = object(entry);
    const row: BackupRow = {};
    for (const [column, kind] of fields) {
      const value = input[column];
      if (valid(kind, value)) {
        row[column] = value;
      } else if (value === null && NULLABLE_COLUMNS.has(column)) {
        row[column] = null;
      } else if (Object.hasOwn(required, column) || value != null) {
        throw new Error(`Invalid ${table}.${column} in Metron backup.`);
      }
    }
    const key = keys.map((column) => row[column]).join('|');
    if (seen.has(key)) throw new Error(`Duplicate ${table} record in Metron backup.`);
    seen.add(key);
    return row;
  });
}

function readSettings(entries: unknown): BackupRow[] {
  if (!Array.isArray(entries)) throw new Error('Invalid settings in Metron backup.');
  const settings: BackupRow[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const { key, value } = object(entry);
    if (key === 'theme_mode') {
      if (seen.has(key)) throw new Error('Duplicate metadata record in Metron backup.');
      seen.add(key);
      if (value != null && value !== 'system' && value !== 'light' && value !== 'dark') {
        throw new Error('Invalid theme setting in Metron backup.');
      }
      settings.push({ key, value: value ?? null });
    } else if (key === 'daily_goal_minutes') {
      if (seen.has(key)) throw new Error('Duplicate metadata record in Metron backup.');
      seen.add(key);
      if (value == null) {
        settings.push({ key, value: null });
      } else {
        if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
          throw new Error('Invalid daily goal in Metron backup.');
        }
        const parsed = Number(value);
        if (!nonnegativeInteger(parsed) || parsed < 1 || parsed > MAX_DAILY_MINUTES) {
          throw new Error('Invalid daily goal in Metron backup.');
        }
        settings.push({ key, value });
      }
    }
  }
  return settings;
}

export function validateBackup(value: unknown, supportedVersion: number): BackupPayload {
  const data = object(value);
  const version = data.version ?? 1;
  if (!nonnegativeInteger(version) || version < 1 || version > supportedVersion) {
    throw new Error('This Metron backup version is unsupported.');
  }
  const optionalRows = (table: string) => data[table] === undefined ? [] : data[table];
  return {
    version,
    exportedAt: nonnegativeInteger(data.exportedAt) ? data.exportedAt : 0,
    apps: readRows(data.apps, 'apps', { package_name: 'package' }, {
      app_name: 'text', is_system: 'flag', is_launchable: 'flag', category: 'category', last_seen_at: 'number',
    }),
    daily_usage: readRows(data.daily_usage, 'daily_usage', { date: 'date', package_name: 'package' }, DAILY_METRICS),
    hourly_usage: readRows(optionalRows('hourly_usage'), 'hourly_usage', {
      date: 'date', hour: 'hour', package_name: 'package',
    }, { duration_ms: 'hourDuration', open_count: 'number' }),
    daily_device_usage: readRows(optionalRows('daily_device_usage'), 'daily_device_usage', { date: 'date' }, {
      screen_open_count: 'number', unlock_count: 'number', app_switch_count: 'number',
      first_active_at: 'number', last_active_at: 'number', longest_session_ms: 'dayDuration',
      longest_break_ms: 'dayDuration', late_night_ms: 'dayDuration',
    }),
    app_preferences: readRows(optionalRows('app_preferences'), 'app_preferences', { package_name: 'package' }, {
      included: 'flag', custom_category: 'category', daily_limit_minutes: 'dailyLimit', updated_at: 'number',
    }),
    daily_coverage: readRows(optionalRows('daily_coverage'), 'daily_coverage', { date: 'date' }, {
      status: 'status', source: 'source', row_count: 'number', total_duration_ms: 'number',
      refreshed_at: 'number', error_message: 'text',
    }),
    metadata: readSettings(optionalRows('metadata')),
  };
}
