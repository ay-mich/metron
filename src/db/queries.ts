import type { AppCategory } from '../../modules/metron-usage-stats/src/MetronUsageStats.types';
import { backupDateRange, type BackupDateRange } from '../domain/backupFormat';
import { PACKAGE_FILTER_SQL } from '../domain/filters';
import type {
  CoverageStatus,
  DailyCoverage,
  DeviceDailyTotal,
  HeatmapRow,
  HourlyTotal,
  MonthlyTotal,
  RefreshRun,
} from '../domain/types';
import { getDatabase, initDatabase, type Database } from './client';
import type { AppMetaRow, HourlyUsageRow, TransitionRow, UsageRow } from './types';

type RawUsageDbRow = {
  date: string;
  package_name: string;
  app_name: string;
  is_system: number;
  is_launchable: number;
  category: string;
  custom_category: string | null;
  daily_limit_minutes: number | null;
  icon_uri: string | null;
  duration_ms: number;
  open_count: number;
  longest_session_ms: number;
  quick_sessions: number;
  short_sessions: number;
  medium_sessions: number;
  deep_sessions: number;
  gateway_opens: number;
  morning_ms: number;
  bg_service_ms: number;
  last_used_at: number | null;
  included: number | null;
};

const USAGE_ROW_SELECT = `SELECT
   daily_usage.date,
   daily_usage.package_name,
   COALESCE(apps.app_name, daily_usage.package_name) AS app_name,
   COALESCE(apps.is_system, 0) AS is_system,
   COALESCE(apps.is_launchable, 1) AS is_launchable,
   COALESCE(app_preferences.custom_category, apps.category, 'Other') AS category,
   app_preferences.custom_category,
   app_preferences.daily_limit_minutes,
   apps.icon_uri,
   daily_usage.duration_ms,
   daily_usage.open_count,
   COALESCE(daily_usage.longest_session_ms, 0) AS longest_session_ms,
   COALESCE(daily_usage.quick_sessions, 0) AS quick_sessions,
   COALESCE(daily_usage.short_sessions, 0) AS short_sessions,
   COALESCE(daily_usage.medium_sessions, 0) AS medium_sessions,
   COALESCE(daily_usage.deep_sessions, 0) AS deep_sessions,
   COALESCE(daily_usage.gateway_opens, 0) AS gateway_opens,
   COALESCE(daily_usage.morning_ms, 0) AS morning_ms,
   COALESCE(daily_usage.bg_service_ms, 0) AS bg_service_ms,
   daily_usage.last_used_at,
   app_preferences.included
 FROM daily_usage
 LEFT JOIN apps ON apps.package_name = daily_usage.package_name
 LEFT JOIN app_preferences ON app_preferences.package_name = daily_usage.package_name`;

function mapUsageRow(row: RawUsageDbRow): UsageRow {
  return {
    date: row.date,
    packageName: row.package_name,
    appName: row.app_name,
    isSystemApp: row.is_system === 1,
    isLaunchable: row.is_launchable === 1,
    category: (row.category || 'Other') as AppCategory,
    customCategory: (row.custom_category as AppCategory) ?? null,
    dailyLimitMinutes: row.daily_limit_minutes ?? null,
    iconUri: row.icon_uri ?? null,
    durationMs: row.duration_ms,
    openCount: row.open_count,
    longestSessionMs: row.longest_session_ms,
    quickSessions: row.quick_sessions,
    shortSessions: row.short_sessions,
    mediumSessions: row.medium_sessions,
    deepSessions: row.deep_sessions,
    gatewayOpens: row.gateway_opens,
    morningMs: row.morning_ms,
    bgServiceMs: row.bg_service_ms,
    lastUsedAt: row.last_used_at,
    preferenceIncluded: row.included == null ? null : row.included === 1,
  };
}

function includedPackageExprSql(normalizedExpr = 'normalized'): string {
  const { excludedNames, excludedPrefixes, excludedFragments } = PACKAGE_FILTER_SQL;
  const prefixes =
    normalizedExpr === 'normalized'
      ? excludedPrefixes
      : excludedPrefixes.replaceAll('normalized', normalizedExpr);
  const fragments =
    normalizedExpr === 'normalized'
      ? excludedFragments
      : excludedFragments.replaceAll('normalized', normalizedExpr);
  return `COALESCE(app_preferences.included, NOT (
    ${normalizedExpr} IN (${excludedNames}) OR ${prefixes} OR ${fragments}
    OR (COALESCE(apps.is_system, 0) = 1 AND COALESCE(apps.is_launchable, 1) != 1)
  )) = 1`;
}

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export async function getUsageRowsBetween(startDate: string, endDate: string): Promise<UsageRow[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<RawUsageDbRow>(
    `${USAGE_ROW_SELECT}
     WHERE daily_usage.date >= ? AND daily_usage.date <= ?
     ORDER BY daily_usage.date DESC, daily_usage.duration_ms DESC`,
    startDate,
    endDate
  );

  return rows.map(mapUsageRow);
}

export async function streamAllUsageRows(
  onPage: (rows: UsageRow[]) => Promise<void>,
  pageSize = 256,
  options?: {
    range?: BackupDateRange;
    includedOnly?: boolean;
  }
): Promise<number> {
  const validatedRange = options?.range
    ? backupDateRange(options.range.startDate, options.range.endDate)
    : null;
  const startDate = validatedRange?.startDate ?? '0000-00-00';
  const endDate = validatedRange?.endDate ?? '9999-99-99';
  const includedOnly = options?.includedOnly === true;

  await initDatabase();
  const db = await getDatabase();
  let totalRows = 0;

  const includedFilterSql = includedOnly
    ? `AND ${includedPackageExprSql('LOWER(daily_usage.package_name)')}`
    : '';
  const includedBindings = includedOnly ? PACKAGE_FILTER_SQL.bindings : [];

  await db.withExclusiveTransactionAsync(async (snapshot) => {
    let cursorDate: string | null = null;
    let cursorPackage = '';
    while (true) {
      const rows: RawUsageDbRow[] = cursorDate == null
        ? await snapshot.getAllAsync<RawUsageDbRow>(
            `${USAGE_ROW_SELECT}
             WHERE daily_usage.date >= ? AND daily_usage.date <= ?
               ${includedFilterSql}
             ORDER BY daily_usage.date DESC, daily_usage.package_name ASC
             LIMIT ?`,
            [startDate, endDate, ...includedBindings, pageSize]
          )
        : await snapshot.getAllAsync<RawUsageDbRow>(
            `${USAGE_ROW_SELECT}
             WHERE daily_usage.date >= ? AND daily_usage.date <= ?
               ${includedFilterSql}
               AND (daily_usage.date < ?
                    OR (daily_usage.date = ? AND daily_usage.package_name > ?))
             ORDER BY daily_usage.date DESC, daily_usage.package_name ASC
             LIMIT ?`,
            [startDate, endDate, ...includedBindings, cursorDate, cursorDate, cursorPackage, pageSize]
          );

      if (rows.length === 0) break;
      const last = rows[rows.length - 1];
      cursorDate = last.date;
      cursorPackage = last.package_name;
      totalRows += rows.length;
      await onPage(rows.map(mapUsageRow));
      if (rows.length < pageSize) break;
    }
  });

  return totalRows;
}

export async function getTransitionsBetween(
  startDate: string,
  endDate: string
): Promise<TransitionRow[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    date: string;
    from_package: string;
    to_package: string;
    count: number;
  }>(
    `SELECT date, from_package, to_package, count
     FROM daily_transitions
     WHERE date >= ? AND date <= ?`,
    startDate,
    endDate
  );
  return rows.map((r) => ({
    date: r.date,
    fromPackage: r.from_package,
    toPackage: r.to_package,
    count: r.count,
  }));
}

export async function getHourlyRowsBetween(startDate: string, endDate: string): Promise<HourlyUsageRow[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    date: string;
    hour: number;
    package_name: string;
    is_system: number;
    is_launchable: number;
    duration_ms: number;
    open_count: number;
    included: number | null;
  }>(
    `SELECT
       hourly_usage.date,
       hourly_usage.hour,
       hourly_usage.package_name,
       COALESCE(apps.is_system, 0) AS is_system,
       COALESCE(apps.is_launchable, 1) AS is_launchable,
       hourly_usage.duration_ms,
       hourly_usage.open_count,
       app_preferences.included
     FROM hourly_usage
     LEFT JOIN apps ON apps.package_name = hourly_usage.package_name
     LEFT JOIN app_preferences ON app_preferences.package_name = hourly_usage.package_name
     WHERE hourly_usage.date >= ? AND hourly_usage.date <= ?`,
    startDate,
    endDate
  );

  return rows.map((row) => ({
    date: row.date,
    hour: row.hour,
    packageName: row.package_name,
    isSystemApp: row.is_system === 1,
    isLaunchable: row.is_launchable === 1,
    durationMs: row.duration_ms,
    openCount: row.open_count,
    preferenceIncluded: row.included == null ? null : row.included === 1,
  }));
}

export async function getAggregatedHourlyBetween(
  startDate: string,
  endDate: string
): Promise<HourlyTotal[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    hour: number;
    duration_ms: number;
    open_count: number;
  }>(
    `WITH range_packages AS (
       SELECT DISTINCT package_name, LOWER(package_name) AS normalized
       FROM hourly_usage
       WHERE date >= ? AND date <= ?
     ), included_packages AS (
       SELECT range_packages.package_name
       FROM range_packages
       LEFT JOIN apps USING (package_name)
       LEFT JOIN app_preferences USING (package_name)
       WHERE ${includedPackageExprSql()}
     )
     SELECT
       hourly_usage.hour AS hour,
       TOTAL(hourly_usage.duration_ms) AS duration_ms,
       TOTAL(hourly_usage.open_count) AS open_count
     FROM included_packages
     JOIN hourly_usage USING (package_name)
     WHERE hourly_usage.date >= ? AND hourly_usage.date <= ?
       AND hourly_usage.hour >= 0 AND hourly_usage.hour <= 23
     GROUP BY hourly_usage.hour
     ORDER BY hourly_usage.hour ASC`,
    [startDate, endDate, ...PACKAGE_FILTER_SQL.bindings, startDate, endDate]
  );

  const buckets: HourlyTotal[] = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    durationMs: 0,
    openCount: 0,
  }));
  for (const row of rows) {
    if (row.hour >= 0 && row.hour <= 23) {
      buckets[row.hour].durationMs = row.duration_ms;
      buckets[row.hour].openCount = row.open_count;
    }
  }
  return buckets;
}

export async function getTimeBlockHeatmapBetween(
  startDate: string,
  endDate: string,
  excludeDate?: string
): Promise<HeatmapRow[]> {
  const db = await getDatabase();
  const excludeClause = excludeDate ? 'AND hourly_usage.date != ?' : '';
  const excludeBinding = excludeDate ? [excludeDate] : [];
  const rows = await db.getAllAsync<{
    weekday: number;
    day_count: number;
    block0: number;
    block1: number;
    block2: number;
    block3: number;
  }>(
    `WITH range_packages AS (
       SELECT DISTINCT package_name, LOWER(package_name) AS normalized
       FROM hourly_usage
       WHERE date >= ? AND date <= ?
         AND hour BETWEEN 0 AND 23
         ${excludeClause}
     ), included_packages AS (
       SELECT range_packages.package_name
       FROM range_packages
       LEFT JOIN apps USING (package_name)
       LEFT JOIN app_preferences USING (package_name)
       WHERE ${includedPackageExprSql()}
     )
     SELECT
       (CAST(strftime('%w', hourly_usage.date) AS INTEGER) + 6) % 7 AS weekday,
       COUNT(DISTINCT hourly_usage.date) AS day_count,
       TOTAL(CASE WHEN hourly_usage.hour >= 6 AND hourly_usage.hour < 12 THEN hourly_usage.duration_ms ELSE 0 END) AS block0,
       TOTAL(CASE WHEN hourly_usage.hour >= 12 AND hourly_usage.hour < 18 THEN hourly_usage.duration_ms ELSE 0 END) AS block1,
       TOTAL(CASE WHEN hourly_usage.hour >= 18 AND hourly_usage.hour < 23 THEN hourly_usage.duration_ms ELSE 0 END) AS block2,
       TOTAL(CASE WHEN hourly_usage.hour >= 23 OR hourly_usage.hour < 6 THEN hourly_usage.duration_ms ELSE 0 END) AS block3
     FROM included_packages
     JOIN hourly_usage USING (package_name)
     WHERE hourly_usage.date >= ? AND hourly_usage.date <= ?
       AND hourly_usage.date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
       AND hourly_usage.hour BETWEEN 0 AND 23
       ${excludeClause}
     GROUP BY weekday`,
    [startDate, endDate, ...excludeBinding, ...PACKAGE_FILTER_SQL.bindings, startDate, endDate, ...excludeBinding]
  );

  const byWeekday = new Map(rows.map((r) => [r.weekday, r]));
  return WEEKDAY_LABELS.map((label, weekday) => {
    const row = byWeekday.get(weekday);
    if (!row) {
      return { weekday, label, blocks: [0, 0, 0, 0] };
    }
    const denom = Math.max(1, row.day_count);
    return {
      weekday,
      label,
      blocks: [
        row.block0 / denom,
        row.block1 / denom,
        row.block2 / denom,
        row.block3 / denom,
      ],
    };
  });
}

export async function getDailyHealthSummaryBetween(
  startDate: string,
  endDate: string
): Promise<{ date: string; rowCount: number; includedDurationMs: number }[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    date: string;
    row_count: number;
    included_duration_ms: number;
  }>(
    `WITH range_packages AS (
       SELECT DISTINCT package_name, LOWER(package_name) AS normalized
       FROM daily_usage
       WHERE date >= ? AND date <= ?
     ), package_inclusion AS (
       SELECT range_packages.package_name,
         (${includedPackageExprSql()}) AS is_included
       FROM range_packages
       LEFT JOIN apps USING (package_name)
       LEFT JOIN app_preferences USING (package_name)
     )
     SELECT
       daily_usage.date AS date,
       COUNT(*) AS row_count,
       TOTAL(CASE WHEN package_inclusion.is_included THEN daily_usage.duration_ms ELSE 0 END) AS included_duration_ms
     FROM daily_usage
     JOIN package_inclusion USING (package_name)
     WHERE daily_usage.date >= ? AND daily_usage.date <= ?
     GROUP BY daily_usage.date`,
    [startDate, endDate, ...PACKAGE_FILTER_SQL.bindings, startDate, endDate]
  );

  return rows.map((row) => ({
    date: row.date,
    rowCount: row.row_count,
    includedDurationMs: row.included_duration_ms,
  }));
}

export async function getAppUsageRowsBetween(
  packageName: string,
  startDate: string,
  endDate: string
): Promise<
  {
    date: string;
    durationMs: number;
    openCount: number;
    longestSessionMs: number;
    quickSessions: number;
    shortSessions: number;
    mediumSessions: number;
    deepSessions: number;
    gatewayOpens: number;
    bgServiceMs: number;
    lastUsedAt: number | null;
  }[]
> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    date: string;
    duration_ms: number;
    open_count: number;
    longest_session_ms: number;
    quick_sessions: number;
    short_sessions: number;
    medium_sessions: number;
    deep_sessions: number;
    gateway_opens: number;
    bg_service_ms: number;
    last_used_at: number | null;
  }>(
    `SELECT
       date, duration_ms, open_count,
       COALESCE(longest_session_ms, 0) AS longest_session_ms,
       COALESCE(quick_sessions, 0) AS quick_sessions,
       COALESCE(short_sessions, 0) AS short_sessions,
       COALESCE(medium_sessions, 0) AS medium_sessions,
       COALESCE(deep_sessions, 0) AS deep_sessions,
       COALESCE(gateway_opens, 0) AS gateway_opens,
       COALESCE(bg_service_ms, 0) AS bg_service_ms,
       last_used_at
     FROM daily_usage
     WHERE package_name = ? AND date >= ? AND date <= ?
     ORDER BY date ASC`,
    packageName,
    startDate,
    endDate
  );

  return rows.map((r) => ({
    date: r.date,
    durationMs: r.duration_ms,
    openCount: r.open_count,
    longestSessionMs: r.longest_session_ms,
    quickSessions: r.quick_sessions,
    shortSessions: r.short_sessions,
    mediumSessions: r.medium_sessions,
    deepSessions: r.deep_sessions,
    gatewayOpens: r.gateway_opens,
    bgServiceMs: r.bg_service_ms,
    lastUsedAt: r.last_used_at,
  }));
}

export async function getAppHourlyRowsBetween(
  packageName: string,
  startDate: string,
  endDate: string
): Promise<{ hour: number; durationMs: number; openCount: number }[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    hour: number;
    duration_ms: number;
    open_count: number;
  }>(
    `SELECT hour, SUM(duration_ms) AS duration_ms, SUM(open_count) AS open_count
     FROM hourly_usage
     WHERE package_name = ? AND date >= ? AND date <= ?
     GROUP BY hour
     ORDER BY hour ASC`,
    packageName,
    startDate,
    endDate
  );

  return rows.map((r) => ({
    hour: r.hour,
    durationMs: r.duration_ms,
    openCount: r.open_count,
  }));
}

export async function getAppMeta(packageName: string): Promise<AppMetaRow | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{
    package_name: string;
    app_name: string;
    is_system: number;
    is_launchable: number;
    category: string;
    custom_category: string | null;
    daily_limit_minutes: number | null;
    icon_uri: string | null;
    included: number | null;
  }>(
    `SELECT
       apps.package_name,
       apps.app_name,
       apps.is_system,
       apps.is_launchable,
       COALESCE(app_preferences.custom_category, apps.category, 'Other') AS category,
       app_preferences.custom_category,
       app_preferences.daily_limit_minutes,
       apps.icon_uri,
       app_preferences.included
     FROM apps
     LEFT JOIN app_preferences ON app_preferences.package_name = apps.package_name
     WHERE apps.package_name = ?`,
    packageName
  );
  if (!row) {
    return null;
  }
  return {
    packageName: row.package_name,
    appName: row.app_name,
    isSystemApp: row.is_system === 1,
    isLaunchable: row.is_launchable === 1,
    category: (row.category || 'Other') as AppCategory,
    customCategory: (row.custom_category as AppCategory) ?? null,
    dailyLimitMinutes: row.daily_limit_minutes ?? null,
    iconUri: row.icon_uri ?? null,
    preferenceIncluded: row.included == null ? null : row.included === 1,
  };
}

export async function getDeviceUsageBetween(
  startDate: string,
  endDate: string
): Promise<DeviceDailyTotal[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    date: string;
    screen_open_count: number;
    unlock_count: number;
    app_switch_count: number;
    first_active_at: number | null;
    last_active_at: number | null;
    longest_session_ms: number;
    longest_break_ms: number;
    late_night_ms: number;
  }>(
    `SELECT
       date, screen_open_count, unlock_count,
       COALESCE(app_switch_count, 0) AS app_switch_count,
       first_active_at, last_active_at,
       COALESCE(longest_session_ms, 0) AS longest_session_ms,
       COALESCE(longest_break_ms, 0) AS longest_break_ms,
       COALESCE(late_night_ms, 0) AS late_night_ms
     FROM daily_device_usage
     WHERE date >= ? AND date <= ?
     ORDER BY date ASC`,
    startDate,
    endDate
  );
  return rows.map((row) => ({
    date: row.date,
    screenOpenCount: row.screen_open_count,
    unlockCount: row.unlock_count,
    appSwitchCount: row.app_switch_count,
    firstActiveAt: row.first_active_at ?? null,
    lastActiveAt: row.last_active_at ?? null,
    longestSessionMs: row.longest_session_ms,
    longestBreakMs: row.longest_break_ms,
    lateNightMs: row.late_night_ms,
  }));
}

export async function getCoverageBetween(startDate: string, endDate: string): Promise<DailyCoverage[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    date: string;
    status: CoverageStatus;
    source: DailyCoverage['source'];
    row_count: number;
    total_duration_ms: number;
    refreshed_at: number | null;
    error_message: string | null;
  }>(
    `SELECT date, status, source, row_count, total_duration_ms, refreshed_at, error_message
     FROM daily_coverage
     WHERE date >= ? AND date <= ?
     ORDER BY date DESC`,
    startDate,
    endDate
  );

  return rows.map((row) => ({
    date: row.date,
    status: row.status,
    source: row.source,
    rowCount: row.row_count,
    totalDurationMs: row.total_duration_ms,
    refreshedAt: row.refreshed_at,
    errorMessage: row.error_message,
  }));
}

export async function getCapturedDateSet(sinceDate: string): Promise<Set<string>> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ date: string }>(
    `SELECT date FROM daily_coverage WHERE date >= ? AND status IN ('captured', 'stored')`,
    sinceDate
  );
  return new Set(rows.map((r) => r.date));
}

export async function getDatabaseDataVersion(): Promise<number | null> {
  const db = await getDatabase();
  // The reader's data version changes after another connection commits, including headless writes.
  const row = await db.getFirstAsync<{ data_version: number }>('PRAGMA data_version');
  return row?.data_version ?? null;
}

let monthlyCache: { version: number; totals: Promise<MonthlyTotal[]> } | undefined;

export async function getLatestMonthlyUsage(): Promise<MonthlyTotal[]> {
  const db = await getDatabase();
  const version = await getDatabaseDataVersion();
  if (version == null) return queryLatestMonthlyUsage(db);
  if (monthlyCache?.version === version) return monthlyCache.totals;

  const totals = queryLatestMonthlyUsage(db).catch((error) => {
    if (monthlyCache?.totals === totals) monthlyCache = undefined;
    throw error;
  });
  monthlyCache = { version, totals };
  return totals;
}

async function queryLatestMonthlyUsage(db: Database): Promise<MonthlyTotal[]> {
  const months = await db.getAllAsync<{ month: string; duration_ms: number; days: number }>(
    `WITH used_packages AS (
       SELECT DISTINCT package_name, LOWER(package_name) AS normalized FROM daily_usage
     ), included_packages AS (
       SELECT used_packages.package_name
       FROM used_packages
       LEFT JOIN apps USING (package_name)
       LEFT JOIN app_preferences USING (package_name)
       WHERE ${includedPackageExprSql()}
     )
     SELECT SUBSTR(daily_usage.date, 1, 7) AS month,
            TOTAL(daily_usage.duration_ms) AS duration_ms,
            COUNT(DISTINCT daily_usage.date) AS days
     FROM included_packages
     JOIN daily_usage USING (package_name)
     WHERE daily_usage.duration_ms > 0
       AND daily_usage.date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
       AND SUBSTR(daily_usage.date, 6, 2) BETWEEN '01' AND '12'
     GROUP BY month
     ORDER BY month DESC
     LIMIT 12`,
    PACKAGE_FILTER_SQL.bindings
  );
  const monthLabel = new Intl.DateTimeFormat(undefined, { month: 'short' });
  return months.reverse().map((row) => {
    const [year, month] = row.month.split('-').map(Number);
    return {
      month: row.month,
      label: monthLabel.format(new Date(year, month - 1, 1)),
      durationMs: row.duration_ms,
      dailyAverageMs: row.duration_ms / row.days,
      days: row.days,
    };
  });
}

export async function getOldestUsageDate(): Promise<string | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ date: string | null }>(
    'SELECT MIN(date) AS date FROM daily_usage'
  );
  return row?.date ?? null;
}

export async function getStoredDayCount(): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(DISTINCT date) AS count FROM daily_usage'
  );
  return row?.count ?? 0;
}

export async function getLatestRefreshRuns(limit = 10): Promise<RefreshRun[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    id: number;
    started_at: number;
    finished_at: number | null;
    status: RefreshRun['status'];
    days_checked: number;
    rows_captured: number;
    error_message: string | null;
  }>(
    `SELECT id, started_at, finished_at, status, days_checked, rows_captured, error_message
     FROM refresh_runs
     ORDER BY started_at DESC, id DESC
     LIMIT ?`,
    limit
  );

  return rows.map((row) => ({
    id: row.id,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    status: row.status,
    daysChecked: row.days_checked,
    rowsCaptured: row.rows_captured,
    errorMessage: row.error_message,
  }));
}

export async function getWatchlistRows(todayDate: string): Promise<
  {
    packageName: string;
    appName: string;
    iconUri: string | null;
    category: AppCategory;
    dailyLimitMinutes: number;
    todayDurationMs: number;
  }[]
> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    package_name: string;
    app_name: string;
    icon_uri: string | null;
    category: string;
    daily_limit_minutes: number;
    today_duration_ms: number;
  }>(
    `WITH budgeted_packages AS (
       SELECT package_name, LOWER(package_name) AS normalized
       FROM app_preferences
       WHERE daily_limit_minutes IS NOT NULL
         AND daily_limit_minutes > 0
     )
     SELECT
       app_preferences.package_name,
       COALESCE(apps.app_name, app_preferences.package_name) AS app_name,
       apps.icon_uri,
       COALESCE(app_preferences.custom_category, apps.category, 'Other') AS category,
       app_preferences.daily_limit_minutes,
       COALESCE(daily_usage.duration_ms, 0) AS today_duration_ms
     FROM budgeted_packages
     JOIN app_preferences USING (package_name)
     LEFT JOIN apps USING (package_name)
     LEFT JOIN daily_usage
       ON daily_usage.package_name = app_preferences.package_name
      AND daily_usage.date = ?
     WHERE ${includedPackageExprSql()}
     ORDER BY today_duration_ms DESC`,
    [todayDate, ...PACKAGE_FILTER_SQL.bindings]
  );

  return rows.map((r) => ({
    packageName: r.package_name,
    appName: r.app_name,
    iconUri: r.icon_uri ?? null,
    category: (r.category || 'Other') as AppCategory,
    dailyLimitMinutes: r.daily_limit_minutes,
    todayDurationMs: r.today_duration_ms,
  }));
}
