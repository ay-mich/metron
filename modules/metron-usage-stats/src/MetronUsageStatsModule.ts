import { requireOptionalNativeModule } from 'expo';
import type {
  NativeDayEventsSummary,
  NativeUsageStat,
} from './MetronUsageStats.types';

type MetronUsageStatsModule = {
  hasUsageAccess(): boolean;
  openUsageAccessSettings(): void;
  getUsageStatsAsync(startMs: number, endMs: number): Promise<NativeUsageStat[]>;
  getUsageEventsSummaryAsync(startMs: number, endMs: number): Promise<NativeDayEventsSummary>;
  readBackupTextAsync(documentUri: string, maxBytes: number): Promise<string>;
};

const fallbackModule: MetronUsageStatsModule = {
  hasUsageAccess: () => false,
  openUsageAccessSettings: () => {},
  getUsageStatsAsync: async () => [],
  getUsageEventsSummaryAsync: async () => ({
    apps: [],
    hourly: [],
    transitions: [],
    device: { screenOpenCount: 0, unlockCount: 0, appSwitchCount: 0 },
  }),
  readBackupTextAsync: async () => { throw new Error('Backup restore requires the Android app.'); },
};

export default (
  requireOptionalNativeModule<MetronUsageStatsModule>('MetronUsageStats') ?? fallbackModule
);
