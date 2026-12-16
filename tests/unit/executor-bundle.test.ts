import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '../..');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
};

describe('executor bundle', () => {
  // near-connect loads the executor from a URL, so it can't import anything: a browser can't resolve
  // `near-api-js` from there, and the wallet would fail to load. tsup leaves dependencies as
  // imports, so pulling one in by accident (say, through `@/signing/errors`) still builds fine.
  it('is self-contained', async () => {
    // shortcut: esbuild is tsup's own bundler, not a direct dependency; add it if tsup drops it.
    const { outputFiles } = await build({
      entryPoints: [resolve(root, 'src/executor.ts')],
      bundle: true,
      write: false,
      format: 'esm',
      alias: { '@': resolve(root, 'src') },
      external: Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies }),
      logLevel: 'silent',
    });

    expect(outputFiles[0]!.text).not.toMatch(/^\s*import\s/m);
  });
});
