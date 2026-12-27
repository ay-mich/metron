import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import Module from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { test } from 'node:test';

const MIN = 60_000;
const HR = 60 * MIN;

test('query service loaders compute overview, day detail, app detail, history, and data health', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'metron-queries-'));
  const path = join(directory, 'queries.sqlite');
  const connections: DatabaseSync[] = [];
  let sqlSelectCount = 0;
  const sqlitePath = require.resolve('expo-sqlite');
  const originalModule = require.cache[sqlitePath];
  const adapter = new Module(sqlitePath);

  adapter.exports = {
    async openDatabaseAsync() {
      const db = new DatabaseSync(path);
      connections.push(db);
      const parameters = (args: SQLInputValue[] | [SQLInputValue[]]): SQLInputValue[] =>
        Array.isArray(args[0]) ? args[0] : (args as SQLInputValue[]);
      return {
        async execAsync(sql: string) { db.exec(sql); },
        async runAsync(sql: string, ...args: SQLInputValue[] | [SQLInputValue[]]) {
          const result = db.prepare(sql).run(...parameters(args));
          return { lastInsertRowId: Number(result.lastInsertRowid), changes: result.changes };
        },
        async getAllAsync(sql: string, ...args: SQLInputValue[] | [SQLInputValue[]]) {
          if (sql.trimStart().startsWith('SELECT') || sql.trimStart().startsWith('WITH')) {
            sqlSelectCount += 1;
          }
          return db.prepare(sql).all(...parameters(args));
        },
        async getFirstAsync(sql: string, ...args: SQLInputValue[]) {
          return db.prepare(sql).get(...args);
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

  t.after(() => {
    if (originalModule) require.cache[sqlitePath] = originalModule;
    else delete require.cache[sqlitePath];
    if (originalNative) require.cache[nativePath] = originalNative;
    else delete require.cache[nativePath];
    for (const db of connections.reverse()) db.close();
    rmSync(directory, { recursive: true });
  });

  const db: typeof import('../db') = require('../db');
  const queries: typeof import('../services/queries') = require('../services/queries');

  await db.initDatabase();

  // Anchor at 2026-12-08 10:00 local time
  const now = new Date(2026, 11, 8, 10, 0, 0);
  const { dateKey, addDays, startOfLocalDay } = require('../domain/time') as typeof import('../domain/time');
  const today = startOfLocalDay(now);

  // Seed 14 days:
  // - Previous 7 days (offset -13..-7): WhatsApp 60m/day
  // - Current 6 completed days (offset -6..-1): WhatsApp 60m/day, System UI 30m/day (excluded)
  // - Partial Today (offset 0): WhatsApp 0m (early morning)
  for (let offset = -13; offset <= -1; offset++) {
    const date = dateKey(addDays(today, offset));
    await db.saveDaySnapshots([{
      date,
      apps: [
        {
          packageName: 'com.whatsapp',
          appName: 'WhatsApp',
          isSystemApp: false,
          isLaunchable: true,
          category: 'Social',
          iconUri: null,
          durationMs: 60 * MIN,
          openCount: 6,
          longestSessionMs: 20 * MIN,
          quickSessions: 2,
          shortSessions: 3,
          mediumSessions: 1,
          deepSessions: 0,
          gatewayOpens: 2,
          morningMs: 10 * MIN,
          bgServiceMs: 0,
          lastUsedAt: new Date(2026, 11, 8 + offset, 21, 0).getTime(),
        },
        {
          packageName: 'com.android.systemui',
          appName: 'System UI',
          isSystemApp: true,
          isLaunchable: false,
          category: 'Utilities',
          iconUri: null,
          durationMs: 30 * MIN,
          openCount: 0,
          lastUsedAt: null,
        },
      ],
      hourly: [
        { hour: 9, packageName: 'com.whatsapp', durationMs: 20 * MIN, openCount: 2 },
        { hour: 20, packageName: 'com.whatsapp', durationMs: 40 * MIN, openCount: 4 },
        { hour: 20, packageName: 'com.android.systemui', durationMs: 30 * MIN, openCount: 0 },
      ],
      transitions: [{ fromPackage: 'com.whatsapp', toPackage: 'com.whatsapp', count: 1 }],
      device: {
        screenOpenCount: 20,
        unlockCount: 12,
        appSwitchCount: 4,
        firstActiveAt: new Date(2026, 11, 8 + offset, 7, 30).getTime(),
        lastActiveAt: new Date(2026, 11, 8 + offset, 22, 0).getTime(),
        longestSessionMs: 20 * MIN,
        longestBreakMs: 120 * MIN,
        lateNightMs: 0,
      },
      coverage: {
        date,
        status: 'captured',
        source: 'android_usage_events',
        rowCount: 2,
        totalDurationMs: 90 * MIN,
        refreshedAt: now.getTime(),
      },
    }]);
  }

  await db.setDailyGoalMinutes(90);

  const overview7d = await queries.loadOverviewData('7d', now);
  const selectsBeforeCachedOverview = sqlSelectCount;
  const overview7dCached = await queries.loadOverviewData('7d', now);
  assert.equal(overview7dCached, overview7d);
  assert.equal(sqlSelectCount, selectsBeforeCachedOverview);
  assert.equal(overview7d.totalDurationMs, 6 * HR);
  assert.equal(overview7d.dailyAverageMs, 1 * HR);
  assert.equal(overview7d.changeRatio, 0);
  assert.equal(overview7d.underGoalStreak, 6);
  assert.equal(overview7d.dailyGoalMs, 90 * MIN);

  const appDetail = await queries.loadAppDetail('com.whatsapp', now);
  assert.ok(appDetail);
  assert.equal(appDetail.duration7DaysMs, 6 * HR);
  assert.equal(appDetail.change7dRatio, 0);
  assert.equal(appDetail.peakHour, 20);
  // Pre-capture days (-29..-14) have no coverage and no row, so they are marked isMissing: true,
  // while captured days (-13..-1) have isMissing: false.
  assert.equal(appDetail.daily30.filter((d) => !d.isMissing && !d.isToday).length, 13);
  assert.equal(appDetail.daily30[0].isMissing, true);
  assert.equal(appDetail.daily30[appDetail.daily30.length - 2].isMissing, false);

  const recentDaily = await queries.loadRecentDailyTotals(30, now);
  assert.equal(recentDaily.filter((d) => !d.isMissing && !d.isToday).length, 13);
  assert.equal(recentDaily[0].isMissing, true);
  assert.equal(recentDaily[recentDaily.length - 2].durationMs, 60 * MIN);

  const yesterdayKey = dateKey(addDays(today, -1));
  const dayDetail = await queries.loadDayDetail(yesterdayKey, now);
  assert.equal(dayDetail.apps.length, 1);
  assert.equal(dayDetail.apps[0].packageName, 'com.whatsapp');
  assert.deepEqual(dayDetail.categories, [
    { category: 'Social', durationMs: 60 * MIN, sharePercent: 100, appCount: 1 },
  ]);
  assert.equal(dayDetail.dailyGoalMs, 90 * MIN);
  // 12 recorded completed days in the trailing 14-day window (-13..-2) at 60m each; 2 missing days excluded.
  assert.equal(dayDetail.baseline14dAvgMs, 60 * MIN);
  assert.equal(dayDetail.hourly[20].durationMs, 40 * MIN);
  assert.equal(dayDetail.device.unlockCount, 12);

  // Earliest seeded day has no completed baseline days in its trailing 14-day window.
  const oldestSeededKey = dateKey(addDays(today, -13));
  const oldestDayDetail = await queries.loadDayDetail(oldestSeededKey, now);
  assert.equal(oldestDayDetail.baseline14dAvgMs, null);
  assert.equal(oldestDayDetail.dailyGoalMs, 90 * MIN);

  const history = await queries.loadHistoryRange(dateKey(addDays(today, -6)), dateKey(today), now);
  const selectsBeforeCachedHistory = sqlSelectCount;
  const historyCached = await queries.loadHistoryRange(dateKey(addDays(today, -6)), dateKey(today), now);
  assert.equal(historyCached, history);
  assert.equal(sqlSelectCount, selectsBeforeCachedHistory);
  assert.equal(history.activeDays, 6);
  assert.equal(history.dailyAverageMs, 1 * HR);
  assert.equal(history.dailyGoalMs, 90 * MIN);

  // Changing data invalidates the data_version cache immediately.
  await db.setDailyGoalMinutes(120);
  const updatedOverview = await queries.loadOverviewData('7d', now);
  assert.equal(updatedOverview.dailyGoalMs, 120 * MIN);
  const updatedHistory = await queries.loadHistoryRange(dateKey(addDays(today, -6)), dateKey(today), now);
  assert.equal(updatedHistory.dailyGoalMs, 120 * MIN);

  const health = await queries.loadDataHealth(now);
  assert.equal(health.totalStoredDays, 13);
  const capturedHealth = health.coverage30.filter((c) => c.status === 'captured');
  assert.equal(capturedHealth.length, 13);
  assert.equal(capturedHealth[0].rowCount, 2);
  assert.equal(capturedHealth[0].totalDurationMs, 60 * MIN);

  // Multi-day History heatmap excludes incomplete Today (2026-12-08 is Tuesday = weekday 1),
  // matching weekdayProfile, while single-day Today range includes it.
  const todayKey = dateKey(today);
  const prevTuesdayKey = dateKey(addDays(today, -7));
  await db.saveDaySnapshots([{
    date: todayKey,
    apps: [{
      packageName: 'com.whatsapp',
      appName: 'WhatsApp',
      isSystemApp: false,
      isLaunchable: true,
      category: 'Social',
      iconUri: null,
      durationMs: 4 * MIN,
      openCount: 1,
      lastUsedAt: now.getTime(),
    }],
    hourly: [{ hour: 9, packageName: 'com.whatsapp', durationMs: 4 * MIN, openCount: 1 }],
    coverage: {
      date: todayKey,
      status: 'partial',
      source: 'android_usage_events',
      rowCount: 1,
      totalDurationMs: 4 * MIN,
      refreshedAt: now.getTime(),
    },
  }]);
  const multiDayWithToday = await queries.loadHistoryRange(prevTuesdayKey, todayKey, now);
  assert.equal(multiDayWithToday.timeBlockHeatmap[1].blocks[0], 20 * MIN);
  const singleDayToday = await queries.loadHistoryRange(todayKey, todayKey, now);
  assert.equal(singleDayToday.timeBlockHeatmap[1].blocks[0], 4 * MIN);

  // Excluded apps with saved daily_limit_minutes stay out of WatchlistCard while keeping their stored limit.
  await db.setAppDailyLimit('com.whatsapp', 90);
  await db.setAppDailyLimit('com.android.systemui', 15);
  const overviewWithWatchlist = await queries.loadOverviewData('7d', now);
  assert.deepEqual(overviewWithWatchlist.watchlist.map((w) => w.packageName), ['com.whatsapp']);
  assert.equal((await db.getAppMeta('com.android.systemui'))?.dailyLimitMinutes, 15);

  // App Detail under-budget streak and 30-day compliance count only completed recorded days (excluding pre-capture missing days and incomplete Today).
  const budgetedAppDetail = await queries.loadAppDetail('com.whatsapp', now);
  assert.ok(budgetedAppDetail);
  assert.equal(budgetedAppDetail.underLimitStreak, 13);
  assert.deepEqual(budgetedAppDetail.limitCompliance30d, {
    metDays: 13,
    totalDays: 13,
    ratePercent: 100,
  });
  const unbudgetedAppDetail = await queries.loadAppDetail('com.android.systemui', now);
  // Reset com.android.systemui limit to verify null compliance and 0 streak when unbudgeted
  await db.setAppDailyLimit('com.android.systemui', null);
  const clearedBudgetAppDetail = await queries.loadAppDetail('com.android.systemui', now);
  assert.ok(unbudgetedAppDetail && clearedBudgetAppDetail);
  assert.equal(clearedBudgetAppDetail.underLimitStreak, 0);
  assert.equal(clearedBudgetAppDetail.limitCompliance30d, null);

  // 30d overview insights use recorded day count rather than diluting by 30 calendar days.
  // 14 recorded days (offset -13..0): 420m / 14 = 30m (>= 15m threshold) vs 420m / 30 = 14m (< 15m).
  const twoWeeksAgoKey = dateKey(addDays(today, -10));
  const rawDb = connections[connections.length - 1];
  rawDb.prepare(
    `INSERT INTO hourly_usage (date, hour, package_name, duration_ms, open_count)
     VALUES (?, 23, 'com.whatsapp', ?, 2)`
  ).run(twoWeeksAgoKey, 420 * MIN);
  await db.setDailyGoalMinutes(null); // clear goal streak so late-night fits in top 3 insights & invalidate cache
  const overview30d = await queries.loadOverviewData('30d', now);
  const lateNightInsight = overview30d.insights.find((i) => i.id === 'late-night');
  assert.ok(lateNightInsight, 'Expected late-night insight when dividing by recorded days');
  assert.ok(lateNightInsight.title.includes('30m/night'));

  // Day Detail with multiple categories, unset daily goal, and empty day edge cases.
  const multiCatKey = dateKey(addDays(today, -20));
  await db.saveDaySnapshots([{
    date: multiCatKey,
    apps: [
      {
        packageName: 'com.whatsapp',
        appName: 'WhatsApp',
        isSystemApp: false,
        isLaunchable: true,
        category: 'Social',
        iconUri: null,
        durationMs: 45 * MIN,
        openCount: 4,
        lastUsedAt: now.getTime(),
      },
      {
        packageName: 'com.Slack',
        appName: 'Slack',
        isSystemApp: false,
        isLaunchable: true,
        category: 'Productivity',
        iconUri: null,
        durationMs: 15 * MIN,
        openCount: 2,
        lastUsedAt: now.getTime(),
      },
      {
        packageName: 'com.android.systemui',
        appName: 'System UI',
        isSystemApp: true,
        isLaunchable: false,
        category: 'Utilities',
        iconUri: null,
        durationMs: 20 * MIN,
        openCount: 0,
        lastUsedAt: null,
      },
    ],
    hourly: [],
    coverage: {
      date: multiCatKey,
      status: 'captured',
      source: 'android_usage_events',
      rowCount: 3,
      totalDurationMs: 80 * MIN,
      refreshedAt: now.getTime(),
    },
  }]);
  const multiCatDay = await queries.loadDayDetail(multiCatKey, now);
  assert.equal(multiCatDay.dailyGoalMs, null);
  assert.deepEqual(multiCatDay.categories, [
    { category: 'Social', durationMs: 45 * MIN, sharePercent: 75, appCount: 1 },
    { category: 'Productivity', durationMs: 15 * MIN, sharePercent: 25, appCount: 1 },
  ]);

  const emptyDay = await queries.loadDayDetail(dateKey(addDays(today, -25)), now);
  assert.deepEqual(emptyDay.apps, []);
  assert.deepEqual(emptyDay.categories, []);
  assert.equal(emptyDay.dailyGoalMs, null);
  assert.equal(emptyDay.baseline14dAvgMs, null);
});
