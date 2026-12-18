import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import Module from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test, type TestContext } from 'node:test';

function setupMockExportCache(
  t: TestContext,
  options: { lockedPaths?: Set<string>; failCacheList?: boolean } = {}
) {
  const cacheRoot = mkdtempSync(join(tmpdir(), 'metron-cache-'));
  const fsModulePath = require.resolve('expo-file-system');
  const exportCachePath = require.resolve('../services/exportCache');
  const originalFsModule = require.cache[fsModulePath];
  const originalExportCacheModule = require.cache[exportCachePath];
  const adapter = new Module(fsModulePath);
  const lockedPaths = options.lockedPaths ?? new Set<string>();

  class MockFile {
    readonly uri: string;
    constructor(...parts: (string | MockDirectory | MockFile)[]) {
      const resolved = parts.map((p) => (typeof p === 'string' ? p : p.uri));
      this.uri = join(...resolved);
    }
    get name() {
      return basename(this.uri);
    }
    get exists() {
      return existsSync(this.uri);
    }
    get lastModified(): number | null {
      return this.exists ? statSync(this.uri).mtimeMs : null;
    }
    create() {
      writeFileSync(this.uri, '');
    }
    delete() {
      if (lockedPaths.has(this.uri)) {
        throw new Error(`Locked file: ${this.uri}`);
      }
      rmSync(this.uri, { force: true });
    }
  }

  class MockDirectory {
    readonly uri: string;
    constructor(...parts: (string | MockDirectory | MockFile)[]) {
      const resolved = parts.map((p) => (typeof p === 'string' ? p : p.uri));
      this.uri = join(...resolved);
    }
    get exists() {
      return existsSync(this.uri);
    }
    create(options?: { idempotent?: boolean }) {
      mkdirSync(this.uri, { recursive: options?.idempotent ?? false });
    }
    delete() {
      for (const locked of lockedPaths) {
        if (locked === this.uri || locked.startsWith(`${this.uri}/`)) {
          throw new Error(`Locked entry in directory: ${locked}`);
        }
      }
      rmSync(this.uri, { recursive: true, force: true });
    }
    list(): (MockFile | MockDirectory)[] {
      if (options.failCacheList && this.uri === cacheRoot) {
        throw new Error('Cache directory unreadable');
      }
      if (!this.exists) return [];
      return readdirSync(this.uri, { withFileTypes: true }).map((entry) =>
        entry.isDirectory() ? new MockDirectory(this.uri, entry.name) : new MockFile(this.uri, entry.name)
      );
    }
  }

  adapter.exports = {
    Directory: MockDirectory,
    File: MockFile,
    Paths: { cache: new MockDirectory(cacheRoot) },
  };
  adapter.loaded = true;
  require.cache[fsModulePath] = adapter;
  delete require.cache[exportCachePath];

  t.after(() => {
    if (originalFsModule) require.cache[fsModulePath] = originalFsModule;
    else delete require.cache[fsModulePath];
    if (originalExportCacheModule) require.cache[exportCachePath] = originalExportCacheModule;
    else delete require.cache[exportCachePath];
    rmSync(cacheRoot, { recursive: true, force: true });
  });

  const exportCache: typeof import('../services/exportCache') = require('../services/exportCache');
  return { cacheRoot, exportCache };
}

test('exportCache prunes stale exports, cleans failed writes, and wipes exports and icons on reset', async (t) => {
  const { cacheRoot, exportCache } = setupMockExportCache(t);

  const exportsDir = join(cacheRoot, 'metron-exports');
  mkdirSync(exportsDir, { recursive: true });
  const stalePath = join(exportsDir, 'metron-usage-2026-12-01.csv');
  const freshPath = join(exportsDir, 'metron-usage-2026-12-08.csv');
  writeFileSync(stalePath, 'stale');
  writeFileSync(freshPath, 'fresh');
  const twoHoursAgo = new Date(Date.now() - 2 * 3_600_000);
  utimesSync(stalePath, twoHoursAgo, twoHoursAgo);

  await exportCache.pruneStaleExports(30 * 60_000);
  assert.equal(existsSync(stalePath), false);
  assert.equal(existsSync(freshPath), true);

  await assert.rejects(
    exportCache.withUsageExport('metron-backup-2026-12-08.json', async (file) => {
      file.create();
      assert.equal(existsSync(file.uri), true);
      throw new Error('Share failed');
    }),
    /Share failed/
  );
  assert.equal(existsSync(join(exportsDir, 'metron-backup-2026-12-08.json')), false);

  const iconDir = join(cacheRoot, 'app_icons');
  mkdirSync(iconDir, { recursive: true });
  writeFileSync(join(iconDir, 'com.whatsapp.png'), 'png');
  const legacyExport = join(cacheRoot, 'metron-backup-2026-11-24.json');
  const unrelatedCacheFile = join(cacheRoot, 'other-cache.txt');
  writeFileSync(legacyExport, '{}');
  writeFileSync(unrelatedCacheFile, 'keep');

  let resetCalled = false;
  await exportCache.resetDataAndExports(async () => {
    resetCalled = true;
  });

  assert.equal(resetCalled, true);
  assert.equal(existsSync(exportsDir), false);
  assert.equal(existsSync(iconDir), false);
  assert.equal(existsSync(legacyExport), false);
  assert.equal(existsSync(unrelatedCacheFile), true);
});

test('resetDataAndExports deletes unlocked cache entries best-effort and always runs reset when a file is locked', async (t) => {
  const lockedPaths = new Set<string>();
  const { cacheRoot, exportCache } = setupMockExportCache(t, { lockedPaths });

  const exportsDir = join(cacheRoot, 'metron-exports');
  mkdirSync(exportsDir, { recursive: true });
  const lockedExport = join(exportsDir, 'metron-usage-2026-12-18.csv');
  const unlockedExport = join(exportsDir, 'metron-backup-2026-12-17.json');
  writeFileSync(lockedExport, 'locked');
  writeFileSync(unlockedExport, 'unlocked');
  lockedPaths.add(lockedExport);

  const iconDir = join(cacheRoot, 'app_icons');
  mkdirSync(iconDir, { recursive: true });
  const lockedIcon = join(iconDir, 'com.locked.app.png');
  const unlockedIcon = join(iconDir, 'com.unlocked.app.png');
  writeFileSync(lockedIcon, 'locked-png');
  writeFileSync(unlockedIcon, 'unlocked-png');
  lockedPaths.add(lockedIcon);

  const lockedLegacy = join(cacheRoot, 'metron-backup-2026-11-20.json');
  const unlockedLegacy = join(cacheRoot, 'metron-usage-2026-11-21.csv');
  writeFileSync(lockedLegacy, '{}');
  writeFileSync(unlockedLegacy, 'csv');
  lockedPaths.add(lockedLegacy);

  let resetCount = 0;
  await exportCache.resetDataAndExports(async () => {
    resetCount += 1;
  });

  assert.equal(resetCount, 1);
  assert.equal(existsSync(lockedExport), true);
  assert.equal(existsSync(unlockedExport), false);
  assert.equal(existsSync(lockedIcon), true);
  assert.equal(existsSync(unlockedIcon), false);
  assert.equal(existsSync(lockedLegacy), true);
  assert.equal(existsSync(unlockedLegacy), false);
});

test('resetDataAndExports still runs reset if cache directory listing throws', async (t) => {
  const { exportCache } = setupMockExportCache(t, { failCacheList: true });

  let resetCount = 0;
  await exportCache.resetDataAndExports(async () => {
    resetCount += 1;
  });

  assert.equal(resetCount, 1);
});
