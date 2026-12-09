import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseVideoId } from '../src/youtube.js';

test('parses watch URLs with extra params', () => {
  assert.equal(parseVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10'), 'dQw4w9WgXcQ');
  assert.equal(parseVideoId('https://m.youtube.com/watch?feature=x&v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(parseVideoId('https://music.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
});
test('parses short, shorts and embed URLs', () => {
  assert.equal(parseVideoId('https://youtu.be/dQw4w9WgXcQ?si=x'), 'dQw4w9WgXcQ');
  assert.equal(parseVideoId('https://youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(parseVideoId('https://www.youtube.com/embed/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(parseVideoId('  youtu.be/dQw4w9WgXcQ  '), 'dQw4w9WgXcQ');
});
test('rejects non-youtube or malformed input', () => {
  assert.equal(parseVideoId('hello'), null);
  assert.equal(parseVideoId(''), null);
  assert.equal(parseVideoId('https://example.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(parseVideoId('https://www.youtube.com/watch?v=short'), null);
});
