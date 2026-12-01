// Some publishers offer an opt-out token in robots.txt but share their search crawler's HTTP identity.
const bulkCrawlers = ['Bytespider', 'CCBot', 'ClaudeBot', 'GPTBot', 'meta-externalagent'];
const robotsOnly = ['Applebot-Extended', 'Google-Extended'];
const declaredCrawler = new RegExp(`(?:^|[^a-z0-9_-])(?:${bulkCrawlers.join('|')})(?=$|[^a-z0-9_-])`, 'i');

/** Publish the same bulk-crawler policy that the edge applies to public reads. */
export function withCrawlPolicy(config = {}) {
  return {
    ...config,
    policy: [
      ...(config.policy ?? [{ userAgent: '*', allow: '/' }]),
      ...[...bulkCrawlers, ...robotsOnly].map((userAgent) => ({ userAgent, disallow: '/' })),
    ],
  };
}

const publicData = new Set([
  '/api/bangumi',
  '/api/hpoi',
  '/api/hpoi/ratings',
  '/api/style-gallery/cards',
  '/api/style-gallery/catalog',
  '/api/style-gallery/overview-page',
  '/api/style-gallery/prompt-search-index',
  '/api/style-gallery/search',
  '/api/style-gallery/tags',
]);
const galleryDetail = /^\/api\/style-gallery\/(?:examples|prompts)\/[^/]+$/;
const assetDirectory = /^\/(?:_astro|_image|fonts|img|katex|live2d-studio|pagefind|rss|vendor)(?:\/|$)/;
const assetExtension =
  /\.(?:avif|css|gif|ico|jpe?g|js|json|map|mjs|mp[34]|ogg|otf|pdf|png|svg|ttf|txt|wasm|webm|webmanifest|webp|woff2?|xml)$/i;

function budget(path, method) {
  if (method === 'POST') {
    return path === '/api/style-gallery/example-search' || path === '/api/style-gallery/visual-search' ? 'CRAWL_DATA' : null;
  }
  if (path.startsWith('/api/')) return publicData.has(path) || galleryDetail.test(path) ? 'CRAWL_DATA' : null;
  if (assetDirectory.test(path) || assetExtension.test(path)) return null;
  return 'CRAWL_PAGES';
}

function denied(method, status) {
  const headers = { 'Cache-Control': 'private, no-store', 'CDN-Cache-Control': 'no-store' };
  if (status === 429) headers['Retry-After'] = '60';
  return new Response(method === 'HEAD' ? null : status === 403 ? 'Crawling is disallowed.' : 'Please try again later.', {
    status,
    headers,
  });
}

/** Run before static/cache/origin dispatch so a denial never becomes a shared response. */
export async function checkCrawlRequest(request, env, pathname) {
  const path = pathname.replace(/\/+$/, '') || '/';
  const method = request.method;
  if (path === '/robots.txt' || !['GET', 'HEAD', 'POST'].includes(method)) return null;
  const binding = budget(path, method);
  if (method === 'POST' && !binding) return null;
  if (declaredCrawler.test(request.headers.get('user-agent') ?? '')) return denied(method, 403);
  if (!binding || request.cf?.botManagement?.verifiedBot === true) return null;
  // Cloudflare assigns one shared placeholder to cross-zone Worker subrequests.
  // Missing client identity must never collapse unrelated readers into one quota.
  const ip = request.headers.get('cf-connecting-ip');
  if (!ip || ip === '2a06:98c0:3600::103') return null;
  try {
    const { success } = await env[binding].limit({ key: ip });
    return success ? null : denied(method, 429);
  } catch {
    console.warn(JSON.stringify({ event: 'blog_crawl_limit_unavailable', binding }));
    return null;
  }
}
