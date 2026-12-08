import type { AppCategory } from '../../modules/metron-usage-stats/src/MetronUsageStats.types';
import type { ThemeMode } from '../theme';
import { getDatabase, initDatabase, writeDatabase, writeTransaction, type Database } from './client';

const DAILY_USAGE_REFRESH_ENABLED_KEY = 'automatic_daily_capture_enabled';

export async function writeMetadata(db: Database, key: string, value: string | null): Promise<void> {
  if (value == null) {
    await db.runAsync('DELETE FROM metadata WHERE key = ?', key);
    return;
  }
  await db.runAsync(
    `INSERT INTO metadata (key, value)
     VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    key,
    value
  );
}

function setMetadata(key: string, value: string | null): Promise<void> {
  return writeDatabase((db) => writeMetadata(db, key, value));
}

export async function getMetadata(key: string): Promise<string | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string | null }>(
    'SELECT value FROM metadata WHERE key = ?',
    key
  );
  return row?.value ?? null;
}

export async function setAppIncluded(packageName: string, included: boolean): Promise<void> {
  await writeDatabase((db) => db.runAsync(
    `INSERT INTO app_preferences (package_name, included, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(package_name) DO UPDATE SET
       included = excluded.included,
       updated_at = excluded.updated_at`,
    packageName,
    included ? 1 : 0,
    Date.now()
  ));
}

export async function clearAppPreference(packageName: string): Promise<void> {
  await writeDatabase((db) => db.runAsync(
    `UPDATE app_preferences SET included = NULL, updated_at = ? WHERE package_name = ?`,
    Date.now(),
    packageName
  ));
}

export async function setAppCustomCategory(
  packageName: string,
  category: AppCategory | null
): Promise<void> {
  await writeDatabase((db) => db.runAsync(
    `INSERT INTO app_preferences (package_name, custom_category, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(package_name) DO UPDATE SET
       custom_category = excluded.custom_category,
       updated_at = excluded.updated_at`,
    packageName,
    category,
    Date.now()
  ));
}

export async function setAppDailyLimit(
  packageName: string,
  minutes: number | null
): Promise<void> {
  const normalized = minutes && minutes > 0 ? Math.round(minutes) : null;
  await writeDatabase((db) => db.runAsync(
    `INSERT INTO app_preferences (package_name, daily_limit_minutes, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(package_name) DO UPDATE SET
       daily_limit_minutes = excluded.daily_limit_minutes,
       updated_at = excluded.updated_at`,
    packageName,
    normalized,
    Date.now()
  ));
}

export async function getThemeMode(): Promise<ThemeMode> {
  await initDatabase();
  const raw = await getMetadata('theme_mode');
  if (raw === 'light' || raw === 'dark' || raw === 'system') {
    return raw;
  }
  return 'system';
}

export async function setThemeMode(mode: ThemeMode): Promise<void> {
  await initDatabase();
  await setMetadata('theme_mode', mode);
}

export async function getDailyUsageRefreshEnabled(): Promise<boolean> {
  await initDatabase();
  return (await getMetadata(DAILY_USAGE_REFRESH_ENABLED_KEY)) !== '0';
}

export async function setDailyUsageRefreshEnabled(enabled: boolean): Promise<void> {
  await initDatabase();
  await setMetadata(DAILY_USAGE_REFRESH_ENABLED_KEY, enabled ? null : '0');
}

export async function getDailyGoalMinutes(): Promise<number | null> {
  await initDatabase();
  const raw = await getMetadata('daily_goal_minutes');
  const parsed = raw ? Number(raw) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export async function setDailyGoalMinutes(minutes: number | null): Promise<void> {
  await initDatabase();
  await setMetadata('daily_goal_minutes', minutes && minutes > 0 ? String(Math.round(minutes)) : null);
}

export async function resetLocalData(): Promise<void> {
  await writeTransaction(async (db) => {
    await db.runAsync('DELETE FROM daily_usage');
    await db.runAsync('DELETE FROM hourly_usage');
    await db.runAsync('DELETE FROM daily_transitions');
    await db.runAsync('DELETE FROM app_preferences');
    await db.runAsync('DELETE FROM apps');
    // A data reset should not undo the device's background capture opt-out.
    await db.runAsync('DELETE FROM metadata WHERE key != ?', DAILY_USAGE_REFRESH_ENABLED_KEY);
    await db.runAsync('DELETE FROM daily_coverage');
    await db.runAsync('DELETE FROM refresh_runs');
    await db.runAsync('DELETE FROM daily_device_usage');
  });
}
