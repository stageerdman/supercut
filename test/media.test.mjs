// Which file a part plays and sounds like: src/ui/media.js (the editing proxy, energy B2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mediaOf, playOf } from '../src/ui/media.js';

const part = { path: '/v/a.mov' };
const proxied = { ...part, proxy: '/c/proxy-1.mp4' };
const swapped = { ...proxied, swap: { media: '/c/swap-1.mov' } };

test('the player shows the proxy once made, the source before it, and a swapped sound over both', () => {
  assert.equal(playOf(part), '/v/a.mov');
  assert.equal(playOf(proxied), '/c/proxy-1.mp4');
  assert.equal(playOf(swapped), '/c/swap-1.mov', 'the proxy carries the camera sound: a new sound plays from its own file');
  assert.equal(playOf(undefined), undefined);
});

test('what a part sounds like never reads the proxy (transcripts stay keyed to the source)', () => {
  assert.equal(mediaOf(proxied), '/v/a.mov');
  assert.equal(mediaOf(swapped), '/c/swap-1.mov');
});
