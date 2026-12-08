import type * as SQLite from 'expo-sqlite';
import {
  PORTABLE_SETTINGS,
  validateBackup,
  type BackupDateRange,
  type BackupRow,
} from '../domain/backupFormat';
import { getDatabase, initDatabase, insertRows, writeTransaction, type Database } from './client';
import { SCHEMA_VERSION } from './migrations';

export async function streamDatabaseBackup(
  write: (text: string) => Promise<void>,
  range?: BackupDateRange
): Promise<{ days: number; apps: number }> {
  await initDatabase();
  const db = await getDatabase();
  const dateParameters = range ? [range.startDate, range.endDate] : [];
  const dateFilter = range ? 'AND date BETWEEN ? AND ?' : '';
  const packageFilter = range
    ? 'AND package_name IN (SELECT package_name FROM daily_usage WHERE date BETWEEN ? AND ?)'
    : '';
  const sections = [
    {
      table: 'apps', columns: 'package_name, app_name, is_system, is_launchable, category, last_seen_at',
      filter: packageFilter, parameters: dateParameters,
    },
    ...['daily_usage', 'hourly_usage', 'daily_device_usage', 'daily_coverage'].map((table) => ({
      table, columns: '*', filter: dateFilter, parameters: dateParameters,
    })),
    { table: 'app_preferences', columns: '*', filter: packageFilter, parameters: dateParameters },
    { table: 'metadata', columns: '*', filter: 'AND key IN (?, ?)', parameters: PORTABLE_SETTINGS },
  ];
  const days = new Set<string>();
  let apps = 0;

  // Keep a consistent snapshot on a separate WAL reader without holding the write queue.
  await db.withExclusiveTransactionAsync(async (snapshot) => {
    await write(`{"version":${SCHEMA_VERSION},"exportedAt":${Date.now()}`);
    for (const { table, columns, filter, parameters } of sections) {
      await write(`,"${table}":[`);
      let cursor = 0;
      let firstPage = true;
      while (true) {
        const rows = await snapshot.getAllAsync<BackupRow & { backup_cursor: number }>(
          `SELECT rowid AS backup_cursor, ${columns} FROM ${table}
           WHERE rowid > ? ${filter} ORDER BY rowid LIMIT 256`,
          [cursor, ...parameters]
        );
        if (!rows.length) break;
        const serialized = rows.map(({ backup_cursor, ...row }) => {
          cursor = backup_cursor;
          if (table === 'daily_usage') days.add(String(row.date));
          if (table === 'apps') apps++;
          return JSON.stringify(row);
        });
        await write(`${firstPage ? '' : ','}${serialized.join(',')}`);
        firstPage = false;
        if (rows.length < 256) break;
      }
      await write(']');
    }
    await write('}');
  });
  return { days: days.size, apps };
}

async function restoreRows(
  db: Database,
  table: string,
  keys: readonly string[],
  rows: BackupRow[],
  defaults: BackupRow = {}
): Promise<void> {
  // Column names come from validateBackup's fixed field lists and the defaults below.
  // Group rows by their available fields so older backups don't overwrite newer metrics.
  const groups = new Map<string, { columns: string[]; values: SQLite.SQLiteBindValue[][] }>();
  for (const input of rows) {
    const row = { ...defaults, ...input };
    const columns = Object.keys(row);
    const signature = columns.join(', ');
    const group = groups.get(signature) ?? { columns, values: [] };
    group.values.push(columns.map((column) => row[column]));
    groups.set(signature, group);
  }

  for (const [signature, { columns, values }] of groups) {
    const set = columns.filter((column) => !keys.includes(column))
      .map((column) => `${column} = excluded.${column}`);
    const onConflict = `ON CONFLICT(${keys.join(', ')}) DO ${set.length > 0 ? `UPDATE SET ${set.join(', ')}` : 'NOTHING'}`;
    await insertRows(db, `INSERT INTO ${table} (${signature})`, values, onConflict);
  }
}

export async function restoreDatabaseFromBackup(input: unknown): Promise<{
  daysRestored: number;
  appsRestored: number;
}> {
  const payload = validateBackup(input, SCHEMA_VERSION);
  const now = Date.now();
  const apps = payload.apps.map((app) => ({ app_name: app.package_name, ...app }));
  // Preserve explicit nulls when a preference was cleared in the exported database.
  const preferenceDefaults = { included: null, custom_category: null, daily_limit_minutes: null, updated_at: now };
  await writeTransaction(async (db) => {
    await restoreRows(db, 'apps', ['package_name'], apps, { last_seen_at: now });
    await restoreRows(db, 'daily_usage', ['date', 'package_name'], payload.daily_usage);
    await restoreRows(db, 'hourly_usage', ['date', 'hour', 'package_name'], payload.hourly_usage);
    await restoreRows(db, 'daily_device_usage', ['date'], payload.daily_device_usage);
    await restoreRows(db, 'app_preferences', ['package_name'], payload.app_preferences, preferenceDefaults);
    await restoreRows(db, 'daily_coverage', ['date'], payload.daily_coverage, {
      status: 'stored', source: 'sqlite_history',
    });
    await restoreRows(db, 'metadata', ['key'], payload.metadata);
  });

  return {
    daysRestored: new Set(payload.daily_usage.map((row) => row.date)).size,
    appsRestored: payload.apps.length,
  };
}
