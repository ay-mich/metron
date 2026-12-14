/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addDays,
  dateKey,
  dateRangeKeys,
  formatDeltaPercent,
  formatDuration,
  formatHoursAxis,
  formatSessionDuration,
  isoWeekdayIndex,
  isValidDateKey,
  lastNDays,
  previousNDays,
  shiftDateKey,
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
    assert.deepEqual(dateRangeKeys('9999-12-31', '9999-12-31'), ['9999-12-31']);
    assert.deepEqual(dateRangeKeys('2026-12-02', '2026-12-01'), []);
    assert.deepEqual(dateRangeKeys('2026-02-29', '2026-03-01'), []);
  });

  it('preserves all days across midnight-DST spring-forward and fall-back transitions', (t) => {
    const previousTz = process.env.TZ;
    t.after(() => {
      if (previousTz === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = previousTz;
      }
    });

    process.env.TZ = 'America/Havana';
    // Spring-forward at 00:00 on 2026-03-08
    assert.deepEqual(dateRangeKeys('2026-03-07', '2026-03-09'), [
      '2026-03-07',
      '2026-03-08',
      '2026-03-09',
    ]);
    assert.equal(dateRangeKeys('2026-03-06', '2026-03-20').length, 15);
    assert.equal(dateRangeKeys('2026-03-06', '2026-03-20').at(-1), '2026-03-20');

    // Stepping with addDays should not drift to 01:00 on post-DST days
    const march8 = addDays(new Date(2026, 2, 7), 1);
    const march9 = addDays(march8, 1);
    assert.equal(dateKey(march8), '2026-03-08');
    assert.equal(dateKey(march9), '2026-03-09');
    assert.equal(march9.getHours(), 0);
    assert.equal(shiftDateKey('2026-03-08', 1), '2026-03-09');
    assert.equal(shiftDateKey('2026-03-09', -1), '2026-03-08');
    assert.deepEqual(lastNDays(3, new Date(2026, 2, 9, 12, 0)), [
      '2026-03-07',
      '2026-03-08',
      '2026-03-09',
    ]);
    assert.deepEqual(previousNDays(2, new Date(2026, 2, 9, 12, 0)), [
      '2026-03-06',
      '2026-03-07',
    ]);

    // Fall-back at 01:00 -> 00:00 on 2026-11-01
    assert.deepEqual(dateRangeKeys('2026-10-31', '2026-11-02'), [
      '2026-10-31',
      '2026-11-01',
      '2026-11-02',
    ]);

    process.env.TZ = 'America/Santiago';
    // Southern hemisphere midnight fall-back (2026-04-05) and spring-forward (2026-09-06)
    assert.deepEqual(dateRangeKeys('2026-04-04', '2026-04-06'), [
      '2026-04-04',
      '2026-04-05',
      '2026-04-06',
    ]);
    assert.deepEqual(dateRangeKeys('2026-09-05', '2026-09-07'), [
      '2026-09-05',
      '2026-09-06',
      '2026-09-07',
    ]);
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
