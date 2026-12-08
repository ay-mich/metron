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
    metadata: [{ key: 'backfilled_schema_version', value: '7' }, { key: 'theme_mode', value: 'dark' }],
  });
  assert.equal((await storage.getAppUsageRowsBetween(apps[0].packageName, date, date))[0].quickSessions, 5);
  assert.equal((await storage.getAppMeta(apps[0].packageName))?.iconUri, null);
  assert.equal(await storage.getMetadata('backfilled_schema_version'), null);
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
  fakeNative.exports = {
    hasUsageAccess: () => usageAccess,
    getUsageStatsAsync: async () => {
      if (!rebuilding) return [];
      if (++rebuildReads === 2) throw new Error('Android capture interrupted');
      return [apps[0]];
    },
    getUsageEventsSummaryAsync: async () => ({
      apps: [], hourly: [], transitions: [], device: { screenOpenCount: 0, unlockCount: 0 },
    }),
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
});
