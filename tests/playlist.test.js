import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickNext } from '../src/playlist.js';

test('empty list gives null', () => assert.equal(pickNext([], null), null));
test('single video repeats even if it was last', () => assert.equal(pickNext(['a'], 'a'), 'a'));
test('avoids the last played video', () => {
  assert.equal(pickNext(['a', 'b'], 'a', () => 0.99), 'b');
  assert.equal(pickNext(['a', 'b'], 'a', () => 0), 'b');
});
test('picks uniformly from all when no last', () => {
  assert.equal(pickNext(['a', 'b', 'c'], null, () => 0), 'a');
  assert.equal(pickNext(['a', 'b', 'c'], null, () => 0.99), 'c');
});
