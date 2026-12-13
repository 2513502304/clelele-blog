import assert from 'node:assert/strict';
import test from 'node:test';
import { GET } from '../../pages/api/music/meting';
import { rewriteMetingSongs } from './meting-proxy';
import { createFallbackAudioUrl, isValidNeteaseSongId } from './service';

test('the proxy only returns a cacheable empty playlist for a successful upstream array', async (t) => {
  const url = new URL('https://blog.example.test/api/music/meting?server=netease&type=playlist&id=42');
  const request = () => GET({ url } as Parameters<typeof GET>[0]);
  let upstream: unknown = { error: true };
  t.mock.method(globalThis, 'fetch', async () => Response.json(upstream));

  const failed = await request();
  assert.equal(failed.status, 502);
  assert.doesNotMatch(failed.headers.get('cache-control') ?? '', /public/);

  upstream = [];
  const empty = await request();
  assert.equal(empty.status, 200);
  assert.match(empty.headers.get('cache-control') ?? '', /public/);
  assert.deepEqual(await empty.json(), []);
});

test('rewrites only trusted NetEase song IDs and upgrades metadata URLs', () => {
  const [song] = rewriteMetingSongs(
    [
      {
        name: 'Example',
        url: 'http://meting.example.test/?server=netease&type=url&id=3389005906',
        pic: 'http://meting.example.test/?type=pic&id=1',
        lrc: 'http://meting.example.test/?type=lrc&id=1',
      },
    ],
    'netease',
  ) as Record<string, unknown>[];

  assert.equal(song.url, '/api/music/stream?id=3389005906');
  assert.equal(song.pic, 'https://meting.example.test/?type=pic&id=1');
  assert.equal(song.lrc, 'https://meting.example.test/?type=lrc&id=1');
  assert.equal(isValidNeteaseSongId('3389005906'), true);
  assert.equal(isValidNeteaseSongId('../redirect'), false);
});

test('constructs fallback URLs from server configuration instead of client input', () => {
  const previous = process.env.MUSIC_FALLBACK_METING_API;
  process.env.MUSIC_FALLBACK_METING_API = 'https://fallback.example.test/meting';
  try {
    assert.equal(
      createFallbackAudioUrl('3389005906'),
      'https://fallback.example.test/meting?server=netease&type=url&id=3389005906',
    );
  } finally {
    if (previous === undefined) delete process.env.MUSIC_FALLBACK_METING_API;
    else process.env.MUSIC_FALLBACK_METING_API = previous;
  }
});
