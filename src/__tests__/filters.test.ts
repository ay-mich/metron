/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { matchesAppQuickFilter, PACKAGE_FILTER_SQL, resolveIncluded } from '../domain/filters';

describe('Package inclusion filters', () => {
  it('excludes obvious background packages and fragments by default', () => {
    assert.equal(resolveIncluded('com.android.systemui', null), false);
    assert.equal(resolveIncluded('com.google.android.gms.chimera', null), false);
    assert.equal(resolveIncluded('com.example.launcher', null), false);
    assert.equal(resolveIncluded('com.example.keyboard', null), false);
  });

  it('excludes non-launchable system apps while keeping launchable system apps', () => {
    assert.equal(
      resolveIncluded('com.vendor.daemon', null, { isSystemApp: true, isLaunchable: false }),
      false
    );
    assert.equal(
      resolveIncluded('com.google.android.dialer', null, { isSystemApp: true, isLaunchable: true }),
      true
    );
  });

  it('honors manual user overrides over default rules', () => {
    assert.equal(resolveIncluded('com.android.systemui', true), true);
    assert.equal(resolveIncluded('com.whatsapp', false), false);
  });

  it('keeps PACKAGE_FILTER_SQL placeholder counts aligned with bindings', () => {
    const placeholders = [
      PACKAGE_FILTER_SQL.excludedNames,
      PACKAGE_FILTER_SQL.excludedPrefixes,
      PACKAGE_FILTER_SQL.excludedFragments,
    ]
      .join(' ')
      .match(/\?/g)?.length;
    assert.equal(placeholders, PACKAGE_FILTER_SQL.bindings.length);
  });
});

describe('matchesAppQuickFilter', () => {
  const plainApp = {
    dailyLimitMinutes: null,
    preferenceIncluded: null,
    customCategory: null,
  };
  const zeroBudgetApp = {
    dailyLimitMinutes: 0,
    preferenceIncluded: null,
    customCategory: null,
  };
  const budgetedApp = {
    dailyLimitMinutes: 45,
    preferenceIncluded: null,
    customCategory: null,
  };
  const includedOverrideApp = {
    dailyLimitMinutes: null,
    preferenceIncluded: false,
    customCategory: null,
  };
  const categoryOverrideApp = {
    dailyLimitMinutes: null,
    preferenceIncluded: null,
    customCategory: 'Productivity',
  };

  it('matches all apps when mode is all', () => {
    for (const app of [plainApp, zeroBudgetApp, budgetedApp, includedOverrideApp, categoryOverrideApp]) {
      assert.equal(matchesAppQuickFilter(app, 'all'), true);
    }
  });

  it('matches only apps with a positive daily budget when mode is budgeted', () => {
    assert.equal(matchesAppQuickFilter(plainApp, 'budgeted'), false);
    assert.equal(matchesAppQuickFilter(zeroBudgetApp, 'budgeted'), false);
    assert.equal(matchesAppQuickFilter(includedOverrideApp, 'budgeted'), false);
    assert.equal(matchesAppQuickFilter(categoryOverrideApp, 'budgeted'), false);
    assert.equal(matchesAppQuickFilter(budgetedApp, 'budgeted'), true);
  });

  it('matches apps with any preference override, custom category, or daily limit when mode is customized', () => {
    assert.equal(matchesAppQuickFilter(plainApp, 'customized'), false);
    assert.equal(matchesAppQuickFilter(zeroBudgetApp, 'customized'), true);
    assert.equal(matchesAppQuickFilter(budgetedApp, 'customized'), true);
    assert.equal(matchesAppQuickFilter(includedOverrideApp, 'customized'), true);
    assert.equal(matchesAppQuickFilter(categoryOverrideApp, 'customized'), true);
  });
});
