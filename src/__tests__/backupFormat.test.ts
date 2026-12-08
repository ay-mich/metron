/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { backupDateRange, validateBackup } from '../domain/backupFormat';
import { ALL_CATEGORIES } from '../domain/types';

function validBackup(overrides: Record<string, unknown> = {}) {
  return {
    version: 7,
    exportedAt: 1_700_000_000_000,
    apps: [
      {
        package_name: 'com.whatsapp',
        app_name: 'WhatsApp',
        is_system: 0,
        is_launchable: 1,
        category: 'Social',
        last_seen_at: 1_700_000_000_000,
      },
    ],
    daily_usage: [
      {
        date: '2026-11-24',
        package_name: 'com.whatsapp',
        duration_ms: 1_200_000,
        open_count: 5,
      },
    ],
    ...overrides,
  };
}

describe('backupFormat validation', () => {
  it('accepts valid payloads across all ALL_CATEGORIES', () => {
    for (const category of ALL_CATEGORIES) {
      const payload = validateBackup(
        validBackup({
          apps: [{ package_name: 'com.example.app', category }],
          app_preferences: [
            {
              package_name: 'com.example.app',
              included: 1,
              custom_category: category,
              daily_limit_minutes: 60,
              updated_at: 1_700_000_000_000,
            },
          ],
          metadata: [
            { key: 'theme_mode', value: 'dark' },
            { key: 'daily_goal_minutes', value: '180' },
          ],
        }),
        7
      );
      assert.equal(payload.apps[0].category, category);
      assert.equal(payload.app_preferences[0].custom_category, category);
    }
  });

  it('rejects unknown categories and custom categories', () => {
    assert.throws(
      () =>
        validateBackup(
          validBackup({ apps: [{ package_name: 'com.whatsapp', category: 'BogusCategory' }] }),
          7
        ),
      /Invalid apps\.category/
    );

    assert.throws(
      () =>
        validateBackup(
          validBackup({
            app_preferences: [{ package_name: 'com.whatsapp', custom_category: 'NotACategory' }],
          }),
          7
        ),
      /Invalid app_preferences\.custom_category/
    );
  });

  it('enforces daily_limit_minutes and daily_goal_minutes bounds', () => {
    assert.throws(
      () =>
        validateBackup(
          validBackup({ app_preferences: [{ package_name: 'com.whatsapp', daily_limit_minutes: 0 }] }),
          7
        ),
      /Invalid app_preferences\.daily_limit_minutes/
    );

    assert.throws(
      () =>
        validateBackup(
          validBackup({ app_preferences: [{ package_name: 'com.whatsapp', daily_limit_minutes: 1441 }] }),
          7
        ),
      /Invalid app_preferences\.daily_limit_minutes/
    );

    const cleared = validateBackup(
      validBackup({ app_preferences: [{ package_name: 'com.whatsapp', daily_limit_minutes: null }] }),
      7
    );
    assert.equal(cleared.app_preferences[0].daily_limit_minutes, null);

    assert.throws(
      () =>
        validateBackup(
          validBackup({ metadata: [{ key: 'daily_goal_minutes', value: '0' }] }),
          7
        ),
      /Invalid daily goal/
    );

    assert.throws(
      () =>
        validateBackup(
          validBackup({ metadata: [{ key: 'daily_goal_minutes', value: '1441' }] }),
          7
        ),
      /Invalid daily goal/
    );
  });

  it('rejects oversized durations, duplicate keys, invalid dates, and unsupported versions', () => {
    assert.throws(
      () =>
        validateBackup(
          validBackup({
            daily_usage: [{ date: '2026-11-24', package_name: 'com.whatsapp', duration_ms: 48 * 3_600_000 + 1 }],
          }),
          7
        ),
      /Invalid daily_usage\.duration_ms/
    );

    assert.throws(
      () =>
        validateBackup(
          validBackup({
            hourly_usage: [{ date: '2026-11-24', hour: 12, package_name: 'com.whatsapp', duration_ms: 2 * 3_600_000 + 1 }],
          }),
          7
        ),
      /Invalid hourly_usage\.duration_ms/
    );

    assert.throws(
      () =>
        validateBackup(
          validBackup({
            daily_usage: [
              { date: '2026-11-24', package_name: 'com.whatsapp', duration_ms: 1000 },
              { date: '2026-11-24', package_name: 'com.whatsapp', duration_ms: 2000 },
            ],
          }),
          7
        ),
      /Duplicate daily_usage record/
    );

    assert.throws(
      () =>
        validateBackup(
          validBackup({
            daily_usage: [{ date: '2026-02-29', package_name: 'com.whatsapp', duration_ms: 1000 }],
          }),
          7
        ),
      /Invalid daily_usage\.date/
    );

    assert.throws(() => validateBackup(validBackup({ version: 9 }), 8), /unsupported/);
    assert.throws(() => validateBackup(validBackup({ version: 0 }), 8), /unsupported/);
    assert.equal(validateBackup(validBackup({ version: 8 }), 8).version, 8);
  });

  it('ignores non-portable metadata keys and validates date ranges', () => {
    const payload = validateBackup(
      validBackup({
        metadata: [
          { key: 'last_refresh_at', value: '123456' },
          { key: 'theme_mode', value: 'light' },
        ],
      }),
      7
    );
    assert.deepEqual(payload.metadata, [{ key: 'theme_mode', value: 'light' }]);
    assert.deepEqual(backupDateRange(' 2026-11-01 ', ' 2026-11-24 '), {
      startDate: '2026-11-01',
      endDate: '2026-11-24',
    });
    assert.throws(() => backupDateRange('2026-11-24', '2026-11-01'), /YYYY-MM-DD/);
  });

  it('allows aggregate daily_coverage totals over 48h and rejects duplicate metadata keys', () => {
    const highCoverage = validateBackup(
      validBackup({
        daily_coverage: [
          {
            date: '2026-11-24',
            status: 'captured',
            source: 'android_usage_events',
            row_count: 20,
            total_duration_ms: 60 * 3_600_000,
          },
        ],
      }),
      7
    );
    assert.equal(highCoverage.daily_coverage[0].total_duration_ms, 60 * 3_600_000);

    assert.throws(
      () =>
        validateBackup(
          validBackup({
            metadata: [
              { key: 'theme_mode', value: 'dark' },
              { key: 'theme_mode', value: 'light' },
            ],
          }),
          7
        ),
      /Duplicate metadata record/
    );
  });
});
