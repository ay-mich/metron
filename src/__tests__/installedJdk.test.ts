import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';

test('Android CI removes only the known JDK downloader from React Native settings', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'metron-jdk-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const file = 'node_modules/@react-native/gradle-plugin/settings.gradle.kts';
  const copy = join(cwd, file);
  mkdirSync(dirname(copy), { recursive: true });
  const original = readFileSync(file, 'utf8');
  writeFileSync(copy, original);
  const run = () => spawnSync(process.execPath, [resolve('.github/scripts/use-installed-jdk.mjs')], {
    cwd, encoding: 'utf8',
  });
  const expected = original.replace(/^plugins .*foojay-resolver-convention.*$/m, '');
  for (let i = 0; i < 2; i++) {
    const result = run();
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readFileSync(copy, 'utf8'), expected);
  }

  const changed = 'plugins { id("org.gradle.toolchains.foojay-resolver-convention").version("2.0.0") }';
  writeFileSync(copy, changed);
  assert.match(run().stderr, /changed the Foojay declaration/);
  assert.equal(readFileSync(copy, 'utf8'), changed);
});
