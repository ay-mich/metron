import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const plugin = 'org.gradle.toolchains.foojay-resolver-convention';
const failure = "could not resolve plugin artifact '" + plugin + ':' + plugin + ".gradle.plugin:1.0.0'";

for (const [scenario, attempts, status] of [
  ['transient', 2, 0],
  ['persistent', 3, 17],
  ['unrelated', 1, 17],
] as const) {
  test('Gradle retry handles ' + scenario + ' failure', { skip: process.platform === 'win32' }, t => {
    const cwd = mkdtempSync(join(tmpdir(), 'metron-gradle-'));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    writeFileSync(join(cwd, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    writeFileSync(join(cwd, 'gradlew'), `#!/bin/sh
echo "$@" >> calls
if [ "$SCENARIO" = transient ] && [ -f attempted ]; then exit 0; fi
touch attempted
echo "$ERROR_TEXT" >&2
exit 17
`, { mode: 0o755 });
    const result = spawnSync('bash', [
      resolve('.github/scripts/gradle-with-retry.sh'), ':app:assembleDebug', '--no-daemon',
    ], {
      cwd,
      env: {
        ...process.env,
        PATH: cwd + ':' + process.env.PATH,
        SCENARIO: scenario,
        ERROR_TEXT: scenario === 'unrelated' ? 'Compilation error' : failure,
      },
      encoding: 'utf8',
    });
    assert.equal(result.status, status, result.stderr);
    assert.equal(readFileSync(join(cwd, 'calls'), 'utf8'), ':app:assembleDebug --no-daemon\n'.repeat(attempts));
  });
}
