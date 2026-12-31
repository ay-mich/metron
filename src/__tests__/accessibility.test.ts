/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  formatActiveSpanDayAccessibilityLabel,
  formatAppRowAccessibilityLabel,
  formatMinuteOfDayShort,
  formatPersonalBestAccessibilityLabel,
  formatWatchlistRowAccessibilityLabel,
  formatWeekdayFullName,
  formatWeekdayProfileAccessibilityLabel,
} from '../components/ui/accessibility';
import type {
  ActiveSpanDay,
  AppRangeSummary,
  WatchlistItem,
  WeekdayProfileItem,
} from '../domain/types';

function makeApp(overrides: Partial<AppRangeSummary> = {}): AppRangeSummary {
  return {
    packageName: 'com.example.app',
    appName: 'Example App',
    category: 'Productivity',
    customCategory: null,
    dailyLimitMinutes: null,
    iconUri: null,
    isSystemApp: false,
    isLaunchable: true,
    included: true,
    preferenceIncluded: null,
    durationMs: 45 * 60_000,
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
    sharePercent: 25,
    lastUsedAt: null,
    ...overrides,
  };
}

describe('formatAppRowAccessibilityLabel', () => {
  it('combines name, duration, category, opens, average session, and limit', () => {
    const label = formatAppRowAccessibilityLabel(
      makeApp({
        appName: 'YouTube',
        category: 'Video',
        durationMs: 80 * 60_000,
        openCount: 1,
        avgSessionMs: 120_000,
        dailyLimitMinutes: 60,
      })
    );
    assert.equal(label, 'YouTube, 1h 20m, Video, 1 open, 2m avg, 1h limit');
  });

  it('includes delta when showDelta is enabled and delta is at least 1 minute', () => {
    const withDelta = formatAppRowAccessibilityLabel(
      makeApp({
        appName: 'Messages',
        category: 'Social',
        durationMs: 30 * 60_000,
        deltaDurationMs: 10 * 60_000,
        sharePercent: 40,
      }),
      true
    );
    assert.equal(withDelta, 'Messages, 30m, Social, +10m, 40%');

    const withTinyDelta = formatAppRowAccessibilityLabel(
      makeApp({
        appName: 'Messages',
        category: 'Social',
        durationMs: 30 * 60_000,
        deltaDurationMs: 20_000,
        sharePercent: 40,
      }),
      true
    );
    assert.equal(withTinyDelta, 'Messages, 30m, Social, 40%');
  });

  it('omits share percent and notes excluded status when app is excluded', () => {
    const excluded = formatAppRowAccessibilityLabel(
      makeApp({
        appName: 'Launcher',
        category: 'Utilities',
        included: false,
        durationMs: 15 * 60_000,
        openCount: 3,
        sharePercent: 18,
      })
    );
    assert.equal(excluded, 'Launcher, 15m, Utilities, 3 opens, Excluded');
  });
});

describe('formatWatchlistRowAccessibilityLabel', () => {
  it('formats under-limit percentage and over-limit state', () => {
    const under: WatchlistItem = {
      packageName: 'com.instagram.android',
      appName: 'Instagram',
      iconUri: null,
      category: 'Social',
      dailyLimitMinutes: 60,
      todayDurationMs: 45 * 60_000,
    };
    assert.equal(
      formatWatchlistRowAccessibilityLabel(under),
      'Instagram, 45m of 1h daily limit, 75%'
    );

    const over: WatchlistItem = {
      ...under,
      todayDurationMs: 75 * 60_000,
    };
    assert.equal(
      formatWatchlistRowAccessibilityLabel(over),
      'Instagram, 1h 15m of 1h daily limit, over limit'
    );
  });
});

describe('formatActiveSpanDayAccessibilityLabel', () => {
  it('formats minute-of-day clock labels across midnight and noon boundaries', () => {
    assert.equal(formatMinuteOfDayShort(0), '12:00a');
    assert.equal(formatMinuteOfDayShort(7 * 60 + 5), '7:05a');
    assert.equal(formatMinuteOfDayShort(12 * 60), '12:00p');
    assert.equal(formatMinuteOfDayShort(23 * 60 + 15), '11:15p');
  });

  it('formats active span days with overnight gap, late bedtime, and empty days', () => {
    const normalDay: ActiveSpanDay = {
      date: '2026-12-21',
      firstMinuteOfDay: 7 * 60 + 30,
      lastMinuteOfDay: 22 * 60 + 15,
      overnightBreakMs: 8 * 3600_000 + 15 * 60_000,
    };
    assert.equal(
      formatActiveSpanDayAccessibilityLabel(normalDay, 'Mon'),
      'Mon: 7:30a to 10:15p, 8h 15m overnight'
    );

    const lateDay: ActiveSpanDay = {
      date: '2026-12-22',
      firstMinuteOfDay: 8 * 60,
      lastMinuteOfDay: 23 * 60 + 20,
      overnightBreakMs: null,
    };
    assert.equal(
      formatActiveSpanDayAccessibilityLabel(lateDay, 'Tue'),
      'Tue: 8:00a to 11:20p, late bedtime'
    );

    const emptyDay: ActiveSpanDay = {
      date: '2026-12-23',
      firstMinuteOfDay: null,
      lastMinuteOfDay: null,
      overnightBreakMs: null,
    };
    assert.equal(
      formatActiveSpanDayAccessibilityLabel(emptyDay, 'Wed'),
      'Wed: no active span recorded'
    );
  });
});

describe('formatWeekdayProfileAccessibilityLabel', () => {
  it('maps weekday indices to full names and formats daily averages or empty days', () => {
    assert.equal(formatWeekdayFullName(0, 'Mon'), 'Monday');
    assert.equal(formatWeekdayFullName(6, 'Sun'), 'Sunday');
    assert.equal(formatWeekdayFullName(99, 'Custom'), 'Custom');

    const activeDay: WeekdayProfileItem = {
      weekday: 5,
      label: 'Sat',
      avgDurationMs: 2 * 3600_000 + 15 * 60_000,
    };
    assert.equal(
      formatWeekdayProfileAccessibilityLabel(activeDay),
      'Saturday: average 2h 15m per day'
    );

    const zeroDay: WeekdayProfileItem = {
      weekday: 0,
      label: 'Mon',
      avgDurationMs: 0,
    };
    assert.equal(
      formatWeekdayProfileAccessibilityLabel(zeroDay),
      'Monday: no recorded usage'
    );
  });
});

describe('formatPersonalBestAccessibilityLabel', () => {
  it('combines metric label, formatted value, date label, and action cue', () => {
    assert.equal(
      formatPersonalBestAccessibilityLabel('Lightest day', '1h 12m', '2026-12-21', 'Mon, Dec 21'),
      'Lightest day: 1h 12m on Mon, Dec 21, open day detail'
    );
  });
});
