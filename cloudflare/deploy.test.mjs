import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

test('the container and Worker share one marker per deploy, including failed attempts', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'blog-deploy-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const marker = join(cwd, '.cache/blog-asset-build');
  // Exercise the real command boundary without invoking Wrangler or providing credentials.
  writeFileSync(
    join(cwd, 'wrangler'),
    `#!/bin/sh
printf '%s\\n' "$@"
/bin/cat .cache/blog-asset-build
exit "$FAKE_STATUS"
`,
    { mode: 0o755 },
  );
  const script = fileURLToPath(new URL('../scripts/deploy-cloudflare-container.mjs', import.meta.url));
  const run = (status) =>
    spawnSync(process.execPath, [script, '--dry-run'], {
      cwd,
      encoding: 'utf8',
      env: { PATH: cwd, FAKE_STATUS: String(status) },
    });
  const ids = new Set();
  for (const status of [0, 7]) {
    const result = run(status);
    assert.equal(result.status, status, result.stderr);
    const lines = result.stdout.trim().split('\n');
    const build = lines.pop();
    assert.match(build, /^[a-f0-9-]{36}$/);
    ids.add(build);
    assert.deepEqual(lines, [
      'deploy',
      '--config',
      'wrangler.container.jsonc',
      '--var',
      `BLOG_ASSET_BUILD:${build}`,
      '--dry-run',
    ]);
    assert.equal(existsSync(marker), false);
  }
  assert.equal(ids.size, 2);
  writeFileSync(marker, 'another deployment');
  const concurrent = run(0);
  assert.notEqual(concurrent.status, 0);
  assert.equal(concurrent.stdout, '');
  assert.equal(readFileSync(marker, 'utf8'), 'another deployment');
});
