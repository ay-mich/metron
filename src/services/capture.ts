import MetronUsageStatsModule from '../../modules/metron-usage-stats/src/MetronUsageStatsModule';
import {
  commitSuccessfulRefresh,
  createRefreshRun,
  failRefreshRun,
  getCapturedDateSet,
  getMetadata,
  getOldestUsageDate,
  initDatabase,
  resetLocalData,
  restoreDatabaseFromBackup,
  saveDaySnapshots,
  type DaySnapshot,
} from '../db';
import { addDays, dateKey, startOfLocalDay } from '../domain/time';
import type { DailyCoverage } from '../domain/types';

const FULL_BACKFILL_DAYS = 60;
export const ANDROID_DAILY_REBUILD_DAYS = 10;
const USAGE_EVENTS_DAYS = 7;
// Bump independently of SCHEMA_VERSION when native UsageEvents aggregation changes.
const EVENTS_CAPTURE_VERSION = 1;

let queuedUsageWork = Promise.resolve();
let pendingRefresh: Promise<void> | null = null;

function queueUsageWork<T>(operation: () => Promise<T>): Promise<T> {
  const result = queuedUsageWork.then(operation);
  queuedUsageWork = result.then(() => {}, () => {});
  return result;
}

export function hasUsageAccess(): boolean {
  return MetronUsageStatsModule.hasUsageAccess();
}

export function openUsageAccessSettings(): void {
  MetronUsageStatsModule.openUsageAccessSettings();
}

export function refreshUsageData(): Promise<void> {
  if (pendingRefresh) return pendingRefresh;
  const refresh = queueUsageWork(() => captureUsageData(false)).finally(() => {
    if (pendingRefresh === refresh) pendingRefresh = null;
  });
  pendingRefresh = refresh;
  return refresh;
}

async function captureUsageData(forceFull: boolean): Promise<void> {
  await initDatabase();
  if (!hasUsageAccess()) {
    throw new Error('Usage access has not been granted.');
  }

  const refreshRunId = await createRefreshRun();
  let daysChecked = 0;
  let rowsCaptured = 0;

  try {
    const today = startOfLocalDay(new Date());
    const [oldestStored, capturedEventsVersion] = await Promise.all([
      getOldestUsageDate(), getMetadata('events_capture_version'),
    ]);
    const needsBackfill = forceFull || !oldestStored;
    const needsEventsBackfill = (Number(capturedEventsVersion) || 0) < EVENTS_CAPTURE_VERSION;
    const windowDays = needsBackfill ? FULL_BACKFILL_DAYS : ANDROID_DAILY_REBUILD_DAYS + 1;
    const firstOffset = -(windowDays - 1);
    const firstDayKey = dateKey(addDays(today, firstOffset));
    const capturedDates = needsBackfill ? new Set<string>() : await getCapturedDateSet(firstDayKey);
    const stagedSnapshots: DaySnapshot[] = [];

    for (let offset = firstOffset; offset <= 0; offset += 1) {
      const day = addDays(today, offset);
      const date = dateKey(day);
      const isToday = offset === 0;
      const isRecentEventDay = offset >= -2;
      const isEventsWindowDay = offset >= -(USAGE_EVENTS_DAYS - 1);

      if (
        !needsBackfill &&
        !isToday &&
        !isRecentEventDay &&
        !(needsEventsBackfill && isEventsWindowDay) &&
        capturedDates.has(date)
      ) {
        continue;
      }

      daysChecked += 1;
      const start = day;
      const end = isToday ? new Date() : addDays(today, offset + 1);

      let apps = [];
      let hourly = undefined;
      let transitions = undefined;
      let device = undefined;
      let source: DailyCoverage['source'] = 'android_usage_stats';

      if (isEventsWindowDay) {
        const summary = await MetronUsageStatsModule.getUsageEventsSummaryAsync(
          start.getTime(),
          end.getTime()
        );
        if (summary.apps.length > 0) {
          apps = summary.apps;
          hourly = summary.hourly;
          transitions = summary.transitions;
          device = summary.device;
          source = 'android_usage_events';
        } else {
          apps = await MetronUsageStatsModule.getUsageStatsAsync(start.getTime(), end.getTime());
          device = summary.device;
          source = apps.length > 0 ? 'android_usage_stats' : 'none';
        }
      } else {
        apps = await MetronUsageStatsModule.getUsageStatsAsync(start.getTime(), end.getTime());
        source = apps.length > 0 ? 'android_usage_stats' : 'none';
      }

      if (!hasUsageAccess()) throw new Error('Usage access was revoked during capture.');
      if (apps.length === 0 && offset < -ANDROID_DAILY_REBUILD_DAYS) {
        continue;
      }

      const snapshot: DaySnapshot = {
        date,
        apps,
        hourly,
        transitions,
        device,
        coverage: {
          date,
          status: isToday ? 'partial' : apps.length > 0 ? 'captured' : 'missing',
          source: apps.length > 0 ? source : 'none',
          rowCount: apps.length,
          totalDurationMs: apps.reduce((sum, stat) => sum + stat.durationMs, 0),
          refreshedAt: Date.now(),
        },
      };
      stagedSnapshots.push(snapshot);
      if (!forceFull && stagedSnapshots.length >= 10) {
        rowsCaptured += await saveDaySnapshots(stagedSnapshots.splice(0));
      }
    }

    if (forceFull && !stagedSnapshots.some((snapshot) => snapshot.apps.length > 0)) {
      throw new Error('Android returned no usage history. Saved history was kept.');
    }
    await commitSuccessfulRefresh(
      refreshRunId,
      daysChecked,
      rowsCaptured,
      stagedSnapshots,
      EVENTS_CAPTURE_VERSION
    );
  } catch (error) {
    await failRefreshRun(
      refreshRunId,
      daysChecked,
      rowsCaptured,
      error instanceof Error ? error.message : 'Refresh failed.'
    );
    throw error;
  }
}

export function rebuildUsageData(): Promise<void> {
  pendingRefresh = null;
  return queueUsageWork(() => captureUsageData(true));
}

export function resetUsageData(): Promise<void> {
  pendingRefresh = null;
  return queueUsageWork(resetLocalData);
}

export function restoreUsageBackup(input: unknown) {
  pendingRefresh = null;
  return queueUsageWork(() => restoreDatabaseFromBackup(input));
}
