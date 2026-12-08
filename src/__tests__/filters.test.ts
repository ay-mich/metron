/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PACKAGE_FILTER_SQL, resolveIncluded } from '../domain/filters';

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
