import type * as SQLite from 'expo-sqlite';

export const SCHEMA_VERSION = 8;

export async function runMigrations(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS apps (
      package_name TEXT PRIMARY KEY NOT NULL,
      app_name TEXT NOT NULL,
      is_system INTEGER NOT NULL DEFAULT 0,
      is_launchable INTEGER NOT NULL DEFAULT 1,
      category TEXT NOT NULL DEFAULT 'Other',
      icon_uri TEXT,
      last_seen_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS daily_usage (
      date TEXT NOT NULL,
      package_name TEXT NOT NULL,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      open_count INTEGER NOT NULL DEFAULT 0,
      longest_session_ms INTEGER NOT NULL DEFAULT 0,
      quick_sessions INTEGER NOT NULL DEFAULT 0,
      short_sessions INTEGER NOT NULL DEFAULT 0,
      medium_sessions INTEGER NOT NULL DEFAULT 0,
      deep_sessions INTEGER NOT NULL DEFAULT 0,
      gateway_opens INTEGER NOT NULL DEFAULT 0,
      morning_ms INTEGER NOT NULL DEFAULT 0,
      bg_service_ms INTEGER NOT NULL DEFAULT 0,
      notif_count INTEGER NOT NULL DEFAULT 0,
      notif_pull_count INTEGER NOT NULL DEFAULT 0,
      last_used_at INTEGER,
      PRIMARY KEY (date, package_name)
    );

    CREATE TABLE IF NOT EXISTS hourly_usage (
      date TEXT NOT NULL,
      hour INTEGER NOT NULL,
      package_name TEXT NOT NULL,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      open_count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (date, hour, package_name)
    );

    CREATE TABLE IF NOT EXISTS daily_transitions (
      date TEXT NOT NULL,
      from_package TEXT NOT NULL,
      to_package TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (date, from_package, to_package)
    );

    CREATE TABLE IF NOT EXISTS daily_device_usage (
      date TEXT PRIMARY KEY NOT NULL,
      screen_open_count INTEGER NOT NULL DEFAULT 0,
      unlock_count INTEGER NOT NULL DEFAULT 0,
      app_switch_count INTEGER NOT NULL DEFAULT 0,
      first_active_at INTEGER,
      last_active_at INTEGER,
      longest_session_ms INTEGER NOT NULL DEFAULT 0,
      longest_break_ms INTEGER NOT NULL DEFAULT 0,
      late_night_ms INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS app_preferences (
      package_name TEXT PRIMARY KEY NOT NULL,
      included INTEGER,
      custom_category TEXT,
      daily_limit_minutes INTEGER,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS metadata (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS daily_coverage (
      date TEXT PRIMARY KEY NOT NULL,
      status TEXT NOT NULL,
      source TEXT NOT NULL,
      row_count INTEGER NOT NULL DEFAULT 0,
      total_duration_ms INTEGER NOT NULL DEFAULT 0,
      refreshed_at INTEGER,
      error_message TEXT
    );

    CREATE TABLE IF NOT EXISTS refresh_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      started_at INTEGER NOT NULL,
      finished_at INTEGER,
      status TEXT NOT NULL,
      days_checked INTEGER NOT NULL DEFAULT 0,
      rows_captured INTEGER NOT NULL DEFAULT 0,
      error_message TEXT
    );
  `);

  const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const currentVersion = versionRow?.user_version ?? 0;

  if (currentVersion < SCHEMA_VERSION) {
    await addColumnIfMissing(db, 'daily_usage', 'open_count INTEGER NOT NULL DEFAULT 0');
    await addColumnIfMissing(db, 'daily_usage', 'longest_session_ms INTEGER NOT NULL DEFAULT 0');
    await addColumnIfMissing(db, 'daily_usage', 'quick_sessions INTEGER NOT NULL DEFAULT 0');
    await addColumnIfMissing(db, 'daily_usage', 'short_sessions INTEGER NOT NULL DEFAULT 0');
    await addColumnIfMissing(db, 'daily_usage', 'medium_sessions INTEGER NOT NULL DEFAULT 0');
    await addColumnIfMissing(db, 'daily_usage', 'deep_sessions INTEGER NOT NULL DEFAULT 0');
    await addColumnIfMissing(db, 'daily_usage', 'gateway_opens INTEGER NOT NULL DEFAULT 0');
    await addColumnIfMissing(db, 'daily_usage', 'morning_ms INTEGER NOT NULL DEFAULT 0');
    await addColumnIfMissing(db, 'daily_usage', 'bg_service_ms INTEGER NOT NULL DEFAULT 0');
    await addColumnIfMissing(db, 'daily_usage', 'notif_count INTEGER NOT NULL DEFAULT 0');
    await addColumnIfMissing(db, 'daily_usage', 'notif_pull_count INTEGER NOT NULL DEFAULT 0');
    await addColumnIfMissing(db, 'apps', 'is_launchable INTEGER NOT NULL DEFAULT 1');
    await addColumnIfMissing(db, 'apps', "category TEXT NOT NULL DEFAULT 'Other'");
    await addColumnIfMissing(db, 'apps', 'icon_uri TEXT');
    await addColumnIfMissing(db, 'daily_device_usage', 'app_switch_count INTEGER NOT NULL DEFAULT 0');
    await addColumnIfMissing(db, 'daily_device_usage', 'first_active_at INTEGER');
    await addColumnIfMissing(db, 'daily_device_usage', 'last_active_at INTEGER');
    await addColumnIfMissing(db, 'daily_device_usage', 'longest_session_ms INTEGER NOT NULL DEFAULT 0');
    await addColumnIfMissing(db, 'daily_device_usage', 'longest_break_ms INTEGER NOT NULL DEFAULT 0');
    await addColumnIfMissing(db, 'daily_device_usage', 'late_night_ms INTEGER NOT NULL DEFAULT 0');
    await addColumnIfMissing(db, 'app_preferences', 'custom_category TEXT');
    await addColumnIfMissing(db, 'app_preferences', 'daily_limit_minutes INTEGER');

    await db.execAsync(`
      DROP INDEX IF EXISTS idx_daily_usage_date;
      DROP INDEX IF EXISTS idx_hourly_usage_date;
      DROP INDEX IF EXISTS idx_daily_transitions_date;
      CREATE INDEX IF NOT EXISTS idx_daily_usage_pkg ON daily_usage(package_name, date);
      CREATE INDEX IF NOT EXISTS idx_hourly_usage_pkg ON hourly_usage(package_name, date);
      CREATE INDEX IF NOT EXISTS idx_refresh_runs_started ON refresh_runs(started_at DESC);
      PRAGMA user_version = ${SCHEMA_VERSION};
    `);
  }
}

async function addColumnIfMissing(
  db: SQLite.SQLiteDatabase,
  table: string,
  definition: string
): Promise<void> {
  try {
    await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
  } catch (error) {
    const message = error instanceof Error ? error.message.toLowerCase() : '';
    if (!message.includes('duplicate column')) {
      throw error;
    }
  }
}
