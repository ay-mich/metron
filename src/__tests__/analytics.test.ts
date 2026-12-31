/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  aggregateApps,
  aggregateCategories,
  aggregateDailyTotals,
  aggregateMonthlyTotals,
  buildInsights,
  computeActiveSpanTimeline,
  computeBackgroundAudio,
  computeBudgetCompliancePreview,
  computeCompletedDayAverage,
  computeGatewayApps,
  computeLimitCompliance,
  computeMorningRoutine,
  computePeriodChange,
  computePersonalRecords,
  computePickupCadenceMinutes,
  computeQuickGlancePercent,
  computeSameHourYesterday,
  computeSessionDistribution,
  computeTimeBlockHeatmap,
  computeTimeCostLabel,
  computeTopTransitions,
  computeTrailingCompletedAverage,
  computeUnderGoalStreak,
  computeWeekdayProfile,
  computeWeeklyRollups,
  formatBudgetCompliancePreview,
} from '../domain/analytics';
import type { HourlyUsageRow, UsageRow } from '../db';
import type { DailyTotal, DeviceDailyTotal } from '../domain/types';

const MIN = 60_000;
const HR = 60 * MIN;

function makeUsageRow(overrides: Partial<UsageRow> = {}): UsageRow {
  return {
    date: '2026-11-24',
    packageName: 'com.whatsapp',
    appName: 'WhatsApp',
    isSystemApp: false,
    isLaunchable: true,
    category: 'Social',
    customCategory: null,
    dailyLimitMinutes: null,
    iconUri: null,
    durationMs: 30 * MIN,
    openCount: 5,
    longestSessionMs: 10 * MIN,
    quickSessions: 2,
    shortSessions: 2,
    mediumSessions: 1,
    deepSessions: 0,
    gatewayOpens: 3,
    morningMs: 5 * MIN,
    bgServiceMs: 0,
    lastUsedAt: null,
    preferenceIncluded: null,
    ...overrides,
  };
}

function makeHourlyRow(overrides: Partial<HourlyUsageRow> = {}): HourlyUsageRow {
  return {
    date: '2026-11-23',
    hour: 10,
    packageName: 'com.whatsapp',
    isSystemApp: false,
    isLaunchable: true,
    durationMs: 15 * MIN,
    openCount: 2,
    preferenceIncluded: null,
    ...overrides,
  };
}

describe('Pickup / Unlock Cadence & Quick Glances', () => {
  it('uses unlockCount (not raw screenOpenCount) for today cadence', () => {
    const now = new Date(2026, 10, 24, 19, 0, 0); // 7:00 PM
    const firstActiveAt = new Date(2026, 10, 24, 7, 0, 0).getTime(); // 7:00 AM -> 12h = 720m
    const cadence = computePickupCadenceMinutes({
      period: 'today',
      unlockCount: 24, // 720 / 24 = 30m
      screenOpenCount: 72, // notification wakes would have made this 10m!
      firstActiveAt,
      now,
      deviceRows: [],
    });
    assert.equal(cadence, 30);
  });

  it('computes multi-day cadence using 16 waking hours per active device day', () => {
    const deviceRows: DeviceDailyTotal[] = [
      { date: '2026-11-22', screenOpenCount: 50, unlockCount: 32, appSwitchCount: 10, firstActiveAt: null, lastActiveAt: null, longestSessionMs: 0, longestBreakMs: 0, lateNightMs: 0 },
      { date: '2026-11-23', screenOpenCount: 50, unlockCount: 32, appSwitchCount: 10, firstActiveAt: null, lastActiveAt: null, longestSessionMs: 0, longestBreakMs: 0, lateNightMs: 0 },
    ];
    // 2 days * 16h * 60m = 1920m / 64 unlocks = 30m
    const cadence = computePickupCadenceMinutes({
      period: '7d',
      unlockCount: 64,
      screenOpenCount: 100,
      firstActiveAt: null,
      now: new Date(2026, 10, 24, 12, 0, 0),
      deviceRows,
    });
    assert.equal(cadence, 30);
  });

  it('computes quick glance percentage accurately and clamps out-of-range values', () => {
    assert.equal(computeQuickGlancePercent(0, 0), null);
    assert.equal(computeQuickGlancePercent(100, 60), 40);
    assert.equal(computeQuickGlancePercent(10, 15), 0); // clamped at 0%
    assert.equal(computeQuickGlancePercent(10, 0), 100);
  });
});

describe('Same-Hour Yesterday & Period-over-Period Comparisons', () => {
  it('compares Today only against Yesterday hours <= currentHour and ignores excluded apps', () => {
    const yesterdayHourly: HourlyUsageRow[] = [
      makeHourlyRow({ hour: 9, packageName: 'com.whatsapp', durationMs: 20 * MIN }),
      makeHourlyRow({ hour: 14, packageName: 'com.youtube', durationMs: 40 * MIN }),
      makeHourlyRow({ hour: 21, packageName: 'com.youtube', durationMs: 90 * MIN }), // after 2 PM -> excluded!
      makeHourlyRow({ hour: 10, packageName: 'com.android.systemui', isSystemApp: true, isLaunchable: false, durationMs: 30 * MIN }), // excluded system app!
    ];

    const sameHour = computeSameHourYesterday(yesterdayHourly, 14);
    assert.ok(sameHour);
    if (!sameHour) throw new Error('Expected sameHour result');
    assert.equal(sameHour.totalMs, 60 * MIN);
    assert.equal(sameHour.byPackage.get('com.whatsapp'), 20 * MIN);
    assert.equal(sameHour.byPackage.get('com.youtube'), 40 * MIN);

    // Today has 90m by 2 PM vs Yesterday's 60m by 2 PM => +50%
    const change = computePeriodChange({
      period: 'today',
      totalDurationMs: 90 * MIN,
      dailyAverageMs: 90 * MIN,
      prevTotalMs: 150 * MIN, // full yesterday
      prevDaysCount: 1,
      sameHourYesterdayMs: sameHour.totalMs,
    });
    assert.equal(change.usedSameHour, true);
    assert.equal(change.previousDurationMs, 60 * MIN);
    assert.equal(change.changeRatio, 0.5);
  });

  it('compares 7d using completed-day daily averages so partial Today does not skew delta', () => {
    // Completed 6 days averaged 2h/day; previous 7 days averaged 2h/day (14h total) -> 0% change!
    const change = computePeriodChange({
      period: '7d',
      totalDurationMs: 12.5 * HR, // 6 days * 2h + 30m partial today
      dailyAverageMs: 2 * HR, // completed-day avg
      prevTotalMs: 14 * HR,
      prevDaysCount: 7,
      sameHourYesterdayMs: null,
    });
    assert.equal(change.changeRatio, 0);
  });
});

describe('Completed-Day Averages, Streaks, Weekday Profile & Weekly Rollups', () => {
  const sampleDaily: DailyTotal[] = [
    { date: '2026-11-18', durationMs: 2 * HR, openCount: 10, isToday: false, isMissing: false }, // Wed
    { date: '2026-11-19', durationMs: 3 * HR, openCount: 15, isToday: false, isMissing: false }, // Thu
    { date: '2026-11-20', durationMs: 0, openCount: 0, isToday: false, isMissing: true }, // Fri (missing)
    { date: '2026-11-21', durationMs: 4 * HR, openCount: 20, isToday: false, isMissing: false }, // Sat
    { date: '2026-11-22', durationMs: 2 * HR, openCount: 12, isToday: false, isMissing: false }, // Sun
    { date: '2026-11-23', durationMs: 2 * HR, openCount: 10, isToday: false, isMissing: false }, // Mon
    { date: '2026-11-24', durationMs: 15 * MIN, openCount: 2, isToday: true, isMissing: false }, // Tue (partial today)
  ];

  it('excludes missing days and partial Today from daily average', () => {
    // Completed non-missing days: 2h, 3h, 4h, 2h, 2h => 13h / 5 = 2.6h
    assert.equal(computeCompletedDayAverage(sampleDaily), (13 * HR) / 5);
  });

  it('counts only completed days in under-goal streak and breaks if Today exceeds goal', () => {
    // Goal 2.5h: Mon (2h) + Sun (2h) = 2 completed days; Sat (4h) breaks it; partial Tue (15m) doesn't inflate it to 3
    assert.equal(computeUnderGoalStreak(sampleDaily, 2.5 * HR), 2);

    // If Today ALREADY exceeds goal (3h > 2.5h), streak immediately resets to 0
    const overToday = sampleDaily.map((d) => (d.isToday ? { ...d, durationMs: 3 * HR } : d));
    assert.equal(computeUnderGoalStreak(overToday, 2.5 * HR), 0);
  });

  it('excludes partial Today and missing days from weekday vs weekend profile', () => {
    const { weekdayAvgMs, weekendAvgMs } = computeWeekdayProfile(sampleDaily);
    // Weekdays (Wed 2h, Thu 3h, Mon 2h) => 7h / 3
    assert.equal(weekdayAvgMs, (7 * HR) / 3);
    // Weekends (Sat 4h, Sun 2h) => 6h / 2 = 3h
    assert.equal(weekendAvgMs, 3 * HR);
  });

  it('computes weekly rollup dailyAverageMs over completed non-missing days only', () => {
    const rollups = computeWeeklyRollups(sampleDaily);
    assert.equal(rollups.length, 1);
    assert.equal(rollups[0].dailyAverageMs, (13 * HR) / 5);
  });

  it('computes per-app 30-day limit compliance over completed recorded days only', () => {
    assert.equal(computeLimitCompliance(sampleDaily, null), null);
    assert.equal(computeLimitCompliance(sampleDaily, 0), null);

    // Completed recorded days in sampleDaily: 2h, 3h, 4h, 2h, 2h -> 3 of 5 <= 2h = 60%
    assert.deepEqual(computeLimitCompliance(sampleDaily, 2 * HR), {
      metDays: 3,
      totalDays: 5,
      ratePercent: 60,
    });

    // Handles zero completed days cleanly without division-by-zero
    const onlyTodayAndMissing: DailyTotal[] = [
      { date: '2026-11-23', durationMs: 0, openCount: 0, isToday: false, isMissing: true },
      { date: '2026-11-24', durationMs: 10 * MIN, openCount: 1, isToday: true, isMissing: false },
    ];
    assert.deepEqual(computeLimitCompliance(onlyTodayAndMissing, 30 * MIN), {
      metDays: 0,
      totalDays: 0,
      ratePercent: 0,
    });
  });

  it('previews budget compliance excluding missing days and incomplete Today', () => {
    // Completed recorded days in sampleDaily: 2h, 3h, 4h, 2h, 2h (5 days total; Fri missing, Tue isToday excluded)
    assert.equal(computeBudgetCompliancePreview(sampleDaily, null), null);
    assert.equal(computeBudgetCompliancePreview(sampleDaily, 0), null);

    // At 2h (120m): 3 of 5 completed days (2h, 2h, 2h) are <= 2h
    assert.deepEqual(computeBudgetCompliancePreview(sampleDaily, 120), {
      metDays: 3,
      totalDays: 5,
    });
    assert.equal(
      formatBudgetCompliancePreview(sampleDaily, 120),
      'You would have met 2h on 3 of your last 5 recorded days'
    );

    // Respects lookbackDays window over the most recent completed recorded days
    // Last 3 completed days: Sat 4h, Sun 2h, Mon 2h -> 2 of 3 meet 120m
    assert.deepEqual(computeBudgetCompliancePreview(sampleDaily, 120, 3), {
      metDays: 2,
      totalDays: 3,
    });

    // Handles 0 completed recorded days gracefully (only missing or Today present)
    const zeroCompleted: DailyTotal[] = [
      { date: '2026-11-23', durationMs: 0, openCount: 0, isToday: false, isMissing: true },
      { date: '2026-11-24', durationMs: 10 * MIN, openCount: 1, isToday: true, isMissing: false },
    ];
    assert.deepEqual(computeBudgetCompliancePreview(zeroCompleted, 30), {
      metDays: 0,
      totalDays: 0,
    });
    assert.equal(
      formatBudgetCompliancePreview(zeroCompleted, 30),
      'No completed days recorded yet to preview'
    );
  });
});

describe('Aggregations, Heatmap & Insights', () => {
  it('excludes system/excluded apps from totals, category shares, and daily slices', () => {
    const rows: UsageRow[] = [
      makeUsageRow({ packageName: 'com.whatsapp', category: 'Social', durationMs: 60 * MIN, openCount: 10 }),
      makeUsageRow({ packageName: 'com.youtube', appName: 'YouTube', category: 'Video', durationMs: 30 * MIN, openCount: 2 }),
      makeUsageRow({ packageName: 'com.game', appName: 'Game', category: 'Games', durationMs: 45 * MIN, preferenceIncluded: false }),
    ];

    const apps = aggregateApps(rows, null);
    const included = apps.filter((a) => a.included);
    assert.equal(included.length, 2);
    assert.equal(included[0].avgSessionMs, 6 * MIN);
    assert.equal(Math.round(included[0].sharePercent + included[1].sharePercent), 100);

    const cats = aggregateCategories(included, 90 * MIN);
    assert.equal(cats.length, 2);
    assert.equal(cats[0].category, 'Social');
    assert.equal(cats[1].category, 'Video');

    const daily = aggregateDailyTotals(rows, ['2026-11-24'], [], '2026-11-24');
    assert.equal(daily[0].durationMs, 90 * MIN);
    assert.equal(daily[0].categorySlices?.length, 2);

    const monthly = aggregateMonthlyTotals(rows);
    assert.equal(monthly.length, 1);
    assert.equal(monthly[0].durationMs, 90 * MIN);
  });

  it('buckets hourly rows into 4 time-of-day blocks accurately', () => {
    // 2026-11-23 is Monday (weekday index 0)
    const rows: HourlyUsageRow[] = [
      makeHourlyRow({ date: '2026-11-23', hour: 8, durationMs: 10 * MIN }),  // Morning (0)
      makeHourlyRow({ date: '2026-11-23', hour: 15, durationMs: 20 * MIN }), // Afternoon (1)
      makeHourlyRow({ date: '2026-11-23', hour: 20, durationMs: 30 * MIN }), // Evening (2)
      makeHourlyRow({ date: '2026-11-23', hour: 23, durationMs: 15 * MIN }), // Late (3)
      makeHourlyRow({ date: '2026-11-23', hour: 1, durationMs: 5 * MIN }),   // Late (3)
    ];
    const hm = computeTimeBlockHeatmap(rows);
    assert.deepEqual(hm[0].blocks, [10 * MIN, 20 * MIN, 30 * MIN, 20 * MIN]);

    // Excludes incomplete Today from weekday denominators and ignores out-of-range hours.
    const dilutedRows: HourlyUsageRow[] = [
      ...rows,
      makeHourlyRow({ date: '2026-11-30', hour: 8, durationMs: 2 * MIN }), // Incomplete Monday (Today)
      makeHourlyRow({ date: '2026-11-23', hour: 25, durationMs: 60 * MIN }),
      makeHourlyRow({ date: '2026-11-23', hour: -1, durationMs: 60 * MIN }),
    ];
    const filteredHm = computeTimeBlockHeatmap(dilutedRows, '2026-11-30');
    assert.deepEqual(filteredHm[0].blocks, [10 * MIN, 20 * MIN, 30 * MIN, 20 * MIN]);
  });

  it('generates peak window, most checked, and under-goal streak insights', () => {
    const hourly = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      durationMs: hour === 20 || hour === 21 ? 30 * MIN : 0,
      openCount: 0,
    }));
    const apps = aggregateApps(
      [makeUsageRow({ packageName: 'com.whatsapp', durationMs: 12 * MIN, openCount: 12 })],
      null
    );
    const insights = buildInsights({
      period: '7d',
      totalDurationMs: 60 * MIN,
      hourly,
      includedApps: apps,
      lateNightMs: 0,
      longestBreakMs: 0,
      dailyGoalMs: 2 * HR,
      underGoalStreak: 3,
      daysCount: 7,
    });
    assert.ok(insights.some((i) => i.id === 'goal-streak' && i.title.includes('3-day')));
    assert.ok(insights.some((i) => i.id === 'peak-window' && i.title.includes('8p – 10p')));
    assert.ok(insights.some((i) => i.id === 'most-checked' && i.title.includes('WhatsApp')));
  });
});

describe('Behavioral Signals (Sessions, Gateways, Chains, Morning, Audio, Records)', () => {
  it('computes session distribution, gateway shares, habit chains, morning routine, and audio', () => {
    const rows: UsageRow[] = [
      makeUsageRow({
        packageName: 'com.whatsapp',
        appName: 'WhatsApp',
        quickSessions: 12,
        shortSessions: 4,
        mediumSessions: 2,
        deepSessions: 2,
        gatewayOpens: 15,
        morningMs: 12 * MIN,
      }),
      makeUsageRow({
        packageName: 'com.spotify.music',
        appName: 'Spotify',
        category: 'Audio',
        quickSessions: 1,
        shortSessions: 1,
        mediumSessions: 0,
        deepSessions: 0,
        gatewayOpens: 5,
        morningMs: 4 * MIN,
        bgServiceMs: 45 * MIN,
      }),
    ];

    const apps = aggregateApps(rows, null);
    const dist = computeSessionDistribution(apps);
    assert.equal(dist.total, 22);
    assert.equal(dist.quick, 13);
    assert.equal(dist.quickPercent, 59);

    const gateways = computeGatewayApps(apps);
    assert.equal(gateways[0].packageName, 'com.whatsapp');
    assert.equal(gateways[0].sharePercent, 75);

    const appMap = new Map(apps.map((a) => [a.packageName, a]));
    const chains = computeTopTransitions(
      [
        { date: '2026-11-24', fromPackage: 'com.whatsapp', toPackage: 'com.spotify.music', count: 4 },
        { date: '2026-11-24', fromPackage: 'com.spotify.music', toPackage: 'com.whatsapp', count: 1 }, // filtered (<2)
      ],
      appMap
    );
    assert.equal(chains.length, 1);
    assert.equal(chains[0].count, 4);

    const morning = computeMorningRoutine(apps);
    assert.equal(morning[0].packageName, 'com.whatsapp');
    assert.equal(morning[0].sharePercent, 75);

    const audio = computeBackgroundAudio(apps);
    assert.equal(audio.length, 1);
    assert.equal(audio[0].bgServiceMs, 45 * MIN);

    assert.ok(computeTimeCostLabel(16 * HR)?.includes('2.0 full workdays'));
    assert.ok(computeTimeCostLabel(4 * HR)?.includes('2.0 feature films'));
    assert.equal(computeTimeCostLabel(2 * HR), null);
  });

  it('computes active span timeline, overnight sleep gap, and personal records', () => {
    const d1First = new Date(2026, 10, 22, 7, 30).getTime();
    const d1Last = new Date(2026, 10, 22, 22, 30).getTime(); // 10:30 PM
    const d2First = new Date(2026, 10, 23, 6, 30).getTime(); // 8h overnight gap!
    const d2Last = new Date(2026, 10, 23, 21, 15).getTime(); // 9:15 PM (earlier putdown)

    const deviceRows: DeviceDailyTotal[] = [
      { date: '2026-11-22', screenOpenCount: 20, unlockCount: 15, appSwitchCount: 5, firstActiveAt: d1First, lastActiveAt: d1Last, longestSessionMs: 20 * MIN, longestBreakMs: 90 * MIN, lateNightMs: 0 },
      { date: '2026-11-23', screenOpenCount: 25, unlockCount: 18, appSwitchCount: 8, firstActiveAt: d2First, lastActiveAt: d2Last, longestSessionMs: 30 * MIN, longestBreakMs: 140 * MIN, lateNightMs: 0 },
    ];
    const daily: DailyTotal[] = [
      { date: '2026-11-22', durationMs: 3 * HR, openCount: 20, isToday: false, isMissing: false },
      { date: '2026-11-23', durationMs: 90 * MIN, openCount: 15, isToday: false, isMissing: false },
    ];

    const timeline = computeActiveSpanTimeline(['2026-11-22', '2026-11-23'], deviceRows);
    assert.equal(timeline.days[1].overnightBreakMs, 8 * HR);
    assert.equal(timeline.avgOvernightBreakMs, 8 * HR);

    const records = computePersonalRecords(daily, deviceRows);
    assert.equal(records.lightestDay?.date, '2026-11-23');
    assert.equal(records.longestBreak?.durationMs, 140 * MIN);
    assert.equal(records.earliestPutdown?.date, '2026-11-23');
  });

  it('computes trailing completed average while ignoring missing days and incomplete Today', () => {
    assert.equal(computeTrailingCompletedAverage([]), null);
    assert.equal(
      computeTrailingCompletedAverage([
        { date: '2026-11-23', durationMs: 0, openCount: 0, isMissing: true, isToday: false },
        { date: '2026-11-24', durationMs: 10 * MIN, openCount: 1, isMissing: false, isToday: true },
      ]),
      null
    );
    assert.equal(
      computeTrailingCompletedAverage([
        { date: '2026-11-21', durationMs: 0, openCount: 0, isMissing: true, isToday: false },
        { date: '2026-11-22', durationMs: 60 * MIN, openCount: 4, isMissing: false, isToday: false },
        { date: '2026-11-23', durationMs: 120 * MIN, openCount: 8, isMissing: false, isToday: false },
        { date: '2026-11-24', durationMs: 5 * MIN, openCount: 1, isMissing: false, isToday: true },
      ]),
      90 * MIN
    );
  });
});
