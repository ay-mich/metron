import type { AppCategory } from '../../modules/metron-usage-stats/src/MetronUsageStats.types';

export type { AppCategory };

export const ALL_CATEGORIES = [
  'Social',
  'Video',
  'Audio',
  'Games',
  'Productivity',
  'News',
  'Navigation',
  'Photo & Design',
  'Utilities',
  'Other',
] as const;

type AppPreference = boolean | null;

export type OverviewPeriod = 'today' | '7d' | '30d';

export type AppFilter = 'included' | 'excluded' | 'all';

export type AppSortMode = 'time' | 'opens' | 'quick_checks' | 'trending';

type InsightTone = 'info' | 'good' | 'warn';

export type InsightItem = {
  id: string;
  tone: InsightTone;
  title: string;
  detail: string;
};

export type SessionDistribution = {
  quick: number;  // < 1m
  short: number;  // 1-5m
  medium: number; // 5-15m
  deep: number;   // 15m+
  total: number;
  quickPercent: number;
};

export type GatewayAppItem = {
  packageName: string;
  appName: string;
  iconUri: string | null;
  gatewayOpens: number;
  sharePercent: number;
};

export type HabitChainItem = {
  fromPackage: string;
  fromAppName: string;
  toPackage: string;
  toAppName: string;
  count: number;
};

export type MorningRoutineItem = {
  packageName: string;
  appName: string;
  iconUri: string | null;
  morningMs: number;
  sharePercent: number;
};

export type BackgroundAudioItem = {
  packageName: string;
  appName: string;
  iconUri: string | null;
  bgServiceMs: number;
};

export type ActiveSpanDay = {
  date: string;
  firstMinuteOfDay: number | null; // 0..1439
  lastMinuteOfDay: number | null;  // 0..1439
  overnightBreakMs: number | null; // gap from previous day's lastActiveAt to this day's firstActiveAt
};

export type PersonalRecords = {
  lightestDay: { date: string; durationMs: number } | null;
  longestBreak: { date: string; durationMs: number } | null;
  earliestPutdown: { date: string; timeMs: number } | null;
};

export type AppRangeSummary = {
  packageName: string;
  appName: string;
  category: AppCategory;
  customCategory: AppCategory | null;
  dailyLimitMinutes: number | null;
  iconUri: string | null;
  isSystemApp: boolean;
  isLaunchable: boolean;
  included: boolean;
  preferenceIncluded: AppPreference;
  durationMs: number;
  openCount: number;
  avgSessionMs: number;
  longestSessionMs: number;
  quickSessions: number;
  shortSessions: number;
  mediumSessions: number;
  deepSessions: number;
  gatewayOpens: number;
  morningMs: number;
  bgServiceMs: number;
  deltaDurationMs: number | null;
  sharePercent: number;
  lastUsedAt: number | null;
};

export type WatchlistItem = {
  packageName: string;
  appName: string;
  iconUri: string | null;
  category: AppCategory;
  todayDurationMs: number;
  dailyLimitMinutes: number;
};

export type MonthlyTotal = {
  month: string; // YYYY-MM
  label: string; // e.g. "Nov"
  durationMs: number;
  dailyAverageMs: number;
  days: number;
};

export type CategorySlice = {
  category: AppCategory;
  durationMs: number;
};

export type DailyTotal = {
  date: string;
  durationMs: number;
  openCount: number;
  isToday?: boolean;
  isMissing?: boolean;
  categorySlices?: CategorySlice[];
};

export type HourlyTotal = {
  hour: number; // 0..23
  durationMs: number;
  openCount: number;
};

export type CategoryTotal = {
  category: AppCategory;
  durationMs: number;
  sharePercent: number;
  appCount: number;
};

export type DeviceDailyTotal = {
  date: string;
  screenOpenCount: number;
  unlockCount: number;
  appSwitchCount: number;
  firstActiveAt: number | null;
  lastActiveAt: number | null;
  longestSessionMs: number;
  longestBreakMs: number;
  lateNightMs: number;
};

export type CoverageStatus = 'captured' | 'stored' | 'missing' | 'partial';

export type DailyCoverage = {
  date: string;
  status: CoverageStatus;
  source: 'android_usage_events' | 'android_usage_stats' | 'sqlite_history' | 'none';
  rowCount: number;
  totalDurationMs: number;
  refreshedAt: number | null;
  errorMessage: string | null;
};

export type RefreshRun = {
  id: number;
  startedAt: number;
  finishedAt: number | null;
  status: 'running' | 'success' | 'failed';
  daysChecked: number;
  rowsCaptured: number;
  errorMessage: string | null;
};

export type OverviewData = {
  period: OverviewPeriod;
  startDate: string;
  endDate: string;
  lastUpdatedAt: number | null;
  dailyGoalMs: number | null;
  underGoalStreak: number;
  totalDurationMs: number;
  dailyAverageMs: number;
  previousTotalDurationMs: number | null;
  changeRatio: number | null;
  usedSameHourComparison?: boolean;
  screenOpenCount: number;
  unlockCount: number;
  totalAppOpens: number;
  pickupEveryMinutes: number | null;
  quickGlancePercent: number | null;
  firstActiveAt: number | null;
  lastActiveAt: number | null;
  longestSessionMs: number;
  longestBreakMs: number;
  lateNightMs: number;
  insights: InsightItem[];
  biggestMovers: AppRangeSummary[];
  watchlist: WatchlistItem[];
  sessionDistribution: SessionDistribution;
  appsPerUnlock: number | null;
  gatewayApps: GatewayAppItem[];
  habitChains: HabitChainItem[];
  morningRoutine: MorningRoutineItem[];
  backgroundAudio: BackgroundAudioItem[];
  timeCostLabel: string | null;
  daily: DailyTotal[];
  hourly: HourlyTotal[];
  topApps: AppRangeSummary[];
  otherAppsDurationMs: number;
  totalIncludedApps: number;
  categories: CategoryTotal[];
};

export type LimitCompliance = {
  metDays: number;
  totalDays: number;
  ratePercent: number;
};

export type AppDetailData = {
  packageName: string;
  appName: string;
  category: AppCategory;
  customCategory: AppCategory | null;
  dailyLimitMinutes: number | null;
  underLimitStreak: number;
  limitCompliance30d: LimitCompliance | null;
  iconUri: string | null;
  isSystemApp: boolean;
  isLaunchable: boolean;
  included: boolean;
  preferenceIncluded: AppPreference;
  durationTodayMs: number;
  durationYesterdayMs: number;
  duration7DaysMs: number;
  duration30DaysMs: number;
  opensToday: number;
  opens7Days: number;
  opens30Days: number;
  avgSession7dMs: number;
  longestSession7dMs: number;
  sessionDistribution7d: SessionDistribution;
  gatewayOpens7d: number;
  bgService7dMs: number;
  change7dRatio: number | null;
  peakHour: number | null;
  lastUsedAt: number | null;
  daily7: DailyTotal[];
  daily30: DailyTotal[];
  hourly7: HourlyTotal[];
};

export type DayDetailData = {
  date: string;
  apps: AppRangeSummary[];
  categories: CategoryTotal[];
  hourly: HourlyTotal[];
  dailyGoalMs: number | null;
  baseline14dAvgMs: number | null;
  device: {
    screenOpenCount: number;
    unlockCount: number;
    firstActiveAt: number | null;
    lastActiveAt: number | null;
    longestBreakMs: number;
  };
};

export type WeekdayProfileItem = {
  weekday: number; // 0 = Mon .. 6 = Sun
  label: string;
  avgDurationMs: number;
};

export type HeatmapRow = {
  weekday: number; // 0 = Mon .. 6 = Sun
  label: string;
  // [Morning 6a-12p, Afternoon 12p-6p, Evening 6p-11p, Late 11p-6a] average ms per day
  blocks: [number, number, number, number];
};

export type HistoryRangeData = {
  startDate: string;
  endDate: string;
  days: number;
  activeDays: number;
  dailyGoalMs: number | null;
  totalDurationMs: number;
  dailyAverageMs: number;
  weekdayAvgMs: number;
  weekendAvgMs: number;
  screenOpenCount: number;
  unlockCount: number;
  daily: DailyTotal[];
  weekdayProfile: WeekdayProfileItem[];
  timeBlockHeatmap: HeatmapRow[];
  activeSpanDays: ActiveSpanDay[];
  avgOvernightBreakMs: number | null;
  personalRecords: PersonalRecords;
  monthly: MonthlyTotal[];
  weekly: { label: string; startDate: string; endDate: string; durationMs: number; dailyAverageMs: number }[];
  topApps: AppRangeSummary[];
  categories: CategoryTotal[];
  oldestStoredDate: string | null;
};

export type DataHealthData = {
  lastUpdatedAt: number | null;
  oldestStoredDate: string | null;
  oldestAndroidRebuildableDate: string;
  totalStoredDays: number;
  coverage30: DailyCoverage[];
  latestRefreshRuns: RefreshRun[];
};
