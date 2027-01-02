import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import Module from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { test } from 'node:test';
import { aggregateHourlyTotals, aggregateMonthlyTotals, computeTimeBlockHeatmap } from '../domain/analytics';
import { backupDateRange, type BackupPayload } from '../domain/backupFormat';
import { CSV_HEADER_LINE, formatCsvRow, toCsv } from '../domain/csvFormat';
import { resolveIncluded } from '../domain/filters';
import { addDays, dateKey, startOfLocalDay } from '../domain/time';

test('SQLite migrations, snapshot batches, history, and portable backups', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'metron-storage-'));
  const path = join(directory, 'usage.sqlite');
  const fixture = new DatabaseSync(path);
  const connections: DatabaseSync[] = [fixture];
  const sqlitePath = require.resolve('expo-sqlite');
  const originalModule = require.cache[sqlitePath];
  const adapter = new Module(sqlitePath);
  let statements = 0;
  let busyTimeouts = 0;
  let tunedPragmas = 0;
  let monthlyPlan: string[] = [];
  let monthlyQueries = 0;
  let largestBackupPage = 0;
  let observeBeforeCommit: (() => void) | undefined;
  adapter.exports = {
    async openDatabaseAsync() {
      const db = new DatabaseSync(path);
      connections.push(db);
      const parameters = (args: SQLInputValue[] | [SQLInputValue[]]): SQLInputValue[] =>
        Array.isArray(args[0]) ? args[0] : args as SQLInputValue[];
      return {
        async execAsync(sql: string) {
          if (sql.includes('busy_timeout = 5000')) busyTimeouts++;
          if (sql.includes('synchronous = NORMAL') && sql.includes('temp_store = MEMORY')) tunedPragmas++;
          db.exec(sql);
        },
        async runAsync(sql: string, ...args: SQLInputValue[] | [SQLInputValue[]]) {
          statements++;
          const result = db.prepare(sql).run(...parameters(args));
          if (sql.startsWith('DELETE FROM daily_usage WHERE')) observeBeforeCommit?.();
          return { lastInsertRowId: Number(result.lastInsertRowid), changes: result.changes };
        },
        async getAllAsync(sql: string, ...args: SQLInputValue[] | [SQLInputValue[]]) {
          if (sql.includes('WITH used_packages')) {
            monthlyQueries++;
            monthlyPlan = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...parameters(args))
              .map((row) => String(row.detail));
          }
          return db.prepare(sql).all(...parameters(args));
        },
        async getFirstAsync(sql: string, ...args: SQLInputValue[]) { return db.prepare(sql).get(...args); },
        async withExclusiveTransactionAsync(task: (snapshot: {
          getAllAsync(sql: string, bindings: SQLInputValue[]): Promise<unknown[]>;
        }) => Promise<void>) {
          const reader = new DatabaseSync(path);
          try {
            reader.exec('BEGIN');
            await task({
              async getAllAsync(sql, bindings) {
                const rows = reader.prepare(sql).all(...bindings);
                largestBackupPage = Math.max(largestBackupPage, rows.length);
                return rows;
              },
            });
            reader.exec('COMMIT');
          } finally {
            reader.close();
          }
        },
      };
    },
  };
  adapter.loaded = true;
  require.cache[sqlitePath] = adapter;
  t.after(() => {
    if (originalModule) require.cache[sqlitePath] = originalModule;
    else delete require.cache[sqlitePath];
    for (const db of connections.reverse()) db.close();
    rmSync(directory, { recursive: true });
  });

  fixture.exec(`
    CREATE TABLE daily_usage (
      date TEXT NOT NULL, package_name TEXT NOT NULL, duration_ms INTEGER NOT NULL DEFAULT 0,
      open_count INTEGER NOT NULL DEFAULT 0, longest_session_ms INTEGER NOT NULL DEFAULT 0,
      last_used_at INTEGER, PRIMARY KEY (date, package_name)
    );
    CREATE INDEX idx_daily_usage_date ON daily_usage(date);
    INSERT INTO daily_usage (date, package_name, duration_ms) VALUES ('2024-01-01', 'demo.reading', 1000);
    PRAGMA user_version = 4;
  `);
  const storage: typeof import('../db') = require('../db');
  await storage.initDatabase();
  const indexes = fixture
    .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
    .all()
    .map((r) => String(r.name));
  assert.ok(indexes.includes('idx_daily_usage_pkg'));
  assert.ok(!indexes.includes('idx_daily_usage_date'));
  assert.ok(!indexes.includes('idx_hourly_usage_date'));
  assert.ok(!indexes.includes('idx_daily_transitions_date'));
  const original = await storage.getUsageRowsBetween('2024-01-01', '2024-01-01');
  assert.equal(original[0].quickSessions, 0);
  assert.equal(original[0].durationMs, 1000);

  const date = '2026-12-07';
  const apps = Array.from({ length: 80 }, (_, i) => ({
    packageName: `demo.app${i}`, appName: `App ${i}`, isSystemApp: false, isLaunchable: true,
    category: 'Other' as const, iconUri: null, durationMs: 600_000, openCount: 9, quickSessions: 5,
    lastUsedAt: null,
  }));
  const snapshot = {
    date, apps,
    hourly: Array.from({ length: 720 }, (_, i) => ({
      packageName: apps[i % apps.length].packageName, hour: Math.floor(i / apps.length),
      durationMs: 60_000, openCount: 1,
    })),
    transitions: Array.from({ length: 160 }, (_, i) => ({
      fromPackage: apps[i % apps.length].packageName,
      toPackage: apps[(i + 1 + Math.floor(i / apps.length)) % apps.length].packageName, count: 2,
    })),
    device: { screenOpenCount: 8, unlockCount: 6, appSwitchCount: 5 },
    coverage: {
      date, status: 'captured' as const, source: 'android_usage_events' as const,
      rowCount: apps.length, totalDurationMs: 48_000_000, refreshedAt: Date.now(),
    },
  };
  statements = 0;
  await storage.saveDaySnapshots([snapshot]);
  assert.ok(busyTimeouts >= 2, 'Expected PRAGMA busy_timeout = 5000 on both reader and writer');
  assert.ok(tunedPragmas >= 2, 'Expected PRAGMA synchronous/temp_store on both reader and writer');
  t.diagnostic(`Snapshot SQL writes: ${statements} batched vs 1045 previous row-by-row writes`);
  assert.ok(statements <= 20);

  const rawHourly = await storage.getHourlyRowsBetween(date, date);
  const sqlHourly = await storage.getAggregatedHourlyBetween(date, date);
  assert.deepEqual(sqlHourly, aggregateHourlyTotals(rawHourly));
  const sqlHeatmap = await storage.getTimeBlockHeatmapBetween(date, date);
  assert.deepEqual(sqlHeatmap, computeTimeBlockHeatmap(rawHourly));
  assert.equal((await storage.getHourlyRowsBetween(date, date)).length, 720);
  assert.equal((await storage.getTransitionsBetween(date, date)).length, 160);
  observeBeforeCommit = () => {
    const row = fixture.prepare('SELECT COUNT(*) AS count FROM daily_usage WHERE date = ?').get(date);
    assert.equal(row?.count, apps.length);
  };
  await assert.rejects(storage.saveDaySnapshots([{ ...snapshot, apps: [apps[0], apps[0]] }]), /UNIQUE/);
  observeBeforeCommit = undefined;
  assert.equal((await storage.getUsageRowsBetween(date, date)).length, apps.length);
  assert.equal(await storage.saveDaySnapshots([{
    ...snapshot, apps: [], hourly: undefined, transitions: undefined,
    coverage: { ...snapshot.coverage, source: 'none', status: 'missing', totalDurationMs: 0 },
  }]), 0);
  assert.equal(await storage.saveDaySnapshots([{
    ...snapshot, apps: [{ ...apps[0], durationMs: 9, quickSessions: 0, openCount: 0 }],
    hourly: undefined, transitions: undefined,
    coverage: { ...snapshot.coverage, source: 'android_usage_stats' },
  }]), 0);
  assert.equal((await storage.getHourlyRowsBetween(date, date)).length, 720);
  assert.equal((await storage.getUsageRowsBetween(date, date)).length, apps.length);
  const newDate = '2026-12-06';
  const stagedRun = await storage.createRefreshRun();
  await assert.rejects(storage.commitSuccessfulRefresh(stagedRun, 2, 0, [
    { ...snapshot, date: newDate, coverage: { ...snapshot.coverage, date: newDate } },
    { ...snapshot, apps: [apps[0], apps[0]] },
  ]), /UNIQUE/);
  assert.equal(await storage.getMetadata('last_refresh_at'), null);
  assert.equal((await storage.getUsageRowsBetween(newDate, newDate)).length, 0);
  assert.equal((await storage.getUsageRowsBetween(date, date)).length, apps.length);
  await storage.saveDaySnapshots([{
    ...snapshot,
    apps: apps.map((app, index) => index === 0
      ? { ...app, appName: app.packageName, metadataAvailable: false }
      : app),
  }]);
  assert.equal((await storage.getAppMeta(apps[0].packageName))?.appName, apps[0].appName);

  const chunks: string[] = [];
  const exported = await storage.streamDatabaseBackup(async (chunk) => {
    chunks.push(chunk);
    if (chunk === ',"daily_usage":[') {
      // A separate writer can commit while the backup keeps its earlier read snapshot.
      await storage.setThemeMode('dark');
    }
  });
  const source: BackupPayload = JSON.parse(chunks.join(''));
  assert.deepEqual(exported, { days: 2, apps: 80 });
  assert.equal(source.hourly_usage.length, 720);
  assert.equal(source.metadata.length, 0);
  assert.equal(await storage.getThemeMode(), 'dark');
  assert.equal(largestBackupPage, 256);
  assert.throws(() => backupDateRange('2026-02-29', date), /start and end date/);
  const ranged: string[] = [];
  const range = backupDateRange(date, date);
  await storage.streamDatabaseBackup(async (chunk) => { ranged.push(chunk); }, range);
  const rangedPayload: BackupPayload = JSON.parse(ranged.join(''));
  assert.equal(rangedPayload.daily_usage.length, apps.length);
  assert.ok(rangedPayload.daily_usage.every((row) => row.date === date));
  assert.equal(rangedPayload.hourly_usage.length, 720);
  assert.equal(rangedPayload.apps.length, apps.length);
  await storage.setDailyUsageRefreshEnabled(false);
  await storage.resetLocalData();
  await storage.restoreDatabaseFromBackup(source);
  assert.equal(await storage.getDailyUsageRefreshEnabled(), false);
  assert.equal((await storage.getAppUsageRowsBetween(apps[0].packageName, date, date))[0].quickSessions, 5);
  assert.equal((await storage.getDeviceUsageBetween(date, date))[0].appSwitchCount, 5);

  await storage.restoreDatabaseFromBackup({
    version: 4,
    apps: [{ package_name: apps[0].packageName, icon_uri: 'file:///sample-device/icon.png' }],
    daily_usage: [{ date, package_name: apps[0].packageName, duration_ms: 540_000 }],
    metadata: [
      { key: 'backfilled_schema_version', value: '7' },
      { key: 'events_capture_version', value: '99' },
      { key: 'theme_mode', value: 'dark' },
    ],
  });
  assert.equal((await storage.getAppUsageRowsBetween(apps[0].packageName, date, date))[0].quickSessions, 5);
  assert.equal((await storage.getAppMeta(apps[0].packageName))?.iconUri, null);
  assert.equal(await storage.getMetadata('backfilled_schema_version'), null);
  assert.equal(await storage.getMetadata('events_capture_version'), null);
  assert.equal(await storage.getThemeMode(), 'dark');
  await assert.rejects(storage.restoreDatabaseFromBackup({
    version: 7, apps: [{ package_name: 'demo.invalid' }],
    daily_usage: [{ date: '2026-02-31', package_name: 'demo.invalid' }],
  }), /Invalid daily_usage.date/);
  assert.equal(await storage.getAppMeta('demo.invalid'), null);

  const batchA = { ...snapshot, date: '2026-12-04', coverage: { ...snapshot.coverage, date: '2026-12-04' } };
  const batchB = { ...snapshot, date: '2026-12-05', coverage: { ...snapshot.coverage, date: '2026-12-05' } };
  assert.equal(await storage.saveDaySnapshots([batchA, batchB]), apps.length * 2);
  assert.equal((await storage.getUsageRowsBetween('2026-12-04', '2026-12-05')).length, apps.length * 2);

  fixture.exec('BEGIN');
  const insert = fixture.prepare('INSERT INTO daily_usage (date, package_name, duration_ms) VALUES (?, ?, ?)');
  for (let day = 0; day < 730; day++) {
    const key = new Date(Date.UTC(2024, 0, day + 2)).toISOString().slice(0, 10);
    for (const app of apps.slice(0, 30)) insert.run(key, app.packageName, 90_000);
    insert.run(key, 'com.android.systemui', 9_000_000);
  }
  insert.run('unknown-date', 'demo.reading', 60_000);
  fixture.exec('COMMIT');
  await storage.setAppIncluded(apps[0].packageName, false);
  await storage.setAppIncluded('com.android.systemui', true);
  const allHistory = await storage.getUsageRowsBetween('0000-00-00', '9999-99-99');
  const streamedRows: typeof allHistory = [];
  let maxCsvPage = 0;
  const streamedCount = await storage.streamAllUsageRows(async (page) => {
    maxCsvPage = Math.max(maxCsvPage, page.length);
    streamedRows.push(...page);
  });
  assert.equal(streamedCount, allHistory.length);
  assert.equal(streamedRows.length, allHistory.length);
  assert.ok(maxCsvPage <= 256);
  const sortForCsvCompare = (rows: typeof allHistory) =>
    rows.slice().sort((a, b) => a.date.localeCompare(b.date) || a.packageName.localeCompare(b.packageName));
  assert.equal(
    `${CSV_HEADER_LINE}\n${sortForCsvCompare(streamedRows).map(formatCsvRow).join('\n')}`,
    toCsv(sortForCsvCompare(allHistory))
  );

  const rangedCsvRows: typeof allHistory = [];
  const rangedCsvCount = await storage.streamAllUsageRows(
    async (page) => {
      rangedCsvRows.push(...page);
    },
    16,
    { range: backupDateRange('2026-12-05', '2026-12-06') }
  );
  const expectedRanged = allHistory.filter((r) => r.date >= '2026-12-05' && r.date <= '2026-12-06');
  assert.equal(rangedCsvCount, expectedRanged.length);
  assert.deepEqual(sortForCsvCompare(rangedCsvRows), sortForCsvCompare(expectedRanged));
  assert.ok(!rangedCsvRows.some((r) => r.date === 'unknown-date'));

  const includedOnlyRows: typeof allHistory = [];
  const includedOnlyCount = await storage.streamAllUsageRows(
    async (page) => {
      includedOnlyRows.push(...page);
    },
    16,
    { range: backupDateRange('2026-12-05', '2026-12-06'), includedOnly: true }
  );
  const expectedIncludedOnly = expectedRanged.filter((r) =>
    resolveIncluded(r.packageName, r.preferenceIncluded, {
      isSystemApp: r.isSystemApp,
      isLaunchable: r.isLaunchable,
    })
  );
  assert.equal(includedOnlyCount, expectedIncludedOnly.length);
  assert.deepEqual(sortForCsvCompare(includedOnlyRows), sortForCsvCompare(expectedIncludedOnly));
  assert.ok(!includedOnlyRows.some((r) => r.packageName === apps[0].packageName));

  let emptyPageCalled = false;
  assert.equal(
    await storage.streamAllUsageRows(
      async () => {
        emptyPageCalled = true;
      },
      16,
      { range: backupDateRange('2030-01-01', '2030-01-02') }
    ),
    0
  );
  assert.equal(emptyPageCalled, false);
  await assert.rejects(
    storage.streamAllUsageRows(async () => {}, 16, {
      range: { startDate: '2026-02-29', endDate: '2026-03-01' },
    }),
    /start and end date/
  );

  const monthly = await storage.getLatestMonthlyUsage();
  assert.deepEqual(monthly, aggregateMonthlyTotals(allHistory).slice(-12));
  assert.ok(monthlyPlan.some((step) => step.includes('idx_daily_usage_pkg')));
  t.diagnostic(`Monthly chart reads ${monthly.length} result rows instead of ${allHistory.length} usage rows`);
  const initialMonthlyQueries = monthlyQueries;
  assert.equal(await storage.getLatestMonthlyUsage(), monthly);
  assert.equal(monthlyQueries, initialMonthlyQueries);
  await storage.setAppIncluded('com.android.systemui', false);
  const updatedMonthly = await storage.getLatestMonthlyUsage();
  assert.notDeepEqual(updatedMonthly, monthly);
  assert.equal(monthlyQueries, initialMonthlyQueries + 1);

  const nativePath = require.resolve('../../modules/metron-usage-stats/src/MetronUsageStatsModule');
  const originalNative = require.cache[nativePath];
  const fakeNative = new Module(nativePath);
  let usageAccess = false;
  let rebuildReads = 0;
  let rebuilding = false;
  let eventApps: typeof apps = [];
  const eventQueryDates: string[] = [];
  fakeNative.exports = {
    hasUsageAccess: () => usageAccess,
    getUsageStatsAsync: async () => {
      if (!rebuilding) return [];
      if (++rebuildReads === 2) throw new Error('Android capture interrupted');
      return [apps[0]];
    },
    getUsageEventsSummaryAsync: async (startMs: number) => {
      eventQueryDates.push(dateKey(new Date(startMs)));
      return {
        apps: eventApps, hourly: [], transitions: [], device: { screenOpenCount: 0, unlockCount: 0 },
      };
    },
  };
  fakeNative.loaded = true;
  require.cache[nativePath] = fakeNative;
  t.after(() => {
    if (originalNative) require.cache[nativePath] = originalNative;
    else delete require.cache[nativePath];
  });

  const usage: typeof import('../services/capture') = require('../services/capture');
  await assert.rejects(usage.refreshUsageData(), /Usage access has not been granted/);
  usageAccess = true;
  const refresh = usage.refreshUsageData();
  assert.equal(usage.refreshUsageData(), refresh);
  assert.equal(usage.refreshUsageData(), refresh);
  await refresh;
  assert.equal((await storage.getLatestRefreshRuns()).length, 1);

  for (let i = 0; i < 110; i++) {
    const runId = await storage.createRefreshRun(1_000 + i);
    await storage.commitSuccessfulRefresh(runId, 0, 0, []);
  }
  assert.equal((await storage.getLatestRefreshRuns(200)).length, 100);

  const savedDays = await storage.getStoredDayCount();
  rebuilding = true;
  await assert.rejects(usage.rebuildUsageData(), /capture interrupted/);
  assert.equal(await storage.getStoredDayCount(), savedDays);
  assert.equal((await storage.getUsageRowsBetween(date, date)).length, apps.length);
  assert.equal((await storage.getLatestRefreshRuns())[0].status, 'failed');

  // Guard completed android_usage_events days against partial ring-buffer truncation.
  const completedDay = '2026-12-10';
  assert.equal(await storage.saveDaySnapshots([{
    ...snapshot,
    date: completedDay,
    coverage: { ...snapshot.coverage, date: completedDay },
  }]), apps.length);
  assert.equal(await storage.saveDaySnapshots([{
    date: completedDay,
    apps: [{ ...apps[0], durationMs: 600_000 }],
    hourly: [{ packageName: apps[0].packageName, hour: 23, durationMs: 600_000, openCount: 1 }],
    transitions: [],
    device: { screenOpenCount: 1, unlockCount: 1, appSwitchCount: 0 },
    coverage: {
      date: completedDay, status: 'captured', source: 'android_usage_events',
      rowCount: 1, totalDurationMs: 600_000, refreshedAt: Date.now(),
    },
  }]), 0);
  assert.equal((await storage.getUsageRowsBetween(completedDay, completedDay)).length, apps.length);
  assert.equal((await storage.getHourlyRowsBetween(completedDay, completedDay)).length, 720);
  assert.equal((await storage.getTransitionsBetween(completedDay, completedDay)).length, 160);
  assert.equal((await storage.getCoverageBetween(completedDay, completedDay))[0].totalDurationMs, 48_000_000);
  // Equal-or-greater duration updates and stats-to-events upgrades remain allowed.
  assert.equal(await storage.saveDaySnapshots([{
    ...snapshot,
    date: completedDay,
    coverage: { ...snapshot.coverage, date: completedDay },
  }]), apps.length);
  const statsUpgradeDay = '2026-12-11';
  assert.equal(await storage.saveDaySnapshots([{
    date: statsUpgradeDay,
    apps: [{ ...apps[0], durationMs: 1_200_000 }],
    coverage: {
      date: statsUpgradeDay, status: 'captured', source: 'android_usage_stats',
      rowCount: 1, totalDurationMs: 1_200_000, refreshedAt: Date.now(),
    },
  }]), 1);
  assert.equal(await storage.saveDaySnapshots([{
    date: statsUpgradeDay,
    apps: [{ ...apps[0], durationMs: 900_000 }],
    coverage: {
      date: statsUpgradeDay, status: 'captured', source: 'android_usage_events',
      rowCount: 1, totalDurationMs: 900_000, refreshedAt: Date.now(),
    },
  }]), 1);
  assert.equal((await storage.getCoverageBetween(statsUpgradeDay, statsUpgradeDay))[0].source, 'android_usage_events');

  // 'partial' Today snapshots continue updating freely regardless of duration changes.
  const partialToday = '2026-12-12';
  assert.equal(await storage.saveDaySnapshots([{
    date: partialToday,
    apps: [{ ...apps[0], durationMs: 1_200_000 }],
    coverage: {
      date: partialToday, status: 'partial', source: 'android_usage_events',
      rowCount: 1, totalDurationMs: 1_200_000, refreshedAt: Date.now(),
    },
  }]), 1);
  assert.equal(await storage.saveDaySnapshots([{
    date: partialToday,
    apps: [{ ...apps[0], durationMs: 900_000 }, { ...apps[1], durationMs: 0 }],
    coverage: {
      date: partialToday, status: 'partial', source: 'android_usage_events',
      rowCount: 2, totalDurationMs: 900_000, refreshedAt: Date.now(),
    },
  }]), 2);
  assert.equal(await storage.saveDaySnapshots([{
    date: partialToday,
    apps: [{ ...apps[0], durationMs: 2_400_000 }],
    coverage: {
      date: partialToday, status: 'captured', source: 'android_usage_events',
      rowCount: 1, totalDurationMs: 2_400_000, refreshedAt: Date.now(),
    },
  }]), 1);
  assert.equal((await storage.getCoverageBetween(partialToday, partialToday))[0].status, 'captured');
  assert.equal(await storage.saveDaySnapshots([{
    date: partialToday,
    apps: [{ ...apps[0], durationMs: 600_000 }],
    coverage: {
      date: partialToday, status: 'captured', source: 'android_usage_events',
      rowCount: 1, totalDurationMs: 600_000, refreshedAt: Date.now(),
    },
  }]), 0);
  assert.equal((await storage.getCoverageBetween(partialToday, partialToday))[0].totalDurationMs, 2_400_000);

  // Stale 'running' refresh_runs rows are marked 'failed' when the next refresh starts.
  const orphanStartedAt = Date.now() + 10_000;
  const nextStartedAt = orphanStartedAt + 5_000;
  const orphanRunId = await storage.createRefreshRun(orphanStartedAt);
  const nextRunId = await storage.createRefreshRun(nextStartedAt);
  const reconciledRuns = await storage.getLatestRefreshRuns(5);
  assert.equal(reconciledRuns[0].id, nextRunId);
  assert.equal(reconciledRuns[0].status, 'running');
  assert.equal(reconciledRuns[1].id, orphanRunId);
  assert.equal(reconciledRuns[1].status, 'failed');
  assert.equal(reconciledRuns[1].finishedAt, nextStartedAt);
  assert.equal(reconciledRuns[1].errorMessage, 'Interrupted before completion.');
  await storage.commitSuccessfulRefresh(nextRunId, 0, 0, []);

  // EVENTS_CAPTURE_VERSION decouples 7-day events backfill from SCHEMA_VERSION.
  t.after(() => t.mock.timers.reset());
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 25, 12, 0, 0).getTime() });
  rebuilding = false;
  eventApps = [{ ...apps[0], durationMs: 600_000 }];
  const mockToday = startOfLocalDay(new Date());
  const windowSnapshots = Array.from({ length: usage.ANDROID_DAILY_REBUILD_DAYS + 1 }, (_, i) => {
    const offset = i - usage.ANDROID_DAILY_REBUILD_DAYS;
    const dayKey = dateKey(addDays(mockToday, offset));
    const isTruncatedTarget = offset === -5;
    return {
      date: dayKey,
      apps: isTruncatedTarget ? apps : [{ ...apps[0], durationMs: 1_200_000 }],
      coverage: {
        date: dayKey,
        status: offset === 0 ? 'partial' as const : 'captured' as const,
        source: 'android_usage_events' as const,
        rowCount: isTruncatedTarget ? apps.length : 1,
        totalDurationMs: isTruncatedTarget ? 48_000_000 : 1_200_000,
        refreshedAt: Date.now(),
      },
    };
  });
  await storage.saveDaySnapshots(windowSnapshots);

  // Even when legacy backfilled_schema_version is stale, a matching events_capture_version skips -6..-3.
  const recordedVersion = await storage.getMetadata('events_capture_version');
  assert.ok(recordedVersion != null && Number(recordedVersion) >= 1);
  fixture.prepare(
    `INSERT INTO metadata (key, value) VALUES ('backfilled_schema_version', '1')
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run();
  eventQueryDates.length = 0;
  await usage.refreshUsageData();
  assert.deepEqual(
    eventQueryDates,
    [-2, -1, 0].map((offset) => dateKey(addDays(mockToday, offset)))
  );

  // Lowering events_capture_version (equivalent to bumping EVENTS_CAPTURE_VERSION) triggers 7-day backfill,
  // while the truncation guard still preserves completed day -5.
  fixture.prepare("UPDATE metadata SET value = '0' WHERE key = 'events_capture_version'").run();
  eventQueryDates.length = 0;
  await usage.refreshUsageData();
  assert.deepEqual(
    eventQueryDates,
    [-6, -5, -4, -3, -2, -1, 0].map((offset) => dateKey(addDays(mockToday, offset)))
  );
  assert.equal(await storage.getMetadata('events_capture_version'), recordedVersion);
  const preservedDayKey = dateKey(addDays(mockToday, -5));
  assert.equal((await storage.getCoverageBetween(preservedDayKey, preservedDayKey))[0].totalDurationMs, 48_000_000);
  assert.equal((await storage.getUsageRowsBetween(preservedDayKey, preservedDayKey)).length, apps.length);

  // Merge-restoring app_preferences preserves omitted columns while clearing explicit JSON nulls.
  const mergePkg = apps[1].packageName;
  const newPrefPkg = apps[2].packageName;
  await storage.setAppIncluded(mergePkg, false);
  await storage.setAppCustomCategory(mergePkg, 'News');
  await storage.setAppDailyLimit(mergePkg, 45);
  await storage.restoreDatabaseFromBackup({
    version: 8,
    apps: [
      { package_name: mergePkg, app_name: apps[1].appName, category: 'Other' },
      { package_name: newPrefPkg, app_name: apps[2].appName, category: 'Other' },
    ],
    daily_usage: [],
    app_preferences: [
      { package_name: mergePkg, included: 1 },
      { package_name: newPrefPkg, included: 0 },
    ],
  });
  const afterOmittedRestore = await storage.getAppMeta(mergePkg);
  assert.equal(afterOmittedRestore?.preferenceIncluded, true);
  assert.equal(afterOmittedRestore?.customCategory, 'News');
  assert.equal(afterOmittedRestore?.dailyLimitMinutes, 45);
  const newPrefMeta = await storage.getAppMeta(newPrefPkg);
  assert.equal(newPrefMeta?.preferenceIncluded, false);
  assert.equal(newPrefMeta?.customCategory, null);
  assert.equal(newPrefMeta?.dailyLimitMinutes, null);

  await storage.restoreDatabaseFromBackup({
    version: 8,
    apps: [{ package_name: mergePkg, app_name: apps[1].appName, category: 'Other' }],
    daily_usage: [],
    app_preferences: [{ package_name: mergePkg, daily_limit_minutes: null }],
  });
  const afterExplicitNullRestore = await storage.getAppMeta(mergePkg);
  assert.equal(afterExplicitNullRestore?.preferenceIncluded, true);
  assert.equal(afterExplicitNullRestore?.customCategory, 'News');
  assert.equal(afterExplicitNullRestore?.dailyLimitMinutes, null);

  // getTimeBlockHeatmapBetween excludes incomplete Today when asked and filters hour BETWEEN 0 AND 23.
  const hmPastDate = '2026-11-23'; // Monday
  const hmTodayDate = '2026-11-30'; // Next Monday (incomplete Today)
  const hmPkg = apps[1].packageName;
  fixture.prepare(
    `INSERT INTO hourly_usage (date, hour, package_name, duration_ms, open_count)
     VALUES (?, 9, ?, ?, 1), (?, 25, ?, ?, 1), (?, -1, ?, ?, 1), (?, 9, ?, ?, 1)`
  ).run(hmPastDate, hmPkg, 20 * 60_000, hmPastDate, hmPkg, 90 * 60_000, hmPastDate, hmPkg, 90 * 60_000, hmTodayDate, hmPkg, 2 * 60_000);
  const hmWithoutToday = await storage.getTimeBlockHeatmapBetween(hmPastDate, hmTodayDate, hmTodayDate);
  assert.equal(hmWithoutToday[0].blocks[0], 20 * 60_000);
  assert.equal(hmWithoutToday[0].blocks[3], 0);
  const hmWithToday = await storage.getTimeBlockHeatmapBetween(hmTodayDate, hmTodayDate);
  assert.equal(hmWithToday[0].blocks[0], 2 * 60_000);

  // getWatchlistRows omits excluded apps (included = 0 or default-excluded) while preserving stored limits.
  const includedBudgetPkg = apps[1].packageName;
  const userExcludedBudgetPkg = apps[2].packageName;
  const systemExcludedBudgetPkg = 'com.android.systemui';
  const nonLaunchableBudgetPkg = 'com.vendor.hidden.service';
  fixture.prepare(
    `INSERT OR IGNORE INTO apps (package_name, app_name, is_system, is_launchable, category, last_seen_at)
     VALUES (?, 'Hidden Service', 1, 0, 'Utilities', ?)`
  ).run(nonLaunchableBudgetPkg, Date.now());
  await storage.setAppIncluded(includedBudgetPkg, true);
  await storage.setAppDailyLimit(includedBudgetPkg, 45);
  await storage.setAppIncluded(userExcludedBudgetPkg, false);
  await storage.setAppDailyLimit(userExcludedBudgetPkg, 30);
  await storage.setAppDailyLimit(systemExcludedBudgetPkg, 20);
  await storage.setAppDailyLimit(nonLaunchableBudgetPkg, 25);
  fixture.prepare('UPDATE app_preferences SET included = NULL WHERE package_name = ?').run(systemExcludedBudgetPkg);
  const watchlist = await storage.getWatchlistRows(date);
  assert.ok(watchlist.some((w) => w.packageName === includedBudgetPkg));
  assert.ok(!watchlist.some((w) => w.packageName === userExcludedBudgetPkg));
  assert.ok(!watchlist.some((w) => w.packageName === systemExcludedBudgetPkg));
  assert.ok(!watchlist.some((w) => w.packageName === nonLaunchableBudgetPkg));
  assert.equal((await storage.getAppMeta(userExcludedBudgetPkg))?.dailyLimitMinutes, 30);
  assert.equal((await storage.getAppMeta(nonLaunchableBudgetPkg))?.dailyLimitMinutes, 25);
  assert.equal(
    (fixture.prepare('SELECT daily_limit_minutes FROM app_preferences WHERE package_name = ?').get(systemExcludedBudgetPkg) as { daily_limit_minutes: number }).daily_limit_minutes,
    20
  );
});
