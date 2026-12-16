import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';

test('Android CI skips only known non-native changes and defaults to a build', { skip: process.platform === 'win32' }, t => {
  const cwd = mkdtempSync(join(tmpdir(), 'metron-scope-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  git('init', '-q');
  const commit = () => git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
    'commit', '-qm', 'fixture', '--allow-empty');
  commit();
  function scope(paths: string[], event = 'pull_request', before = 'HEAD^1') {
    for (const path of paths) {
      mkdirSync(dirname(join(cwd, path)), { recursive: true });
      writeFileSync(join(cwd, path), event);
      git('add', '--', path);
    }
    commit();
    const output = join(cwd, 'outputs');
    writeFileSync(output, '');
    execFileSync('bash', [resolve('.github/scripts/android-scope.sh')], {
      cwd, env: { ...process.env, EVENT: event, BEFORE: before, RUNNER_TEMP: cwd,
        GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: join(cwd, 'summary') },
    });
    return readFileSync(output, 'utf8').trim();
  }
  assert.equal(scope(['README.md', 'src/__tests__/a.test.ts']), 'bundle=false\nbuild=false');
  assert.equal(scope(['src/screen.tsx']), 'bundle=true\nbuild=false');
  assert.match(scope(['modules/stats.kt', 'src/lib.ts']), /build=true/);
  assert.match(scope(['package-lock.json']), /build=true/);
  assert.match(scope(['unknown']), /build=true/);
  assert.match(scope(['src/screen.tsx'], 'push'), /build=true/);
  assert.match(scope([], 'push', 'missing'), /build=true/);
  assert.match(scope([], 'workflow_dispatch'), /build=true/);
});
