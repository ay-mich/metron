/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { UsageRow } from '../db';
import { csvCell, toCsv } from '../domain/csvFormat';

describe('CSV formatting and formula injection neutralization', () => {
  it('neutralizes formula prefixes including whitespace and fullwidth characters', () => {
    assert.equal(csvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
    assert.equal(csvCell('+cmd|calc'), "'+cmd|calc");
    assert.equal(csvCell('-1+1'), "'-1+1");
    assert.equal(csvCell('@SUM(1,1)'), '"\'@SUM(1,1)"');
    assert.equal(csvCell('\t123'), "'\t123");
    assert.equal(csvCell('\r123'), "\"'\r123\"");
    assert.equal(csvCell('\n123'), "\"'\n123\"");
    assert.equal(csvCell('  =1+1'), "'  =1+1");
    assert.equal(csvCell('＝1+1'), "'＝1+1");
    assert.equal(csvCell('＋1+1'), "'＋1+1");
    assert.equal(csvCell('－1+1'), "'－1+1");
    assert.equal(csvCell('＠SUM'), "'＠SUM");
  });

  it('quotes commas, double quotes, and newlines properly', () => {
    assert.equal(csvCell('Normal App'), 'Normal App');
    assert.equal(csvCell('App, Inc.'), '"App, Inc."');
    assert.equal(csvCell('App "Pro"'), '"App ""Pro"""');
    assert.equal(csvCell('Line1\nLine2'), '"Line1\nLine2"');
    assert.equal(csvCell(42), '42');
  });

  it('exports header and rows with inclusion and preference status', () => {
    const rows: UsageRow[] = [
      {
        date: '2026-11-24',
        packageName: 'com.whatsapp',
        appName: '=EVIL()',
        isSystemApp: false,
        isLaunchable: true,
        category: 'Social',
        customCategory: null,
        dailyLimitMinutes: null,
        iconUri: null,
        durationMs: 120_000,
        openCount: 3,
        longestSessionMs: 60_000,
        quickSessions: 1,
        shortSessions: 2,
        mediumSessions: 0,
        deepSessions: 0,
        gatewayOpens: 1,
        morningMs: 0,
        bgServiceMs: 0,
        lastUsedAt: null,
        preferenceIncluded: null,
      },
      {
        date: '2026-11-24',
        packageName: 'com.android.systemui',
        appName: 'System UI',
        isSystemApp: true,
        isLaunchable: false,
        category: 'Utilities',
        customCategory: null,
        dailyLimitMinutes: null,
        iconUri: null,
        durationMs: 60_000,
        openCount: 0,
        longestSessionMs: 0,
        quickSessions: 0,
        shortSessions: 0,
        mediumSessions: 0,
        deepSessions: 0,
        gatewayOpens: 0,
        morningMs: 0,
        bgServiceMs: 0,
        lastUsedAt: null,
        preferenceIncluded: false,
      },
    ];

    const lines = toCsv(rows).split('\n');
    assert.equal(
      lines[0],
      'date,app_name,package_name,category,included_in_totals,duration_minutes,duration_ms,open_count,last_used,preference'
    );
    assert.equal(lines[1], '2026-11-24,WhatsApp,com.whatsapp,Social,yes,2,120000,3,,default');
    assert.equal(lines[2], '2026-11-24,System UI,com.android.systemui,Utilities,no,1,60000,0,,excluded');
  });
});
