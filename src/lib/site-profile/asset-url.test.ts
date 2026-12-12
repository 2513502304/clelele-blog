import assert from 'node:assert/strict';
import { it } from 'node:test';
import { avatarUrl } from './asset-url';

const snapshot = { revision: 'old', assets: { avatar: 'a' } };
const updated = { revision: 'current', assets: { avatar: 'b' } };

it('keeps the short-lived slot URL when a prerendered page discovers its public profile', () => {
  const initial = { revision: '', assets: {} };
  assert.equal(avatarUrl(initial, updated), '/api/site-assets/avatar');
  assert.equal(avatarUrl(initial, updated, '/api/site-assets/avatar'), '/api/site-assets/avatar?v=current');
});

it('a changed profile revision bypasses the avatar cache only when the image changed or failed', () => {
  const edited = { ...updated, assets: snapshot.assets };
  const first = avatarUrl(snapshot, snapshot);
  assert.equal(avatarUrl(snapshot, edited), first);
  assert.equal(avatarUrl(snapshot, updated), '/api/site-assets/avatar?v=current');
  const retry = avatarUrl(snapshot, edited, first);
  assert.equal(retry, '/api/site-assets/avatar?v=current');
  assert.equal(avatarUrl(snapshot, edited, retry), retry);
});
