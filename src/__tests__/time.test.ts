/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  dateRangeKeys,
  formatDeltaPercent,
  formatDuration,
  formatHoursAxis,
  formatSessionDuration,
  isoWeekdayIndex,
  isValidDateKey,
} from '../domain/time';

describe('time helpers', () => {
  it('validates calendar date keys strictly', () => {
    assert.equal(isValidDateKey('2024-02-29'), true);
    assert.equal(isValidDateKey('2026-02-29'), false);
    assert.equal(isValidDateKey('2026-13-01'), false);
    assert.equal(isValidDateKey('2026-11-5'), false);
    assert.equal(isValidDateKey('not-a-date'), false);
  });

  it('generates inclusive date ranges and rejects invalid or reversed inputs', () => {
    assert.deepEqual(dateRangeKeys('2026-11-29', '2026-12-01'), [
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
    ]);
    assert.deepEqual(dateRangeKeys('2026-12-02', '2026-12-01'), []);
    assert.deepEqual(dateRangeKeys('2026-02-29', '2026-03-01'), []);
  });

  it('maps ISO weekday indices with Monday = 0 and Sunday = 6', () => {
    assert.equal(isoWeekdayIndex('2026-11-23'), 0); // Monday
    assert.equal(isoWeekdayIndex('2026-11-29'), 6); // Sunday
  });

  it('formats durations, sessions, axes, and delta percentages', () => {
    assert.equal(formatDuration(0), '0m');
    assert.equal(formatDuration(10_000), '<1m');
    assert.equal(formatDuration(90 * 60_000), '1h 30m');
    assert.equal(formatSessionDuration(45_000), '45s');
    assert.equal(formatSessionDuration(135_000), '2m 15s');
    assert.equal(formatHoursAxis(90 * 60_000), '1.5h');
    assert.equal(formatDeltaPercent(0.25), '+25%');
    assert.equal(formatDeltaPercent(-0.1), '-10%');
    assert.equal(formatDeltaPercent(null), null);
  });
});
