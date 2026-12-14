import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import Module from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { test } from 'node:test';

test('captureUsageData captures every day through today across midnight-DST boundaries', async (t) => {
  const previousTz = process.env.TZ;
  const directory = mkdtempSync(join(tmpdir(), 'metron-capture-dst-'));
  const path = join(directory, 'capture-dst.sqlite');
  const connections: DatabaseSync[] = [];
  const sqlitePath = require.resolve('expo-sqlite');
  const originalSqlite = require.cache[sqlitePath];
  const sqliteAdapter = new Module(sqlitePath);

  sqliteAdapter.exports = {
    async openDatabaseAsync() {
      const db = new DatabaseSync(path);
      connections.push(db);
      const parameters = (args: SQLInputValue[] | [SQLInputValue[]]): SQLInputValue[] =>
        Array.isArray(args[0]) ? args[0] : (args as SQLInputValue[]);
      return {
        async execAsync(sql: string) {
          db.exec(sql);
        },
        async runAsync(sql: string, ...args: SQLInputValue[] | [SQLInputValue[]]) {
          const result = db.prepare(sql).run(...parameters(args));
          return { lastInsertRowId: Number(result.lastInsertRowid), changes: result.changes };
        },
        async getAllAsync(sql: string, ...args: SQLInputValue[] | [SQLInputValue[]]) {
          return db.prepare(sql).all(...parameters(args));
        },
        async getFirstAsync(sql: string, ...args: SQLInputValue[]) {
          return db.prepare(sql).get(...args);
        },
        async withExclusiveTransactionAsync() {},
      };
    },
  };
  sqliteAdapter.loaded = true;
  require.cache[sqlitePath] = sqliteAdapter;

  const observedWindows: { startMs: number; endMs: number }[] = [];
  const nativePath = require.resolve('../../modules/metron-usage-stats/src/MetronUsageStatsModule');
  const originalNative = require.cache[nativePath];
  const fakeNative = new Module(nativePath);
  const sampleApp = {
    packageName: 'demo.reading',
    appName: 'Reading',
    isSystemApp: false,
    isLaunchable: true,
    category: 'Productivity' as const,
    iconUri: null,
    durationMs: 600_000,
    openCount: 2,
    longestSessionMs: 400_000,
    quickSessions: 0,
    shortSessions: 2,
    mediumSessions: 0,
    deepSessions: 0,
    gatewayOpens: 0,
    morningMs: 0,
    bgServiceMs: 0,
    lastUsedAt: null,
  };
  fakeNative.exports = {
    hasUsageAccess: () => true,
    getUsageStatsAsync: async (startMs: number, endMs: number) => {
      observedWindows.push({ startMs, endMs });
      return [sampleApp];
    },
    getUsageEventsSummaryAsync: async (startMs: number, endMs: number) => {
      observedWindows.push({ startMs, endMs });
      return {
        apps: [sampleApp],
        hourly: [],
        transitions: [],
        device: { screenOpenCount: 1, unlockCount: 1 },
      };
    },
  };
  fakeNative.loaded = true;
  require.cache[nativePath] = fakeNative;

  t.after(() => {
    if (previousTz === undefined) delete process.env.TZ;
    else process.env.TZ = previousTz;
    if (originalSqlite) require.cache[sqlitePath] = originalSqlite;
    else delete require.cache[sqlitePath];
    if (originalNative) require.cache[nativePath] = originalNative;
    else delete require.cache[nativePath];
    for (const db of connections.reverse()) db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  process.env.TZ = 'America/Havana';

  const db: typeof import('../db') = require('../db');
  const capture: typeof import('../services/capture') = require('../services/capture');
  const { dateKey } = require('../domain/time') as typeof import('../domain/time');

  // Seed an older day so refreshUsageData runs the incremental 11-day window (-10..0)
  await db.initDatabase();
  await db.saveDaySnapshots([
    {
      date: '2026-03-01',
      apps: [sampleApp],
      coverage: {
        date: '2026-03-01',
        status: 'captured',
        source: 'android_usage_stats',
        rowCount: 1,
        totalDurationMs: 600_000,
        refreshedAt: 1,
      },
    },
  ]);

  // 2026-03-14 is 6 days after America/Havana's midnight spring-forward on 2026-03-08
  const springNow = new Date('2026-03-14T12:00:00-04:00');
  t.mock.timers.enable({ apis: ['Date'], now: springNow.getTime() });
  await capture.refreshUsageData();

  const springCoverage = await db.getCoverageBetween('2026-03-04', '2026-03-14');
  assert.deepEqual(
    springCoverage.map((row) => [row.date, row.status]).reverse(),
    Array.from({ length: 11 }, (_, idx) => [
      `2026-03-${String(4 + idx).padStart(2, '0')}`,
      idx === 10 ? 'partial' : 'captured',
    ])
  );
  assert.equal((await db.getUsageRowsBetween('2026-03-14', '2026-03-14')).length, 1);
  assert.equal(observedWindows.length, 11);
  assert.equal(dateKey(new Date(observedWindows.at(-1)!.startMs)), '2026-03-14');
  assert.equal(new Date(observedWindows.at(-1)!.startMs).getHours(), 0);
  // 2026-03-08 spring-forward day starts at 01:00 and ends at 2026-03-09 00:00 (23 hours)
  const march8Window = observedWindows[4];
  assert.equal(dateKey(new Date(march8Window.startMs)), '2026-03-08');
  assert.equal(march8Window.endMs - march8Window.startMs, 23 * 3_600_000);
  // 2026-03-09 starts at 00:00 and ends at 2026-03-10 00:00 (24 hours)
  const march9Window = observedWindows[5];
  assert.equal(new Date(march9Window.startMs).getHours(), 0);
  assert.equal(march9Window.endMs - march9Window.startMs, 24 * 3_600_000);

  // Fall-back on 2026-11-01 in America/Havana: window 2026-10-26..2026-11-05
  observedWindows.length = 0;
  const fallNow = new Date('2026-11-05T12:00:00-05:00');
  t.mock.timers.setTime(fallNow.getTime());
  await capture.refreshUsageData();

  const expectedFallKeys = [
    '2026-10-26',
    '2026-10-27',
    '2026-10-28',
    '2026-10-29',
    '2026-10-30',
    '2026-10-31',
    '2026-11-01',
    '2026-11-02',
    '2026-11-03',
    '2026-11-04',
    '2026-11-05',
  ];
  const fallCoverage = await db.getCoverageBetween('2026-10-26', '2026-11-05');
  assert.deepEqual(
    fallCoverage.map((row) => [row.date, row.status]).reverse(),
    expectedFallKeys.map((key, idx) => [key, idx === 10 ? 'partial' : 'captured'])
  );
  assert.equal((await db.getUsageRowsBetween('2026-11-05', '2026-11-05')).length, 1);
  assert.equal(observedWindows.length, 11);
  // 2026-11-01 fall-back day spans 25 hours
  const nov1Window = observedWindows[6];
  assert.equal(dateKey(new Date(nov1Window.startMs)), '2026-11-01');
  assert.equal(nov1Window.endMs - nov1Window.startMs, 25 * 3_600_000);
  assert.equal(dateKey(new Date(observedWindows.at(-1)!.startMs)), '2026-11-05');
});
