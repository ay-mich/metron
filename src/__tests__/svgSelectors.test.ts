import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

test('react-native-svg resolves a patched parser and can select XML nodes', () => {
  const fromSvg = createRequire(require.resolve('react-native-svg'));
  const fromSelector = createRequire(fromSvg.resolve('css-select'));
  const version: string = fromSelector('css-what/package.json').version;
  const [major, minor] = version.split('.').map(Number);
  assert.ok(major > 8 || (major === 8 && minor >= 1), version);

  const select = fromSvg('css-select').default;
  const path = { tag: 'path', id: 'line' };
  const svg = { tag: 'svg' };
  const matches = select('path#line', svg, {
    xmlMode: true,
    adapter: {
      isTag: () => true,
      getParent: (node: typeof svg) => node === svg ? null : svg,
      getName: (node: typeof svg) => node.tag,
      getChildren: (node: typeof svg) => node === svg ? [path, { tag: 'path' }] : [],
      getAttributeValue: (node: Record<string, string>, key: string) => node[key],
    },
  });
  assert.deepEqual(matches, [path]);
});
