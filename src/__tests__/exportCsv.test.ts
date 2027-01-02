/// <reference types="node" />
import assert from 'node:assert/strict';
import Module from 'node:module';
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

describe('shareUsageCsv service', () => {
  const sampleRow: UsageRow = {
    date: '2026-12-01',
    packageName: 'com.example.formula',
    appName: '=EVIL()',
    isSystemApp: false,
    isLaunchable: true,
    category: 'Social',
    customCategory: null,
    dailyLimitMinutes: null,
    iconUri: null,
    durationMs: 180_000,
    openCount: 4,
    longestSessionMs: 90_000,
    quickSessions: 1,
    shortSessions: 2,
    mediumSessions: 1,
    deepSessions: 0,
    gatewayOpens: 1,
    morningMs: 0,
    bgServiceMs: 0,
    lastUsedAt: null,
    preferenceIncluded: null,
  };

  function withMockedCsvEnv(options: {
    pages?: UsageRow[][];
    sharingAvailable?: boolean;
    onStream?: (pageSize: number, streamOpts?: { range?: { startDate: string; endDate: string }; includedOnly?: boolean }) => void;
    onWrite?: (bytes: Uint8Array) => Promise<void> | void;
  }, fn: (shareUsageCsv: typeof import('../services/exportCsv').shareUsageCsv, state: {
    created: number;
    closed: number;
    deleted: number;
    sharedUris: string[];
    writtenChunks: string[];
  }) => Promise<void>): Promise<void> {
    const state = {
      created: 0,
      closed: 0,
      deleted: 0,
      sharedUris: [] as string[],
      writtenChunks: [] as string[],
    };
    const decoder = new TextDecoder();

    class MockFile {
      uri: string;
      exists = false;
      lastModified = Date.now();
      name: string;
      constructor(_dir: unknown, name: string) {
        this.name = name;
        this.uri = `file:///cache/metron-exports/${name}`;
      }
      create() {
        state.created += 1;
        this.exists = true;
      }
      open() {
        return {
          writeBytes: async (bytes: Uint8Array) => {
            await options.onWrite?.(bytes);
            state.writtenChunks.push(decoder.decode(bytes));
          },
          close: () => {
            state.closed += 1;
          },
        };
      }
      delete() {
        state.deleted += 1;
        this.exists = false;
      }
    }
    class MockDirectory {
      exists = false;
      create() {
        this.exists = true;
      }
      list() {
        return [];
      }
    }

    const fsPath = require.resolve('expo-file-system');
    const sharingPath = require.resolve('expo-sharing');
    const dbPath = require.resolve('../db');
    const exportCachePath = require.resolve('../services/exportCache');
    const exportCsvPath = require.resolve('../services/exportCsv');

    const originals = new Map<string, NodeModule | undefined>([
      [fsPath, require.cache[fsPath]],
      [sharingPath, require.cache[sharingPath]],
      [dbPath, require.cache[dbPath]],
      [exportCachePath, require.cache[exportCachePath]],
      [exportCsvPath, require.cache[exportCsvPath]],
    ]);

    const fsMod = new Module(fsPath);
    fsMod.exports = {
      FileMode: { WriteOnly: 'w' },
      Directory: MockDirectory,
      File: MockFile,
      Paths: { cache: new MockDirectory() },
    };
    fsMod.loaded = true;
    require.cache[fsPath] = fsMod;

    const sharingMod = new Module(sharingPath);
    sharingMod.exports = {
      isAvailableAsync: async () => options.sharingAvailable ?? true,
      shareAsync: async (uri: string) => {
        state.sharedUris.push(uri);
      },
    };
    sharingMod.loaded = true;
    require.cache[sharingPath] = sharingMod;

    const dbMod = new Module(dbPath);
    dbMod.exports = {
      streamAllUsageRows: async (
        onPage: (rows: UsageRow[]) => Promise<void>,
        pageSize: number,
        streamOpts?: { range?: { startDate: string; endDate: string }; includedOnly?: boolean }
      ) => {
        options.onStream?.(pageSize, streamOpts);
        let total = 0;
        for (const page of options.pages ?? []) {
          total += page.length;
          await onPage(page);
        }
        return total;
      },
    };
    dbMod.loaded = true;
    require.cache[dbPath] = dbMod;

    delete require.cache[exportCachePath];
    delete require.cache[exportCsvPath];

    const { shareUsageCsv } = require('../services/exportCsv') as typeof import('../services/exportCsv');
    return fn(shareUsageCsv, state).finally(() => {
      for (const [key, orig] of originals) {
        if (orig) require.cache[key] = orig;
        else delete require.cache[key];
      }
    });
  }

  it('passes range and includedOnly options, awaits file writes, and shares formula-safe CSV', async () => {
    let seenOpts: unknown;
    let writeFinished = false;
    let closedBeforeWriteFinished = false;
    let sharedBeforeWriteFinished = false;
    await withMockedCsvEnv(
      {
        pages: [[sampleRow]],
        onStream: (_size, opts) => {
          seenOpts = opts;
        },
        onWrite: async () => {
          await new Promise((r) => setTimeout(r, 5));
          writeFinished = true;
        },
      },
      async (shareUsageCsv, state) => {
        const count = await shareUsageCsv({
          range: { startDate: '2026-12-01', endDate: '2026-12-07' },
          includedOnly: true,
        });
        closedBeforeWriteFinished = state.closed > 0 && !writeFinished;
        sharedBeforeWriteFinished = state.sharedUris.length > 0 && !writeFinished;
        assert.equal(count, 1);
        assert.equal(writeFinished, true);
        assert.equal(closedBeforeWriteFinished, false);
        assert.equal(sharedBeforeWriteFinished, false);
        assert.deepEqual(seenOpts, {
          range: { startDate: '2026-12-01', endDate: '2026-12-07' },
          includedOnly: true,
        });
        assert.equal(state.closed, 1);
        assert.equal(state.deleted, 0);
        assert.equal(state.sharedUris.length, 1);
        const csv = state.writtenChunks.join('');
        assert.ok(csv.includes('date,app_name,package_name'));
        assert.ok(csv.includes("'=EVIL()"));
      }
    );
  });

  it('deletes the temp file and skips sharing when zero rows match', async () => {
    await withMockedCsvEnv(
      { pages: [] },
      async (shareUsageCsv, state) => {
        const count = await shareUsageCsv({ includedOnly: true });
        assert.equal(count, 0);
        assert.equal(state.created, 1);
        assert.equal(state.closed, 1);
        assert.equal(state.deleted, 1);
        assert.equal(state.sharedUris.length, 0);
      }
    );
  });

  it('rejects invalid date ranges before creating export files', async () => {
    await withMockedCsvEnv(
      { pages: [[sampleRow]] },
      async (shareUsageCsv, state) => {
        await assert.rejects(
          shareUsageCsv({ range: { startDate: '2026-02-29', endDate: '2026-03-01' } }),
          /start and end date/
        );
        assert.equal(state.created, 0);
      }
    );
  });
});
