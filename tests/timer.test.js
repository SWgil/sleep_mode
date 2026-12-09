import { test } from 'node:test';
import assert from 'node:assert/strict';
import { remainingMs, volumeAt, formatRemaining } from '../src/timer.js';

test('remainingMs uses wall clock and clamps at 0', () => {
  assert.equal(remainingMs(1000, 30 * 60000, 1000 + 60000), 29 * 60000);
  assert.equal(remainingMs(1000, 30 * 60000, 1000 + 31 * 60000), 0);
});
test('volume fades linearly in the last 10 seconds', () => {
  assert.equal(volumeAt(20000), 100);
  assert.equal(volumeAt(10000), 100);
  assert.equal(volumeAt(5000), 50);
  assert.equal(volumeAt(0), 0);
});
test('formatRemaining rounds seconds up', () => {
  assert.equal(formatRemaining(29 * 60000 + 41000), '29:41');
  assert.equal(formatRemaining(400), '00:01');
  assert.equal(formatRemaining(0), '00:00');
  assert.equal(formatRemaining(90 * 60000), '1:30:00');
});
