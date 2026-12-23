import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { coverageColor, coverageLabel } from '../components/ui/coverage';
import type { CoverageStatus } from '../domain/types';
import type { AppTheme } from '../theme';

const LIGHT_COLORS = {
  primary: '#0F766E',
  accent: '#2563EB',
  warn: '#B45309',
  danger: '#B91C1C',
} as AppTheme['colors'];

const DARK_COLORS = {
  primary: '#2DD4BF',
  accent: '#60A5FA',
  warn: '#FBBF24',
  danger: '#FCA5A5',
} as AppTheme['colors'];

const STATUSES: CoverageStatus[] = ['captured', 'stored', 'partial', 'missing'];

test('coverageColor uses theme palette tokens for both light and dark modes', () => {
  const lightMapped = STATUSES.map((status) => coverageColor(status, LIGHT_COLORS));
  const darkMapped = STATUSES.map((status) => coverageColor(status, DARK_COLORS));

  assert.deepEqual(lightMapped, [
    LIGHT_COLORS.primary,
    LIGHT_COLORS.accent,
    LIGHT_COLORS.warn,
    LIGHT_COLORS.danger,
  ]);
  assert.deepEqual(darkMapped, [
    DARK_COLORS.primary,
    DARK_COLORS.accent,
    DARK_COLORS.warn,
    DARK_COLORS.danger,
  ]);
  assert.equal(new Set(lightMapped).size, STATUSES.length);
  assert.equal(new Set(darkMapped).size, STATUSES.length);
});

test('coverage.ts contains no hardcoded hex color literals', () => {
  const source = readFileSync(resolve('src/components/ui/coverage.ts'), 'utf8');
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(source), false);
});

test('coverageLabel returns user-facing labels for all statuses', () => {
  assert.deepEqual(
    STATUSES.map((status) => coverageLabel(status)),
    ['Captured', 'Stored', 'In progress', 'Missing']
  );
});
