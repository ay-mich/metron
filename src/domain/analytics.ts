import { displayAppName } from './appNames';
import { resolveIncluded } from './filters';
import type { HourlyUsageRow, TransitionRow, UsageRow } from '../db';
import {
  formatDuration,
  formatHourLabel,
  formatSessionDuration,
  formatShortDate,
  isoWeekdayIndex,
  startOfLocalDay,
} from './time';
import type {
  ActiveSpanDay,
  AppCategory,
  AppRangeSummary,
  BackgroundAudioItem,
  CategorySlice,
  CategoryTotal,
  DailyCoverage,
  DailyTotal,
  DeviceDailyTotal,
  GatewayAppItem,
  HabitChainItem,
  HeatmapRow,
  HourlyTotal,
  InsightItem,
  LimitCompliance,
  MonthlyTotal,
  MorningRoutineItem,
  OverviewPeriod,
  PersonalRecords,
  SessionDistribution,
  WeekdayProfileItem,
} from './types';

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export function isRowIncluded(row: {
  packageName: string;
  preferenceIncluded: boolean | null;
  isSystemApp: boolean;
  isLaunchable: boolean;
}): boolean {
  return resolveIncluded(row.packageName, row.preferenceIncluded, {
    isSystemApp: row.isSystemApp,
    isLaunchable: row.isLaunchable,
  });
}

/**
 * Completed-day daily average: excludes missing days and incomplete Today
 * (so morning averages aren't artificially dragged down).
 */
export function computeCompletedDayAverage(daily: DailyTotal[]): number {
  const completed = daily.filter((d) => !d.isMissing && !d.isToday);
  if (completed.length > 0) {
    return completed.reduce((s, d) => s + d.durationMs, 0) / completed.length;
  }
  const present = daily.filter((d) => !d.isMissing);
  if (present.length === 0) return 0;
  return present.reduce((s, d) => s + d.durationMs, 0) / present.length;
}

/**
 * Computes the average daily duration across completed recorded days
 * (excluding missing days and incomplete Today), or null if none exist.
 */
export function computeTrailingCompletedAverage(daily: DailyTotal[]): number | null {
  const completed = daily.filter((d) => !d.isMissing && !d.isToday);
  if (completed.length === 0) {
    return null;
  }
  return completed.reduce((sum, d) => sum + d.durationMs, 0) / completed.length;
}

/**
 * Computes apples-to-apples Yesterday total and per-app totals up to `currentHour` (inclusive)
 * from Yesterday's hourly rows. Returns null if Yesterday has no hourly data.
 */
export function computeSameHourYesterday(
  yesterdayHourlyRows: HourlyUsageRow[],
  currentHour: number
): { totalMs: number; byPackage: Map<string, number> } | null {
  if (yesterdayHourlyRows.length === 0) {
    return null;
  }
  let totalMs = 0;
  const byPackage = new Map<string, number>();
  let hadAnyIncluded = false;

  for (const row of yesterdayHourlyRows) {
    if (!isRowIncluded(row)) continue;
    hadAnyIncluded = true;
    if (row.hour <= currentHour) {
      totalMs += row.durationMs;
      byPackage.set(row.packageName, (byPackage.get(row.packageName) ?? 0) + row.durationMs);
    }
  }

  return hadAnyIncluded ? { totalMs, byPackage } : null;
}

/**
 * Computes apples-to-apples period-over-period change ratio:
 * - Today: Today so far vs Yesterday up to the same hour (falls back to full yesterday if no hourly data)
 * - 7d / 30d: Completed-day daily average vs Previous period's daily average
 */
export function computePeriodChange(input: {
  period: OverviewPeriod;
  totalDurationMs: number;
  dailyAverageMs: number;
  prevTotalMs: number | null;
  prevDaysCount: number;
  sameHourYesterdayMs: number | null;
}): { previousDurationMs: number | null; changeRatio: number | null; usedSameHour: boolean } {
  if (input.period === 'today') {
    const baseline = input.sameHourYesterdayMs ?? input.prevTotalMs;
    const usedSameHour = input.sameHourYesterdayMs != null;
    if (baseline == null || baseline <= 0) {
      return { previousDurationMs: baseline, changeRatio: null, usedSameHour };
    }
    return {
      previousDurationMs: baseline,
      changeRatio: (input.totalDurationMs - baseline) / baseline,
      usedSameHour,
    };
  }

  // For 7d / 30d, compare daily averages (completed days) so incomplete Today doesn't bias the delta
  if (input.prevTotalMs == null || input.prevTotalMs <= 0 || input.prevDaysCount <= 0) {
    return { previousDurationMs: input.prevTotalMs, changeRatio: null, usedSameHour: false };
  }
  const prevDailyAvg = input.prevTotalMs / input.prevDaysCount;
  return {
    previousDurationMs: input.prevTotalMs,
    changeRatio: prevDailyAvg > 0 ? (input.dailyAverageMs - prevDailyAvg) / prevDailyAvg : null,
    usedSameHour: false,
  };
}

/**
 * Pickup / unlock cadence in minutes, using actual debounced unlocks.
 * Never counts notification screen wakes when unlock data exists.
 */
export function computePickupCadenceMinutes(input: {
  period: OverviewPeriod;
  unlockCount: number;
  screenOpenCount: number;
  firstActiveAt: number | null;
  now: Date;
  deviceRows: DeviceDailyTotal[];
}): number | null {
  const denominator = input.unlockCount > 0 ? input.unlockCount : input.screenOpenCount;
  if (denominator <= 0) return null;

  let activeWindowMinutes: number;
  if (input.period === 'today') {
    const startMs = input.firstActiveAt ?? startOfLocalDay(input.now).getTime();
    activeWindowMinutes = Math.max(30, (input.now.getTime() - startMs) / 60_000);
  } else {
    const daysWithDevice = Math.max(
      1,
      input.deviceRows.filter((d) => d.unlockCount > 0 || d.screenOpenCount > 0).length
    );
    activeWindowMinutes = daysWithDevice * 16 * 60; // ~16 waking hours/day
  }
  return Math.max(1, Math.round(activeWindowMinutes / denominator));
}

export function computeQuickGlancePercent(screenOpenCount: number, unlockCount: number): number | null {
  if (screenOpenCount <= 0) return null;
  const glances = Math.max(0, screenOpenCount - unlockCount);
  return Math.max(0, Math.min(100, (glances / screenOpenCount) * 100));
}

/**
 * Under-goal streak: counts consecutive completed days under goal.
 * If Today has already exceeded the goal, the streak is broken (0).
 * Incomplete Today under goal does NOT inflate the streak prematurely.
 */
export function computeUnderGoalStreak(daily: DailyTotal[], dailyGoalMs: number | null): number {
  if (!dailyGoalMs || dailyGoalMs <= 0) return 0;
  let streak = 0;
  for (let i = daily.length - 1; i >= 0; i--) {
    const d = daily[i];
    if (d.isToday) {
      if (d.durationMs > dailyGoalMs) {
        return 0;
      }
      continue;
    }
    if (d.isMissing) break;
    if (d.durationMs <= dailyGoalMs) {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}

/**
 * Computes 30-day (or window) compliance against a daily budget in ms,
 * considering only completed recorded days (excluding missing days and incomplete Today).
 */
export function computeLimitCompliance(
  daily: DailyTotal[],
  dailyLimitMs: number | null
): LimitCompliance | null {
  if (dailyLimitMs == null || !Number.isFinite(dailyLimitMs) || dailyLimitMs <= 0) {
    return null;
  }
  const completed = daily.filter((d) => !d.isMissing && !d.isToday);
  const totalDays = completed.length;
  if (totalDays === 0) {
    return { metDays: 0, totalDays: 0, ratePercent: 0 };
  }
  let metDays = 0;
  for (const day of completed) {
    if (day.durationMs <= dailyLimitMs) {
      metDays += 1;
    }
  }
  return {
    metDays,
    totalDays,
    ratePercent: Math.round((metDays / totalDays) * 100),
  };
}

/**
 * Evaluates how often recent completed recorded days would have stayed at or under
 * a candidate daily budget (in minutes), excluding missing days and incomplete Today.
 */
export function computeBudgetCompliancePreview(
  daily: DailyTotal[],
  budgetMinutes: number | null,
  lookbackDays = 14
): { metDays: number; totalDays: number } | null {
  if (budgetMinutes == null || !Number.isFinite(budgetMinutes) || budgetMinutes <= 0) {
    return null;
  }
  if (!Number.isFinite(lookbackDays) || lookbackDays <= 0) {
    return { metDays: 0, totalDays: 0 };
  }
  const completed = daily.filter((d) => !d.isMissing && !d.isToday);
  const window = completed.slice(-Math.floor(lookbackDays));
  if (window.length === 0) {
    return { metDays: 0, totalDays: 0 };
  }
  const limitMs = budgetMinutes * 60_000;
  let metDays = 0;
  for (const day of window) {
    if (day.durationMs <= limitMs) {
      metDays += 1;
    }
  }
  return { metDays, totalDays: window.length };
}

/**
 * Formats a human-readable budget compliance preview string for a candidate
 * daily budget (in minutes), or null when no valid budget is selected.
 */
export function formatBudgetCompliancePreview(
  daily: DailyTotal[],
  budgetMinutes: number | null,
  lookbackDays = 14
): string | null {
  const preview = computeBudgetCompliancePreview(daily, budgetMinutes, lookbackDays);
  if (!preview || budgetMinutes == null) {
    return null;
  }
  if (preview.totalDays === 0) {
    return 'No completed days recorded yet to preview';
  }
  const targetLabel = formatDuration(budgetMinutes * 60_000);
  const dayWord = preview.totalDays === 1 ? 'day' : 'days';
  return `You would have met ${targetLabel} on ${preview.metDays} of your last ${preview.totalDays} recorded ${dayWord}`;
}

export function computeWeekdayProfile(daily: DailyTotal[]): {
  profile: WeekdayProfileItem[];
  weekdayAvgMs: number;
  weekendAvgMs: number;
} {
  const weekdayTotals = Array(7).fill(0);
  const weekdayCounts = Array(7).fill(0);
  let wdSum = 0;
  let wdCount = 0;
  let weSum = 0;
  let weCount = 0;

  const ignoreToday = daily.length > 1;
  for (const d of daily) {
    if (d.isMissing || (ignoreToday && d.isToday)) continue;
    const wd = isoWeekdayIndex(d.date);
    weekdayTotals[wd] += d.durationMs;
    weekdayCounts[wd] += 1;
    if (wd < 5) {
      wdSum += d.durationMs;
      wdCount += 1;
    } else {
      weSum += d.durationMs;
      weCount += 1;
    }
  }

  return {
    profile: WEEKDAY_LABELS.map((label, weekday) => ({
      weekday,
      label,
      avgDurationMs: weekdayCounts[weekday] > 0 ? weekdayTotals[weekday] / weekdayCounts[weekday] : 0,
    })),
    weekdayAvgMs: wdCount > 0 ? wdSum / wdCount : 0,
    weekendAvgMs: weCount > 0 ? weSum / weCount : 0,
  };
}

export function computeWeeklyRollups(
  daily: DailyTotal[]
): { label: string; startDate: string; endDate: string; durationMs: number; dailyAverageMs: number }[] {
  const weekly: {
    label: string;
    startDate: string;
    endDate: string;
    durationMs: number;
    dailyAverageMs: number;
  }[] = [];

  for (let i = daily.length; i > 0; i -= 7) {
    const chunk = daily.slice(Math.max(0, i - 7), i);
    if (chunk.length === 0) continue;
    const chunkTotal = chunk.reduce((s, d) => s + d.durationMs, 0);
    const first = chunk[0].date;
    const last = chunk[chunk.length - 1].date;
    const completedInChunk = chunk.filter((d) => !d.isMissing && !d.isToday);
    const denom =
      completedInChunk.length > 0
        ? completedInChunk.length
        : Math.max(1, chunk.filter((d) => !d.isMissing).length);
    const avgNumerator =
      completedInChunk.length > 0
        ? completedInChunk.reduce((s, d) => s + d.durationMs, 0)
        : chunkTotal;

    weekly.push({
      label: first === last ? formatShortDate(first) : `${formatShortDate(first)} – ${formatShortDate(last)}`,
      startDate: first,
      endDate: last,
      durationMs: chunkTotal,
      dailyAverageMs: avgNumerator / denom,
    });
  }
  return weekly;
}

export function computeTimeBlockHeatmap(
  hourlyRows: HourlyUsageRow[],
  excludeDate?: string
): HeatmapRow[] {
  const blockTotals = Array.from({ length: 7 }, () => [0, 0, 0, 0]);
  const blockDaySets = Array.from({ length: 7 }, () => new Set<string>());

  for (const h of hourlyRows) {
    if (!isRowIncluded(h)) continue;
    if (excludeDate && h.date === excludeDate) continue;
    if (h.hour < 0 || h.hour > 23) continue;
    const wd = isoWeekdayIndex(h.date);
    blockDaySets[wd].add(h.date);
    const blockIdx =
      h.hour >= 6 && h.hour < 12
        ? 0
        : h.hour >= 12 && h.hour < 18
        ? 1
        : h.hour >= 18 && h.hour < 23
        ? 2
        : 3;
    blockTotals[wd][blockIdx] += h.durationMs;
  }

  return WEEKDAY_LABELS.map((label, weekday) => {
    const denom = Math.max(1, blockDaySets[weekday].size);
    return {
      weekday,
      label,
      blocks: [
        blockTotals[weekday][0] / denom,
        blockTotals[weekday][1] / denom,
        blockTotals[weekday][2] / denom,
        blockTotals[weekday][3] / denom,
      ],
    };
  });
}

export function aggregateDailyTotals(
  rows: UsageRow[],
  dates: string[],
  coverageRows: DailyCoverage[],
  todayKey: string
): DailyTotal[] {
  const byDate = new Map<
    string,
    {
      durationMs: number;
      openCount: number;
      hasAnyRow: boolean;
      categories: Map<AppCategory, number>;
    }
  >();

  for (const row of rows) {
    let entry = byDate.get(row.date);
    if (!entry) {
      entry = { durationMs: 0, openCount: 0, hasAnyRow: true, categories: new Map() };
      byDate.set(row.date, entry);
    }
    if (isRowIncluded(row)) {
      entry.durationMs += row.durationMs;
      entry.openCount += row.openCount;
      if (row.durationMs > 0) {
        entry.categories.set(
          row.category,
          (entry.categories.get(row.category) ?? 0) + row.durationMs
        );
      }
    }
  }

  const coverageMap = new Map(coverageRows.map((c) => [c.date, c]));
  return dates.map((date) => {
    const entry = byDate.get(date);
    const cov = coverageMap.get(date);
    const isMissing = !entry?.hasAnyRow && (!cov || cov.status === 'missing');
    const categorySlices: CategorySlice[] = entry
      ? Array.from(entry.categories.entries())
          .map(([category, durationMs]) => ({ category, durationMs }))
          .sort((a, b) => b.durationMs - a.durationMs)
      : [];

    return {
      date,
      durationMs: entry?.durationMs ?? 0,
      openCount: entry?.openCount ?? 0,
      isToday: date === todayKey,
      isMissing,
      categorySlices,
    };
  });
}

export function aggregateHourlyTotals(rows: HourlyUsageRow[]): HourlyTotal[] {
  const buckets = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    durationMs: 0,
    openCount: 0,
  }));

  for (const row of rows) {
    if (!isRowIncluded(row) || row.hour < 0 || row.hour > 23) {
      continue;
    }
    buckets[row.hour].durationMs += row.durationMs;
    buckets[row.hour].openCount += row.openCount;
  }

  return buckets;
}

export function aggregateApps(
  rows: UsageRow[],
  prevDurationByPkg: Map<string, number> | null
): AppRangeSummary[] {
  const map = new Map<string, AppRangeSummary>();
  let totalIncludedMs = 0;

  for (const row of rows) {
    const included = isRowIncluded(row);
    let item = map.get(row.packageName);
    if (!item) {
      item = {
        packageName: row.packageName,
        appName: displayAppName(row.appName, row.packageName),
        category: row.category,
        customCategory: row.customCategory,
        dailyLimitMinutes: row.dailyLimitMinutes,
        iconUri: row.iconUri,
        isSystemApp: row.isSystemApp,
        isLaunchable: row.isLaunchable,
        included,
        preferenceIncluded: row.preferenceIncluded,
        durationMs: 0,
        openCount: 0,
        avgSessionMs: 0,
        longestSessionMs: 0,
        quickSessions: 0,
        shortSessions: 0,
        mediumSessions: 0,
        deepSessions: 0,
        gatewayOpens: 0,
        morningMs: 0,
        bgServiceMs: 0,
        deltaDurationMs: null,
        sharePercent: 0,
        lastUsedAt: null,
      };
      map.set(row.packageName, item);
    }
    item.durationMs += row.durationMs;
    item.openCount += row.openCount;
    item.longestSessionMs = Math.max(item.longestSessionMs, row.longestSessionMs);
    item.quickSessions += row.quickSessions;
    item.shortSessions += row.shortSessions;
    item.mediumSessions += row.mediumSessions;
    item.deepSessions += row.deepSessions;
    item.gatewayOpens += row.gatewayOpens;
    item.morningMs += row.morningMs;
    item.bgServiceMs += row.bgServiceMs;
    if (row.lastUsedAt && (!item.lastUsedAt || row.lastUsedAt > item.lastUsedAt)) {
      item.lastUsedAt = row.lastUsedAt;
    }
    if (!item.iconUri && row.iconUri) {
      item.iconUri = row.iconUri;
    }
    if (included) {
      totalIncludedMs += row.durationMs;
    }
  }

  return Array.from(map.values())
    .map((app) => {
      const prevMs = prevDurationByPkg ? prevDurationByPkg.get(app.packageName) ?? 0 : null;
      return {
        ...app,
        avgSessionMs: app.openCount > 0 ? app.durationMs / app.openCount : 0,
        deltaDurationMs: prevMs != null ? app.durationMs - prevMs : null,
        sharePercent:
          app.included && totalIncludedMs > 0 ? (app.durationMs / totalIncludedMs) * 100 : 0,
      };
    })
    .sort((a, b) => b.durationMs - a.durationMs || a.appName.localeCompare(b.appName));
}

export function aggregateCategories(apps: AppRangeSummary[], totalMs: number): CategoryTotal[] {
  const map = new Map<AppCategory, { durationMs: number; appCount: number }>();
  for (const app of apps) {
    if (!app.included || app.durationMs <= 0) continue;
    const entry = map.get(app.category) ?? { durationMs: 0, appCount: 0 };
    entry.durationMs += app.durationMs;
    entry.appCount += 1;
    map.set(app.category, entry);
  }
  return Array.from(map.entries())
    .map(([category, data]) => ({
      category,
      durationMs: data.durationMs,
      appCount: data.appCount,
      sharePercent: totalMs > 0 ? (data.durationMs / totalMs) * 100 : 0,
    }))
    .sort((a, b) => b.durationMs - a.durationMs);
}

export function aggregateMonthlyTotals(rows: UsageRow[]): MonthlyTotal[] {
  const byMonth = new Map<string, { durationMs: number; dates: Set<string> }>();
  for (const row of rows) {
    if (!isRowIncluded(row) || row.durationMs <= 0) continue;
    const month = row.date.slice(0, 7);
    const entry = byMonth.get(month) ?? { durationMs: 0, dates: new Set<string>() };
    entry.durationMs += row.durationMs;
    entry.dates.add(row.date);
    byMonth.set(month, entry);
  }

  return Array.from(byMonth.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, data]) => {
      const [y, m] = month.split('-').map(Number);
      const label = new Intl.DateTimeFormat(undefined, { month: 'short' }).format(
        new Date(y, (m || 1) - 1, 1)
      );
      const days = Math.max(1, data.dates.size);
      return {
        month,
        label,
        durationMs: data.durationMs,
        dailyAverageMs: data.durationMs / days,
        days,
      };
    });
}

export function buildInsights(input: {
  period: OverviewPeriod;
  totalDurationMs: number;
  hourly: HourlyTotal[];
  includedApps: AppRangeSummary[];
  lateNightMs: number;
  longestBreakMs: number;
  dailyGoalMs: number | null;
  underGoalStreak: number;
  daysCount: number;
}): InsightItem[] {
  const items: InsightItem[] = [];

  if (input.dailyGoalMs && input.underGoalStreak >= 2) {
    items.push({
      id: 'goal-streak',
      tone: 'good',
      title: `${input.underGoalStreak}-day streak under goal`,
      detail: `Staying under your ${formatDuration(input.dailyGoalMs)} daily target`,
    });
  }

  const hourlyTotal = input.hourly.reduce((s, h) => s + h.durationMs, 0);
  if (hourlyTotal > 10 * 60_000) {
    let bestStart = 0;
    let bestSum = 0;
    for (let h = 0; h < 24; h++) {
      const pairSum = input.hourly[h].durationMs + input.hourly[(h + 1) % 24].durationMs;
      if (pairSum > bestSum) {
        bestSum = pairSum;
        bestStart = h;
      }
    }
    const share = Math.round((bestSum / hourlyTotal) * 100);
    items.push({
      id: 'peak-window',
      tone: 'info',
      title: `Peak window: ${formatHourLabel(bestStart)} – ${formatHourLabel((bestStart + 2) % 24)}`,
      detail: `${share}% of your tracked screen time happens in these 2 hours`,
    });
  }

  const frequentApp = input.includedApps
    .filter((a) => a.openCount >= 5)
    .sort((a, b) => b.openCount - a.openCount)[0];
  if (frequentApp) {
    items.push({
      id: 'most-checked',
      tone: frequentApp.avgSessionMs > 0 && frequentApp.avgSessionMs < 2 * 60_000 ? 'warn' : 'info',
      title: `Most checked: ${frequentApp.appName}`,
      detail: `${frequentApp.openCount} opens · avg ${formatSessionDuration(frequentApp.avgSessionMs)} per visit`,
    });
  }

  const latePerDay = input.lateNightMs / Math.max(1, input.daysCount);
  if (latePerDay >= 15 * 60_000) {
    items.push({
      id: 'late-night',
      tone: 'warn',
      title:
        input.period === 'today'
          ? `${formatDuration(input.lateNightMs)} late-night screen time`
          : `${formatDuration(latePerDay)}/night after 11 PM`,
      detail: 'Screen time between 11 PM and 5 AM',
    });
  } else if (input.period === 'today' && input.longestBreakMs >= 45 * 60_000) {
    items.push({
      id: 'longest-break',
      tone: 'good',
      title: `Longest break: ${formatDuration(input.longestBreakMs)}`,
      detail: 'Longest daytime stretch without picking up your phone',
    });
  }

  return items.slice(0, 3);
}

export function computeSessionDistribution(
  items: { quickSessions: number; shortSessions: number; mediumSessions: number; deepSessions: number }[]
): SessionDistribution {
  let quick = 0;
  let short = 0;
  let medium = 0;
  let deep = 0;
  for (const item of items) {
    quick += item.quickSessions;
    short += item.shortSessions;
    medium += item.mediumSessions;
    deep += item.deepSessions;
  }
  const total = quick + short + medium + deep;
  return {
    quick,
    short,
    medium,
    deep,
    total,
    quickPercent: total > 0 ? Math.round((quick / total) * 100) : 0,
  };
}

export function computeGatewayApps(includedApps: AppRangeSummary[]): GatewayAppItem[] {
  const withGateway = includedApps.filter((a) => a.gatewayOpens > 0);
  const total = withGateway.reduce((s, a) => s + a.gatewayOpens, 0);
  if (total <= 0) return [];
  return withGateway
    .sort((a, b) => b.gatewayOpens - a.gatewayOpens)
    .slice(0, 5)
    .map((a) => ({
      packageName: a.packageName,
      appName: a.appName,
      iconUri: a.iconUri,
      gatewayOpens: a.gatewayOpens,
      sharePercent: (a.gatewayOpens / total) * 100,
    }));
}

export function computeTopTransitions(
  rows: TransitionRow[],
  includedAppMap: Map<string, AppRangeSummary>
): HabitChainItem[] {
  const counts = new Map<string, { from: string; to: string; count: number }>();
  for (const r of rows) {
    if (!includedAppMap.has(r.fromPackage) || !includedAppMap.has(r.toPackage)) continue;
    const key = `${r.fromPackage}->${r.toPackage}`;
    const entry = counts.get(key) ?? { from: r.fromPackage, to: r.toPackage, count: 0 };
    entry.count += r.count;
    counts.set(key, entry);
  }
  return Array.from(counts.values())
    .filter((e) => e.count >= 2)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .map((e) => ({
      fromPackage: e.from,
      fromAppName: includedAppMap.get(e.from)?.appName ?? displayAppName(e.from, e.from),
      toPackage: e.to,
      toAppName: includedAppMap.get(e.to)?.appName ?? displayAppName(e.to, e.to),
      count: e.count,
    }));
}

export function computeMorningRoutine(includedApps: AppRangeSummary[]): MorningRoutineItem[] {
  const withMorning = includedApps.filter((a) => a.morningMs >= 60_000);
  const total = withMorning.reduce((s, a) => s + a.morningMs, 0);
  if (total <= 0) return [];
  return withMorning
    .sort((a, b) => b.morningMs - a.morningMs)
    .slice(0, 4)
    .map((a) => ({
      packageName: a.packageName,
      appName: a.appName,
      iconUri: a.iconUri,
      morningMs: a.morningMs,
      sharePercent: (a.morningMs / total) * 100,
    }));
}

export function computeBackgroundAudio(includedApps: AppRangeSummary[]): BackgroundAudioItem[] {
  return includedApps
    .filter((a) => a.bgServiceMs >= 2 * 60_000)
    .sort((a, b) => b.bgServiceMs - a.bgServiceMs)
    .slice(0, 5)
    .map((a) => ({
      packageName: a.packageName,
      appName: a.appName,
      iconUri: a.iconUri,
      bgServiceMs: a.bgServiceMs,
    }));
}

export function computeTimeCostLabel(totalDurationMs: number): string | null {
  const hours = totalDurationMs / 3_600_000;
  if (hours >= 8) {
    const workdays = hours / 8;
    return `≈ ${workdays.toFixed(1)} full workdays of screen time`;
  }
  if (hours >= 3) {
    const films = hours / 2;
    return `≈ ${films.toFixed(1)} feature films of screen time`;
  }
  return null;
}

export function computeActiveSpanTimeline(
  dates: string[],
  deviceRows: DeviceDailyTotal[]
): { days: ActiveSpanDay[]; avgOvernightBreakMs: number | null } {
  const byDate = new Map(deviceRows.map((d) => [d.date, d]));
  const recentDates = dates.slice(-7);
  const overnightGaps: number[] = [];

  const days: ActiveSpanDay[] = recentDates.map((date, idx) => {
    const row = byDate.get(date);
    const firstAt = row?.firstActiveAt ?? null;
    const lastAt = row?.lastActiveAt ?? null;

    let firstMinuteOfDay: number | null = null;
    let lastMinuteOfDay: number | null = null;
    if (firstAt) {
      const d = new Date(firstAt);
      firstMinuteOfDay = d.getHours() * 60 + d.getMinutes();
    }
    if (lastAt) {
      const d = new Date(lastAt);
      lastMinuteOfDay = d.getHours() * 60 + d.getMinutes();
    }

    let overnightBreakMs: number | null = null;
    if (idx > 0 && firstAt) {
      const prevRow = byDate.get(recentDates[idx - 1]);
      if (prevRow?.lastActiveAt && firstAt > prevRow.lastActiveAt) {
        const gap = firstAt - prevRow.lastActiveAt;
        // Sanity filter: overnight gap between 3h and 16h
        if (gap >= 3 * 3_600_000 && gap <= 16 * 3_600_000) {
          overnightBreakMs = gap;
          overnightGaps.push(gap);
        }
      }
    }

    return { date, firstMinuteOfDay, lastMinuteOfDay, overnightBreakMs };
  });

  const avgOvernightBreakMs =
    overnightGaps.length > 0
      ? overnightGaps.reduce((s, g) => s + g, 0) / overnightGaps.length
      : null;

  return { days, avgOvernightBreakMs };
}

export function computePersonalRecords(
  daily: DailyTotal[],
  deviceRows: DeviceDailyTotal[]
): PersonalRecords {
  const completed = daily.filter((d) => !d.isMissing && !d.isToday && d.durationMs > 0);
  const lightest = completed.slice().sort((a, b) => a.durationMs - b.durationMs)[0] ?? null;

  const bestBreakRow =
    deviceRows
      .filter((d) => d.longestBreakMs > 0)
      .sort((a, b) => b.longestBreakMs - a.longestBreakMs)[0] ?? null;

  // Earliest putdown: completed days with lastActiveAt after 6 PM (18:00), lowest time-of-day minute
  let earliestPutdown: { date: string; timeMs: number; minuteOfDay: number } | null = null;
  const completedSet = new Set(completed.map((d) => d.date));
  for (const row of deviceRows) {
    if (!completedSet.has(row.date) || !row.lastActiveAt) continue;
    const dt = new Date(row.lastActiveAt);
    const min = dt.getHours() * 60 + dt.getMinutes();
    if (min >= 18 * 60 && (!earliestPutdown || min < earliestPutdown.minuteOfDay)) {
      earliestPutdown = { date: row.date, timeMs: row.lastActiveAt, minuteOfDay: min };
    }
  }

  return {
    lightestDay: lightest ? { date: lightest.date, durationMs: lightest.durationMs } : null,
    longestBreak: bestBreakRow
      ? { date: bestBreakRow.date, durationMs: bestBreakRow.longestBreakMs }
      : null,
    earliestPutdown: earliestPutdown
      ? { date: earliestPutdown.date, timeMs: earliestPutdown.timeMs }
      : null,
  };
}
