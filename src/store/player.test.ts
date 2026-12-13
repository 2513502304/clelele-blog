import assert from 'node:assert/strict';
import test from 'node:test';
import { $activePlayerId, claimActivePlayer, releaseActivePlayer, reservePlayback } from './player';

test('media ownership uses compare-and-clear release', () => {
  claimActivePlayer('live2d');
  claimActivePlayer('article-audio');
  assert.equal(releaseActivePlayer('live2d'), false);
  assert.equal($activePlayerId.get(), 'article-audio');
  assert.equal(releaseActivePlayer('article-audio'), true);
  assert.equal($activePlayerId.get(), null);
});

test('older buffered media cannot steal an active or recently finished character voice', () => {
  const video = reservePlayback();
  assert.equal(claimActivePlayer('live2d'), true);
  assert.equal(claimActivePlayer('video', video), false);
  assert.equal($activePlayerId.get(), 'live2d');
  assert.equal(releaseActivePlayer('live2d'), true);
  assert.equal(claimActivePlayer('video', video), false);
  assert.equal($activePlayerId.get(), null);
});

test('an unfulfilled request never invalidates a playing song or an earlier successful start', () => {
  const song = reservePlayback();
  assert.equal(claimActivePlayer('music', song), true);
  const video = reservePlayback();
  reservePlayback(); // Later play() rejected without ever taking ownership.
  assert.equal(claimActivePlayer('music', song), true);
  assert.equal(claimActivePlayer('video', video), true);
  assert.equal(claimActivePlayer('music', song), false);
  assert.equal($activePlayerId.get(), 'video');
  assert.equal(releaseActivePlayer('video'), true);
});
