export type AppCategory =
  | 'Social'
  | 'Video'
  | 'Audio'
  | 'Games'
  | 'Productivity'
  | 'News'
  | 'Navigation'
  | 'Photo & Design'
  | 'Utilities'
  | 'Other';

export type NativeUsageStat = {
  packageName: string;
  appName: string;
  durationMs: number;
  openCount: number;
  longestSessionMs?: number;
  quickSessions?: number;
  shortSessions?: number;
  mediumSessions?: number;
  deepSessions?: number;
  gatewayOpens?: number;
  morningMs?: number;
  bgServiceMs?: number;
  lastUsedAt: number | null;
  isSystemApp: boolean;
  isLaunchable: boolean;
  category: AppCategory;
  iconUri: string | null;
  metadataAvailable?: boolean;
  source?: 'usage_stats' | 'usage_events';
};

export type NativeHourlyUsageStat = {
  hour: number; // 0-23 in local time
  packageName: string;
  durationMs: number;
  openCount: number;
};

export type NativeAppTransition = {
  fromPackage: string;
  toPackage: string;
  count: number;
};

export type NativeDeviceUsageStat = {
  screenOpenCount: number;
  unlockCount: number;
  appSwitchCount?: number;
  firstActiveAt?: number | null;
  lastActiveAt?: number | null;
  longestSessionMs?: number;
  longestBreakMs?: number;
  lateNightMs?: number;
};

export type NativeDayEventsSummary = {
  apps: NativeUsageStat[];
  hourly: NativeHourlyUsageStat[];
  transitions: NativeAppTransition[];
  device: NativeDeviceUsageStat;
};
