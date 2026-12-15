import type * as SQLite from 'expo-sqlite';
import { insertRows, writeDatabase, writeTransaction, type Database } from './client';
import { writeMetadata } from './preferences';
import type { DaySnapshot } from './types';

export function saveDaySnapshots(inputs: readonly DaySnapshot[]): Promise<number> {
  if (inputs.length === 0) return Promise.resolve(0);
  return writeTransaction(async (db) => {
    let totalRows = 0;
    for (const snapshot of inputs) {
      totalRows += await writeDaySnapshot(db, snapshot);
    }
    return totalRows;
  });
}

async function writeDaySnapshot(db: Database, input: DaySnapshot): Promise<number> {
  const incomingDurationMs = Math.max(0, Math.round(input.coverage.totalDurationMs));
  const hasForeground = incomingDurationMs > 0;
  if (!hasForeground || input.coverage.source !== 'android_usage_events') {
    const previous = await db.getFirstAsync<{
      source: string | null;
      has_usage: number;
      has_device: number;
      has_detail: number;
    }>(
      `WITH requested_day(key) AS (VALUES (?))
       SELECT (SELECT source FROM daily_coverage WHERE date = requested_day.key) AS source,
         EXISTS(SELECT 1 FROM daily_usage WHERE date = requested_day.key) AS has_usage,
         EXISTS(SELECT 1 FROM daily_device_usage WHERE date = requested_day.key AND
           (screen_open_count > 0 OR unlock_count > 0 OR first_active_at IS NOT NULL OR
            last_active_at IS NOT NULL OR app_switch_count > 0 OR longest_session_ms > 0)) AS has_device,
         (EXISTS(SELECT 1 FROM hourly_usage WHERE date = requested_day.key)
          OR EXISTS(SELECT 1 FROM daily_transitions WHERE date = requested_day.key)
          OR EXISTS(SELECT 1 FROM daily_usage WHERE date = requested_day.key AND
            (open_count > 0 OR longest_session_ms > 0 OR quick_sessions > 0 OR
             short_sessions > 0 OR medium_sessions > 0 OR deep_sessions > 0 OR
             gateway_opens > 0 OR morning_ms > 0 OR bg_service_ms > 0 OR
             notif_count > 0 OR notif_pull_count > 0))) AS has_detail
       FROM requested_day`,
      input.date
    );
    if (previous?.source === 'android_usage_events' || previous?.has_detail) return 0;
    if (!hasForeground && (previous?.has_usage || previous?.has_device)) return 0;
  } else {
    const previous = await db.getFirstAsync<{
      status: string;
      source: string;
      total_duration_ms: number;
    }>(
      'SELECT status, source, total_duration_ms FROM daily_coverage WHERE date = ?',
      input.date
    );
    // Preserve completed event days when Android's ring buffer only retains a partial tail.
    if (
      previous?.status === 'captured' &&
      previous.source === 'android_usage_events' &&
      incomingDurationMs < previous.total_duration_ms
    ) {
      return 0;
    }
  }

  const now = Date.now();
  await db.runAsync('DELETE FROM daily_usage WHERE date = ?', input.date);
  const appInsert = 'INSERT INTO apps (package_name, app_name, is_system, is_launchable, category, icon_uri, last_seen_at)';
  const knownApps: SQLite.SQLiteBindValue[][] = [];
  const unavailableApps: SQLite.SQLiteBindValue[][] = [];
  for (const stat of input.apps) {
    const rows = stat.metadataAvailable === false ? unavailableApps : knownApps;
    rows.push([
      stat.packageName,
      stat.appName || stat.packageName,
      stat.isSystemApp ? 1 : 0,
      stat.isLaunchable ? 1 : 0,
      stat.category || 'Other',
      stat.iconUri ?? null,
      now,
    ]);
  }
  await insertRows(
    db,
    appInsert,
    knownApps,
    `ON CONFLICT(package_name) DO UPDATE SET
       app_name = excluded.app_name,
       is_system = excluded.is_system,
       is_launchable = excluded.is_launchable,
       category = excluded.category,
       icon_uri = COALESCE(excluded.icon_uri, apps.icon_uri),
       last_seen_at = excluded.last_seen_at`
  );
  await insertRows(
    db,
    appInsert,
    unavailableApps,
    'ON CONFLICT(package_name) DO UPDATE SET last_seen_at = excluded.last_seen_at'
  );
  await insertRows(
    db,
    `INSERT INTO daily_usage (
         date, package_name, duration_ms, open_count, longest_session_ms,
         quick_sessions, short_sessions, medium_sessions, deep_sessions,
         gateway_opens, morning_ms, bg_service_ms, notif_count, notif_pull_count, last_used_at
     )`,
    input.apps.map((stat) => [
      input.date,
      stat.packageName,
      Math.max(0, Math.round(stat.durationMs)),
      Math.max(0, Math.round(stat.openCount ?? 0)),
      Math.max(0, Math.round(stat.longestSessionMs ?? 0)),
      Math.max(0, Math.round(stat.quickSessions ?? 0)),
      Math.max(0, Math.round(stat.shortSessions ?? 0)),
      Math.max(0, Math.round(stat.mediumSessions ?? 0)),
      Math.max(0, Math.round(stat.deepSessions ?? 0)),
      Math.max(0, Math.round(stat.gatewayOpens ?? 0)),
      Math.max(0, Math.round(stat.morningMs ?? 0)),
      Math.max(0, Math.round(stat.bgServiceMs ?? 0)),
      0,
      0,
      stat.lastUsedAt ? Math.round(stat.lastUsedAt) : null,
    ])
  );

  if (input.hourly) {
    await db.runAsync('DELETE FROM hourly_usage WHERE date = ?', input.date);
    await insertRows(
      db,
      'INSERT INTO hourly_usage (date, hour, package_name, duration_ms, open_count)',
      input.hourly.map((h) => [
        input.date,
        h.hour,
        h.packageName,
        Math.max(0, Math.round(h.durationMs)),
        Math.max(0, Math.round(h.openCount ?? 0)),
      ])
    );
  }

  if (input.transitions) {
    await db.runAsync('DELETE FROM daily_transitions WHERE date = ?', input.date);
    await insertRows(
      db,
      'INSERT INTO daily_transitions (date, from_package, to_package, count)',
      input.transitions.map((t) => [
        input.date,
        t.fromPackage,
        t.toPackage,
        Math.max(0, Math.round(t.count)),
      ])
    );
  }

  if (input.device) {
    await db.runAsync(
      `INSERT INTO daily_device_usage (
         date, screen_open_count, unlock_count, app_switch_count,
         first_active_at, last_active_at, longest_session_ms, longest_break_ms, late_night_ms
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(date) DO UPDATE SET
         screen_open_count = excluded.screen_open_count,
         unlock_count = excluded.unlock_count,
         app_switch_count = excluded.app_switch_count,
         first_active_at = excluded.first_active_at,
         last_active_at = excluded.last_active_at,
         longest_session_ms = excluded.longest_session_ms,
         longest_break_ms = excluded.longest_break_ms,
         late_night_ms = excluded.late_night_ms`,
      input.date,
      Math.max(0, Math.round(input.device.screenOpenCount)),
      Math.max(0, Math.round(input.device.unlockCount)),
      Math.max(0, Math.round(input.device.appSwitchCount ?? 0)),
      input.device.firstActiveAt ? Math.round(input.device.firstActiveAt) : null,
      input.device.lastActiveAt ? Math.round(input.device.lastActiveAt) : null,
      Math.max(0, Math.round(input.device.longestSessionMs ?? 0)),
      Math.max(0, Math.round(input.device.longestBreakMs ?? 0)),
      Math.max(0, Math.round(input.device.lateNightMs ?? 0))
    );
  }

  await db.runAsync(
    `INSERT INTO daily_coverage (date, status, source, row_count, total_duration_ms, refreshed_at, error_message)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(date) DO UPDATE SET
       status = excluded.status,
       source = excluded.source,
       row_count = excluded.row_count,
       total_duration_ms = excluded.total_duration_ms,
       refreshed_at = excluded.refreshed_at,
       error_message = excluded.error_message`,
    input.coverage.date,
    input.coverage.status,
    input.coverage.source,
    input.coverage.rowCount,
    Math.max(0, Math.round(input.coverage.totalDurationMs)),
    input.coverage.refreshedAt,
    input.coverage.errorMessage ?? null
  );
  return input.apps.length;
}

export function createRefreshRun(startedAt = Date.now()): Promise<number> {
  return writeTransaction(async (db) => {
    await db.runAsync(
      `UPDATE refresh_runs
       SET status = 'failed',
           finished_at = COALESCE(finished_at, ?),
           error_message = COALESCE(error_message, ?)
       WHERE status = 'running'`,
      startedAt,
      'Interrupted before completion.'
    );
    const result = await db.runAsync(
      `INSERT INTO refresh_runs (started_at, status)
       VALUES (?, ?)`,
      startedAt,
      'running'
    );
    return result.lastInsertRowId;
  });
}

export function commitSuccessfulRefresh(
  id: number,
  daysChecked: number,
  rowsCaptured: number,
  stagedSnapshots: readonly DaySnapshot[],
  eventsCaptureVersion?: number
): Promise<void> {
  return writeTransaction(async (db) => {
    let totalRows = rowsCaptured;
    for (const snapshot of stagedSnapshots) totalRows += await writeDaySnapshot(db, snapshot);
    await writeMetadata(db, 'last_refresh_at', String(Date.now()));
    if (eventsCaptureVersion != null) {
      await writeMetadata(db, 'events_capture_version', String(eventsCaptureVersion));
    }
    await finishRefreshRun(db, id, 'success', daysChecked, totalRows, null);
  });
}

export function failRefreshRun(
  id: number,
  daysChecked: number,
  rowsCaptured: number,
  errorMessage: string
): Promise<void> {
  return writeDatabase((db) => finishRefreshRun(db, id, 'failed', daysChecked, rowsCaptured, errorMessage));
}

async function finishRefreshRun(
  db: Database,
  id: number,
  status: 'success' | 'failed',
  daysChecked: number,
  rowsCaptured: number,
  errorMessage: string | null
): Promise<void> {
  await db.runAsync(
    `UPDATE refresh_runs
     SET finished_at = ?, status = ?, days_checked = ?, rows_captured = ?, error_message = ?
     WHERE id = ?`,
    Date.now(),
    status,
    daysChecked,
    rowsCaptured,
    errorMessage,
    id
  );
  await db.runAsync(
    `DELETE FROM refresh_runs
     WHERE id NOT IN (
       SELECT id FROM refresh_runs ORDER BY started_at DESC, id DESC LIMIT 100
     )`
  );
}
