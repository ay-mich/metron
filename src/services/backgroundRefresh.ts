import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { getDailyUsageRefreshEnabled, setDailyUsageRefreshEnabled } from '../db';
import { hasUsageAccess, refreshUsageData } from './capture';

// Background daily refresh task name registered with WorkManager.
const DAILY_USAGE_REFRESH_TASK = 'metron-daily-usage-refresh';
let pendingRefreshConfiguration = Promise.resolve();

TaskManager.defineTask(DAILY_USAGE_REFRESH_TASK, async () => {
  try {
    if (!(await getDailyUsageRefreshEnabled())) {
      return BackgroundTask.BackgroundTaskResult.Success;
    }
    if (!hasUsageAccess()) {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
    await refreshUsageData();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch (error) {
    console.warn('Metron background refresh failed', error);
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export function reconcileDailyUsageRefresh(options?: { enabled: boolean }): Promise<void> {
  const configuration = pendingRefreshConfiguration.then(async () => {
    if (options) {
      await setDailyUsageRefreshEnabled(options.enabled);
    }
    if (!(await getDailyUsageRefreshEnabled()) || !hasUsageAccess()) {
      await BackgroundTask.unregisterTaskAsync(DAILY_USAGE_REFRESH_TASK);
      return;
    }
    const status = await BackgroundTask.getStatusAsync();
    if (status === BackgroundTask.BackgroundTaskStatus.Restricted) {
      throw new Error('Android background tasks are restricted on this device.');
    }
    await BackgroundTask.registerTaskAsync(DAILY_USAGE_REFRESH_TASK, {
      minimumInterval: 24 * 60,
    });
  });
  // A failed Android registration must not block the next permission or settings update.
  pendingRefreshConfiguration = configuration.catch(() => {});
  return configuration;
}

export async function getDailyUsageRefreshState(): Promise<{
  available: string;
  enabled: boolean;
}> {
  const [status, enabled] = await Promise.all([
    BackgroundTask.getStatusAsync().catch(() => null),
    getDailyUsageRefreshEnabled(),
  ]);
  return {
    available: status === null ? 'Unavailable' : BackgroundTask.BackgroundTaskStatus[status] ?? 'Unknown',
    enabled,
  };
}
