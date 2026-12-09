import assert from 'node:assert/strict';
import test from 'node:test';
import { checkCrawlRequest, withCrawlPolicy } from './crawl-policy.mjs';

function check(
  path,
  { method = 'GET', agent = 'Mozilla/5.0', extraHeaders = {}, ip = '192.0.2.1', cf, success = true, fail = false } = {},
) {
  const calls = [];
  const bind = (name) => ({
    async limit({ key }) {
      calls.push([name, key]);
      if (fail) throw new Error();
      return { success };
    },
  });
  const headers = { 'X-Forwarded-For': '192.0.2.2', ...extraHeaders };
  if (agent !== null) headers['User-Agent'] = agent;
  if (ip) headers['CF-Connecting-IP'] = ip;
  const request = new Request(new URL(path, 'https://site.test'), { method, headers });
  request.cf = cf;
  return checkCrawlRequest(
    request,
    { CRAWL_PAGES: bind('pages'), CRAWL_DATA: bind('data'), CRAWL_HOSTED_TOOLS: bind('hosted') },
    new URL(request.url).pathname,
  ).then((response) => ({ calls, response }));
}

test('declared bulk agents may read the crawler policy, with uncached denials across pages, data and assets', async () => {
  const rules = withCrawlPolicy({ sitemap: false });
  assert.equal(rules.sitemap, false);
  assert.deepEqual(rules.policy[0], { userAgent: '*', allow: '/' });
  for (const { userAgent } of rules.policy.filter((r) => r.disallow && !r.userAgent.endsWith('-Extended'))) {
    for (const path of ['/en/about/', '/api/style-gallery/cards', '/_astro/site.js']) {
      const { response, calls } = await check(path, { agent: `Mozilla/5.0 (compatible; ${userAgent}/1.2)` });
      assert.equal(response.status, 403);
      assert.equal(response.headers.get('cache-control'), 'private, no-store');
      assert.deepEqual(calls, []);
    }
    assert.equal((await check('/robots.txt', { agent: userAgent })).response, null);
  }
  assert.equal((await check('/', { agent: 'GPTBot', method: 'HEAD' })).response.body, null);
});

test('normal navigation and interactive public reads use separate per-client limits', async () => {
  for (const path of ['/', '/post/an.article/', '/en/hpoi', '/image-style-prompt-gallery/test/']) {
    for (const agent of ['Mozilla/5.0', 'Googlebot', 'Applebot', 'ChatGPT-User', 'OAI-SearchBot', 'Twitterbot', 'NotGPTBot']) {
      const { calls, response } = await check(path, { agent });
      assert.equal(response, null);
      assert.deepEqual(calls, [['pages', '192.0.2.1']]);
    }
  }
  for (const path of ['/api/style-gallery/search?q=test', '/api/style-gallery/examples/abc/', '/api/hpoi/ratings']) {
    assert.deepEqual((await check(path)).calls, [['data', '192.0.2.1']]);
  }
  assert.deepEqual((await check('/api/style-gallery/example-search', { method: 'POST' })).calls, [['data', '192.0.2.1']]);
  assert.deepEqual((await check('/api/style-gallery/visual-search', { method: 'POST' })).calls, [['data', '192.0.2.1']]);
});

test('ordinary page fan-out, subscriptions, authentication, mutations and playback consume no reading quota', async () => {
  for (const path of [
    '/img/a',
    '/pagefind/fragment/a',
    '/favicon.ico',
    '/rss.xml',
    '/sitemap-0.xml',
    '/_astro/site.js',
    '/api/hpoi/image',
    '/api/music/stream',
    '/api/hpoi/purchases',
    '/api/style-gallery/auth/github/callback',
    '/api/style-gallery/generations/abc',
    '/api/style-gallery/images',
    '/api/style-gallery/image/a',
  ]) {
    assert.deepEqual((await check(path, { success: false })).calls, []);
  }
  for (const path of ['/api/style-gallery/examples/abc/upload', '/api/hpoi/purchases']) {
    assert.deepEqual(await check(path, { method: 'POST', agent: 'GPTBot' }), { calls: [], response: null });
  }
});

test('rate denials are transient, HEAD is bodyless and unavailable counters preserve access', async () => {
  const { response } = await check('/', { method: 'HEAD', success: false });
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('retry-after'), '60');
  assert.equal(response.headers.get('cdn-cache-control'), 'no-store');
  assert.equal(response.body, null);
  assert.equal((await check('/', { fail: true })).response, null);
  for (const ip of ['', '2a06:98c0:3600::103']) assert.deepEqual((await check('/', { ip })).calls, []);
  const cf = { botManagement: { verifiedBot: true } };
  assert.deepEqual((await check('/', { cf })).calls, []);
  assert.equal((await check('/', { cf, agent: 'GPTBot' })).response.status, 403);
});

test('empty user agents cannot read public pages or query data, including cached or HEAD requests', async () => {
  for (const agent of [null, '', '  ']) {
    for (const [path, method] of [
      ['/', 'GET'],
      ['/en/image-style-prompt-gallery/test', 'HEAD'],
      ['/api/style-gallery/cards', 'GET'],
      ['/api/style-gallery/example-search', 'POST'],
    ]) {
      const { calls, response } = await check(path, {
        method,
        agent,
        extraHeaders: { cookie: 'theme=dark', referer: 'https://site.test/' },
      });
      assert.equal(response.status, 403);
      assert.equal(response.headers.get('cdn-cache-control'), 'no-store');
      if (method === 'HEAD') assert.equal(response.body, null);
      assert.deepEqual(calls, []);
    }
  }
  for (const path of [
    '/robots.txt',
    '/rss.xml',
    '/_astro/main.js',
    '/share/gallery/cover.jpg',
    '/api/style-gallery/auth/github/callback',
  ]) {
    assert.equal((await check(path, { agent: null })).response, null);
  }
});

test('hosting alone leaves browsers, in-app readers and link previews on the ordinary budget', async () => {
  for (const cf of [{ asn: 14061 }, { asn: 4134 }, {}]) {
    for (const agent of ['Mozilla/5.0', 'LINE/14.0', 'Twitterbot/1.0', 'okhttp/4.12']) {
      const { calls, response } = await check('/en/hpoi', { agent, cf });
      assert.equal(response, null);
      assert.deepEqual(calls, [['pages', '192.0.2.1']]);
    }
  }
});

test('tools use one separate counter per request and receive a smaller quota only on known hosting networks', async () => {
  const path = '/api/style-gallery/search?q=hello';
  const options = { agent: 'python-requests/2.32', cf: { asn: 24940 } };
  assert.deepEqual((await check(path, options)).calls, [['hosted', 'tool:192.0.2.1']]);
  const denied = await check('/', {
    ...options,
    agent: 'curl/8.0',
    success: false,
    extraHeaders: { cookie: 'example=1', referer: 'https://site.test/page' },
  });
  assert.deepEqual(denied.calls, [['hosted', 'tool:192.0.2.1']]);
  assert.equal(denied.response.status, 429);
  assert.equal(denied.response.headers.get('retry-after'), '60');
  // Headers supplied by a caller must not substitute for Cloudflare's connection metadata.
  for (const cf of [undefined, { asn: 4134 }]) {
    assert.deepEqual((await check(path, { ...options, cf, extraHeaders: { 'cf-asn': '24940' } })).calls, [
      ['data', 'tool:192.0.2.1'],
    ]);
  }
  assert.equal((await check(path, { ...options, fail: true })).response, null);
  assert.deepEqual((await check(path, { ...options, cf: { asn: 24940, botManagement: { verifiedBot: true } } })).calls, []);
});
