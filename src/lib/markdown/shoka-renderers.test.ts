import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderAudioMedia, renderVideoMedia } from './shoka-renderers';

it('retains author order, names and query parameters without changing the audio payload', () => {
  const first = 'https://music.example/song?id=42&from=article';
  const list = ['https://music.example/album', 'https://music.example/set'];
  const html = renderAudioMedia([
    { name: 'A & B', url: first },
    { title: 'Mix <1>', list },
  ]);
  assert.match(html, /href="https:\/\/music\.example\/song\?id=42&amp;from=article"/);
  assert.match(html, />A &amp; B<\/a>.*>Mix &lt;1&gt; · 1<\/a>.*>Mix &lt;1&gt; · 2<\/a>/);
  assert.equal(html.match(/data-astro-prefetch="false"/g)?.length, 3);
  const data = html.match(/data-src="([^"]+)"/)?.[1] ?? '';
  assert.deepEqual(
    JSON.parse(data.replaceAll('&quot;', '"').replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>')),
    [{ list: [first] }, { title: 'Mix <1>', list }],
  );
});

it('creates direct links only for web destinations and escapes author labels', () => {
  const html = renderVideoMedia([
    { name: '"<clip>"', url: '/movie.webm' },
    { url: 'https://example.test/a.mp4' },
    { url: 'javascript:alert(1)' },
    { url: 'data:text/html,example' },
    { url: 'https://a:b@example.test/path' },
    { url: 'https://[' },
  ]);
  const links = html.split('class="media-sources">')[1];
  assert.equal(links.match(/<a /g)?.length, 2);
  assert.match(links, /href="\/movie.webm"[^>]+>&quot;&lt;clip&gt;&quot;/);
  assert.match(links, />example\.test<\/a>/);
  assert.doesNotMatch(links, /javascript:|data:text|a:b@/);
});
