import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';

// Wrangler can serve new assets while the previous container still renders
// HTML. Give both halves of this deploy the same public identifier. Local
// image builds without a marker can still serve pages, but cannot seed the
// Worker's shared HTML cache.
const release = randomUUID();
const marker = '.cache/blog-asset-build';
mkdirSync('.cache', { recursive: true });
writeFileSync(marker, release, { flag: 'wx' });
try {
  const result = spawnSync(
    'wrangler',
    ['deploy', '--config', 'wrangler.container.jsonc', '--var', `BLOG_ASSET_BUILD:${release}`, ...process.argv.slice(2)],
    { stdio: 'inherit' },
  );
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  unlinkSync(marker);
}
