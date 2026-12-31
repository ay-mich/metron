import {
  getAggregatedHourlyBetween,
  getAppHourlyRowsBetween,
  getAppMeta,
  getAppUsageRowsBetween,
  getCoverageBetween,
  getDailyGoalMinutes,
  getDailyHealthSummaryBetween,
  getDatabaseDataVersion,
  getDeviceUsageBetween,
  getHourlyRowsBetween,
  getLatestMonthlyUsage,
  getLatestRefreshRuns,
  getMetadata,
  getOldestUsageDate,
  getStoredDayCount,
  getTimeBlockHeatmapBetween,
  getTransitionsBetween,
  getUsageRowsBetween,
  getWatchlistRows,
  initDatabase,
  type UsageRow,
} from '../db';
import {
  aggregateApps,
  aggregateCategories,
  aggregateDailyTotals,
  buildInsights,
  computeActiveSpanTimeline,
  computeBackgroundAudio,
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
  computeTimeCostLabel,
  computeTopTransitions,
  computeTrailingCompletedAverage,
  computeUnderGoalStreak,
  computeWeekdayProfile,
  computeWeeklyRollups,
  isRowIncluded,
} from '../domain/analytics';
import { displayAppName } from '../domain/appNames';
import { resolveIncluded } from '../domain/filters';
import {
  addDays,
  dateKey,
  dateRangeKeys,
  isValidDateKey,
  lastNDays,
  previousNDays,
  shiftDateKey,
  startOfLocalDay,
} from '../domain/time';
import type {
  AppDetailData,
  AppRangeSummary,
  DailyCoverage,
  DailyTotal,
  DataHealthData,
  DayDetailData,
  HistoryRangeData,
  HourlyTotal,
  OverviewData,
  OverviewPeriod,
} from '../domain/types';
import { ANDROID_DAILY_REBUILD_DAYS } from './capture';

const MAX_QUERY_CACHE = 6;
let cachedDataVersion: number | null = null;
const overviewQueryCache = new Map<string, Promise<OverviewData>>();
const historyQueryCache = new Map<string, Promise<HistoryRangeData>>();

async function withDataVersionCache<T>(
  cache: Map<string, Promise<T>>,
  key: string,
  loader: () => Promise<T>
): Promise<T> {
  await initDatabase();
  const version = await getDatabaseDataVersion();
  if (version == null) return loader();

  if (cachedDataVersion !== version) {
    cachedDataVersion = version;
    overviewQueryCache.clear();
    historyQueryCache.clear();
  }

  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }

  const promise = loader().catch((error) => {
    if (cache.get(key) === promise) cache.delete(key);
    throw error;
  });

  if (cache.size >= MAX_QUERY_CACHE) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, promise);
  return promise;
}

export function loadOverviewData(period: OverviewPeriod, now = new Date()): Promise<OverviewData> {
  const todayKey = dateKey(startOfLocalDay(now));
  const minuteBucket = period === 'today' ? Math.floor(now.getTime() / 60_000) : '';
  return withDataVersionCache(
    overviewQueryCache,
    `${todayKey}|${period}|${minuteBucket}`,
    () => computeOverviewData(period, now, todayKey)
  );
}

async function computeOverviewData(
  period: OverviewPeriod,
  now: Date,
  todayKey: string
): Promise<OverviewData> {
  const count = period === 'today' ? 1 : period === '7d' ? 7 : 30;
  const currentKeys = lastNDays(count, now);
  const prevKeys = previousNDays(count, now);
  const startDate = currentKeys[0];
  const endDate = currentKeys[currentKeys.length - 1];
  const prevStart = prevKeys[0];
  const prevEnd = prevKeys[prevKeys.length - 1];

  const [
    allRows,
    hourly,
    yesterdayHourlyRows,
    transitionRows,
    deviceRows,
    coverageRows,
    lastUpdatedRaw,
    goalMinutes,
    watchlistRaw,
  ] = await Promise.all([
    getUsageRowsBetween(prevStart, endDate),
    getAggregatedHourlyBetween(startDate, endDate),
    period === 'today' ? getHourlyRowsBetween(prevStart, prevEnd) : Promise.resolve([]),
    getTransitionsBetween(startDate, endDate),
    getDeviceUsageBetween(startDate, endDate),
    getCoverageBetween(startDate, endDate),
    getMetadata('last_refresh_at'),
    getDailyGoalMinutes(),
    getWatchlistRows(todayKey),
  ]);

  const dailyGoalMs = goalMinutes ? goalMinutes * 60_000 : null;
  const currentSet = new Set(currentKeys);
  const prevSet = new Set(prevKeys);
  const currentRows: UsageRow[] = [];
  const prevAppDuration = new Map<string, number>();
  const prevActiveDates = new Set<string>();
  let prevTotalMs = 0;
  let hasPrevData = false;

  for (const row of allRows) {
    if (currentSet.has(row.date)) {
      currentRows.push(row);
    } else if (prevSet.has(row.date)) {
      hasPrevData = true;
      prevActiveDates.add(row.date);
      if (isRowIncluded(row)) {
        prevTotalMs += row.durationMs;
        prevAppDuration.set(
          row.packageName,
          (prevAppDuration.get(row.packageName) ?? 0) + row.durationMs
        );
      }
    }
  }

  // For Today, compare against Yesterday up to the same hour (apples-to-apples)
  const sameHourYesterday =
    period === 'today' ? computeSameHourYesterday(yesterdayHourlyRows, now.getHours()) : null;

  const appComparisonMap =
    sameHourYesterday?.byPackage ?? (hasPrevData ? prevAppDuration : null);

  const daily = aggregateDailyTotals(currentRows, currentKeys, coverageRows, todayKey);
  const apps = aggregateApps(currentRows, appComparisonMap);
  const includedApps = apps.filter((a) => a.included && a.durationMs > 0);
  const totalDurationMs = includedApps.reduce((sum, a) => sum + a.durationMs, 0);
  const totalAppOpens = includedApps.reduce((sum, a) => sum + a.openCount, 0);
  const topApps = includedApps.slice(0, 6);
  const topSum = topApps.reduce((sum, a) => sum + a.durationMs, 0);
  const otherAppsDurationMs = Math.max(0, totalDurationMs - topSum);
  const categories = aggregateCategories(includedApps, totalDurationMs);

  const screenOpenCount = deviceRows.reduce((s, d) => s + d.screenOpenCount, 0);
  const unlockCount = deviceRows.reduce((s, d) => s + d.unlockCount, 0);
  const lateNightMs = hourly.reduce(
    (s, h) => (h.hour >= 23 || h.hour < 5 ? s + h.durationMs : s),
    0
  );
  const longestSessionMs = Math.max(...includedApps.map((a) => a.longestSessionMs), 0);
  const longestBreakMs = Math.max(...deviceRows.map((d) => d.longestBreakMs), 0);
  const todayDevice = deviceRows.find((d) => d.date === todayKey) ?? null;
  const firstActiveAt = period === 'today' ? todayDevice?.firstActiveAt ?? null : null;
  const lastActiveAt = period === 'today' ? todayDevice?.lastActiveAt ?? null : null;

  const dailyAverageMs =
    period === 'today' ? totalDurationMs : computeCompletedDayAverage(daily);

  const watchlist = watchlistRaw.map((w) => ({
    ...w,
    appName: displayAppName(w.appName, w.packageName),
  }));

  const pickupEveryMinutes = computePickupCadenceMinutes({
    period,
    unlockCount,
    screenOpenCount,
    firstActiveAt,
    now,
    deviceRows,
  });

  const quickGlancePercent = computeQuickGlancePercent(screenOpenCount, unlockCount);

  const { previousDurationMs: previousTotalDurationMs, changeRatio, usedSameHour } =
    computePeriodChange({
      period,
      totalDurationMs,
      dailyAverageMs,
      prevTotalMs: hasPrevData ? prevTotalMs : null,
      prevDaysCount: prevActiveDates.size,
      sameHourYesterdayMs: sameHourYesterday?.totalMs ?? null,
    });

  const biggestMovers = includedApps
    .filter((a) => a.deltaDurationMs != null && Math.abs(a.deltaDurationMs) >= 5 * 60_000)
    .sort((a, b) => Math.abs(b.deltaDurationMs ?? 0) - Math.abs(a.deltaDurationMs ?? 0))
    .slice(0, 3);

  const underGoalStreak = computeUnderGoalStreak(daily, dailyGoalMs);
  const sessionDistribution = computeSessionDistribution(includedApps);
  const totalSwitches = deviceRows.reduce((s, d) => s + d.appSwitchCount, 0);
  const appsPerUnlock =
    unlockCount > 0 ? Math.round(((unlockCount + totalSwitches) / unlockCount) * 10) / 10 : null;
  const includedAppMap = new Map(includedApps.map((a) => [a.packageName, a]));
  const gatewayApps = computeGatewayApps(includedApps);
  const habitChains = computeTopTransitions(transitionRows, includedAppMap);
  const morningRoutine = computeMorningRoutine(includedApps);
  const backgroundAudio = computeBackgroundAudio(includedApps);
  const timeCostLabel = period === 'today' ? null : computeTimeCostLabel(totalDurationMs);

  const recordedDaysCount = Math.max(1, daily.filter((d) => !d.isMissing).length);
  const insights = buildInsights({
    period,
    totalDurationMs,
    hourly,
    includedApps,
    lateNightMs,
    longestBreakMs,
    dailyGoalMs,
    underGoalStreak,
    daysCount: recordedDaysCount,
  });

  return {
    period,
    startDate,
    endDate,
    lastUpdatedAt: Number(lastUpdatedRaw) || null,
    dailyGoalMs,
    underGoalStreak,
    totalDurationMs,
    dailyAverageMs,
    previousTotalDurationMs,
    changeRatio,
    usedSameHourComparison: usedSameHour,
    screenOpenCount,
    unlockCount,
    totalAppOpens,
    pickupEveryMinutes,
    quickGlancePercent,
    firstActiveAt,
    lastActiveAt,
    longestSessionMs,
    longestBreakMs,
    lateNightMs,
    insights,
    biggestMovers,
    watchlist,
    sessionDistribution,
    appsPerUnlock,
    gatewayApps,
    habitChains,
    morningRoutine,
    backgroundAudio,
    timeCostLabel,
    daily,
    hourly,
    topApps,
    otherAppsDurationMs,
    totalIncludedApps: includedApps.length,
    categories,
  };
}

export async function loadAppsForRange(
  startDate: string,
  endDate: string,
  prevStartDate?: string,
  prevEndDate?: string
): Promise<AppRangeSummary[]> {
  await initDatabase();
  const [rows, prevRows] = await Promise.all([
    getUsageRowsBetween(startDate, endDate),
    prevStartDate && prevEndDate
      ? getUsageRowsBetween(prevStartDate, prevEndDate)
      : Promise.resolve<UsageRow[]>([]),
  ]);

  let prevMap: Map<string, number> | null = null;
  if (prevRows.length > 0) {
    prevMap = new Map();
    for (const r of prevRows) {
      if (isRowIncluded(r)) {
        prevMap.set(r.packageName, (prevMap.get(r.packageName) ?? 0) + r.durationMs);
      }
    }
  }

  return aggregateApps(rows, prevMap);
}

export async function loadDayDetail(date: string, now = new Date()): Promise<DayDetailData> {
  await initDatabase();
  if (!isValidDateKey(date)) {
    const goalMinutes = await getDailyGoalMinutes();
    return {
      date,
      apps: [],
      categories: [],
      hourly: [],
      dailyGoalMs: goalMinutes != null && goalMinutes > 0 ? goalMinutes * 60_000 : null,
      baseline14dAvgMs: null,
      device: {
        screenOpenCount: 0,
        unlockCount: 0,
        firstActiveAt: null,
        lastActiveAt: null,
        longestBreakMs: 0,
      },
    };
  }

  const baselineStart = shiftDateKey(date, -14);
  const baselineEnd = shiftDateKey(date, -1);
  const baselineKeys = dateRangeKeys(baselineStart, baselineEnd);
  const todayKey = dateKey(startOfLocalDay(now));

  const [allUsageRows, hourly, deviceRows, baselineCoverageRows, goalMinutes] = await Promise.all([
    getUsageRowsBetween(baselineStart, date),
    getAggregatedHourlyBetween(date, date),
    getDeviceUsageBetween(date, date),
    getCoverageBetween(baselineStart, baselineEnd),
    getDailyGoalMinutes(),
  ]);

  const dayRows: UsageRow[] = [];
  const baselineRows: UsageRow[] = [];
  for (const row of allUsageRows) {
    if (row.date === date) {
      dayRows.push(row);
    } else {
      baselineRows.push(row);
    }
  }

  const apps = aggregateApps(dayRows, null).filter((a) => a.included && a.durationMs > 0);
  const totalDurationMs = apps.reduce((sum, a) => sum + a.durationMs, 0);
  const categories = aggregateCategories(apps, totalDurationMs);

  const baselineDaily = aggregateDailyTotals(
    baselineRows,
    baselineKeys,
    baselineCoverageRows,
    todayKey
  );
  const baseline14dAvgMs = computeTrailingCompletedAverage(baselineDaily);
  const dailyGoalMs = goalMinutes != null && goalMinutes > 0 ? goalMinutes * 60_000 : null;

  const dayDev = deviceRows[0];
  return {
    date,
    apps,
    categories,
    hourly,
    dailyGoalMs,
    baseline14dAvgMs,
    device: {
      screenOpenCount: dayDev?.screenOpenCount ?? 0,
      unlockCount: dayDev?.unlockCount ?? 0,
      firstActiveAt: dayDev?.firstActiveAt ?? null,
      lastActiveAt: dayDev?.lastActiveAt ?? null,
      longestBreakMs: dayDev?.longestBreakMs ?? 0,
    },
  };
}

export async function loadAppDetail(packageName: string, now = new Date()): Promise<AppDetailData | null> {
  await initDatabase();
  const keys30 = lastNDays(30, now);
  const keys7 = lastNDays(7, now);
  const prevKeys7 = previousNDays(7, now);
  const todayKey = keys30[keys30.length - 1];
  const yesterdayKey = keys30[keys30.length - 2];

  const [meta, usageRows, hourlyRows, coverageRows] = await Promise.all([
    getAppMeta(packageName),
    getAppUsageRowsBetween(packageName, keys30[0], todayKey),
    getAppHourlyRowsBetween(packageName, keys7[0], todayKey),
    getCoverageBetween(keys30[0], todayKey),
  ]);

  if (!meta) {
    return null;
  }

  const byDate = new Map(usageRows.map((r) => [r.date, r]));
  const keys7Set = new Set(keys7);
  const prevKeys7Set = new Set(prevKeys7);

  let durationTodayMs = 0;
  let durationYesterdayMs = 0;
  let duration7DaysMs = 0;
  let prevDuration7DaysMs = 0;
  let duration30DaysMs = 0;
  let opensToday = 0;
  let opens7Days = 0;
  let opens30Days = 0;
  let longestSession7dMs = 0;
  let quick7d = 0;
  let short7d = 0;
  let medium7d = 0;
  let deep7d = 0;
  let gatewayOpens7d = 0;
  let bgService7dMs = 0;
  let lastUsedAt: number | null = null;

  for (const row of usageRows) {
    duration30DaysMs += row.durationMs;
    opens30Days += row.openCount;
    if (row.lastUsedAt && (!lastUsedAt || row.lastUsedAt > lastUsedAt)) {
      lastUsedAt = row.lastUsedAt;
    }
    if (keys7Set.has(row.date)) {
      duration7DaysMs += row.durationMs;
      opens7Days += row.openCount;
      longestSession7dMs = Math.max(longestSession7dMs, row.longestSessionMs);
      quick7d += row.quickSessions;
      short7d += row.shortSessions;
      medium7d += row.mediumSessions;
      deep7d += row.deepSessions;
      gatewayOpens7d += row.gatewayOpens;
      bgService7dMs += row.bgServiceMs;
    } else if (prevKeys7Set.has(row.date)) {
      prevDuration7DaysMs += row.durationMs;
    }
    if (row.date === todayKey) {
      durationTodayMs = row.durationMs;
      opensToday = row.openCount;
    } else if (row.date === yesterdayKey) {
      durationYesterdayMs = row.durationMs;
    }
  }

  const coverageMap = new Map(coverageRows.map((c) => [c.date, c]));
  const daily30: DailyTotal[] = keys30.map((date) => {
    const row = byDate.get(date);
    const cov = coverageMap.get(date);
    const isMissing = !row && (!cov || cov.status === 'missing');
    return {
      date,
      durationMs: row?.durationMs ?? 0,
      openCount: row?.openCount ?? 0,
      isToday: date === todayKey,
      isMissing,
    };
  });

  const daily7 = daily30.slice(-7);

  const hourlyMap = new Map(hourlyRows.map((h) => [h.hour, h]));
  const hourly7: HourlyTotal[] = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    durationMs: hourlyMap.get(hour)?.durationMs ?? 0,
    openCount: hourlyMap.get(hour)?.openCount ?? 0,
  }));

  let peakHour: number | null = null;
  let peakHourMs = 0;
  for (const h of hourly7) {
    if (h.durationMs > peakHourMs) {
      peakHourMs = h.durationMs;
      peakHour = h.hour;
    }
  }

  const included = resolveIncluded(meta.packageName, meta.preferenceIncluded, {
    isSystemApp: meta.isSystemApp,
    isLaunchable: meta.isLaunchable,
  });

  const avgSession7dMs = opens7Days > 0 ? duration7DaysMs / opens7Days : 0;
  const sessionDistribution7d = computeSessionDistribution([
    { quickSessions: quick7d, shortSessions: short7d, mediumSessions: medium7d, deepSessions: deep7d },
  ]);
  const completed7dDays = daily7.filter((d) => !d.isToday);
  const completed7dAvg =
    completed7dDays.length > 0
      ? completed7dDays.reduce((s, d) => s + d.durationMs, 0) / completed7dDays.length
      : computeCompletedDayAverage(daily7);
  const prev7dAvg = prevDuration7DaysMs / 7;
  const change7dRatio =
    prev7dAvg > 0 ? (completed7dAvg - prev7dAvg) / prev7dAvg : null;

  const dailyLimitMs =
    meta.dailyLimitMinutes != null && meta.dailyLimitMinutes > 0
      ? meta.dailyLimitMinutes * 60_000
      : null;
  const underLimitStreak = computeUnderGoalStreak(daily30, dailyLimitMs);
  const limitCompliance30d = computeLimitCompliance(daily30, dailyLimitMs);

  return {
    packageName: meta.packageName,
    appName: displayAppName(meta.appName, meta.packageName),
    category: meta.category,
    customCategory: meta.customCategory,
    dailyLimitMinutes: meta.dailyLimitMinutes,
    underLimitStreak,
    limitCompliance30d,
    iconUri: meta.iconUri,
    isSystemApp: meta.isSystemApp,
    isLaunchable: meta.isLaunchable,
    included,
    preferenceIncluded: meta.preferenceIncluded,
    durationTodayMs,
    durationYesterdayMs,
    duration7DaysMs,
    duration30DaysMs,
    opensToday,
    opens7Days,
    opens30Days,
    avgSession7dMs,
    longestSession7dMs,
    sessionDistribution7d,
    gatewayOpens7d,
    bgService7dMs,
    change7dRatio,
    peakHour,
    lastUsedAt,
    daily7,
    daily30,
    hourly7,
  };
}

export async function loadRecentDailyTotals(
  days = 30,
  now = new Date()
): Promise<DailyTotal[]> {
  await initDatabase();
  const count = Math.max(1, Math.floor(days));
  const keys = lastNDays(count, now);
  const startDate = keys[0];
  const todayKey = keys[keys.length - 1];

  const [rows, coverageRows] = await Promise.all([
    getUsageRowsBetween(startDate, todayKey),
    getCoverageBetween(startDate, todayKey),
  ]);

  return aggregateDailyTotals(rows, keys, coverageRows, todayKey);
}

export function loadHistoryRange(
  startDate: string,
  endDate: string,
  now = new Date()
): Promise<HistoryRangeData> {
  const todayKey = dateKey(startOfLocalDay(now));
  return withDataVersionCache(
    historyQueryCache,
    `${todayKey}|${startDate}|${endDate}`,
    () => computeHistoryRange(startDate, endDate, todayKey)
  );
}

async function computeHistoryRange(
  startDate: string,
  endDate: string,
  todayKey: string
): Promise<HistoryRangeData> {
  const dates = dateRangeKeys(startDate, endDate);
  const excludeTodayFromHeatmap = dates.length > 1 ? todayKey : undefined;

  const [rows, timeBlockHeatmap, deviceRows, coverageRows, oldestStoredDate, goalMinutes, monthly] =
    await Promise.all([
      getUsageRowsBetween(startDate, endDate),
      getTimeBlockHeatmapBetween(startDate, endDate, excludeTodayFromHeatmap),
      getDeviceUsageBetween(startDate, endDate),
      getCoverageBetween(startDate, endDate),
      getOldestUsageDate(),
      getDailyGoalMinutes(),
      getLatestMonthlyUsage(),
    ]);

  const dailyGoalMs = goalMinutes ? goalMinutes * 60_000 : null;
  const daily = aggregateDailyTotals(rows, dates, coverageRows, todayKey);
  const apps = aggregateApps(rows, null);
  const includedApps = apps.filter((a) => a.included && a.durationMs > 0);
  const totalDurationMs = daily.reduce((s, d) => s + d.durationMs, 0);
  const activeDays = daily.filter((d) => d.durationMs > 0).length;
  const screenOpenCount = deviceRows.reduce((s, d) => s + d.screenOpenCount, 0);
  const unlockCount = deviceRows.reduce((s, d) => s + d.unlockCount, 0);

  const { profile: weekdayProfile, weekdayAvgMs, weekendAvgMs } = computeWeekdayProfile(daily);
  const { days: activeSpanDays, avgOvernightBreakMs } = computeActiveSpanTimeline(dates, deviceRows);
  const personalRecords = computePersonalRecords(daily, deviceRows);
  const weekly = computeWeeklyRollups(daily);
  const dailyAverageMs = computeCompletedDayAverage(daily);
  return {
    startDate,
    endDate,
    days: Math.max(1, dates.length),
    activeDays,
    dailyGoalMs,
    totalDurationMs,
    dailyAverageMs,
    weekdayAvgMs,
    weekendAvgMs,
    screenOpenCount,
    unlockCount,
    daily,
    weekdayProfile,
    timeBlockHeatmap,
    activeSpanDays,
    avgOvernightBreakMs,
    personalRecords,
    monthly,
    weekly,
    topApps: includedApps.slice(0, 12),
    categories: aggregateCategories(includedApps, totalDurationMs),
    oldestStoredDate,
  };
}

export async function loadDataHealth(now = new Date()): Promise<DataHealthData> {
  await initDatabase();
  const keys30 = lastNDays(30, now);
  const todayKey = keys30[keys30.length - 1];

  const [summaryRows, coverageRows, refreshRuns, oldestStoredDate, totalStoredDays, lastUpdatedRaw] =
    await Promise.all([
      getDailyHealthSummaryBetween(keys30[0], todayKey),
      getCoverageBetween(keys30[0], todayKey),
      getLatestRefreshRuns(12),
      getOldestUsageDate(),
      getStoredDayCount(),
      getMetadata('last_refresh_at'),
    ]);

  const rowsByDate = new Map(
    summaryRows.map((row) => [row.date, { count: row.rowCount, includedMs: row.includedDurationMs }])
  );

  const coverageMap = new Map(coverageRows.map((c) => [c.date, c]));
  const coverage30: DailyCoverage[] = keys30.map((date) => {
    const explicit = coverageMap.get(date);
    const dayAgg = rowsByDate.get(date);
    if (explicit) {
      return {
        ...explicit,
        totalDurationMs: dayAgg?.includedMs ?? 0,
      };
    }
    if (dayAgg && dayAgg.count > 0) {
      return {
        date,
        status: date === todayKey ? 'partial' : 'stored',
        source: 'sqlite_history',
        rowCount: dayAgg.count,
        totalDurationMs: dayAgg.includedMs,
        refreshedAt: null,
        errorMessage: null,
      };
    }
    return {
      date,
      status: date === todayKey ? 'partial' : 'missing',
      source: 'none',
      rowCount: 0,
      totalDurationMs: 0,
      refreshedAt: null,
      errorMessage: null,
    };
  });

  return {
    lastUpdatedAt: Number(lastUpdatedRaw) || null,
    oldestStoredDate,
    oldestAndroidRebuildableDate: dateKey(addDays(startOfLocalDay(now), -ANDROID_DAILY_REBUILD_DAYS)),
    totalStoredDays,
    coverage30,
    latestRefreshRuns: refreshRuns,
  };
}
