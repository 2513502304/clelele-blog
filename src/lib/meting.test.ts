import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchMeting, resolveAudioGroups, resolvePlaylist } from './meting';

class MemoryStorage implements Storage {
  private readonly data = new Map<string, string>();

  get length(): number {
    return this.data.size;
  }

  clear(): void {
    this.data.clear();
  }

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

test('normalizes common Meting fields and isolates caches by full API URL', async () => {
  const localStorageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const originalFetch = globalThis.fetch;
  const requestedUrls: string[] = [];

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: new MemoryStorage(),
  });
  globalThis.fetch = async (input) => {
    requestedUrls.push(String(input));
    return Response.json([
      {
        title: 'Song title',
        author: 'Artist name',
        url: `http://${new URL(String(input)).hostname}/audio?id=1`,
        pic: `http://${new URL(String(input)).hostname}/cover?id=1`,
        lrc: `http://${new URL(String(input)).hostname}/lyrics?id=1`,
      },
    ]);
  };

  try {
    const first = await fetchMeting('netease', 'playlist', '1', 'https://api.example.test/meting');
    const cached = await fetchMeting('netease', 'playlist', '1', 'https://api.example.test/meting');
    const otherPath = await fetchMeting('netease', 'playlist', '1', 'https://api.example.test/another-path');
    const otherOrigin = await fetchMeting('netease', 'playlist', '1', 'https://other.example.test/meting');

    assert.deepEqual(first, [
      {
        name: 'Song title',
        artist: 'Artist name',
        url: 'https://api.example.test/audio?id=1',
        pic: 'https://api.example.test/cover?id=1',
        lrc: 'https://api.example.test/lyrics?id=1',
      },
    ]);
    assert.deepEqual(cached, first);
    assert.equal(otherPath[0]?.url, 'https://api.example.test/audio?id=1');
    assert.equal(otherOrigin[0]?.url, 'https://other.example.test/audio?id=1');
    assert.equal(requestedUrls.length, 3);
  } finally {
    globalThis.fetch = originalFetch;
    if (localStorageDescriptor) Object.defineProperty(globalThis, 'localStorage', localStorageDescriptor);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

test('drops songs that do not provide a playable URL', async () => {
  const localStorageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const originalFetch = globalThis.fetch;

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: new MemoryStorage(),
  });
  globalThis.fetch = async () =>
    Response.json([
      { name: 'Missing URL', artist: 'Artist', url: '' },
      { name: 'Whitespace URL', artist: 'Artist', url: '   ' },
      { name: 'Playable', artist: 'Artist', url: 'https://media.example.test/song.mp3' },
    ]);

  try {
    const songs = await fetchMeting('netease', 'playlist', 'empty-url', 'https://api.example.test/meting');
    assert.deepEqual(
      songs.map((song) => song.name),
      ['Playable'],
    );
  } finally {
    globalThis.fetch = originalFetch;
    if (localStorageDescriptor) Object.defineProperty(globalThis, 'localStorage', localStorageDescriptor);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

test('unsupported links yield an empty playlist without contacting the resolver', async (context) => {
  const request = context.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 403 }));
  assert.deepEqual(await resolvePlaylist(['/local/music.wav', 'https://example.test/recording']), []);
  assert.equal(request.mock.callCount(), 0);
});

test('keeps successful sources in queue order and distinguishes an outage from an empty playlist', async (context) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: new MemoryStorage() });
  context.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });
  context.mock.method(globalThis, 'fetch', async (input: URL) => {
    const id = input.searchParams.get('id');
    if (id === '1') return new Response(null, { status: 403 });
    if (id === '2') return Response.json([]);
    if (id === '3') return Response.json({ error: true });
    return Response.json([{ name: id, artist: 'Artist', url: `/song/${id}` }]);
  });
  const group = (title: string, ...ids: number[]) => ({
    title,
    list: ids.map((id) => `https://music.163.com/song?id=${id}`),
  });
  const empty = group('Empty', 2);
  const rejected = group('Unavailable', 1);
  await assert.rejects(resolveAudioGroups([rejected, empty]), /403/);
  await assert.rejects(resolveAudioGroups([group('Malformed', 3)]), /Unexpected playlist/);
  assert.deepEqual(await resolveAudioGroups([empty]), { tracks: [], groups: [] });
  const { tracks, groups } = await resolveAudioGroups([rejected, group('A', 4, 1, 5), empty, group('B', 6)]);
  assert.deepEqual(
    tracks.map((song) => song.name),
    ['4', '5', '6'],
  );
  assert.deepEqual(groups, [
    { title: 'A', startIndex: 0, count: 2 },
    { title: 'B', startIndex: 2, count: 1 },
  ]);
});
