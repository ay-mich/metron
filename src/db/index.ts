export { initDatabase } from './client';
export { SCHEMA_VERSION } from './migrations';
export {
  saveDaySnapshots,
  createRefreshRun,
  commitSuccessfulRefresh,
  failRefreshRun,
} from './snapshots';
export {
  getUsageRowsBetween,
  streamAllUsageRows,
  getTransitionsBetween,
  getHourlyRowsBetween,
  getAggregatedHourlyBetween,
  getTimeBlockHeatmapBetween,
  getDailyHealthSummaryBetween,
  getDatabaseDataVersion,
  getAppUsageRowsBetween,
  getAppHourlyRowsBetween,
  getAppMeta,
  getDeviceUsageBetween,
  getCoverageBetween,
  getCapturedDateSet,
  getLatestMonthlyUsage,
  getOldestUsageDate,
  getStoredDayCount,
  getLatestRefreshRuns,
  getWatchlistRows,
} from './queries';
export {
  setAppIncluded,
  clearAppPreference,
  setAppCustomCategory,
  setAppDailyLimit,
  getThemeMode,
  setThemeMode,
  getMetadata,
  getDailyUsageRefreshEnabled,
  setDailyUsageRefreshEnabled,
  getDailyGoalMinutes,
  setDailyGoalMinutes,
  resetLocalData,
} from './preferences';
export { streamDatabaseBackup, restoreDatabaseFromBackup } from './backup';
export type {
  UsageRow,
  TransitionRow,
  HourlyUsageRow,
  DaySnapshot,
} from './types';
