import type {
  AppCategory,
  NativeAppTransition,
  NativeDeviceUsageStat,
  NativeHourlyUsageStat,
  NativeUsageStat,
} from '../../modules/metron-usage-stats/src/MetronUsageStats.types';
import type { CoverageStatus, DailyCoverage } from '../domain/types';

export type UsageRow = {
  date: string;
  packageName: string;
  appName: string;
  isSystemApp: boolean;
  isLaunchable: boolean;
  category: AppCategory;
  customCategory: AppCategory | null;
  dailyLimitMinutes: number | null;
  iconUri: string | null;
  durationMs: number;
  openCount: number;
  longestSessionMs: number;
  quickSessions: number;
  shortSessions: number;
  mediumSessions: number;
  deepSessions: number;
  gatewayOpens: number;
  morningMs: number;
  bgServiceMs: number;
  lastUsedAt: number | null;
  preferenceIncluded: boolean | null;
};

export type TransitionRow = {
  date: string;
  fromPackage: string;
  toPackage: string;
  count: number;
};

export type HourlyUsageRow = {
  date: string;
  hour: number;
  packageName: string;
  isSystemApp: boolean;
  isLaunchable: boolean;
  durationMs: number;
  openCount: number;
  preferenceIncluded: boolean | null;
};

export type AppMetaRow = {
  packageName: string;
  appName: string;
  isSystemApp: boolean;
  isLaunchable: boolean;
  category: AppCategory;
  customCategory: AppCategory | null;
  dailyLimitMinutes: number | null;
  iconUri: string | null;
  preferenceIncluded: boolean | null;
};

type CoverageInput = {
  date: string;
  status: CoverageStatus;
  source: DailyCoverage['source'];
  rowCount: number;
  totalDurationMs: number;
  refreshedAt: number;
  errorMessage?: string | null;
};

export type DaySnapshot = {
  date: string;
  apps: NativeUsageStat[];
  hourly?: NativeHourlyUsageStat[];
  transitions?: NativeAppTransition[];
  device?: NativeDeviceUsageStat;
  coverage: CoverageInput;
};
