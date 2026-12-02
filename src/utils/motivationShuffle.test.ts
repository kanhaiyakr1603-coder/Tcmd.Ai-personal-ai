import test from 'node:test';
import assert from 'node:assert/strict';
import { generateShuffledPlaylist } from './motivationShuffle';

test('shuffled playlist contains exact same items and avoids repeating identical sequence', () => {
  const ids = ['v1', 'v2', 'v3', 'v4', 'v5'];
  const first = generateShuffledPlaylist(ids, []);
  assert.equal(first.length, ids.length);
  assert.deepEqual([...first].sort(), [...ids].sort());

  // Even with a constant RNG that would normally repeat, fallback guarantees a different sequence
  const second = generateShuffledPlaylist(ids, first, () => 0.99);
  assert.deepEqual([...second].sort(), [...ids].sort());
  assert.notDeepEqual(second, first);
});
