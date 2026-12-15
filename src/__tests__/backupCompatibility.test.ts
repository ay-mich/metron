import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import Module from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { describe, it, type TestContext } from 'node:test';
import { validateBackup, type BackupPayload } from '../domain/backupFormat';
import { SCHEMA_VERSION } from '../db/migrations';

const MIN = 60_000;
const FIXTURE_PATH = join(__dirname, 'fixtures', 'backup-v1.0.0.json');

type TestEnv = {
  db: typeof import('../db');
  queries: typeof import('../services/queries');
  rawDb: DatabaseSync;
};

function setupTestEnv(t: TestContext): TestEnv {
  const directory = mkdtempSync(join(tmpdir(), 'metron-backup-compat-'));
  const path = join(directory, 'compat.sqlite');
  const rawDb = new DatabaseSync(path);
  const connections: DatabaseSync[] = [rawDb];

  const sqlitePath = require.resolve('expo-sqlite');
  const originalSqlite = require.cache[sqlitePath];
  const adapter = new Module(sqlitePath);

  adapter.exports = {
    async openDatabaseAsync() {
      const conn = new DatabaseSync(path);
      connections.push(conn);
      const parameters = (args: SQLInputValue[] | [SQLInputValue[]]): SQLInputValue[] =>
        Array.isArray(args[0]) ? args[0] : (args as SQLInputValue[]);
      return {
        async execAsync(sql: string) { conn.exec(sql); },
        async runAsync(sql: string, ...args: SQLInputValue[] | [SQLInputValue[]]) {
          const result = conn.prepare(sql).run(...parameters(args));
          return { lastInsertRowId: Number(result.lastInsertRowid), changes: result.changes };
        },
        async getAllAsync(sql: string, ...args: SQLInputValue[] | [SQLInputValue[]]) {
          return conn.prepare(sql).all(...parameters(args));
        },
        async getFirstAsync(sql: string, ...args: SQLInputValue[]) {
          return conn.prepare(sql).get(...args);
        },
        async withExclusiveTransactionAsync() {},
      };
    },
  };
  adapter.loaded = true;
  require.cache[sqlitePath] = adapter;

  const nativePath = require.resolve('../../modules/metron-usage-stats/src/MetronUsageStatsModule');
  const originalNative = require.cache[nativePath];
  const fakeNative = new Module(nativePath);
  fakeNative.exports = { hasUsageAccess: () => false };
  fakeNative.loaded = true;
  require.cache[nativePath] = fakeNative;

  const clearAppModules = () => {
    const dbDir = join(__dirname, '..', 'db');
    const servicesDir = join(__dirname, '..', 'services');
    for (const key of Object.keys(require.cache)) {
      if (key.startsWith(dbDir) || key.startsWith(servicesDir)) {
        delete require.cache[key];
      }
    }
  };
  clearAppModules();

  t.after(() => {
    clearAppModules();
    if (originalSqlite) require.cache[sqlitePath] = originalSqlite;
    else delete require.cache[sqlitePath];
    if (originalNative) require.cache[nativePath] = originalNative;
    else delete require.cache[nativePath];
    for (const conn of connections.reverse()) conn.close();
    rmSync(directory, { recursive: true });
  });

  return {
    db: require('../db') as typeof import('../db'),
    queries: require('../services/queries') as typeof import('../services/queries'),
    rawDb,
  };
}

function loadFrozenV1Fixture(): unknown {
  return JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
}

describe('v1.0.0 backup compatibility and restore', () => {
  it('validates and restores the frozen v1.0.0 fixture into a fresh DB and populates all query loaders', async (t) => {
    const { db, queries } = setupTestEnv(t);
    await db.initDatabase();

    const rawFixture = loadFrozenV1Fixture();
    const validated: BackupPayload = validateBackup(rawFixture, SCHEMA_VERSION);
    assert.equal(validated.version, 8);
    assert.equal(validated.apps.length, 5);
    assert.equal(validated.daily_usage.length, 17);
    assert.equal(validated.hourly_usage.length, 33);
    assert.equal(validated.daily_device_usage.length, 6);
    assert.equal(validated.app_preferences.length, 3);
    assert.equal(validated.daily_coverage.length, 6);
    assert.equal(validated.metadata.length, 2);

    const result = await db.restoreDatabaseFromBackup(rawFixture);
    assert.deepEqual(result, { daysRestored: 6, appsRestored: 5 });

    assert.equal(await db.getThemeMode(), 'dark');
    assert.equal(await db.getDailyGoalMinutes(), 120);

    const now = new Date(2026, 11, 8, 15, 0, 0);

    const overviewToday = await queries.loadOverviewData('today', now);
    assert.equal(overviewToday.totalDurationMs, 55 * MIN);
    assert.equal(overviewToday.usedSameHourComparison, true);
    assert.equal(overviewToday.previousTotalDurationMs, 35 * MIN);
    assert.equal(overviewToday.dailyGoalMs, 120 * MIN);
    assert.equal(overviewToday.screenOpenCount, 18);
    assert.equal(overviewToday.unlockCount, 10);
    assert.deepEqual(
      overviewToday.topApps.map((a) => [a.packageName, a.durationMs, a.category]),
      [
        ['com.whatsapp', 30 * MIN, 'Social'],
        ['org.mozilla.firefox', 15 * MIN, 'Productivity'],
        ['com.spotify.music', 10 * MIN, 'Audio'],
      ]
    );

    const overview7d = await queries.loadOverviewData('7d', now);
    assert.equal(overview7d.totalDurationMs, 345 * MIN);
    assert.equal(overview7d.dailyAverageMs, 5_800_000);
    assert.equal(overview7d.previousTotalDurationMs, 120 * MIN);
    assert.ok(Math.abs((overview7d.changeRatio ?? 0) - 11 / 18) < 1e-9);
    assert.equal(overview7d.underGoalStreak, 2);
    assert.equal(overview7d.screenOpenCount, 100);
    assert.equal(overview7d.unlockCount, 60);
    assert.deepEqual(
      overview7d.categories.map((c) => [c.category, c.durationMs]),
      [
        ['Social', 185 * MIN],
        ['Productivity', 105 * MIN],
        ['Audio', 55 * MIN],
      ]
    );

    const history = await queries.loadHistoryRange('2026-11-30', '2026-12-08', now);
    assert.equal(history.days, 9);
    assert.equal(history.activeDays, 6);
    assert.equal(history.totalDurationMs, 465 * MIN);
    assert.equal(history.dailyAverageMs, 82 * MIN);
    assert.equal(history.weekdayAvgMs, (190 * MIN) / 3);
    assert.equal(history.weekendAvgMs, 110 * MIN);
    assert.equal(history.oldestStoredDate, '2026-11-30');
    assert.deepEqual(
      history.monthly.map((m) => [m.month, m.durationMs]),
      [
        ['2026-11', 60 * MIN],
        ['2026-12', 405 * MIN],
      ]
    );
    assert.equal(history.timeBlockHeatmap.length, 7);
    assert.ok(history.timeBlockHeatmap.some((row) => row.blocks.some((ms) => ms > 0)));

    const whatsapp = await queries.loadAppDetail('com.whatsapp', now);
    assert.ok(whatsapp);
    assert.equal(whatsapp.durationTodayMs, 30 * MIN);
    assert.equal(whatsapp.durationYesterdayMs, 40 * MIN);
    assert.equal(whatsapp.duration7DaysMs, 185 * MIN);
    assert.equal(whatsapp.duration30DaysMs, 255 * MIN);
    assert.equal(whatsapp.dailyLimitMinutes, 60);
    assert.equal(whatsapp.peakHour, 20);
    assert.equal(whatsapp.included, true);
    assert.ok(Math.abs((whatsapp.change7dRatio ?? 0) - 19 / 12) < 1e-9);

    const firefox = await queries.loadAppDetail('org.mozilla.firefox', now);
    assert.ok(firefox);
    assert.equal(firefox.customCategory, 'Productivity');
    assert.equal(firefox.dailyLimitMinutes, 45);
    assert.equal(firefox.included, true);
    assert.equal(firefox.preferenceIncluded, true);

    const excluded = await queries.loadAppDetail('com.example.excluded', now);
    assert.ok(excluded);
    assert.equal(excluded.included, false);
    assert.equal(excluded.preferenceIncluded, false);

    const dayDetail = await queries.loadDayDetail('2026-12-07');
    assert.deepEqual(
      dayDetail.apps.map((a) => [a.packageName, a.durationMs]),
      [
        ['com.whatsapp', 40 * MIN],
        ['org.mozilla.firefox', 30 * MIN],
      ]
    );
    assert.equal(dayDetail.hourly[8].durationMs, 10 * MIN);
    assert.equal(dayDetail.hourly[14].durationMs, 10 * MIN);
    assert.equal(dayDetail.hourly[20].durationMs, 35 * MIN);
    assert.equal(dayDetail.device.screenOpenCount, 26);
    assert.equal(dayDetail.device.unlockCount, 16);
    assert.equal(dayDetail.device.longestBreakMs, 14_400_000);

    const health = await queries.loadDataHealth(now);
    assert.equal(health.totalStoredDays, 6);
    assert.equal(health.oldestStoredDate, '2026-11-30');
    const captured = health.coverage30.filter((c) => c.status === 'captured');
    assert.equal(captured.length, 6);
    const dec7Health = captured.find((c) => c.date === '2026-12-07');
    assert.ok(dec7Health);
    assert.equal(dec7Health.rowCount, 3);
    assert.equal(dec7Health.totalDurationMs, 70 * MIN);
  });

  it('restores minimal backups with omitted optional arrays and fields', async (t) => {
    const { db, queries } = setupTestEnv(t);
    await db.initDatabase();

    const minimalBackup = {
      version: 1,
      apps: [{ package_name: 'com.minimal.reader' }],
      daily_usage: [
        { date: '2026-12-07', package_name: 'com.minimal.reader', duration_ms: 25 * MIN },
      ],
    };

    const validated = validateBackup(minimalBackup, SCHEMA_VERSION);
    assert.equal(validated.version, 1);
    assert.deepEqual(validated.hourly_usage, []);
    assert.deepEqual(validated.daily_device_usage, []);
    assert.deepEqual(validated.app_preferences, []);
    assert.deepEqual(validated.daily_coverage, []);
    assert.deepEqual(validated.metadata, []);

    const result = await db.restoreDatabaseFromBackup(minimalBackup);
    assert.deepEqual(result, { daysRestored: 1, appsRestored: 1 });

    const dayDetail = await queries.loadDayDetail('2026-12-07');
    assert.equal(dayDetail.apps.length, 1);
    assert.equal(dayDetail.apps[0].packageName, 'com.minimal.reader');
    assert.equal(dayDetail.apps[0].durationMs, 25 * MIN);
    assert.equal(dayDetail.device.unlockCount, 0);

    const health = await queries.loadDataHealth(new Date(2026, 11, 8, 12, 0, 0));
    assert.equal(health.totalStoredDays, 1);
    const dec7 = health.coverage30.find((c) => c.date === '2026-12-07');
    assert.ok(dec7);
    assert.equal(dec7.status, 'stored');
    assert.equal(dec7.source, 'sqlite_history');
    assert.equal(dec7.rowCount, 1);
    assert.equal(dec7.totalDurationMs, 25 * MIN);
  });

  it('merge-restores older or partial backups without clobbering newer rows or richer metrics', async (t) => {
    const { db, queries, rawDb } = setupTestEnv(t);
    await db.initDatabase();

    await db.saveDaySnapshots([
      {
        date: '2026-12-07',
        apps: [
          {
            packageName: 'com.whatsapp',
            appName: 'WhatsApp',
            isSystemApp: false,
            isLaunchable: true,
            category: 'Social',
            iconUri: 'file:///cache/app_icons/com.whatsapp.png',
            durationMs: 60 * MIN,
            openCount: 12,
            longestSessionMs: 15 * MIN,
            quickSessions: 5,
            shortSessions: 4,
            mediumSessions: 2,
            deepSessions: 1,
            gatewayOpens: 3,
            morningMs: 10 * MIN,
            bgServiceMs: 0,
            lastUsedAt: 1_796_677_200_000,
          },
        ],
        hourly: [
          { hour: 10, packageName: 'com.whatsapp', durationMs: 20 * MIN, openCount: 4 },
        ],
        device: { screenOpenCount: 18, unlockCount: 11, appSwitchCount: 5 },
        coverage: {
          date: '2026-12-07',
          status: 'captured',
          source: 'android_usage_events',
          rowCount: 1,
          totalDurationMs: 60 * MIN,
          refreshedAt: 1_796_680_000_000,
        },
      },
      {
        date: '2026-12-10',
        apps: [
          {
            packageName: 'com.spotify.music',
            appName: 'Spotify',
            isSystemApp: false,
            isLaunchable: true,
            category: 'Audio',
            iconUri: null,
            durationMs: 45 * MIN,
            openCount: 3,
            longestSessionMs: 25 * MIN,
            quickSessions: 0,
            shortSessions: 1,
            mediumSessions: 1,
            deepSessions: 1,
            gatewayOpens: 0,
            morningMs: 5 * MIN,
            bgServiceMs: 20 * MIN,
            lastUsedAt: 1_796_930_000_000,
          },
        ],
        hourly: [
          { hour: 18, packageName: 'com.spotify.music', durationMs: 45 * MIN, openCount: 3 },
        ],
        transitions: [
          { fromPackage: 'com.whatsapp', toPackage: 'com.spotify.music', count: 2 },
        ],
        device: { screenOpenCount: 25, unlockCount: 15, appSwitchCount: 7 },
        coverage: {
          date: '2026-12-10',
          status: 'captured',
          source: 'android_usage_events',
          rowCount: 1,
          totalDurationMs: 45 * MIN,
          refreshedAt: 1_796_935_000_000,
        },
      },
    ]);

    await db.setAppIncluded('com.spotify.music', true);
    await db.setAppDailyLimit('com.spotify.music', 90);
    await db.setDailyUsageRefreshEnabled(false);

    // Ensure local icon_uri is stored in DB before merge-restore.
    const beforeMeta = await db.getAppMeta('com.whatsapp');
    assert.equal(beforeMeta?.iconUri, 'file:///cache/app_icons/com.whatsapp.png');

    await db.restoreDatabaseFromBackup({
      version: 8,
      apps: [{ package_name: 'com.whatsapp', app_name: 'WhatsApp', category: 'Social' }],
      daily_usage: [
        { date: '2026-11-30', package_name: 'com.whatsapp', duration_ms: 30 * MIN },
        { date: '2026-12-07', package_name: 'com.whatsapp', duration_ms: 40 * MIN },
      ],
      metadata: [{ key: 'theme_mode', value: 'light' }],
    });

    // Older day and portable theme were merged in.
    const nov30 = await db.getUsageRowsBetween('2026-11-30', '2026-11-30');
    assert.equal(nov30.length, 1);
    assert.equal(nov30[0].durationMs, 30 * MIN);
    assert.equal(await db.getThemeMode(), 'light');

    // Richer daily metrics and local icon_uri on 2026-12-07 were preserved.
    const dec7Rows = await db.getAppUsageRowsBetween('com.whatsapp', '2026-12-07', '2026-12-07');
    assert.equal(dec7Rows.length, 1);
    assert.equal(dec7Rows[0].durationMs, 40 * MIN);
    assert.equal(dec7Rows[0].openCount, 12);
    assert.equal(dec7Rows[0].quickSessions, 5);
    assert.equal(dec7Rows[0].deepSessions, 1);
    assert.equal(dec7Rows[0].longestSessionMs, 15 * MIN);
    assert.equal(dec7Rows[0].gatewayOpens, 3);
    const dec7UsageRows = await db.getUsageRowsBetween('2026-12-07', '2026-12-07');
    assert.equal(dec7UsageRows.find((r) => r.packageName === 'com.whatsapp')?.morningMs, 10 * MIN);
    assert.equal((await db.getAppMeta('com.whatsapp'))?.iconUri, 'file:///cache/app_icons/com.whatsapp.png');

    // Newer 2026-12-10 rows, transitions, coverage, preferences, and local opt-out were untouched.
    const dec10Day = await queries.loadDayDetail('2026-12-10');
    assert.equal(dec10Day.apps.length, 1);
    assert.equal(dec10Day.apps[0].packageName, 'com.spotify.music');
    assert.equal(dec10Day.apps[0].durationMs, 45 * MIN);
    assert.equal(dec10Day.hourly[18].durationMs, 45 * MIN);
    assert.equal(dec10Day.device.unlockCount, 15);
    assert.equal((await db.getTransitionsBetween('2026-12-10', '2026-12-10')).length, 1);
    assert.equal((await db.getCoverageBetween('2026-12-10', '2026-12-10'))[0]?.source, 'android_usage_events');
    const spotifyMeta = await db.getAppMeta('com.spotify.music');
    assert.equal(spotifyMeta?.preferenceIncluded, true);
    assert.equal(spotifyMeta?.dailyLimitMinutes, 90);
    assert.equal(await db.getDailyUsageRefreshEnabled(), false);

    // Ensure no extra unrequested rows leaked into daily_usage.
    const countRow = rawDb.prepare('SELECT COUNT(*) AS count FROM daily_usage').get() as { count: number };
    assert.equal(countRow.count, 3);
  });
});
